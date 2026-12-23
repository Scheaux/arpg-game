// The timeline: Impale and the attack after it, frame by frame, then running and coming back to life.
export const page = '';
export const run = () => {
  // Impale, followed by the basic attack as on the timeline
  const o = {},
    W = lab.world,
    h = lab.hero,
    e = lab.enemies[0],
    V = h.pos.constructor,
    rig = h.rig,
    L = new V(),
    snap = t => {
      lab.seek(t);
      return JSON.stringify([...h.pose.q, ...h.pos.toArray(), ...h.cloak.x, ...e.pose.q, W.blood.list.length]);
    };
  o.same = snap(0.8) === snap(0.8);
  snap(1.5);
  const again = snap(0.8);
  o.back = again === snap(0.8);
  const ev = [],
    bodies = ['step', 'drag', 'grunt', 'die', 'drop', 'slap', 'knock']; // only to be heard: bodies.mjs looks at those
  W.onEvent = n => bodies.includes(n) || ev.push([n === 'slash' ? h.swing.name : n, W.time, e.hp]);
  lab.seek(1.6);
  W.onEvent = () => {};
  o.ev = ev.filter(x => x[0] !== 'swing');
  o.parts = e.loose.length;
  const at = n => ev.find(x => x[0] === n)?.[1];
  // from the teleport to the last blow: no joint may jump, and she never stands still
  lab.seek(at('teleport') + 1 / 120);
  {
    const f = e.forward(new V());
    o.behind = h.pos.clone().sub(e.pos).dot(f) < 0;
  }
  const names = ['pelvis', 'Head', 'hand_r', 'hand_l', 'foot_l', 'foot_r'],
    pos = () => names.map(n => rig.pos(n, new V())),
    jerk = names.map(() => 0);
  let a = pos(),
    va = null,
    still = 0;
  o.still = 0;
  o.low = 9;
  const lim = at('Flat cut') + 0.3;
  while (W.time < lim) {
    const T0 = h.blowT,
      B0 = h.blow;
    lab.step(1);
    for (const n of ['ball_l', 'ball_r']) o.low = Math.min(o.low, rig.pos(n, L).y);
    if (h.blow === B0 && h.blowT === T0) continue;
    /* frozen on a hit */ const b = pos(),
      d = b.map((p, i) => p.clone().sub(a[i]));
    if (va)
      d.forEach((x, i) => {
        jerk[i] = Math.max(jerk[i], x.distanceTo(va[i]));
      });
    still = d.every(x => x.length() * 120 < 0.12) ? still + 1 / 120 : 0;
    o.still = Math.max(o.still, still);
    a = b;
    va = d;
  }
  o.jerk = Object.fromEntries(names.map((n, i) => [n, jerk[i]]));
  // running: planted foot must not drift
  lab.ui.setMode('play');
  h.wish.set(5.4, 0, 0);
  lab.step(120);
  let drift = [],
    pv = { l: null, r: null };
  for (let i = 0; i < 110; i++) {
    lab.step(1);
    for (const s of ['l', 'r']) {
      rig.pos('ball_' + s, L);
      if (L.y < 0.035) {
        if (pv[s]) drift.push(Math.hypot(L.x - pv[s].x, L.z - pv[s].z) * 120);
        pv[s] = L.clone();
      } else pv[s] = null;
    }
  }
  h.wish.set(0, 0, 0);
  drift.sort((a, b) => a - b);
  o.drift = drift[drift.length >> 1];
  o.nd = drift.length;
  o.run = h.vel.length();
  lab.step(60);
  lab.ui.setMode('lab');
  lab.ui.setMode('play');
  while (e.alive) {
    W.attack(e.pos);
    lab.step(1);
  }
  lab.step(900);
  o.respawn = e.hp === e.maxHp && e.deadT < 0;
  o.nan = [...h.cloak.x, ...h.pose.q].some(x => !Number.isFinite(x));
  return o;
};
export const judge = (o, ok, fast) => {
  ok('scrubbing is exact', o.same && o.back);
  ok(
    'Impale and the attack after it: events in order',
    o.ev.map(x => x[0]).join() === 'release,vanish,dagger,teleport,Dash cut,Rising cut,Flat cut,sever',
    o.ev.map(x => `${x[0]} ${x[1].toFixed(2)}`).join(', '),
  );
  ok('dagger, dash and two blows kill exactly, and cut him', o.ev.at(-2)?.[2] <= 0 && o.ev.at(-3)?.[2] > 0 && o.parts > 0);
  ok('she comes out behind him', o.behind);
  ok(
    'no joint jumps between the blows',
    Object.entries(o.jerk).every(([n, x]) => x < (/hand/.test(n) ? 0.2 : n === 'pelvis' ? 0.06 : 0.1)),
    Object.entries(o.jerk)
      .map(([n, x]) => `${n} ${(x * 100).toFixed(1)}`)
      .join(', ') + ' cm',
  );
  ok('she never freezes between the blows', o.still < 0.05, o.still.toFixed(3) + ' s');
  ok('Impale: feet above floor', o.low > -0.03, o.low.toFixed(3) + ' m');
  ok('run foot drift', o.drift < 0.9, `${o.drift?.toFixed(2)} m/s over ${o.nd} samples at ${o.run.toFixed(1)} m/s`);
  ok('respawns', o.respawn);
  ok('no NaN', !o.nan);
};
