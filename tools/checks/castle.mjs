// The level: walks all of it, then fights at the far end and against a wall.
export const page = '&look=castle&q=low';
export const run = () => {
  // walk the whole level, then fight at the far end and against a wall
  const o = { left: 0, worst: 9 },
    h = lab.hero,
    L = lab.level,
    W = lab.world;
  lab.ui.setMode('play');
  const legs = [
    [7.6, -0.6],
    [10, 0],
    [17, 0],
    [25, 0],
    [31, 0.3],
    [37.5, 0.2],
    [43, 1.8],
  ];
  o.reached = 0;
  o.legs = legs.length;
  let n = 0;
  const watch = () => {
    if (!h.casting) {
      if (!L.inside(h.pos.x, h.pos.z)) o.left++;
      for (const [x, z, R] of L.posts) o.worst = Math.min(o.worst, Math.hypot(h.pos.x - x, h.pos.z - z) - R);
    }
  };
  for (const [x, z] of legs) {
    let k = 0;
    for (; k < 900; k++) {
      const dx = x - h.pos.x,
        dz = z - h.pos.z,
        d = Math.hypot(dx, dz);
      if (d < 0.4) break;
      h.wish.set((dx / d) * 5.4, 0, (dz / d) * 5.4);
      lab.step(1);
      watch();
    }
    if (k < 900) o.reached++;
    n += k;
  }
  o.time = n / 120;
  h.wish.set(0, 0, 0);
  lab.step(20);
  const e = lab.enemies.filter(e => e.alive).sort((a, b) => a.pos.distanceTo(h.pos) - b.pos.distanceTo(h.pos))[0];
  o.cast = W.cast(e, lab.IMPALE);
  lab.step(260);
  watch();
  o.hit = e.hp < e.maxHp;
  o.foes = lab.enemies.length;
  for (const [x, z] of [
    [-1, 0],
    [0, 1],
    [1, 0],
    [0, -1],
  ]) {
    h.wish.set(x * 5.4, 0, z * 5.4);
    for (let i = 0; i < 500; i++) {
      lab.step(1);
      watch();
    }
  }
  h.wish.set(0, 0, 0);
  return o;
};
export const judge = (o, ok, fast) => {
  ok('castle: the whole route can be walked', o.reached === o.legs, `${o.reached}/${o.legs} waypoints in ${o.time.toFixed(1)} s`);
  ok(
    'castle: she never leaves the floor or enters an obstacle',
    o.left === 0 && o.worst > 0.2,
    `${o.left} frames outside, ${o.worst.toFixed(2)} m closest`,
  );
  ok('castle: Impale works in the graveyard', o.cast && o.hit, `${o.foes} enemies`);
};
