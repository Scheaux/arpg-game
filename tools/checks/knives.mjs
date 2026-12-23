// Throwing knives: how fast, what they hit, where they stay, and that throwing leaves her legs alone.
export const page = '&look=castle&q=low';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    P = lab.pieces,
    K = W.skills.find(s => s.id === 'knives'),
    [e, e2] = lab.enemies,
    V = h.pos.constructor,
    M = h.group.matrix.constructor,
    ev = [];
  const start = () => {
    lab.ui.setMode('lab');
    lab.ui.setMode('play');
    ev.length = 0;
  };
  W.onEvent = n => ev.push([n, W.time, e.hp]);
  const hold = (n, who, at = who.pos) => {
    for (let i = 0; i < n; i++) {
      W.press('knives', { at, who }, true);
      lab.step(1);
    }
  };
  // Holding the button at a standing thrall, 8 m away
  start();
  e.pos.set(3.5, 0, 1);
  h.pos.set(-4.5, 0, 1);
  hold(360, e);
  o.throws = ev.filter(x => x[0] === 'throw').map(x => x[1]);
  o.hits = ev.filter(x => x[0] === 'knife').map(x => x[2]);
  const inHim = () => K.list.filter(k => k.is === 'flesh' && k.of === e);
  o.many = inHim().length;
  const last = inHim()[4],
    tip = k => new V(0, 0.31, 0).applyMatrix4(K.matrix(k, new M())),
    his = () => e.rig.pos('spine_03', new V());
  const d0 = tip(last).distanceTo(his());
  e.push.set(6, 0, 2);
  lab.step(60);
  o.follows = Math.abs(tip(last).distanceTo(his()) - d0);
  // Somebody in the way, and a column
  start();
  h.pos.set(-4.5, 0, 1);
  e.pos.set(3.5, 0, 1);
  e2.pos.set(0, 0, 1.05);
  lab.step(1);
  hold(1, e);
  lab.step(60);
  o.way = [e.hp, e2.hp];
  start();
  h.pos.set(2.6, 0, -1.2);
  e.pos.set(2.6, 0, -5.2);
  lab.step(1);
  hold(1, e);
  lab.step(60);
  o.column = [e.hp, K.list.map(k => k.is).join(), K.list[0]?.p.z];
  // At nobody: level, then it falls to the ground and goes
  start();
  h.pos.set(12, 0, 0);
  h.yaw = Math.PI / 2;
  hold(1, null, new V(20, 0, 0.1));
  lab.step(100);
  o.end = K.list.map(k => [k.is, k.p.x - 12, k.p.y]);
  lab.step(400);
  o.left = K.list.length;
  // Her legs do not notice
  const names = ['pelvis', 'Head', 'hand_r', 'hand_l', 'foot_l', 'foot_r'],
    jerk = names.map(() => 0),
    L = new V();
  const leg = (throwing, dir) => {
    start();
    h.pos.set(-6.5 * dir, 0, 2);
    h.wish.set(5.4 * dir, 0, 0);
    lab.step(60);
    const x0 = h.pos.x,
      drift = [],
      was = { l: null, r: null };
    let a = null,
      va = null;
    for (let i = 0; i < 150; i++) {
      if (throwing) W.press('knives', { at: e.pos, who: e }, true);
      lab.step(1);
      for (const s of ['l', 'r']) {
        h.rig.pos('ball_' + s, L);
        if (L.y < 0.035) {
          if (was[s]) drift.push(Math.hypot(L.x - was[s].x, L.z - was[s].z) * 120);
          was[s] = L.clone();
        } else was[s] = null;
      }
      const b = names.map(n => h.rig.pos(n, new V()));
      if (a) {
        const d = b.map((p, i) => p.clone().sub(a[i]));
        if (va) d.forEach((x, i) => (jerk[i] = Math.max(jerk[i], x.distanceTo(va[i]))));
        va = d;
      }
      a = b;
    }
    drift.sort((a, b) => a - b);
    return [Math.abs(h.pos.x - x0) / 1.25, drift[drift.length >> 1]];
  };
  o.legs = [1, -1].map(d => [leg(false, d), leg(true, d)]);
  o.jerk = Object.fromEntries(names.map((n, i) => [n, jerk[i]]));
  // 200 throws from anywhere to anywhere: between her and where a knife ends up there is no wall
  start();
  let seed = 7;
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647,
    floor = lab.level.floor,
    paths = [],
    launch = K.launch;
  K.launch = function (w, aim) {
    const body = h.pos.clone(),
      hand = new V().setFromMatrixPosition(h.right.matrixWorld);
    launch.call(K, w, aim);
    paths.push({ k: K.list.at(-1), body: body.setY(hand.y), hand });
  };
  for (let i = 0; i < 200; i++) {
    const [a, b, c, d] = floor[Math.floor(r() * floor.length)],
      p = new V(a + r() * (b - a), 0, c + r() * (d - c)),
      to = r() * 6.283;
    lab.level.solve(p);
    h.pos.copy(p);
    h.yaw = to;
    h.vel.set(0, 0, 0);
    K.pool.reset();
    W.press('knives', { at: p.clone().add(new V(Math.sin(to) * 6, 0, Math.cos(to) * 6)), who: null });
    lab.step(23);
    e.hp = e2.hp = 300;
  }
  lab.step(80);
  K.launch = launch;
  o.through = 0;
  o.is = {};
  const free = (a, b) => {
    const d = b.clone().sub(a),
      l = d.length();
    return l < 0.12 || !P.physics.ray(a, d.divideScalar(l), l - 0.1);
  };
  for (const { k, body, hand } of paths) {
    o.is[k.is] = (o.is[k.is] ?? 0) + 1;
    const at = k.p.clone().addScaledVector(k.d, 0.18); // where the blade went in
    if (k.is === 'fall' || k.is === 'flesh') continue; // it had the whole way free, or a thrall in it
    const inWall = at.distanceTo(body) < hand.distanceTo(body) + 0.2;
    if (!(inWall ? free(body, at) : free(body, hand) && free(hand, at))) o.through++;
  }
  o.thrown = paths.length;
  // Cut apart with knives in him: every one stays with a piece
  const gap = k => {
    const p = tip(k),
      S = P.names.map((_, i) => P.moved(k.of, i, new M()).elements),
      b = k.of.body ?? P.whole;
    let m = 9;
    for (const v of b.rep) {
      let x = 0,
        y = 0,
        z = 0;
      for (let q = v * 4; q < v * 4 + 4; q++) {
        const g = b.weight[q],
          B = S[b.joint[q]],
          [X, Y, Z] = [b.pos[v * 3], b.pos[v * 3 + 1], b.pos[v * 3 + 2]];
        if (!g) continue;
        x += g * (B[0] * X + B[4] * Y + B[8] * Z + B[12]);
        y += g * (B[1] * X + B[5] * Y + B[9] * Z + B[13]);
        z += g * (B[2] * X + B[6] * Y + B[10] * Z + B[14]);
      }
      m = Math.min(m, Math.hypot(x - p.x, y - p.y, z - p.z));
    }
    return m;
  };
  o.gap = 0;
  o.moved = 0;
  for (let n = 0; n < 4; n++) {
    start();
    e.pos.set(1, 0, 1);
    h.pos.set(-3, 0, 1 + n * 0.3);
    hold(130, e);
    h.pos.set(1 + 1.4 * Math.sin(n * 1.6), 0, 1 + 1.4 * Math.cos(n * 1.6));
    e.hp = 10;
    while (e.alive) {
      W.attack(e.pos);
      lab.step(1);
    }
    lab.step(4);
    const all = K.list.filter(k => k.is === 'flesh');
    o.moved += all.filter(k => k.of !== e).length;
    for (let i = 0; i < 3; i++) {
      o.gap = Math.max(o.gap, ...all.map(gap));
      lab.step(50);
    }
    o.cutUp = (o.cutUp ?? 0) + all.length;
  }
  lab.step(420);
  o.after = K.list.filter(k => k.of === e).length;
  // Exactly the same twice, and nothing left
  document.querySelector('#skill [data-v=knives]').click();
  const snap = () => {
    lab.seek(1.7);
    return JSON.stringify([
      K.list.map(k => [k.is, ...k.p.toArray(), ...k.at.elements]),
      e.hp,
      K.pool.left,
      K.pool.fill,
      W.blood.list.map(p => p.x.x),
    ]);
  };
  o.same = snap() === snap();
  W.reset();
  W.sync();
  o.none = K.list.length + K.blades[0].count + K.trails.count;
  W.onEvent = () => {};
  return o;
};
export const judge = (o, ok) => {
  const t = o.throws;
  ok(
    'knives: five in under a second, the next 2 s after the first',
    t.length >= 6 && t[4] - t[0] < 1 && Math.abs(t[5] - t[0] - 2) < 0.03,
    t.map(x => x.toFixed(2)).join(', '),
  );
  ok('knives: each takes 30', o.hits.slice(0, 5).join() === '270,240,210,180,150', o.hits.join());
  ok(
    'knives: they stay in him when he moves',
    o.many >= 5 && o.follows < 0.02,
    `${o.many} in him, off by ${(o.follows * 1000).toFixed(1)} mm`,
  );
  ok('knives: whoever stands in the way is hit instead', o.way.join() === '300,270', o.way.join());
  ok('knives: a column stops them', o.column[0] === 300 && o.column[1] === 'stone' && o.column[2] > -3.6, o.column.join());
  ok(
    'knives: one that hits nothing drops and goes',
    o.end[0]?.[0] === 'fall' && o.end[0][1] > 13.5 && o.end[0][2] < 1 && !o.left,
    JSON.stringify(o.end),
  );
  ok(
    'knives: throwing changes neither her speed nor her feet',
    o.legs.every(([a, b]) => Math.abs(b[0] / a[0] - 1) < 0.05 && b[1] < a[1] * 1.05),
    o.legs.map(([a, b]) => `${a[0].toFixed(2)} and ${b[0].toFixed(2)} m/s, drift ${a[1].toFixed(2)} and ${b[1].toFixed(2)}`).join('; '),
  );
  ok(
    'knives: no joint jumps',
    Object.entries(o.jerk).every(([n, x]) => x < (/hand/.test(n) ? 0.2 : n === 'pelvis' ? 0.06 : 0.1)),
    Object.entries(o.jerk)
      .map(([n, x]) => `${n} ${(x * 100).toFixed(1)}`)
      .join(', ') + ' cm',
  );
  ok(
    'knives: none of 200 goes through a wall',
    o.thrown === 200 && !o.through && o.is.stone > 40,
    `${o.through} did. ${JSON.stringify(o.is)}`,
  );
  ok(
    'knives: when he is cut apart each stays with a piece',
    o.gap < 0.05 && o.cutUp === 20 && o.moved > 0,
    `${(o.gap * 100).toFixed(1)} cm away at most, ${o.moved} of ${o.cutUp} went with a loose piece`,
  );
  ok('knives: gone when he comes back', o.after === 0, String(o.after));
  ok('knives: replay is exact, and a reset leaves nothing', o.same && o.none === 0);
};
