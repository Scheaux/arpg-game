// The game as it is played: frame rate, then real keys and a real mouse. Runs when nothing else does.
/** Waits until that much time has passed in the game, so a slow machine sees the same as a fast one. */
const run = s =>
  new Promise(done => {
    let was = lab.world.time,
      sum = 0;
    const go = () => {
      const t = lab.world.time;
      sum += Math.max(0, t - was);
      was = t;
      if (sum >= s) done();
      else requestAnimationFrame(go);
    };
    go();
  });
export async function drive({ open, ok, fast, say, soft }) {
  const live = await open(soft ? '?blind&look=castle' : '?look=castle'),
    wait = ms => live.evaluate(run, ms / 1000);
  const f = soft
    ? null
    : await live.evaluate(
        () =>
          new Promise(s => {
            const t = [];
            let l = performance.now();
            const go = n => {
              t.push(n - l);
              l = n;
              t.length < 400 ? requestAnimationFrame(go) : s(t.slice(40).sort((a, b) => a - b));
            };
            requestAnimationFrame(go);
          }),
      );
  if (soft) fast('60 fps at 1080p');
  else {
    say(
      'INFO 1080p frame ms: median',
      f[f.length >> 1].toFixed(2),
      'p95',
      f[Math.floor(f.length * 0.95)].toFixed(2),
      'p99',
      f[Math.floor(f.length * 0.99)].toFixed(2),
    );
    ok('60 fps at 1080p', f[Math.floor(f.length * 0.95)] < 16.7);
  }
  // They fight back unless told otherwise. Everything after this is about her keys, for which they have to stand still
  const fights = await live.evaluate(() => [lab.world.fight.on, document.querySelector('#thralls [aria-pressed=true]').dataset.v]);
  await live.evaluate(() => document.querySelector('#thralls [data-v=still]').click());
  await live.keyboard.press('q');
  await wait(300);
  ok('Q casts in free play', await live.evaluate(() => (lab.hero.casting || !!lab.hero.swing) && lab.ui.mode === 'play'));
  await wait(2200);
  await live.keyboard.down('d');
  await wait(600);
  ok('WASD moves', await live.evaluate(() => lab.hero.vel.length() > 4));
  await live.keyboard.up('d');
  {
    // left mouse button, held
    await live.evaluate(() => {
      const e = lab.enemies[0];
      lab.world.reset();
      lab.hero.pos.copy(e.pos);
      lab.hero.pos.x -= 1.5;
    });
    await wait(700);
    const [x, y] = await live.evaluate(() => {
      const p = lab.enemies[0].pos.clone().setY(0.1).project(lab.camera);
      return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight];
    });
    await live.mouse.move(x, y);
    await live.mouse.down();
    await wait(1500);
    await live.mouse.up();
    ok('holding the left mouse button kills and cuts', await live.evaluate(() => !lab.enemies[0].alive && lab.enemies[0].loose.length > 0));
  }
  {
    // targeting: the cursor marks a thrall, and Impale's victim stays the target
    const put = (x1, z1) =>
        live.evaluate(
          ([x1, z1]) => {
            const W = lab.world,
              [e, f] = lab.enemies;
            W.reset();
            lab.target.clear();
            lab.hero.pos.copy(e.pos);
            lab.hero.pos.x -= 3;
            f.pos.copy(e.pos);
            f.pos.x += x1;
            f.pos.z += z1;
            lab.enemies[2].pos.x -= 9; // the ground beside them stays empty: she runs to whoever is under the cursor
          },
          [x1, z1],
        ),
      to = async (i, dx = 0, dy = 0) => {
        const [x, y] = await live.evaluate(i => {
          const p = lab.enemies[i].pos.clone().setY(1).project(lab.camera);
          return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight];
        }, i);
        await live.mouse.move(x + dx, y + dy);
      },
      is = () =>
        live.evaluate(() => ({
          hover: lab.enemies.indexOf(lab.target.hover),
          lock: lab.enemies.indexOf(lab.target.lock),
          aim: lab.enemies.indexOf(lab.hero.target),
          line: lab.outline.on.value,
          hp: lab.enemies.slice(0, 2).map(e => e.hp),
          dead: !lab.enemies[0].alive,
        }));
    await put(0, 9);
    await wait(700);
    await to(0);
    await wait(200);
    const on = await is();
    await to(0, -260, 160);
    await wait(250);
    const off = await is();
    ok(
      'pointing at a thrall outlines him, pointing away does not',
      on.hover === 0 && on.line === 1 && off.hover === -1 && off.lock === -1 && off.line === 0,
    );
    await to(0);
    await wait(80);
    await live.keyboard.press('q');
    await live.mouse.move(120, 420);
    await live.mouse.down();
    await wait(620);
    const mid = await is();
    await wait(700);
    const end = await is();
    await live.mouse.up();
    ok(
      'Impale, then holding the button on empty ground: she stays on him until he is dead',
      mid.hover === -1 && mid.lock === 0 && mid.line === 1 && end.dead && end.lock === -1,
      `${mid.hp[0].toFixed(0)} hp after .6 s, dead: ${end.dead}`,
    );
    await put(0.4, 1.5);
    await wait(700);
    await to(0);
    await wait(80);
    await live.keyboard.press('q');
    await live.mouse.down();
    await wait(480);
    let other;
    for (let i = 0; i < 8; i++) {
      await to(1);
      await wait(50);
      other = await is();
      if (other.hover === 1 && other.aim === 1) break; /* a moment later he is dead */
    }
    await live.mouse.up();
    ok(
      'pointing at somebody else while holding switches to him',
      other.hover === 1 && other.lock === 1 && other.aim === 1,
      `pointing at ${other.hover}, after ${other.lock}, striking at ${other.aim}`,
    );
    await put(0, 9);
    await wait(700);
    await to(0);
    await wait(80);
    await live.keyboard.press('q');
    await live.mouse.move(120, 420);
    await wait(900);
    const kept = await is();
    await live.keyboard.down('d');
    await wait(1100);
    await live.keyboard.up('d');
    const left = await is();
    ok('he stays the target without the button, until she runs away', kept.lock === 0 && kept.line === 1 && left.lock === -1);
  }
  {
    // right mouse button, held, while the left one goes down and up again
    const [x, y] = await live.evaluate(() => {
      const e = lab.enemies[0];
      lab.world.reset();
      lab.target.clear();
      lab.hero.pos.copy(e.pos);
      lab.hero.pos.x -= 6;
      return [innerWidth * 0.7, innerHeight * 0.3];
    });
    await live.mouse.move(x, y);
    await wait(500);
    await live.mouse.down({ button: 'right' });
    await wait(300);
    await live.mouse.down();
    await wait(60);
    await live.mouse.up();
    await wait(1250);
    const some = await live.evaluate(() => lab.world.skills.find(s => s.id === 'knives').pool.left);
    await live.mouse.up({ button: 'right' });
    await wait(2300);
    const back = await live.evaluate(() => lab.world.skills.find(s => s.id === 'knives').pool.left);
    ok(
      'holding the right mouse button throws until none are left, also beside the left one',
      some === 0 && back > 0,
      `${some} left, ${back} a little later`,
    );
  }
  {
    // Space in Free play, with a direction
    await live.evaluate(() => {
      lab.world.reset();
      window.rolls = 0;
      lab.world.onEvent = n => n === 'roll' && window.rolls++;
    });
    await wait(200);
    await live.keyboard.down('d');
    await live.keyboard.press('Space');
    await wait(150);
    const [n, vx, playing] = await live.evaluate(() => [window.rolls, lab.hero.vel.x, lab.ui.playing]);
    await live.keyboard.up('d');
    ok('Space rolls where WASD points, and does not pause', n === 1 && vx > 5 && playing, `${vx.toFixed(1)} m/s`);
    await wait(500);
  }
  {
    // R: Thousand Cuts in Free play, putting back together in Cut mode
    await live.evaluate(() => {
      lab.world.reset();
      window.apart = 0;
      lab.world.onEvent = n => n === 'apart' && window.apart++;
    });
    await live.keyboard.press('KeyR');
    for (let i = 0; i < 60 && !(await live.evaluate(() => window.apart)); i++) await wait(200);
    const [n, dead] = await live.evaluate(() => [window.apart, lab.enemies.filter(e => !e.alive).length]);
    const cut = await live.evaluate(() => {
      lab.ui.setMode('cut');
      const e = lab.enemies[0];
      lab.pieces.cut(e, lab.plane(e.rig.pos('spine_02', lab.hero.pos.clone()), lab.hero.pos.clone().set(0.1, 1, 0)));
      return !!e.main;
    });
    await live.keyboard.press('KeyR');
    await live.waitForTimeout(200); // the game's own time stands still in there
    const [mended, mode] = await live.evaluate(() => [lab.enemies.every(e => !e.main), lab.ui.mode]);
    await live.evaluate(() => lab.ui.setMode('play'));
    ok(
      'R is Thousand Cuts in Free play, and still mends in Cut mode',
      n === 1 && dead === 3 && cut && mended && mode === 'cut',
      `${dead} dead`,
    );
  }
  {
    // one click on a thrall out of reach
    await live.evaluate(() => {
      const e = lab.enemies[0];
      lab.world.reset();
      lab.target.clear();
      lab.hero.pos.copy(e.pos);
      lab.hero.pos.x -= 4;
    });
    await wait(700);
    const at = await live.evaluate(() => {
      const p = lab.enemies[0].pos.clone().setY(1).project(lab.camera);
      return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight];
    });
    await live.mouse.move(...at);
    await wait(80);
    await live.mouse.click(...at);
    await live.mouse.move(120, 420);
    await wait(150);
    const runs = await live.evaluate(() => lab.hero.vel.x > 2 && lab.target.now === lab.enemies[0]);
    await wait(1500);
    const [hp, lock] = await live.evaluate(() => [lab.enemies[0].hp, !!lab.target.lock]);
    ok('one click on a thrall out of reach: she runs up and strikes once', runs && hp === 240 && !lock, `hp ${hp}`);
  }
  {
    // They come up to her and strike, and the picture shows it
    await live.evaluate(() => {
      lab.world.reset();
      lab.hero.pos.set(0, 0, 2);
      lab.enemies[0].homeYaw = 0;
      window.hurts = 0;
      lab.world.onEvent = n => n === 'hurt' && window.hurts++;
    });
    await live.click('#thralls [data-v=fight]');
    for (let i = 0; i < 80 && !(await live.evaluate(() => window.hurts)); i++) await wait(100);
    await wait(50);
    const [hp, shown] = await live.evaluate(() => [lab.hero.hp, parseFloat(document.getElementById('life').style.getPropertyValue('--k'))]);
    await live.click('#thralls [data-v=still]');
    const at = await live.evaluate(() => [lab.world.fight.on, lab.enemies[0].strike]);
    ok(
      'thralls fight back by default, her globe empties, and the switch stops them',
      fights[0] && fights[1] === 'fight' && hp < 100 && shown === Math.ceil(hp) && !at[0],
      `${hp} health, globe ${shown}%`,
    );
  }
  await live.click('#mode [data-v=cut]');
  await live.waitForTimeout(300);
  const mid = await live.evaluate(() => {
    const p = lab.enemies[0].rig.pos('spine_03', lab.hero.pos.clone()).project(lab.camera);
    return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight];
  });
  await live.mouse.move(mid[0] - 260, mid[1] + 40);
  await live.mouse.down();
  await live.mouse.move(mid[0] + 260, mid[1] - 40, { steps: 6 });
  await live.mouse.up();
  await live.waitForTimeout(400);
  ok('dragging the mouse cuts', await live.evaluate(() => lab.enemies[0].loose.length > 0), await live.textContent('#cutinfo'));
  await live.keyboard.press('r');
  ok('R puts him back together', await live.evaluate(() => !lab.enemies[0].main));
}
