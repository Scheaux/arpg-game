// Tace's feather mantle: no feather goes through her, her hair lies on it and not in it, it stays in one piece, and she can go without it.
export const page = '&look=castle&q=low&hero=tace';
export const run = () => {
  const o = { scenes: {}, places: 0 },
    W = lab.world,
    h = lab.hero,
    E = lab.enemies,
    [H, , S] = h.cloak.parts,
    V = h.pos.constructor,
    v = new V(),
    n = new V(),
    { cols: C, rows: R } = S.net,
    N = S.size,
    sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // What is under the mantle: places on her clothes from her shoulder blades to her thighs, and which way is out there. And the feathers that stand around her neck
  const body = [],
    seen = new Set();
  let collar;
  h.group.updateMatrixWorld(true);
  h.group.traverse(m => {
    if (!m.isSkinnedMesh) return;
    const { position: P, normal: Q, skinIndex: J, skinWeight: K } = m.geometry.attributes,
      part = m.userData.part;
    if (part === 'Feather') {
      const I = m.geometry.index.array,
        tris = [];
      for (let t = 0; t < I.length; t += 3)
        if (Math.min(...[0, 1, 2].map(k => P.getY(I[t + k]))) > 1.49) tris.push([I[t], I[t + 1], I[t + 2]]);
      collar = { m, P, tris };
    }
    if (part !== 'Outfit') return;
    for (let i = 0; i < P.count; i++) {
      const at = [P.getX(i), P.getY(i), P.getZ(i)];
      if (at[1] < 0.72 || at[1] > 1.4 || Math.abs(at[0]) > (at[1] > 1.2 ? 0.16 : 0.3)) continue;
      const side = at[1] < 0.9 ? Math.sign(at[0]) * 0.09 : 0;
      if (Q.getX(i) * (at[0] - side) + Q.getZ(i) * (at[2] + 0.04) < 0) continue; // no linings
      const k = at.map(a => Math.round(a * 50)).join();
      if (seen.has(k)) continue;
      seen.add(k);
      const b = [0, 1, 2, 3].map(c => [J.getComponent(i, c), K.getComponent(i, c)]).sort((a, c) => c[1] - a[1])[0][0];
      body.push({ m, i, P, n: new V(Q.getX(i), Q.getY(i), Q.getZ(i)), bone: m.skeleton.bones[b], inv: m.skeleton.boneInverses[b] });
    }
  });
  o.places = body.length;
  o.standing = collar.tris.length;
  const D = S.mesh.children[0].geometry.attributes.position.array;
  o.drawn = D.length / 9;
  const F = S.mesh.children[0].geometry.index.array;
  /** Points along the middle of the feathers that are inside of her: [how many, how deep] */
  const inside = () => {
    const at = body.map(s => {
      s.m.localToWorld(s.m.applyBoneTransform(s.i, v.fromBufferAttribute(s.P, s.i)));
      n.copy(s.n).transformDirection(s.inv).transformDirection(s.bone.matrixWorld);
      return [v.x, v.y, v.z, n.x, n.y, n.z];
    });
    let many = 0,
      deep = 0;
    for (let i = 3; i < D.length; i += 9) {
      if (D[i + 1] < 0.06) continue; // she lies on it
      const near = [];
      for (const a of at) {
        const x = D[i] - a[0],
          y = D[i + 1] - a[1],
          z = D[i + 2] - a[2],
          l = x * x + y * y + z * z;
        if (l < 0.0049) near.push([l, x * a[3] + y * a[4] + z * a[5]]);
      }
      near.sort((a, b) => a[0] - b[0]);
      const few = near.slice(0, 5),
        behind = few.filter(q => q[1] < -0.005);
      if (few.length < 4 || behind.length < 4) continue;
      many++;
      deep = Math.max(deep, Math.min(...behind.map(q => -q[1])));
    }
    return [many, deep];
  };
  const HC = 11,
    HR = 13;
  /** Points of her long hair that are under the mantle: [how many, how deep] */
  const under = () => {
    let many = 0,
      deep = 0;
    for (let i = HC * 2; i < HC * HR; i++) {
      const p = [H.soft[i * 3], H.soft[i * 3 + 1], H.soft[i * 3 + 2]];
      if (p[1] < 0.08) continue;
      let least = 0.0036,
        at = -1;
      for (let k = 0; k < N; k++) {
        const d = sub(p, [S.x[k * 3], S.x[k * 3 + 1], S.x[k * 3 + 2]]),
          l = dot(d, d);
        if (l < least) ((least = l), (at = k * 3));
      }
      if (at < 0) continue;
      // above its upper edge there is none of it: there hair lies on her shoulders
      if (at < C * 3) {
        const b = at + C * 3;
        if (
          dot(sub(p, [S.x[at], S.x[at + 1], S.x[at + 2]]), sub([S.x[b], S.x[b + 1], S.x[b + 2]], [S.x[at], S.x[at + 1], S.x[at + 2]])) < 0
        )
          continue;
      }
      const far = dot(sub(p, [S.x[at], S.x[at + 1], S.x[at + 2]]), [S.out[at], S.out[at + 1], S.out[at + 2]]);
      if (far < -0.004) {
        many++;
        deep = Math.max(deep, -far);
      }
    }
    return [many, deep];
  };
  /** Points of her long hair with a feather lying over them: [how many, how far over them] */
  const covered = () => {
    const e = H.spine.elements,
      l = -Math.hypot(e[8], e[9], e[10]),
      back = [e[8] / l, e[9] / l, e[10] / l];
    let many = 0,
      deep = 0;
    for (let i = HC * 2; i < HC * HR; i++) {
      const p = [H.soft[i * 3], H.soft[i * 3 + 1], H.soft[i * 3 + 2]];
      if (p[1] < 0.15) continue; // she lies on it
      let least = 0.02,
        at = -1;
      for (let k = 0; k < N; k++) {
        const d = sub(p, [S.x[k * 3], S.x[k * 3 + 1], S.x[k * 3 + 2]]),
          l = dot(d, d);
        if (l < least) ((least = l), (at = k * 3));
      }
      if (at < 0) continue;
      let most = 0;
      // straight out from it, and straight back, where the player looks from: is there a feather?
      for (const out of [[S.out[at], S.out[at + 1], S.out[at + 2]], back])
        for (let t = 0; t < F.length; t += 3) {
          const a = F[t] * 3,
            A = [D[a], D[a + 1], D[a + 2]],
            w = sub(p, A);
          if (dot(w, w) > 0.04) continue;
          const e = F[t + 1] * 3,
            g = F[t + 2] * 3,
            e1 = sub([D[e], D[e + 1], D[e + 2]], A),
            e2 = sub([D[g], D[g + 1], D[g + 2]], A),
            h1 = cross(out, e2),
            det = dot(e1, h1);
          if (Math.abs(det) < 1e-12) continue;
          const u = dot(w, h1) / det;
          if (u < 0 || u > 1) continue;
          const h2 = cross(w, e1),
            k = dot(out, h2) / det,
            far = dot(e2, h2) / det;
          if (k >= 0 && u + k <= 1 && far > 0.01 && far < 0.15) most = Math.max(most, far);
        }
      if (!most) continue;
      many++;
      deep = Math.max(deep, most);
    }
    return [many, deep];
  };
  /** How many of her strands go through a feather that stands around her neck */
  const through = () => {
    const at = new Map(),
      place = i => {
        if (!at.has(i)) at.set(i, collar.m.localToWorld(collar.m.applyBoneTransform(i, v.fromBufferAttribute(collar.P, i))).toArray());
        return at.get(i);
      },
      T = collar.tris.map(t => {
        const [a, b, c] = t.map(place);
        return [a, sub(b, a), sub(c, a)];
      });
    let many = 0;
    for (let c = 0; c < HC; c++) {
      let hit = false;
      for (let j = 1; j < 8 && !hit; j++) {
        const p = (j * HC + c) * 3,
          q = p + HC * 3,
          A = [H.soft[p], H.soft[p + 1], H.soft[p + 2]],
          d = sub([H.soft[q], H.soft[q + 1], H.soft[q + 2]], A);
        for (const [a, e1, e2] of T) {
          const g = cross(d, e2),
            det = dot(e1, g);
          if (Math.abs(det) < 1e-12) continue;
          const s = sub(A, a),
            u = dot(s, g) / det;
          if (u < 0 || u > 1) continue;
          const w = cross(s, e1),
            k = dot(d, w) / det,
            t = dot(e2, w) / det;
          if (k >= 0 && u + k <= 1 && t >= 0 && t <= 1) {
            hit = true;
            break;
          }
        }
      }
      if (hit) many++;
    }
    return many;
  };
  const tips = [...new Set(collar.tris.flat())],
    back = h.group.matrixWorld.clone();
  o.tips = tips.length;
  /** Points of the collar that are inside of her head: [how many, how deep] */
  const face = () => {
    back.copy(H.head).invert();
    let many = 0,
      deep = 0;
    for (const i of tips) {
      collar.m.localToWorld(collar.m.applyBoneTransform(i, v.fromBufferAttribute(collar.P, i))).applyMatrix4(back);
      const p = sub(v.toArray(), H.solid.mid),
        l = Math.hypot(...p),
        far = H.reach(p[0] / l, p[1] / l, p[2] / l) - l;
      if (far < 0.004) continue;
      many++;
      deep = Math.max(deep, far);
    }
    return [many, deep];
  };
  const dist = (a, b) => Math.hypot(S.x[a * 3] - S.x[b * 3], S.x[a * 3 + 1] - S.x[b * 3 + 1], S.x[a * 3 + 2] - S.x[b * 3 + 2]);
  o.full = Array.from({ length: R - 1 }, (_, j) => S.at[j * C].p.distanceTo(S.at[j * C + C].p)).reduce((a, b) => a + b);
  /** Runs k steps of one scene and looks at the net in each of them, at feathers and hair in every sixth. */
  const watch = (name, k, each = () => {}) => {
    const r = (o.scenes[name] ??= {
      looks: 0,
      in: [0, 0, 0],
      hair: [0, 0, 0],
      neck: [0, 0],
      face: [0, 0, 0],
      over: [0, 0, 0],
      at: {},
      long: 0,
      high: -9,
      low: 9,
      jump: 0,
      nan: false,
    });
    let was = null,
      hips = null;
    for (let i = 0; i < k; i++) {
      each(i);
      const p = h.pos.clone();
      lab.step(1);
      const far = h.pos.distanceTo(p) > 0.15; // Shadow Step and the like: somewhere else at once
      if (!far)
        for (let c = 0; c < C; c++) {
          let l = 0;
          for (let j = 1; j < R; j++) l += dist(j * C + c, j * C + c - C);
          r.long = Math.max(r.long, l / o.full);
        }
      const now = h.rig.pos('pelvis', new V()),
        d = hips && now.clone().sub(hips), // what it moves beyond what she does herself
        neck = h.rig.pos('neck_01', new V()).y;
      for (let q = 0; q < N; q++) r.low = Math.min(r.low, S.x[q * 3 + 1]);
      if (neck - now.y > 0.35)
        // not while she dives, hips first
        for (let q = C * (R - 2); q < N; q++) r.high = Math.max(r.high, S.x[q * 3 + 1] - neck);
      if (was && !far)
        for (let q = 0; q < was.length; q += 3)
          r.jump = Math.max(r.jump, Math.hypot(S.x[q] - was[q] - d.x, S.x[q + 1] - was[q + 1] - d.y, S.x[q + 2] - was[q + 2] - d.z));
      hips = now;
      was = S.x.slice();
      if (S.x.some(x => !Number.isFinite(x))) r.nan = true;
      if (i % 6 === 0) {
        h.group.updateMatrixWorld(true);
        h.cloak.sync();
        r.looks++;
        for (const [key, [many, deep]] of [
          ['in', inside()],
          ['hair', under()],
          ['neck', [through(), 0]],
          ['face', face()],
          ['over', covered()],
        ]) {
          r[key][0] += many;
          if (many > r[key][1]) {
            r[key][1] = many;
            r.at[key] = `step ${i} (${h.act?.name ?? h.swing?.name ?? '-'})`;
          }
          r[key][2] = Math.max(r[key][2] ?? 0, deep);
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
    return S.x.join() + H.x.join();
  };
  const first = again();
  o.same = first === again();
  // Without it: nothing of it is there or moves, and her hair lies on her again. And then with it as before
  lab.dress(false);
  const shown = () => {
    const l = [S.mesh.visible];
    h.group.traverse(m => /Feather|Clasp/.test(m.userData.part ?? '') && l.push(m.visible));
    return l;
  };
  const still = S.x.join();
  lab.seek(0.8);
  o.off = [shown(), still === S.x.join(), H.full / 6, H.every.length];
  lab.dress(true);
  o.on = [shown(), first === again()];
  return o;
};
/** What it costs, ms: a step, and making the picture of it. First the mantle, then the hair. */
export const alone = () => {
  const each = f => {
    const t = [];
    for (let k = 0; k < 7; k++) {
      const a = performance.now();
      for (let i = 0; i < 60; i++) f();
      t.push((performance.now() - a) / 60);
    }
    return t.sort((a, b) => a - b)[3];
  };
  return [2, 0].map(k => lab.hero.cloak.parts[k]).map(S => [each(() => S.step(1 / 120, lab.hero.yaw)), each(() => S.sync())]);
};
export const judge = (o, ok, fast, t, say) => {
  const all = Object.entries(o.scenes),
    list = f => all.map(([n, r]) => `${n} ${f(r)}`).join(', '),
    share = (x, of) => ((x / of) * 100).toFixed(1) + ' %';
  ok(
    'she and her collar are there to be looked at',
    o.places > 500 && o.standing > 200,
    `${o.places} places, ${o.standing} triangles stand around her neck`,
  );
  for (const [n, r] of all) {
    ok(
      `no feather goes through her: ${n}`,
      r.in[0] <= r.looks * o.drawn * 0.005 && r.in[1] <= o.drawn * 0.04,
      `${share(r.in[0] / r.looks, o.drawn)} on average, ${share(r.in[1], o.drawn)} at worst, ${(r.in[2] * 100).toFixed(1)} cm deep, ${r.at.in ?? ''}`,
    );
    ok(
      `her hair lies on the mantle, not in it: ${n}`,
      r.hair[0] <= r.looks * 121 * 0.005 && r.hair[1] <= 6,
      `${(r.hair[0] / r.looks).toFixed(2)} points on average, ${r.hair[1]} at worst, ${(r.hair[2] * 100).toFixed(1)} cm deep, ${r.at.hair ?? ''}`,
    );
  }
  ok(
    'no feathers lie over her hair',
    all.every(([, r]) => r.over[0] <= r.looks * 121 * 0.02 && r.over[1] <= 121 * 0.15),
    list(r => `${(r.over[0] / r.looks).toFixed(1)} (worst ${r.over[1]}, ${(r.over[2] * 100).toFixed(1)} cm, ${r.at.over ?? '-'})`) +
      ' of 121 points',
  );
  ok(
    'her hair falls between the feathers of the collar',
    all.every(([, r]) => r.neck[0] <= r.looks * 1.1),
    list(r => `${(r.neck[0] / r.looks).toFixed(1)} (worst ${r.neck[1]})`) + ' of 11 strands go through one',
  );
  ok(
    'the collar stays out of her face',
    all.every(([, r]) => r.face[0] <= r.looks * o.tips * 0.005 && r.face[1] <= o.tips * 0.05),
    list(
      r =>
        `${share(r.face[0] / r.looks, o.tips)} (worst ${share(r.face[1], o.tips)}, ${(r.face[2] * 100).toFixed(1)} cm, ${r.at.face ?? '-'})`,
    ),
  );
  ok(
    'the mantle stays in one piece',
    all.every(([, r]) => !r.nan && r.long < 1.4),
    list(r => r.long.toFixed(2)) + ' of its length',
  );
  ok(
    'it does not fly over her head',
    all.every(([, r]) => r.high < 0),
    list(r => r.high.toFixed(2)) + ' m over her neck',
  );
  ok(
    'it stays above the floor',
    all.every(([, r]) => r.low > 0),
    list(r => (r.low * 100).toFixed(0)) + ' cm',
  );
  ok(
    'nothing of it jumps',
    all.every(([, r]) => r.jump < 0.3),
    list(r => r.jump.toFixed(3)) + ' m in one step',
  );
  ok('it hangs the same every time', o.same);
  ok(
    'she can go without it, and then it does nothing',
    o.off[0].length === 3 && !o.off[0].some(x => x) && o.off[1] && o.off[2] === o.off[3],
    `hair lies on ${o.off[2]} places on her`,
  );
  ok('and put it on again', o.on[0].every(x => x) && o.on[1]);
  const ms = ([a, b]) => `${a.toFixed(2)} ms a step, ${b.toFixed(2)} ms a picture`;
  fast('it costs less than her hair', t[0][0] * 2 + t[0][1] < t[1][0] * 2 + t[1][1], `${ms(t[0])}, her hair ${ms(t[1])}`);
};
