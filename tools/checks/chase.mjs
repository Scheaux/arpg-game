// Clicking somebody out of reach: she runs up to him, round what stands between, and the first blow grows out of the run.
export const page = '&look=castle&q=low';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    L = lab.level,
    all = lab.enemies,
    e = all[0],
    V = h.pos.constructor,
    ev = [],
    cloth = h.cloak.step;
  W.onEvent = n => ev.push([n, W.time]);
  const start = p => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      ev.length = 0;
      if (p) h.pos.copy(p);
    },
    ok = (x, z) => L.inside(x, z) && !L.posts.some(([a, b, R]) => Math.hypot(x - a, z - b) < R + 0.3),
    who = e => W.attack(e.pos, e),
    hit = () => ev.some(x => x[0] === 'slash'),
    swung = () => ev.filter(x => x[0] === 'swing').length;
  // Every thrall, from 20 places in the same part of the castle, with the button held
  h.cloak.step = () => {}; // most of the time goes there, and it does not matter here
  let seed = 5;
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  o.runs = o.off = 0;
  o.failed = [];
  o.slow = 9;
  o.longest = 0;
  for (const [i, x] of all.entries()) {
    const home = x.home,
      [a, b, c, d] = L.floor.find(([a, b, c, d]) => home.x >= a && home.x <= b && home.z >= c && home.z <= d);
    for (let k = 0; k < 20; k++) {
      const p = new V();
      do p.set(a + 0.4 + r() * (b - a - 0.8), 0, c + 0.4 + r() * (d - c - 0.8));
      while (!ok(p.x, p.z) || p.distanceTo(home) < 3.2);
      start(p);
      o.runs++;
      let near = false,
        fast = false,
        n = 0;
      while (x.hp === x.maxHp && n++ < 720) {
        who(x);
        const q = h.pos.clone();
        lab.step(1);
        if (!ok(h.pos.x, h.pos.z)) o.off++;
        const v = h.pos.distanceTo(q) * 120;
        fast ||= v > 4;
        if (fast && x.hp === x.maxHp) o.slow = Math.min(o.slow, v);
      }
      if (x.hp === x.maxHp)
        o.failed.push([i, ...p.toArray().map(v => +v.toFixed(1)), ...h.pos.toArray().map(v => +v.toFixed(1))].join(' '));
      else o.longest = Math.max(o.longest, n / 120);
    }
  }
  h.cloak.step = cloth;
  // How evenly every joint moves from the run into the blow
  const names = ['pelvis', 'Head', 'hand_r', 'hand_l', 'foot_l', 'foot_r'],
    jerk = names.map(() => 0);
  for (let k = 0; k < 6; k++) {
    start(new V(-6 + k * 0.23, 0, 0.5));
    let a = null,
      va = null;
    for (let i = 0; i < 260; i++) {
      if (h.casting || !e.alive) break;
      who(e);
      const t = h.blowT + h.blow;
      lab.step(1);
      if (h.swing && h.blowT + h.blow === t) continue; // frozen on a hit
      const b = names.map(n => h.rig.pos(n, new V()));
      if (a) {
        const d = b.map((p, i) => p.clone().sub(a[i]));
        if (va) d.forEach((x, i) => (jerk[i] = Math.max(jerk[i], x.distanceTo(va[i]))));
        va = d;
      }
      a = b;
    }
  }
  o.jerk = Object.fromEntries(names.map((n, i) => [n, jerk[i]]));
  // One click: one blow, also with the button long up
  const from = new V(-6, 0, 0.5);
  start(from);
  who(e);
  W.release();
  lab.step(400);
  o.click = [swung(), e.hp];
  // Let go after holding: she stops
  start(from);
  for (let i = 0; i < 40; i++) {
    who(e);
    lab.step(1);
  }
  W.release();
  lab.step(60);
  o.let = [h.vel.length(), swung()];
  // WASD takes over
  start(from);
  who(e);
  lab.step(60);
  h.wish.set(0, 0, 5.4);
  lab.step(12);
  o.keys = [h.vel.z, !!W.chase];
  lab.step(60);
  o.keys.push(swung());
  h.wish.set(0, 0, 0);
  // Q takes over, and so do knives
  start(from);
  who(e);
  lab.step(30);
  W.press('impale', { at: e.pos, who: e });
  lab.step(2);
  o.q = h.casting && !W.chase;
  // He dies on the way
  start(from);
  who(e);
  lab.step(30);
  e.hit({ dir: new V(1, 0, 0), damage: 999, knock: 0, bend: 0, clip: 'Hit_Chest' });
  lab.step(60);
  o.dead = [!!W.chase, h.vel.length(), swung()];
  // The way is closed: she gives up, and tries again only after the button was up
  start(from);
  const way = L.way;
  L.way = () => [0, 0];
  h.pos.set(-6, 0, 7.8);
  for (let i = 0; i < 200; i++) {
    who(e);
    lab.step(1);
  }
  o.stuck = [!!W.chase, h.vel.length(), swung()];
  L.way = way;
  W.release();
  who(e);
  o.stuck.push(!!W.chase);
  // Out of a roll that brings her near
  start(new V(-6, 0, 0.2));
  h.wish.set(5.4, 0, 0);
  W.press('shadow', { at: e.pos, who: e });
  lab.step(1);
  h.wish.set(0, 0, 0);
  lab.step(5);
  who(e);
  W.release();
  lab.step(150);
  o.roll = [e.hp, swung()];
  // Empty ground, and somebody close: as before
  start(new V(-6, 0, 6));
  W.attack(new V(-5, 0, 6));
  lab.step(30);
  o.air = swung() === 1 && !hit() && !W.chase;
  start(new V(-2.6, 0, 0));
  who(e);
  o.close = !W.chase && !!h.swing;
  // The outline stays on him
  start(from);
  lab.target.clear();
  who(e);
  lab.target.take(e);
  for (let i = 0; i < 20; i++) {
    lab.step(1);
    lab.target.step(h, W.chase?.who);
  }
  o.outline = lab.target.now === e;
  lab.target.clear();
  W.onEvent = () => {};
  return o;
};
export const judge = (o, ok) => {
  ok(
    'chase: she gets to every thrall from everywhere and hits him',
    o.runs === 160 && !o.failed.length,
    `${o.runs - o.failed.length} of ${o.runs}, ${o.longest.toFixed(1)} s at most ${o.failed.slice(0, 6).join(' | ')}`,
  );
  ok('chase: never off the floor or in an obstacle', o.off === 0, String(o.off));
  ok('chase: she never stops between the run and the hit', o.slow > 1, o.slow.toFixed(2) + ' m/s');
  ok(
    'chase: no joint jumps',
    Object.entries(o.jerk).every(([n, x]) => x < (/hand/.test(n) ? 0.2 : n === 'pelvis' ? 0.06 : 0.1)),
    Object.entries(o.jerk)
      .map(([n, x]) => `${n} ${(x * 100).toFixed(1)}`)
      .join(', ') + ' cm',
  );
  ok('chase: one click is one blow', o.click.join() === '1,240', o.click.join());
  ok('chase: letting go after holding stops her', o.let[0] < 0.2 && o.let[1] === 0, o.let.join());
  ok('chase: WASD turns her at once', o.keys[0] > 3.5 && !o.keys[1] && !o.keys[2], o.keys.join());
  ok('chase: Impale takes over', o.q);
  ok('chase: it ends when he dies', !o.dead[0] && o.dead[1] < 0.5 && !o.dead[2], o.dead.join());
  ok(
    'chase: she gives up where there is no way, until the next click',
    !o.stuck[0] && o.stuck[1] < 0.5 && !o.stuck[2] && o.stuck[3],
    o.stuck.join(),
  );
  ok('chase: a click during a roll carries on into it', o.roll[0] < 300 && o.roll[1] === 1, o.roll.join());
  ok('chase: empty ground and thralls within reach are as before', o.air && o.close);
  ok('chase: the outline stays on him', o.outline);
};
