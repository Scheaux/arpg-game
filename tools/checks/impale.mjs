// Impale in free play: what it leads into, and that nothing passes through anybody.
export const page = '';
export const run = () => {
  // Impale in free play
  const o = {},
    W = lab.world,
    h = lab.hero,
    e = lab.enemies[0],
    V = h.pos.constructor,
    rig = h.rig,
    tip = new V(),
    ev = [],
    start = () => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      ev.length = 0;
      W.cast(e, lab.IMPALE);
    };
  W.onEvent = n => ev.push([n === 'slash' ? h.swing.name : n, W.time]);
  const pt = (r, n) => r.pos(n, new V()),
    hd = (r, y) => new V(0, y, 0).applyMatrix4(r.map.Head.matrixWorld),
    gap = (a, b, c, d) => {
      let m = 9;
      for (let i = 0; i <= 8; i++)
        for (let j = 0; j <= 8; j++)
          m = Math.min(
            m,
            a
              .clone()
              .lerp(b, i / 8)
              .distanceTo(c.clone().lerp(d, j / 8)),
          );
      return m;
    };
  start();
  lab.step(360);
  o.alone = e.hp;
  o.idle = !h.swing && !h.casting;
  o.blows = ev.filter(x => / cut$/.test(x[0])).length;
  o.exposed = e.debuff > 0;
  start();
  lab.step(24);
  W.attack(e.pos);
  lab.step(160);
  o.early = ev
    .filter(x => / cut$/.test(x[0]))
    .map(x => x[0])
    .join(); // one click while she is still throwing
  start();
  while (h.casting) lab.step(1);
  lab.step(12);
  const x0 = h.pos.x;
  h.wish.set(5.4, 0, 0);
  lab.step(36);
  o.cancel = !h.swing && h.vel.length() > 3;
  o.ran = Math.abs(h.pos.x - x0);
  h.wish.set(0, 0, 0);
  start();
  o.head = o.body = o.hishead = o.hand = 9;
  o.gap = 0;
  while (e.alive && W.time < 5) {
    if (!h.casting) W.attack(e.pos);
    lab.step(1);
    if (h.casting) continue;
    o.gap = Math.max(o.gap, h.pos.distanceTo(e.pos));
    for (const s of [h.right, h.left]) {
      const a = h.tip(new V(), 0.05, s),
        b = h.tip(new V(), 0.345, s);
      o.head = Math.min(o.head, gap(a, b, hd(rig, 0.04), hd(rig, 0.14)));
      o.body = Math.min(o.body, gap(a, b, pt(rig, 'spine_01'), pt(rig, 'spine_03')));
    }
    for (const s of ['r', 'l']) {
      const w = pt(rig, 'hand_' + s),
        f = pt(rig, 'middle_01_' + s);
      o.hand = Math.min(o.hand, gap(w, f, hd(rig, 0.04), hd(rig, 0.14)), gap(w, f, pt(rig, 'spine_01'), pt(rig, 'spine_03')));
      o.hishead = Math.min(o.hishead, gap(w, f, hd(e.rig, 0.05), hd(e.rig, 0.14)));
    }
  }
  o.dead = W.time;
  lab.step(3);
  o.parts = e.loose.length;
  o.glow = e.debuff;
  const [t, d] = ['teleport', 'Dash cut'].map(n => ev.find(x => x[0] === n)?.[1]);
  o.wait = d - t;
  W.onEvent = () => {};
  return o;
};
export const judge = (o, ok, fast) => {
  ok('Impale in free play: he dies and is cut', o.dead < 5 && o.parts > 0, `${o.dead.toFixed(2)} s after pressing Q`);
  ok('she comes out of the teleport already cutting', o.wait < 0.12, `${o.wait.toFixed(3)} s from teleport to hit`);
  ok('Impale alone: one cut, then she is free', o.alone === 179 && o.blows === 1 && o.idle, `hp ${o.alone}`);
  ok('a click during the throw is remembered', o.early === 'Dash cut,Rising cut', o.early);
  ok('running cuts the dash short', o.cancel, `${o.ran.toFixed(2)} m in .3 s`);
  ok(
    'Impale: blades and hands clear her head and body',
    o.head > 0.1 && o.body > 0.1 && o.hand > 0.1,
    `blades ${o.head.toFixed(2)} and ${o.body.toFixed(2)} m, hands ${o.hand.toFixed(2)} m`,
  );
  ok('Impale: her hands clear his head', o.hishead > 0.1, o.hishead.toFixed(2) + ' m');
  ok('she stays close', o.gap < 2, `${o.gap.toFixed(2)} m at most`);
  ok('the wound stops glowing when he dies', o.glow === 0);
};
