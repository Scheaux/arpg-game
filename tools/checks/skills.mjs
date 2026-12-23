// What every skill stands on: charges, key presses that come a little early, the keys, the bar and the choice on the Timeline.
export const page = '';
export const run = () => {
  const o = {},
    W = lab.world,
    DT = 1 / 120,
    Pool = W.skills[0].pool.constructor,
    wait = (p, s) => {
      for (let i = 0; i < Math.round(s / DT); i++) p.step(DT);
    };
  {
    const p = new Pool(5, 2);
    o.five = [1, 2, 3, 4, 5, 6].map(() => p.spend()).join();
    wait(p, 1.95);
    o.early = p.left;
    wait(p, 0.05);
    o.one = p.left;
    wait(p, 1);
    o.half = p.fill;
    wait(p, 7);
    o.all = [p.left, p.fill];
    p.spend();
    wait(p, 1);
    p.reset();
    o.reset = [p.left, p.fill];
    const free = new Pool(1, 0);
    o.free = free.spend() && free.spend() && free.left === 1;
  }
  // A skill of our own that becomes possible at a set time
  const press = early => {
    lab.ui.setMode('lab');
    lab.ui.setMode('play');
    let from = 0.5,
      used = 0;
    const mine = { id: 'x', pool: new Pool(1, 9), can: () => true, use: w => w.time >= from && !!++used, step() {}, reset() {} };
    W.skills.push(mine);
    lab.step(Math.round((from - early) / DT));
    W.press('x', { at: lab.enemies[0].pos, who: null });
    lab.step(60);
    W.skills.pop();
    return [used, mine.pool.left];
  };
  o.soon = press(0.15);
  o.late = press(0.3);
  // The keys
  const key = (code, type = 'keydown') => dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true })),
    is = () => lab.ui.playing;
  const pauses = mode => {
    lab.ui.setMode(mode);
    lab.ui.playing = true;
    key('Space');
    key('Space', 'keyup');
    const space = !is();
    lab.ui.playing = true;
    key('KeyP');
    key('KeyP', 'keyup');
    const p = !is();
    lab.ui.playing = true;
    return [space, p].join();
  };
  o.play = pauses('play');
  o.cut = pauses('cut');
  o.lab = pauses('lab');
  key('KeyQ');
  key('KeyQ', 'keyup');
  o.q = lab.ui.mode === 'play';
  lab.step(1);
  o.q &&= lab.hero.casting;
  const c = document.querySelector('canvas'),
    menu = () => !c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  o.menu = menu();
  o.bar = [
    document.querySelectorAll('#skills .slot').length === W.skills.length,
    getComputedStyle(document.getElementById('skills')).display,
  ];
  lab.ui.setMode('lab');
  o.bar.push(getComputedStyle(document.getElementById('skills')).display);
  // Every skill has a demo that does something and leaves nothing behind
  o.demos = W.skills.map(s => {
    document.querySelector(`#skill [data-v=${s.id}]`).click();
    const snap = t => {
      lab.seek(t);
      return JSON.stringify([
        ...lab.hero.pose.q,
        ...lab.hero.pos.toArray(),
        ...lab.hero.cloak.x,
        lab.enemies.map(e => [e.hp, ...e.pos.toArray()]),
      ]);
    };
    lab.seek(0);
    const still = snap(0.5);
    snap(1.4);
    return [s.id, snap(0.5) === still, document.querySelectorAll('#marks button').length, lab.ui.length];
  });
  return o;
};
export const judge = (o, ok) => {
  ok('five charges, then none', o.five === 'true,true,true,true,true,false', o.five);
  ok(
    'charges come back one after another',
    o.early === 0 && o.one === 1 && Math.abs(o.half - 0.5) < 0.01 && o.all.join() === '5,1' && o.free,
    `${o.one} after 2 s, ${o.all[0]} after 10 s`,
  );
  ok('a reset refills them', o.reset.join() === '5,1');
  ok('a press .15 s early still counts', o.soon.join() === '1,0', o.soon.join());
  ok('a press .3 s early does not, and costs nothing', o.late.join() === '0,1', o.late.join());
  ok(
    'P pauses everywhere, Space not in Free play',
    o.play === 'false,true' && o.cut === 'true,true' && o.lab === 'true,true',
    [o.play, o.cut, o.lab].join(' | '),
  );
  ok('Q on the Timeline goes to Free play and casts', o.q);
  ok('no menu on the right button in Free play', o.menu);
  ok('the skill bar shows in Free play only', o.bar.join() === 'true,flex,none', o.bar.join());
  for (const [id, same, marks, length] of o.demos)
    ok(`Timeline: ${id} replays exactly and has marks`, same && marks > 0 && length > 0.5, `${marks} marks, ${length.toFixed(2)} s`);
};
