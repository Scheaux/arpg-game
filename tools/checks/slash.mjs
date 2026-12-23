// The basic attack.
export const page = '';
export const run = () => {
  // the basic attack
  const o = {},
    W = lab.world,
    h = lab.hero,
    [e, e2] = lab.enemies,
    V = h.pos.constructor,
    rig = h.rig,
    ev = [],
    pt = (n, b = rig) => b.pos(n, new V()),
    hd = y => new V(0, y, 0).applyMatrix4(rig.map.Head.matrixWorld),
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
  const start = () => {
    lab.ui.setMode('lab');
    lab.ui.setMode('play');
    h.pos.copy(e.pos).add(new V(-1.9, 0, 0.5));
    ev.length = 0;
  };
  let blade;
  W.onEvent = n => {
    ev.push([n, W.time, e.hp]);
    if (n === 'slash') blade = [h.tip(new V()), h.tip(new V(), 0)];
  };
  start();
  o.head = o.body = o.low = 9;
  o.high = -9;
  let n = 0;
  const feet = { l: new V(), r: new V() };
  while (e.alive && n++ < 600) {
    W.attack(e.pos);
    lab.step(1);
    if (!h.swing) continue;
    for (const s of [h.right, h.left]) {
      const a = h.tip(new V(), 0.05, s),
        b = h.tip(new V(), 0.345, s);
      o.head = Math.min(o.head, gap(a, b, hd(0.04), hd(0.14)));
      o.body = Math.min(o.body, gap(a, b, pt('spine_01'), pt('spine_03')));
    }
    for (const f of ['ball_l', 'ball_r']) o.low = Math.min(o.low, pt(f).y);
  }
  o.hits = ev.filter(x => x[0] === 'slash').map(x => x[2]);
  o.time = W.time;
  o.first = ev.find(x => x[0] === 'slash')[1];
  lab.step(3);
  o.parts = e.loose.length;
  const w = e.loose[0]?.wounds[0];
  if (w) {
    const N = new V(...w.normal),
      d = blade[0].clone().sub(blade[1]).normalize();
    o.turn = Math.asin(Math.min(1, Math.abs(N.dot(d)))) * 57.3;
    o.miss = Math.abs(N.dot(blade[0].clone().sub(new V(...w.center))));
    o.at = w.center[1];
  }
  o.others = e2.hp === e2.maxHp;
  const L = e.loose.slice();
  lab.step(420);
  o.rest = L.every(l => l.rest);
  o.pieces = JSON.stringify(L.map(l => l.at.toArray().map(x => +x.toFixed(1))));
  o.back = e.alive || lab.step(200) || e.alive;
  o.stay = lab.pieces.parts().length;
  start();
  W.attack(e.pos);
  lab.step(3);
  W.attack(e.pos);
  lab.step(200);
  o.two = ev.filter(x => x[0] === 'swing').length;
  o.done = !h.swing;
  start();
  W.attack(e.pos);
  lab.step(40);
  h.wish.set(5.4, 0, 0);
  lab.step(6);
  o.cancel = !h.swing;
  h.wish.set(0, 0, 0);
  start();
  h.pos.set(8, 0, 8);
  W.attack(new V(9, 0, 8));
  lab.step(60);
  o.air = ev.some(x => x[0] === 'swing') && !ev.some(x => x[0] === 'slash') && h.pos.x > 8.1;
  start();
  W.attack(e.pos);
  lab.step(10);
  o.q = W.cast(e, lab.IMPALE);
  lab.step(2);
  o.q &&= h.casting && !h.swing;
  W.onEvent = () => {};
  return o;
};
export const judge = (o, ok, fast) => {
  ok(
    'slash: three blows kill',
    o.hits.join() === '240,165,0' && o.others,
    `first lands after ${o.first.toFixed(2)} s, dead after ${o.time.toFixed(2)} s`,
  );
  ok(
    'slash: the killing blow cuts him along the blade',
    o.parts > 0 && o.turn < 5 && o.miss < 0.1,
    `${o.parts} parts, ${o.turn?.toFixed(1)}° and ${(o.miss * 100).toFixed(1)} cm off the blade, ${o.at?.toFixed(2)} m up`,
  );
  ok('slash: parts settle and stay when he returns', o.rest && o.back && o.stay === o.parts);
  ok('slash: her blades clear her head and body', o.head > 0.1 && o.body > 0.1, `${o.head.toFixed(2)} and ${o.body.toFixed(2)} m`);
  ok('slash: feet above floor', o.low > -0.03, o.low.toFixed(3) + ' m');
  ok('slash: a second click is remembered', o.two === 2 && o.done, `${o.two} blows`);
  ok('slash: movement and Impale interrupt it, air can be cut', o.cancel && o.q && o.air);
};
