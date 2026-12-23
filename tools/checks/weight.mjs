// Weight: leaning into curves, a head that goes first, and thralls who each walk in their own way (docs/walking-plan.md, step 4)
export const page = '';
export const run = () => {
  const W = lab.world,
    h = lab.hero,
    E = lab.enemies,
    V = h.pos.constructor,
    Enemy = E[0].constructor,
    o = {};
  lab.ui.setMode('play');
  const start = () => {
    h.pos.set(-20, 0, 6);
    h.yaw = Math.PI / 2;
    W.reset();
    W.fight.on = false;
    E.forEach((q, i) => q.pos.set(80, 0, i * 3));
  };
  /** How far she tips to her right, degrees */
  const tip = () => {
    const d = h.rig.pos('Head', new V()).sub(h.rig.pos('pelvis', new V()));
    return (Math.atan2(d.dot(new V(-Math.cos(h.yaw), 0, Math.sin(h.yaw))), d.y) * 180) / Math.PI;
  };
  const curve = side => {
    start();
    let sum = 0;
    for (let i = 0; i < 480; i++) {
      const a = side * i * 0.015;
      h.wish.set(5.4 * Math.cos(a), 0, 5.4 * Math.sin(a));
      lab.step(1);
      if (i >= 160) sum += tip() / 320;
    }
    return sum;
  };
  [o.right, o.left, o.straight] = [curve(1), curve(-1), curve(0)];
  // which way the head and the body look after she is told to go to one side
  start();
  const looks = b => {
    const q = h.rig.map[b].getWorldQuaternion(new h.group.quaternion.constructor());
    return q;
  };
  for (let i = 0; i < 200; i++) {
    h.wish.set(5.4, 0, 0);
    lab.step(1);
  }
  const head0 = looks('Head'),
    yaw0 = h.yaw;
  const turned = () => {
    const f = new V(0, 0, 1).applyQuaternion(looks('Head').multiply(head0.clone().invert()));
    return Math.atan2(f.x, f.z);
  };
  o.ahead = 0;
  for (let i = 0; i < 40; i++) {
    h.wish.set(0, 0, 5.4);
    lab.step(1);
    o.ahead = Math.max(o.ahead, ((Math.abs(turned()) - Math.abs(h.yaw - yaw0)) * 180) / Math.PI);
  }
  // eight thralls, each with his own number, at the same pace from the same moment on: the pose of each, seen from him
  start();
  const J = ['spine_03', 'Head', 'hand_l', 'hand_r', 'foot_l', 'foot_r'],
    ways = [];
  for (let n = 0; n < 8; n++) {
    const e = E[n % 2], // the second one limps on the other leg
      keep = [e.own, e.legs.long];
    e.own = Enemy.own(n);
    e.legs.long = 1 + e.own[0];
    start();
    e.pos.set(-20, 0, 0);
    e.yaw = Math.PI / 2;
    const l = [];
    for (let i = 0; i < 480; i++) {
      e.go.set(1, 0, 0);
      lab.step(1);
      if (i >= 120 && i % 12 === 0) l.push(J.map(j => e.rig.pos(j, new V()).sub(e.pos)));
    }
    e.go.set(0, 0, 0);
    ways.push(l);
    [e.own, e.legs.long] = keep;
  }
  o.apart = [];
  for (let a = 0; a < 8; a++)
    for (let b = 0; b < a; b++) {
      const d = ways[a].map((p, i) => p.reduce((s, x, j) => s + x.distanceTo(ways[b][i][j]), 0) / J.length);
      o.apart.push({ a, b, least: Math.min(...d), mean: d.reduce((s, x) => s + x, 0) / d.length });
    }
  o.three = E.slice(0, 3).map(e => e.legs.clip + e.own.map(x => x.toFixed(2)).join(' '));
  // nobody moves: nothing of all that is there
  start();
  lab.step(240);
  const pose = a => J.map(j => a.rig.pos(j, new V()).toArray());
  const was = [h, ...E].map(pose),
    keep = E.map(e => e.own);
  E.forEach(e => (e.own = [0, 0, 0, 0]));
  start();
  lab.step(240);
  E.forEach((e, i) => (e.own = keep[i]));
  o.still = JSON.stringify(was) === JSON.stringify([h, ...E].map(pose));
  o.standing = { look: h.look, lean: h.lean.length(), walks: h.walks };
  start();
  return o;
};
export function judge(o, ok) {
  const d = x => x.toFixed(1) + '°';
  ok('she leans into a curve to the right', o.right - o.straight > 4, d(o.right - o.straight));
  ok('and to the left as much', o.left - o.straight < -4, d(o.left - o.straight));
  ok('but not over', Math.max(Math.abs(o.right), Math.abs(o.left)) < 20, `${d(o.right)} ${d(o.left)}`);
  ok('her head looks where she is going before her body does', o.ahead > 10, d(o.ahead));
  const c = o.apart.reduce((a, b) => (b.least < a.least ? b : a)),
    m = o.apart.reduce((a, b) => (b.mean < a.mean ? b : a));
  ok('of eight thralls no two ever move alike', c.least > 0.02, `${(c.least * 100).toFixed(1)} cm at the closest, ${c.b} and ${c.a}`);
  ok('nor nearly so', m.mean > 0.04, `${(m.mean * 100).toFixed(1)} cm on average, ${m.b} and ${m.a}`);
  ok('the three in the room are three of them', new Set(o.three).size === 3, o.three.join(' | '));
  ok(
    'none of it is there when nobody moves',
    o.still && !o.standing.look && o.standing.lean < 1e-3 && !o.standing.walks,
    JSON.stringify(o.standing),
  );
}
