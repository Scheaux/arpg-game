// Bodies that go limp: how they fall, how they lie, what their joints allow.
export const page = '&look=castle&q=low';
export const run = () => {
  const o = {},
    W = lab.world,
    P = lab.pieces,
    h = lab.hero,
    E = lab.enemies,
    e = E[0],
    V = h.pos.constructor,
    M = h.group.matrix.constructor,
    Q = h.group.quaternion.constructor,
    DT = 1 / 120,
    // bone, the one it hangs on
    J = [
      ['spine_02', 'pelvis'],
      ['neck_01', 'spine_02'],
      ...['l', 'r'].flatMap(s => [
        ['upperarm_' + s, 'spine_02'],
        ['lowerarm_' + s, 'upperarm_' + s],
        ['thigh_' + s, 'pelvis'],
        ['calf_' + s, 'thigh_' + s],
        ['foot_' + s, 'calf_' + s],
      ]),
    ].map(p => p.map(n => P.names.indexOf(n))),
    ix = n => P.names.indexOf(n),
    all = [
      'pelvis',
      'spine_02',
      'neck_01',
      ...['l', 'r'].flatMap(s => ['upperarm_', 'lowerarm_', 'thigh_', 'calf_', 'foot_'].map(n => n + s)),
    ].map(ix),
    at = (l, i) => new V().setFromMatrixPosition(P.bone(l, i, new M())),
    turn = (l, n) => {
      const q = new Q();
      P.moved(l, ix(n), new M()).decompose(new V(), q, new V());
      return q;
    },
    // how far an elbow or knee is bent, degrees: below 0 is the wrong way
    bend = (l, up, low, way, axis) => {
      const d = way.clone().applyQuaternion(turn(l, up).invert().multiply(turn(l, low)));
      return Math.atan2(d.dot(axis.clone().cross(way)), d.dot(way)) * 57.3;
    },
    hinges = [
      ['upperarm_l', 'lowerarm_l', new V(1, 0, 0), new V(0, -1, 0)],
      ['upperarm_r', 'lowerarm_r', new V(-1, 0, 0), new V(0, 1, 0)],
      ['thigh_l', 'calf_l', new V(0, -1, 0), new V(1, 0, 0)],
      ['thigh_r', 'calf_r', new V(0, -1, 0), new V(1, 0, 0)],
    ],
    low = l => {
      const b = l.body,
        B = l.bones,
        used = new Set(b.tri);
      let m = 9;
      for (const i of b.rep) {
        if (!used.has(i)) continue;
        let y = 0;
        for (let k = i * 4; k < i * 4 + 4; k++) {
          const j = b.joint[k] * 16;
          y += b.weight[k] * (B[j + 1] * b.pos[i * 3] + B[j + 5] * b.pos[i * 3 + 1] + B[j + 9] * b.pos[i * 3 + 2] + B[j + 13]);
        }
        m = Math.min(m, y);
      }
      return m;
    },
    start = () => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      h.pos.set(-9, 0, 6);
    };
  let seed = 41;
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647,
    kill = (e, knock = r() * 2.6, a = r() * 6.283) =>
      e.hit({ dir: new V(Math.sin(a), 0, Math.cos(a)), damage: 999, knock, bend: 1, clip: r() > 0.5 ? 'Hit_Head' : 'Hit_Chest' });
  // All eight in different ways: hit, hit harder, cut at the waist, the neck, a leg, down the middle
  const lie = () => {
    start();
    seed = 19;
    const t = [];
    E.forEach((e, i) => {
      e.hit({ dir: new V(1, 0, 0), damage: 10, knock: i % 3, bend: 1.5, clip: 'Hit_Chest' });
      for (let k = 0; k < 4 + i * 3; k++) e.step(DT, DT);
      kill(e, 0.4 + i * 0.3);
      const c = [
        0,
        0,
        ['spine_02', 0.2, 1, 0.1],
        ['neck_01', 0.1, 1, 0],
        ['thigh_l', 0.4, 1, 0],
        ['spine_01', 1, 0.1, 0.1],
        0,
        ['spine_03', 0.7, 0.7, 0],
      ][i];
      if (c) {
        const p = e.rig.pos(c[0], new V());
        t.push(P.cut(e, lab.within(lab.plane(p, new V(...c.slice(1))), p, new V(0, 0, 1), 0.3, i === 4 ? 0.12 : 0.9), new V(1, 0, 0.3)));
      }
    });
    const L = P.parts();
    o.cuts = t;
    o.asleep = 0;
    for (let i = 1; i <= 720; i++) {
      P.step(DT);
      if (!o.asleep && L.every(l => l.rest)) o.asleep = i / 120;
    }
    return L;
  };
  P.keep = true; // nobody disappears
  const L = lie();
  o.awake = L.filter(l => !l.rest).length;
  o.deep = Math.min(...L.map(low));
  o.high = L.filter(l => l.links.length).map(l =>
    Math.max(...l.stiff.filter(s => [0, 1, 12].includes(s.limb)).map(s => s.mid.clone().applyQuaternion(s.q).add(s.p).y), 0),
  );
  o.count = L.length;
  const end = JSON.stringify(L.map(l => [...l.bones]));
  o.same = end === JSON.stringify(lie().map(l => [...l.bones]));
  P.keep = false;
  // 60 deaths, every joint watched
  o.wrong = 99;
  o.apart = 0;
  o.fast = 0;
  o.up = [];
  o.jump = 0;
  for (let n = 0; n < 60; n++) {
    start();
    e.idleT = r() * 8;
    for (let i = 0; i < 12; i++) e.step(DT, DT);
    if (n % 2) e.hit({ dir: new V(r() - 0.5, 0, r() - 0.5).normalize(), damage: 10, knock: 1.5, bend: 1.7, clip: 'Hit_Chest' });
    for (let i = 0; i < 7; i++) e.step(DT, DT);
    const a = all.map(i => at(e, i));
    e.step(DT, DT);
    const b = all.map(i => at(e, i)),
      knock = n % 4 < 2 ? 0 : r() * 2.6;
    kill(e, knock);
    const l = e.corpse,
      hub = J.map(([c, p]) => at(l, c).applyMatrix4(P.bone(l, p, new M()).invert()));
    let was;
    for (let i = 0; i < 360; i++) {
      e.step(DT, DT);
      P.step(DT);
      const c = all.map(i => at(l, i));
      if (!i) c.forEach((p, k) => (o.jump = Math.max(o.jump, p.distanceTo(b[k]) - 2 * b[k].distanceTo(a[k]) - (knock * 1.5) / 120)));
      if (i % 3 === 0) {
        J.forEach(([c, p], k) => (o.apart = Math.max(o.apart, at(l, c).distanceTo(hub[k].clone().applyMatrix4(P.bone(l, p, new M()))))));
        if (i > 40) for (const x of hinges) o.wrong = Math.min(o.wrong, bend(l, ...x));
      }
      if (was && i > 3) c.forEach((p, k) => (o.fast = Math.max(o.fast, p.distanceTo(was[k]) * 120)));
      was = c;
    }
    o.up.push(Math.max(...['pelvis', 'spine_03', 'Head'].map(n => at(l, ix(n)).y)));
  }
  // An arm that comes off bends at the elbow, and can be cut again
  start();
  lab.step(20);
  const p = e.rig.pos('upperarm_l', new V()).lerp(e.rig.pos('lowerarm_l', new V()), 0.25),
    n = e.rig.pos('lowerarm_l', new V()).sub(e.rig.pos('upperarm_l', new V()));
  P.cut(e, lab.within(lab.plane(p, n), p, new V(1, 0, 0), 0.14, 0.14), new V(1.2, 0.8, 0.4));
  const arm = e.loose[0],
    B0 = bend(arm, ...hinges[0]);
  o.elbow = 0;
  for (let i = 0; i < 90; i++) {
    P.step(DT);
    o.elbow = Math.max(o.elbow, Math.abs(bend(arm, ...hinges[0]) - B0));
  }
  o.bits = arm.stiff.length;
  const mid = at(arm, ix('lowerarm_l')).lerp(at(arm, ix('hand_l')), 0.5);
  o.again = P.cutLoose(arm, lab.plane(mid, at(arm, ix('hand_l')).sub(at(arm, ix('lowerarm_l')))), new V(0.5, 0.6, 0));
  const two = e.loose.map(l => l.at.clone());
  for (let i = 0; i < 40; i++) P.step(DT);
  o.on = e.loose.length === 2 && e.loose.every((l, i) => l.at.distanceTo(two[i]) > 0.05);
  // Dead at a blow, for real: he is back after 4.2 s, his body stays, knives stay in it
  start();
  h.pos.copy(e.pos).add(new V(-3, 0, 0));
  e.hp = 150;
  while (e.alive && W.time < 9) {
    W.press('knives', { at: e.pos, who: e });
    lab.step(1);
  }
  const body = e.corpse,
    K = W.skills.find(s => s.id === 'knives');
  lab.step(200);
  o.knives = K.list.filter(k => k.of === body).length;
  o.gap = Math.max(
    ...K.list.filter(k => k.of === body).map(k => at(body, k.bone).distanceTo(new V().setFromMatrixPosition(K.matrix(k, new M())))),
  );
  lab.step(320);
  o.back = e.alive && !e.down && !e.corpse && e.pos.distanceTo(e.home) < 0.01 && P.litter.includes(body);
  // Cut mode: what has fallen can be hung up again, exactly as it was cut
  lab.ui.setMode('cut');
  document.querySelector('#drop [data-v=fall]').click();
  const w = e.rig.pos('spine_02', new V());
  P.cut(e, lab.plane(w, new V(0.1, 1, 0)));
  const home = e.loose[0].bones.slice(),
    top = e.loose[0].at.y || w.y;
  for (let i = 0; i < 60; i++) lab.cutter.frame(1 / 60);
  o.fell = top - e.loose[0].at.y;
  document.querySelector('#drop [data-v=hang]').click();
  for (let i = 0; i < 240; i++) lab.cutter.frame(1 / 60);
  o.hung = Math.max(...e.loose[0].bones.map((x, i) => Math.abs(x - home[i])));
  document.querySelector('#drop [data-v=fall]').click();
  lab.ui.setMode('lab');
  window.six = () => {
    start();
    for (const e of E.slice(0, 6)) kill(e, 1.5);
    P.keep = true;
    const t = [];
    for (let i = 0; i < 90; i++) {
      const x = performance.now();
      P.step(DT);
      P.step(DT);
      t.push(performance.now() - x);
    }
    P.keep = false;
    start();
    return t.sort((a, b) => a - b)[45];
  };
  return o;
};
/** Once every other page is done: these numbers are times. */
export const alone = () => six();
export const judge = (o, ok, fast, t) => {
  ok(
    'collapse: all eight end up lying down',
    o.cuts.every(Boolean) && Math.max(...o.high) < 0.45,
    `${o.count} pieces, chest, hips or head ${Math.max(...o.high).toFixed(2)} m up at most`,
  );
  ok('collapse: asleep after 6 s', !o.awake && o.asleep > 0, `${o.awake} awake, all asleep after ${o.asleep.toFixed(1)} s`);
  ok('collapse: not in the floor', o.deep > -0.06, `${(o.deep * 100).toFixed(1)} cm at worst`);
  ok('collapse: replaying gives the same', o.same);
  ok('collapse: elbows and knees only bend the right way', o.wrong > -5, `${o.wrong.toFixed(1)}° at worst in 60 deaths`);
  ok('collapse: joints hold', o.apart < 0.02, `${(o.apart * 100).toFixed(1)} cm apart at most`);
  ok('collapse: no limb whips about', o.fast < 9, `${o.fast.toFixed(1)} m/s at most`);
  ok('collapse: nobody stays up', Math.max(...o.up) < 0.6, `${Math.max(...o.up).toFixed(2)} m at most 3 s after death`);
  ok(
    'collapse: going limp does not show',
    o.jump < 0.002,
    `${(o.jump * 1000).toFixed(1)} mm more in the first step than twice the step before and the push of the blow`,
  );
  ok(
    'collapse: an arm bends at the elbow, and goes on when it is cut again',
    o.bits === 2 && o.elbow > 15 && o.again === 1 && o.on,
    `by ${o.elbow.toFixed(0)}°`,
  );
  ok('collapse: he comes back whole, his body stays, with the knives in it', o.back && o.knives === 5 && o.gap < 0.4, `${o.knives} knives`);
  ok('collapse: in Cut mode the pieces can be hung up again as they were', o.fell > 0.2 && o.hung < 1e-3);
  fast('collapse: six bodies cost under 1 ms per frame', t < 1, `${t.toFixed(2)} ms`);
};
