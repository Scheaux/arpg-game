// Shadow Step: how far, where it ends, through whom, and what follows.
export const page = '&look=castle&q=low';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    e = lab.enemies[0],
    slot = W.skills.find(s => s.id === 'shadow'),
    V = h.pos.constructor,
    ev = [];
  W.onEvent = n => ev.push([n === 'slash' ? h.swing.name : n, W.time]);
  const start = (x, z) => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      ev.length = 0;
      h.pos.set(x, 0, z);
      lab.step(20);
    },
    press = (who = null) => W.press('shadow', { at: e.pos, who }),
    away = () => lab.enemies.slice(0, 3).forEach((x, i) => x.pos.set(-8 + i, 0, 7.5));
  // Eight directions on open floor, and running on
  o.far = [];
  o.on = [];
  for (let k = 0; k < 8; k++) {
    const d = new V(Math.sin((k * Math.PI) / 4), 0, Math.cos((k * Math.PI) / 4));
    for (const running of [false, true]) {
      start(-0.5 - d.x * 2, 0.6 - d.z * 2.4);
      away();
      const p = h.pos.clone();
      h.wish.copy(d).multiplyScalar(5.4);
      press();
      lab.step(1);
      const act = h.act;
      if (!running) h.wish.set(0, 0, 0);
      while (h.act === act && W.time < 3) lab.step(1);
      if (running) {
        lab.step(12);
        o.on.push(h.vel.length());
      } else o.far.push([h.pos.distanceTo(p), h.pos.clone().sub(p).normalize().dot(d)]);
    }
  }
  // Running, roll, running: how evenly every joint moves, and how low anything of her gets
  const names = ['pelvis', 'Head', 'hand_r', 'hand_l', 'foot_l', 'foot_r'],
    jerk = names.map(() => 0);
  o.low = [9, ''];
  o.cloak = 9;
  for (let k = 0; k < 4; k++) {
    start(-7, 1);
    away();
    h.wish.set(5.4, 0, 0);
    lab.step(50 + k * 14);
    press();
    let a = null,
      va = null;
    for (let i = 0; i < 100; i++) {
      lab.step(1);
      const b = names.map(n => h.rig.pos(n, new V()));
      for (const n of h.bank.bones) {
        const y = h.rig.pos(n, new V()).y;
        if (y < o.low[0]) o.low = [y, n];
      }
      for (let c = 1; c < h.cloak.x.length; c += 3) o.cloak = Math.min(o.cloak, h.cloak.x[c]);
      if (a) {
        const d = b.map((p, i) => p.clone().sub(a[i]));
        if (va) d.forEach((x, i) => (jerk[i] = Math.max(jerk[i], x.distanceTo(va[i]))));
        va = d;
      }
      a = b;
    }
  }
  o.jerk = Object.fromEntries(names.map((n, i) => [n, jerk[i]]));
  // From anywhere to anywhere she stays where she can stand
  let seed = 11;
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647,
    L = lab.level;
  o.out = 0;
  start(0, 2);
  for (let i = 0; i < 100; i++) {
    const [a, b, c, d] = L.floor[Math.floor(r() * L.floor.length)],
      t = r() * 6.283;
    h.pos.set(a + r() * (b - a), 0, c + r() * (d - c));
    L.solve(h.pos);
    h.wish.set(Math.sin(t) * 5.4, 0, Math.cos(t) * 5.4);
    slot.reset();
    press();
    for (let k = 0; k < 60; k++) {
      lab.step(1);
      if (!L.inside(h.pos.x, h.pos.z) || L.posts.some(([x, z, R]) => Math.hypot(h.pos.x - x, h.pos.z - z) < R + 0.3)) o.out++;
    }
  }
  h.wish.set(0, 0, 0);
  // Through a thrall from different distances, and a click on the way
  o.through = [];
  for (const [far, click] of [
    [1.2, false],
    [2.6, true],
    [3.6, true],
    [4.1, false],
  ]) {
    start(0, 0);
    away();
    e.pos.set(2, 0, 0.8);
    h.pos.set(2 - far, 0, 0.8);
    h.yaw = Math.PI / 2;
    press(e);
    lab.step(30);
    if (click) W.attack(e.pos, e);
    const act = h.act;
    while (h.act === act && W.time < 3) lab.step(1);
    const over = W.time,
      f = h.forward(new V()).dot(e.pos.clone().sub(h.pos).setY(0).normalize());
    const one = { behind: h.pos.x - e.pos.x, faces: f, open: e.debuff, hp: e.hp };
    lab.step(40);
    const cut = ev.find(x => / cut$/.test(x[0]));
    if (click) Object.assign(one, { cut: cut?.[0], wait: cut?.[1] - over, hurt: 300 - e.hp });
    o.through.push(one);
  }
  // Out of the middle of every blow, not out of Impale's throw, and not again at once
  o.blows = [0, 1, 2, 3].map(i => {
    start(0, 1);
    away();
    h.attack(null, 0);
    h.blow = i;
    h.blowT = 0;
    lab.step(Math.round((h.swing.hit - 0.03) * 120));
    press();
    lab.step(1);
    return h.act?.name === 'roll' && !h.swing;
  });
  start(0, 1);
  W.cast(e, lab.IMPALE);
  lab.step(3);
  press();
  lab.step(26);
  o.cast = h.casting && !h.act;
  start(0, 1);
  away();
  press();
  lab.step(55);
  press();
  let n = 55;
  while (ev.filter(x => x[0] === 'roll').length < 2 && n++ < 100) lab.step(1);
  o.again = n / 120;
  start(0, 1);
  press();
  lab.step(3);
  const safe = [];
  for (let i = 3; i < 66; i++) {
    if (h.safe) safe.push(i / 120);
    lab.step(1);
  }
  o.safe = [safe[0], safe.at(-1)];
  o.solid = h.u.dissolve.value;
  W.onEvent = () => {};
  return o;
};
export const judge = (o, ok) => {
  ok(
    'shadow: 4.2 m in every direction',
    o.far.every(([d, k]) => Math.abs(d - 4.2) < 0.1 && k > 0.999),
    o.far.map(x => x[0].toFixed(2)).join(', '),
  );
  ok('shadow: she runs on out of it', o.on.length === 8 && o.on.every(v => v > 4), o.on.map(v => v.toFixed(1)).join(', ') + ' m/s');
  ok(
    'shadow: no joint jumps between running and rolling',
    Object.entries(o.jerk).every(([n, x]) => x < (/hand/.test(n) ? 0.2 : n === 'pelvis' ? 0.06 : 0.1)),
    Object.entries(o.jerk)
      .map(([n, x]) => `${n} ${(x * 100).toFixed(1)}`)
      .join(', ') + ' cm',
  );
  ok(
    'shadow: nothing of her under the floor',
    o.low[0] > -0.05 && o.cloak > -0.05,
    `${o.low[1]} ${o.low[0].toFixed(3)}, cloak ${o.cloak.toFixed(3)} m`,
  );
  ok('shadow: 100 rolls never leave the floor or end in an obstacle', o.out === 0, String(o.out));
  ok(
    'shadow: through a thrall she comes out behind him, facing him, with his wound open',
    o.through.every(x => x.behind > 0.9 && x.behind < 3.2 && x.faces > 0.9 && x.open > 2 && x.hp === 300),
    o.through.map(x => `${x.behind.toFixed(2)} m`).join(', '),
  );
  const c = o.through.filter(x => 'wait' in x);
  ok(
    'shadow: a click on the way is the dash cut as she comes out',
    c.length === 2 && c.every(x => x.cut === 'Dash cut' && x.wait < 0.25 && x.hurt > 80),
    c.map(x => `${x.cut} after ${x.wait?.toFixed(2)} s, ${x.hurt}`).join('; '),
  );
  ok('shadow: out of every blow, not out of a throw', o.blows.every(Boolean) && o.cast, o.blows.join());
  ok('shadow: the next one .6 s after the last', Math.abs(o.again - 0.6) < 0.03, o.again.toFixed(2) + ' s');
  ok(
    'shadow: untouchable from .03 to .4 s, and solid again',
    Math.abs(o.safe[0] - 0.03) < 0.02 && Math.abs(o.safe[1] - 0.4) < 0.02 && o.solid === 0,
    o.safe.map(x => x.toFixed(2)).join(' to '),
  );
};
