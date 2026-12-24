// Tace's long hair: it stays out of her head and her body whatever she does, hangs behind her, does not tear or stretch, and is the same every time.
// And her eyes: they flare when she strikes, and only then.
export const page = '&look=castle&q=low&hero=tace';
export const run = () => {
  const o = { scenes: {}, places: 0, pins: 0 },
    W = lab.world,
    h = lab.hero,
    E = lab.enemies,
    S = h.cloak.parts[0],
    V = h.pos.constructor,
    v = new V(),
    n = new V(),
    C = 11,
    R = 13,
    LR = 9,
    N = S.x.length / 3,
    X = i => [S.x[i * 3], S.x[i * 3 + 1], S.x[i * 3 + 2]],
    less = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]],
    dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2],
    dist = (a, b) => Math.hypot(...less(X(a), X(b))),
    // the strands across her back, then the two locks, each from its root down
    strands = [
      ...Array.from({ length: C }, (_, c) => Array.from({ length: R }, (_, j) => j * C + c)),
      ...[0, 1].map(s => Array.from({ length: LR }, (_, j) => C * R + s * LR + j)),
    ],
    pinned = strands.flatMap((s, k) => s.slice(0, k < C ? 2 : 1)),
    free = Array.from({ length: N }, (_, i) => i).filter(i => !pinned.includes(i));
  // What she is made of from the ribs up, without the hair that lies on her head: places on it, and which way is out there. No linings: those look inwards
  const skin = [];
  h.group.updateMatrixWorld(true);
  h.group.traverse(m => {
    if (!m.isSkinnedMesh || !/Outfit|Skin/.test(m.userData.part)) return;
    const P = m.geometry.attributes.position,
      Q = m.geometry.attributes.normal,
      seen = new Set();
    for (let i = 0; i < P.count; i++) {
      const [x, y, z] = [P.getX(i), P.getY(i), P.getZ(i)],
        k = [x, y, z].map(a => Math.round(a * 90)).join();
      // ears are thin and hair falls over them
      if (y < 1.08 || Math.abs(x) > 0.24 || (y > 1.58 && Math.abs(x) > 0.066) || seen.has(k)) continue;
      if (Q.getX(i) * x + Q.getZ(i) * (z + 0.05) < 0) continue;
      seen.add(k);
      const s = [0, 1, 2, 3]
        .map(c => [m.geometry.attributes.skinIndex.getComponent(i, c), m.geometry.attributes.skinWeight.getComponent(i, c)])
        .sort((a, b) => b[1] - a[1])[0][0];
      skin.push({
        m,
        i,
        P,
        at: [x, y, z],
        n: [Q.getX(i), Q.getY(i), Q.getZ(i)],
        bone: m.skeleton.bones[s],
        inv: m.skeleton.boneInverses[s],
      });
    }
  });
  // A hem has an edge that looks aside: the way out is what the places around it agree on
  const out = skin.map(s => {
    const n = [0, 0, 0];
    for (const q of skin) {
      const d = Math.hypot(...less(s.at, q.at));
      if (d < 0.045) q.n.forEach((a, c) => (n[c] += a * (1 - d / 0.045)));
    }
    return new V(...n).normalize();
  });
  skin.forEach((s, i) => (s.n = out[i]));
  o.places = skin.length;
  /** Points of the hair as it is drawn that are inside of her: [how many, how deep, m, where]. Inside is behind the place on her that is next to it and behind most of those around */
  const inside = () => {
    h.group.updateMatrixWorld(true);
    const at = skin.map(s => {
      const p = s.m.localToWorld(s.m.applyBoneTransform(s.i, v.fromBufferAttribute(s.P, s.i))).toArray();
      n.copy(s.n).transformDirection(s.inv).transformDirection(s.bone.matrixWorld);
      return [p, n.toArray(), s];
    });
    S.sync();
    let many = 0,
      deep = 0,
      where = '';
    for (const i of free) {
      const p = [S.soft[i * 3], S.soft[i * 3 + 1], S.soft[i * 3 + 2]],
        near = [];
      if (p[1] < 0.06) continue; // she lies on it
      for (const q of at) {
        const d = less(p, q[0]),
          l = dot(d, d);
        if (l < 0.0064) near.push([l, dot(d, q[1]), q[2]]);
      }
      near.sort((a, b) => a[0] - b[0]);
      const few = near.slice(0, 5),
        behind = few.filter(q => q[1] < -0.004);
      if (few.length < 4 || behind.length < 4) continue;
      const d = Math.min(...behind.map(q => -q[1]));
      many++;
      if (d > deep) {
        deep = d;
        const r = near[0][2];
        where = `point ${i} at ${r.P.getX(r.i).toFixed(2)} ${r.P.getY(r.i).toFixed(2)} ${r.P.getZ(r.i).toFixed(2)}`;
      }
    }
    return [many, deep, where];
  };
  const full = strands.map(s => s.slice(1).reduce((l, p, j) => l + S.rest[p].distanceTo(S.rest[s[j]]), 0));
  const watch = (name, k, each = () => {}) => {
    const r = (o.scenes[name] ??= {
      looks: 0,
      in: 0,
      worst: 0,
      deep: 0,
      at: '',
      long: 0,
      high: -9,
      low: 9,
      jump: 0,
      front: 0,
      wrong: 0,
      off: 0,
      nan: false,
    });
    let was = null,
      head = null;
    for (let i = 0; i < k; i++) {
      each(i);
      const p = h.pos.clone();
      lab.step(1);
      const far = h.pos.distanceTo(p) > 0.15, // Shadow Step and the like: somewhere else at once
        now = h.rig.pos('Head', new V());
      strands.forEach((s, q) => {
        let l = 0;
        for (let j = 1; j < s.length; j++) l += dist(s[j], s[j - 1]);
        r.long = Math.max(r.long, l / full[q]);
      });
      for (let q = 0; q < N; q++) {
        r.high = Math.max(r.high, S.x[q * 3 + 1] - now.y);
        r.low = Math.min(r.low, S.x[q * 3 + 1]);
      }
      if (was && !far) {
        const d = less(now.toArray(), head);
        for (let q = 0; q < was.length; q += 3) {
          const l = Math.hypot(S.x[q] - was[q] - d[0], S.x[q + 1] - was[q + 1] - d[1], S.x[q + 2] - was[q + 2] - d[2]);
          r.jump = Math.max(r.jump, l);
        }
      }
      was = S.x.slice();
      head = now.toArray();
      if (S.x.some(x => !Number.isFinite(x))) r.nan = true;
      // its pins sit on her head where they belong
      const m = h.rig.map.Head.matrixWorld,
        inv = S.bind;
      for (const q of pinned) {
        const a = v.copy(S.rest[q]).applyMatrix4(inv).applyMatrix4(m).toArray();
        if (a[1] > 0.02) r.off = Math.max(r.off, Math.hypot(...less(a, X(q))));
      }
      if (i % 4) continue;
      r.looks++;
      // in front of her throat: further ahead than her neck, below her chin
      const e = m.elements,
        up = S.head.elements,
        mid = [0, 1, 2].map(c => up[4 + c] * 1.5 + up[8 + c] * -0.05 + up[12 + c]),
        ahead = [up[8], up[9], up[10]],
        left = [up[0], up[1], up[2]];
      let front = 0,
        wrong = 0;
      for (const q of free) {
        const d = less(X(q), mid);
        if (q < C * R) front += dot(d, ahead) > 0.09 && Math.abs(dot(d, left)) < 0.1 ? 1 : 0;
        else wrong += dot(d, left) * (q < C * R + LR ? 1 : -1) < 0.01 ? 1 : 0;
      }
      if (front > r.front) ((r.front = front), (r.when = `step ${i} (${h.act?.name ?? h.swing?.name ?? '-'})`));
      r.wrong = Math.max(r.wrong, wrong);
      const [many, deep, where] = inside();
      if (many) r.in++;
      r.worst = Math.max(r.worst, many);
      if (deep > r.deep) ((r.deep = deep), (r.at = `${where}, step ${i} (${h.act?.name ?? h.swing?.name ?? '-'})`));
    }
  };
  const start = (x = 0, z = 0) => {
    lab.ui.setMode('lab');
    lab.ui.setMode('play');
    W.fight.on = false;
    E.forEach((e, i) => e.pos.set(60, 0, i * 3));
    h.pos.set(x, 0, z);
    lab.step(30);
  };
  start();
  watch('standing', 60);
  start(-6, 1);
  watch('running', 420, i => {
    const a = i < 150 ? 0 : i < 210 ? Math.PI : i < 330 ? (i - 210) / 25 : null;
    a === null ? h.wish.set(0, 0, 0) : h.wish.set(Math.cos(a) * 5.4, 0, Math.sin(a) * 5.4);
  });
  start();
  E[0].pos.set(0, 0, 1.6);
  watch('blows', 480, i => i % 12 === 0 && W.attack(E[0].pos));
  for (const id of ['knives', 'shadow', 'cuts']) {
    start(-1, 0);
    E.slice(0, 4).forEach((e, i) => e.pos.set(Math.sin(i * 1.6) * 1.7 - 1, 0, Math.cos(i * 1.6) * 1.7));
    watch(
      id,
      id === 'cuts' ? 420 : 260,
      i => i % 130 === 0 && W.press(id, { at: E[((i / 130) % 4) | 0].pos, who: E[((i / 130) % 4) | 0] }),
    );
  }
  lab.ui.setMode('lab');
  W.reset();
  watch('impale', 420);
  start();
  watch('fall', 520, i => i === 5 && W.fall.start(h));
  const again = () => {
    lab.ui.setMode('lab');
    lab.seek(1.3);
    return S.x.join();
  };
  o.same = again() === again();
  start();
  o.eyes = [h.glare.value, 0, 0];
  E[0].pos.set(0, 0, 1.6);
  W.attack(E[0].pos);
  for (let i = 0; i < 60; i++) (lab.step(1), (o.eyes[1] = Math.max(o.eyes[1], h.glare.value)));
  lab.step(360);
  o.eyes[2] = h.glare.value;
  return o;
};
/** What it costs, ms: a step, and making the picture of it. */
export const alone = () => {
  const S = lab.hero.cloak.parts[0],
    each = f => {
      const t = [];
      for (let k = 0; k < 7; k++) {
        const a = performance.now();
        for (let i = 0; i < 60; i++) f();
        t.push((performance.now() - a) / 60);
      }
      return t.sort((a, b) => a - b)[3];
    };
  return [each(() => S.step(1 / 120, lab.hero.yaw)), each(() => S.sync())];
};
export const judge = (o, ok, fast, t) => {
  const all = Object.entries(o.scenes),
    list = f => all.map(([n, r]) => `${n} ${f(r)}`).join(', ');
  ok('she is there to be looked at', o.places > 1500, `${o.places} places`);
  // One point in a strand may touch for a moment: that is less than what is drawn above it
  for (const [n, r] of all)
    ok(
      `no hair goes through her: ${n}`,
      r.worst <= 2 && r.deep < 0.02,
      r.worst ? `${r.in} of ${r.looks} looks, worst ${r.worst} points, ${(r.deep * 100).toFixed(1)} cm deep, ${r.at}` : `${r.looks} looks`,
    );
  ok(
    'it hangs behind her and never winds around her throat',
    all.every(([, r]) => r.front <= 6),
    list(r => r.front + (r.when ? ` (${r.when})` : '')) + ' points in front',
  );
  ok(
    'the locks stay on their own side of her face',
    all.every(([, r]) => r.wrong === 0),
    list(r => r.wrong),
  );
  ok(
    'it sits on her head and stays as long as it is',
    all.every(([, r]) => !r.nan && r.off < 0.012 && r.long < 1.35),
    list(r => r.long.toFixed(2)) + ' of its length',
  );
  ok(
    'it does not stand on end and does not go through the floor',
    all.every(([, r]) => r.high < 0.36 && r.low > 0.01),
    list(r => r.high.toFixed(2)) + ' m over her neck',
  );
  ok(
    'nothing of it jumps',
    all.every(([, r]) => r.jump < 0.25),
    list(r => r.jump.toFixed(3)) + ' m in one step',
  );
  ok('it falls the same every time', o.same);
  ok(
    'her eyes flare when she strikes and go out again',
    o.eyes[0] < 0.02 && o.eyes[1] > 0.9 && o.eyes[2] < 0.02,
    o.eyes.map(e => e.toFixed(2)).join(', '),
  );
  fast('the hair costs under 1 ms per frame', t[0] * 2 + t[1] < 1, `${t[0].toFixed(2)} ms a step, ${t[1].toFixed(2)} ms a picture`);
};
