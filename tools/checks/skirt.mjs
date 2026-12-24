// The maid's skirt: her legs stay under it whatever she does, it does not tear, stretch or fly over her head, and it is the same every time.
export const page = '&look=castle&q=low&hero=maid';
export const run = () => {
  const o = { scenes: {}, legs: 0 },
    W = lab.world,
    h = lab.hero,
    E = lab.enemies,
    S = h.cloak,
    V = h.pos.constructor,
    v = new V();
  // What is on her legs, from the hem to the hips: every place once, with the leg it belongs to
  const legs = [];
  h.group.traverse(m => {
    if (!m.isSkinnedMesh) return;
    m.geometry.computeBoundingBox();
    if (m.geometry.boundingBox.max.y > 1.15) return;
    const P = m.geometry.attributes.position,
      seen = new Set(),
      at = [];
    for (let i = 0; i < P.count; i++) {
      const k = [P.getX(i), P.getY(i), P.getZ(i)].map(x => Math.round(x * 500)).join();
      if (P.getY(i) < 0.3 || P.getY(i) > 1.03 || seen.has(k)) continue;
      seen.add(k);
      at.push(i);
    }
    legs.push({ m, P, at });
  });
  o.legs = legs.reduce((n, l) => n + l.at.length, 0);
  const G = 0.06,
    key = (x, y, z) => x * 73856093 + y * 19349663 + z * 83492791,
    cell = x => Math.floor(x / G),
    dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2],
    cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]],
    less = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  /** Places on her legs that are outside of the skirt and can be seen from where the game looks. Those the skirt still covers, because
   *  legs are drawn a little further away (BEHIND in characters.ts), do not count, but how far out they are does: [seen, m, where] */
  const through = () => {
    h.group.updateMatrixWorld(true);
    S.sync();
    const g = S.mesh.children[0].geometry,
      P = g.attributes.position.array,
      I = g.index.array,
      grid = new Map(),
      T = [];
    for (let t = 0; t < I.length; t += 3) {
      const q = [0, 1, 2].map(k => [P[I[t + k] * 3], P[I[t + k] * 3 + 1], P[I[t + k] * 3 + 2]]),
        lo = [0, 1, 2].map(c => cell(Math.min(q[0][c], q[1][c], q[2][c]))),
        hi = [0, 1, 2].map(c => cell(Math.max(q[0][c], q[1][c], q[2][c])));
      T.push([q[0], less(q[1], q[0]), less(q[2], q[0])]);
      for (let x = lo[0]; x <= hi[0]; x++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let z = lo[2]; z <= hi[2]; z++) {
            const k = key(x, y, z);
            grid.has(k) ? grid.get(k).push(t / 3) : grid.set(k, [t / 3]);
          }
    }
    /** Where the line from A along d meets a triangle, in lengths of d */
    const hit = (A, d, [a, e1, e2]) => {
      const n = cross(d, e2),
        det = dot(e1, n);
      if (Math.abs(det) < 1e-14) return null;
      const s = less(A, a),
        u = dot(s, n) / det;
      if (u < 0 || u > 1) return null;
      const q = cross(s, e1),
        w = dot(d, q) / det;
      return w < 0 || u + w > 1 ? null : dot(e2, q) / det;
    };
    const joints = Object.fromEntries(
        ['thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'].map(n => [n, h.rig.pos(n, new V()).toArray()]),
      ),
      eye = h.pos.clone().add(lab.cams.game.off).toArray();
    let n = 0,
      deep = 0,
      where = '';
    for (const { m, P: rest, at } of legs)
      for (const i of at) {
        const A = m.localToWorld(m.applyBoneTransform(i, v.fromBufferAttribute(rest, i))).toArray();
        if (A[1] < 0.05) continue; // she lies on it
        // to the middle of the leg, next to it
        const side = rest.getX(i) > 0 ? '_l' : '_r';
        let core = null,
          least = 9;
        for (const [a, b] of [
          ['thigh', 'calf'],
          ['calf', 'foot'],
        ]) {
          const p = joints[a + side],
            d = less(joints[b + side], p),
            k = Math.max(0, Math.min(1, dot(less(A, p), d) / dot(d, d))),
            c = less(
              less(
                [0, 0, 0],
                d.map(x => -k * x),
              ),
              p.map(x => -x),
            ),
            l = Math.hypot(...less(A, c));
          if (l < least) {
            least = l;
            core = c;
          }
        }
        const d = less(core, A),
          near = new Set();
        for (let k = 0; k <= 1; k += 0.1)
          for (const t of grid.get(key(cell(A[0] + d[0] * k), cell(A[1] + d[1] * k), cell(A[2] + d[2] * k))) ?? []) near.add(t);
        let out = false;
        for (const t of near) {
          const k = hit(A, d, T[t]);
          if (k !== null && k > 0.001 && k < 1) out = true;
        }
        if (!out) continue;
        const e = less(A, eye),
          l = Math.hypot(...e),
          u = e.map(x => x / l);
        let behind = 9;
        for (const t of T) {
          const k = hit(A, u, t);
          if (k === null || k < -l) continue;
          if (k < 0) behind = 0; // cloth in front of it
          behind = Math.min(behind, k);
        }
        const y = Math.max(0, Math.min(1, (rest.getY(i) - 0.24) / 0.18)),
          hides = 0.09 * y * y * (3 - 2 * y);
        if (behind < 9) deep = Math.max(deep, behind);
        if (behind > hides) {
          n++;
          where ||= `${rest.getX(i).toFixed(2)} ${rest.getY(i).toFixed(2)} ${rest.getZ(i).toFixed(2)}, ${behind.toFixed(3)} m`;
        }
      }
    return [n, deep, where];
  };
  const C = 36,
    R = S.x.length / 3 / C,
    dist = (a, b) => Math.hypot(S.x[a * 3] - S.x[b * 3], S.x[a * 3 + 1] - S.x[b * 3 + 1], S.x[a * 3 + 2] - S.x[b * 3 + 2]);
  /** Runs k steps of one scene, looks at the skirt in each of them and at the legs in every sixth. */
  const watch = (name, k, each = () => {}) => {
    const r = (o.scenes[name] ??= { worst: 0, deep: 0, at: '', frames: 0, bad: 0, long: 0, high: 0, jump: 0, nan: false });
    let was = null,
      hips = null;
    for (let i = 0; i < k; i++) {
      each(i);
      const p = h.pos.clone();
      lab.step(1);
      const far = h.pos.distanceTo(p) > 0.15; // Shadow Step and the like: somewhere else at once
      for (let c = 0; c < C; c++) {
        let l = 0;
        for (let j = 1; j < R; j++) l += dist(j * C + c, j * C + c - C);
        r.long = Math.max(r.long, l);
      }
      const hip = h.rig.pos('pelvis', v).y;
      if (h.rig.pos('Head', new V()).y > 1.1)
        for (let q = C * (R - 3); q < S.x.length / 3; q++) r.high = Math.max(r.high, S.x[q * 3 + 1] - hip);
      const now = h.rig.pos('pelvis', new V()),
        d = hips && now.clone().sub(hips); // what it moves beyond what she does herself
      if (was && !far)
        for (let q = 0; q < was.length; q += 3)
          r.jump = Math.max(r.jump, Math.hypot(S.x[q] - was[q] - d.x, S.x[q + 1] - was[q + 1] - d.y, S.x[q + 2] - was[q + 2] - d.z));
      hips = now;
      was = S.x.slice();
      if (S.x.some(x => !Number.isFinite(x))) r.nan = true;
      if (i % 6 === 0) {
        const [n, deep, where] = through();
        r.frames++;
        r.deep = Math.max(r.deep, deep);
        if (n) r.bad++;
        if (n) (r.when ??= []).push(`${i}:${n}`);
        if (n > r.worst) {
          r.worst = n;
          r.at = `${where} at step ${i} (${h.act?.name ?? h.swing?.name ?? '-'})`;
        }
      }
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
  // Every blow of the basic attack, one after another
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
  // The same again
  const again = () => {
    lab.ui.setMode('lab');
    lab.seek(1.3);
    return S.x.join();
  };
  o.same = again() === again();
  return o;
};
/** What it costs, ms: a step, and making the picture of it. */
export const alone = () => {
  const S = lab.hero.cloak,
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
export const judge = (o, ok, fast, t, say) => {
  const all = Object.entries(o.scenes),
    list = f => all.map(([n, r]) => `${n} ${f(r)}`).join(', ');
  ok('the legs are there to be looked at', o.legs > 1000, `${o.legs} places`);
  // A knee thrown far back may show for a moment: a spot of at most 1.5 % of the leg, in at most one look out of ten
  for (const [n, r] of all)
    ok(
      `next to nothing of her legs comes through the skirt: ${n}`,
      r.worst <= o.legs * 0.015 && r.bad <= r.frames * 0.1,
      r.worst
        ? `${r.bad} of ${r.frames} looks, worst ${r.worst} places, ${r.at}, all: ${r.when.join(' ')}`
        : `${r.frames} looks, at most ${(r.deep * 100).toFixed(0)} cm out and covered`,
    );
  ok(
    'the skirt stays in one piece',
    all.every(([, r]) => !r.nan && r.long < 1.25),
    list(r => r.long.toFixed(2)) + ' m',
  );
  ok(
    'it does not fly up',
    all.every(([, r]) => r.high < 0.3),
    list(r => r.high.toFixed(2)) + ' m over the hips',
  );
  ok(
    'nothing of it jumps',
    all.every(([, r]) => r.jump < 0.3),
    list(r => r.jump.toFixed(3)) + ' m in one step',
  );
  ok('it hangs the same every time', o.same);
  fast('the skirt costs under 1 ms per frame', t[0] * 2 + t[1] < 1, `${t[0].toFixed(2)} ms a step, ${t[1].toFixed(2)} ms a picture`);
};
