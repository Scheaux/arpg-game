// Sound on the real page: when it may be heard, where from, and that it stops. Chrome plays it without a sound card.
export async function drive({ open, ok, say, soft }) {
  const p = await open(soft ? '?blind&look=castle&q=low' : '?look=castle', 1280, 720),
    wait = ms => p.waitForTimeout(ms),
    log = () => p.evaluate(() => lab.sound.log.length),
    until = async (f, most = 60) => {
      for (let i = 0; i < most && !(await p.evaluate(f)); i++) await wait(50);
      return p.evaluate(f);
    };
  await until(() => lab.sound.bank.size > 10);
  await wait(1200);
  ok('sound: nothing before the first click', (await log()) === 0 && !(await p.evaluate(() => lab.sound.running)));
  await p.click('#mode [data-v=play]');
  ok('sound: a click starts it', await until(() => lab.sound.running));
  ok('sound: what happened before is not played afterwards', (await log()) === 0);
  // Both sides of her: in the frame in which it happens, and from where it is on the screen
  await p.evaluate(() => {
    lab.world.fight.on = false;
    window.frames = 0;
    const count = () => (window.frames++, requestAnimationFrame(count));
    count();
    const was = lab.world.onEvent,
      play = lab.sound.play.bind(lab.sound);
    window.sent = [];
    window.got = [];
    lab.world.onEvent = (n, at, power) => {
      if (n === 'slash') window.sent.push([window.frames, lab.sound.ctx.currentTime]);
      was(n, at, power);
    };
    lab.sound.play = (n, s) => {
      if (n === 'slash') window.got.push([window.frames, s.side, s.near]);
      play(n, s);
    };
  });
  const sides = [];
  for (const x of [-1.2, 1.2]) {
    await p.evaluate(x => {
      const e = lab.enemies[0],
        h = lab.hero;
      lab.world.reset();
      h.pos.set(e.pos.x - x, 0, e.pos.z);
      window.sent.length = window.got.length = 0;
    }, x);
    await wait(500);
    await p.evaluate(() => (lab.world.attack(lab.enemies[0].pos, lab.enemies[0]), lab.world.release()));
    await until(() => window.got.length > 0);
    sides.push(
      await p.evaluate(() => [
        window.sent.length,
        window.got.length,
        window.got[0]?.[0] - window.sent[0]?.[0],
        window.got[0]?.[1],
        window.got[0]?.[2],
      ]),
    );
  }
  ok(
    'sound: one hit, one sound, in the same frame',
    sides.every(s => s[0] === 1 && s[1] === 1 && s[2] === 0),
    JSON.stringify(sides),
  );
  ok(
    'sound: it comes from the side where it is',
    sides[0][3] < -0.02 && sides[1][3] > 0.02 && sides.every(s => s[4] === 1),
    sides.map(s => s[3]?.toFixed(2)).join(),
  );
  // Winding the game forward makes no sound
  const before = await log();
  const wound = await p.evaluate(() => {
    lab.seek(2.2);
    document.querySelector('#skill [data-v=impale]').click(); // plays it once, unseen, to find the marks
    return lab.sound.log.length;
  });
  ok('sound: seeking and looking for the marks are silent', wound === before, `${wound - before}`);
  // Whatever stops the game stops the sound
  const quiet = [];
  for (const how of ['pause', 'hidden', 'cut', 'mute', 'slider']) {
    await p.evaluate(() => {
      lab.ui.setMode('play');
      lab.ui.playing = true;
      lab.world.fight.on = false;
    });
    await wait(120);
    const busy = await p.evaluate(() => {
      for (let i = 0; i < 6; i++) lab.sound.play(['sever', 'slash', 'leaping'][i % 3], { until: 0.4 });
      return [lab.sound.busy, lab.sound.steady.length];
    });
    if (how === 'pause') await p.keyboard.press('p');
    if (how === 'mute') await p.keyboard.press('m');
    if (how === 'cut') await p.evaluate(() => lab.ui.setMode('cut'));
    let loops; // a hidden page draws no more frames. This one is only said to be hidden and goes on, so look at once
    if (how === 'hidden')
      loops = await p.evaluate(() => {
        Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
        return lab.sound.steady.length;
      });
    if (how === 'slider')
      await p.evaluate(() => {
        const s = document.getElementById('loud');
        s.value = '0';
        s.dispatchEvent(new Event('input'));
      });
    await wait(80);
    const left = (await p.evaluate(() => lab.sound.busy)) + (loops ?? (await p.evaluate(() => lab.sound.steady.length))),
      n = await log();
    if (how === 'mute' || how === 'slider') {
      await p.evaluate(() => (lab.world.attack(lab.enemies[0].pos, lab.enemies[0]), lab.world.release()));
      await wait(500);
    }
    quiet.push([how, busy[0] > 2 && busy[1] > 1 && left === 0 && (await log()) === n]);
    if (how === 'mute') await p.keyboard.press('m');
  }
  ok(
    'sound: pause, a hidden tab, Cut mode, M and the slider at 0 silence it, the wind too, which then comes back',
    quiet.every(x => x[1]),
    quiet.map(x => x.join(' ')).join(', '),
  );
  const kept = await p.evaluate(() => [
    localStorage.getItem('volume'),
    localStorage.getItem('mute'),
    document.getElementById('mute').getAttribute('aria-pressed'),
  ]);
  ok('sound: the volume is remembered', kept.join() === '0,0,false', kept.join());
  // The mixer by itself
  const o = await p.evaluate(async () => {
    const { Mixer } = await import('/src/sound/Sound.ts'),
      o = {},
      make = s => {
        const m = new Mixer(new OfflineAudioContext(2, 48000 * s, 48000));
        m.bank = lab.sound.bank;
        return m;
      };
    let m = make(2);
    const { SOUNDS } = await import('/src/sound/sounds.ts');
    for (const s of Object.values(SOUNDS)) s.was = [s.most, s.gap];
    for (const s of Object.values(SOUNDS)) [s.most, s.gap] = [99, 0]; // nothing but the voices holds them back
    const t = performance.now();
    o.most = 0;
    for (let i = 0; i < 200; i++) {
      m.play(['sever', 'slash', 'hurt', 'limb'][i % 4], {}, 0.1);
      o.most = Math.max(o.most, m.voices.length);
    }
    o.ms = (performance.now() - t) / 200;
    for (const s of Object.values(SOUNDS)) [s.most, s.gap] = s.was;
    const b = await m.ctx.startRendering();
    o.peak = Math.max(...[0, 1].map(c => b.getChannelData(c).reduce((q, x) => Math.max(q, Math.abs(x)), 0)));
    m = make(1);
    for (let i = 0; i < 80; i++) m.play('slash', {}, i * 2);
    o.twice = 0;
    for (const of of ['slice', 'meat', 'wet', 'thump']) {
      const f = m.log.filter(x => x.file.startsWith(of)).map(x => x.file);
      o.twice += f.filter((x, i) => x === f[i - 1]).length + (f.length === 80 ? 0 : 1);
    }
    // half speed: an octave deeper and in time with the picture
    m = make(1);
    m.speed = 0.5;
    m.play('leaping', { until: 0.482 }, 0);
    o.slow = m.log[0].loudest;
    // a file that is not there
    const warn = console.warn;
    let warned = 0;
    console.warn = () => warned++;
    m = new Mixer(new OfflineAudioContext(2, 48000, 48000));
    await m.load('assets/sound/', { heavy: [{ file: 'nothing.ogg', peak: 0 }], quick: [{ file: 'quick1.ogg', peak: 0.07 }] });
    m.play('leaping', {}, 0);
    m.play('slash', {}, 0);
    m.play('nonsense', {}, 0);
    m.play('rising', {}, 0);
    console.warn = warn;
    o.missing = [warned, m.log.length];
    // the simulation is the same whether anybody listens or not
    const state = () => (
      lab.seek(3),
      JSON.stringify([lab.hero.pos.toArray(), [...lab.hero.pose.q], lab.enemies.map(e => [e.hp, ...e.pose.q])])
    );
    const a = state(),
      was = lab.world.onEvent;
    lab.world.onEvent = () => {};
    o.same = a === state();
    lab.world.onEvent = was;
    return o;
  });
  ok(
    'sound: 200 at once stay within 32 voices and under -1 dB',
    o.most === 32 && o.peak <= 0.892 && o.peak > 0.5,
    `${o.most}, ${(20 * Math.log10(o.peak)).toFixed(1)} dB`,
  );
  ok('sound: never the same version twice in a row', o.twice === 0, String(o.twice));
  ok('sound: at half speed it is still in time', Math.abs(o.slow - 0.964) < 0.002, o.slow.toFixed(3));
  ok('sound: a missing file is one warning, and the rest goes on', o.missing.join() === '1,1', o.missing.join());
  ok('sound: seeking gives the same with sound and without', o.same);
  say('INFO sound: one event takes', o.ms.toFixed(3), 'ms');
}
