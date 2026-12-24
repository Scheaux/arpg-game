// Tace's leather: it covers her up to the collar, no strap hangs on both legs, and the torn cloth on her hip stays outside of her legs, in one piece, and is the same every time.
export const page = '&look=castle&q=low&hero=tace';
export const run = () => {
  const o = { scenes: {}, places: 0, bare: 9, both: 0, parts: [] },
    W = lab.world,
    h = lab.hero,
    E = lab.enemies,
    S = h.cloak.parts[1],
    V = h.pos.constructor,
    v = new V(),
    n = new V(),
    C = 11,
    N = S.x.length / 3,
    R = N / C;
  // Trousers, boots and coat tail: places on them, and which way is out there
  const legs = [],
    seen = new Set();
  h.group.updateMatrixWorld(true);
  h.group.traverse(m => {
    if (!m.isSkinnedMesh) return;
    const part = m.userData.part,
      { position: P, normal: Q, skinIndex: J, skinWeight: K } = m.geometry.attributes,
      names = m.skeleton.bones.map(b => b.name);
    o.parts.push(part);
    for (let i = 0; i < P.count; i++) {
      const at = [P.getX(i), P.getY(i), P.getZ(i)],
        w = [0, 1, 2, 3].map(c => [J.getComponent(i, c), K.getComponent(i, c)]).sort((a, b) => b[1] - a[1]);
      if (part === 'Skin') o.bare = Math.min(o.bare, at[1]);
      const on = s => w.reduce((a, [b, k]) => a + (names[b] === s ? k : 0), 0);
      if (part === 'Strap' && at[1] < 0.93) o.both = Math.max(o.both, Math.min(on('thigh_l'), on('thigh_r')));
      if (part !== 'Outfit' || at[1] < 0.3 || at[1] > 0.96 || Math.abs(at[0]) > 0.3) continue;
      // no linings, they look inwards: out is away from the middle of the leg
      const side = Math.sign(at[0]) * 0.09;
      if (Q.getX(i) * (at[0] - side) + Q.getZ(i) * (at[2] + 0.05) < 0) continue;
      const k = at.map(a => Math.round(a * 60)).join();
      if (seen.has(k)) continue;
      seen.add(k);
      legs.push({
        m,
        i,
        P,
        at,
        n: new V(Q.getX(i), Q.getY(i), Q.getZ(i)),
        bone: m.skeleton.bones[w[0][0]],
        inv: m.skeleton.boneInverses[w[0][0]],
      });
    }
  });
  o.places = legs.length;
  /** Places of the cloth as it is drawn that are inside of a leg: [how many, how deep in m, where] */
  const inside = () => {
    h.group.updateMatrixWorld(true);
    const at = legs.map(s => {
      s.m.localToWorld(s.m.applyBoneTransform(s.i, v.fromBufferAttribute(s.P, s.i)));
      n.copy(s.n).transformDirection(s.inv).transformDirection(s.bone.matrixWorld);
      return [v.x, v.y, v.z, n.x, n.y, n.z];
    });
    S.sync();
    const D = S.mesh.children[0].geometry.attributes.position.array;
    o.drawn = D.length / 3;
    let many = 0,
      deep = 0,
      where = '';
    // not its upper edge, which is tucked in behind the belt
    for (let i = 31 * 3; i < D.length; i += 3) {
      if (D[i + 1] < 0.06) continue; // she lies on it
      const near = [];
      for (let k = 0; k < at.length; k++) {
        const a = at[k],
          x = D[i] - a[0],
          y = D[i + 1] - a[1],
          z = D[i + 2] - a[2],
          l = x * x + y * y + z * z;
        if (l < 0.0049) near.push([l, x * a[3] + y * a[4] + z * a[5], k]);
      }
      near.sort((a, b) => a[0] - b[0]);
      const few = near.slice(0, 5),
        behind = few.filter(q => q[1] < -0.005);
      if (few.length < 4 || behind.length < 4) continue;
      many++;
      const d = Math.min(...behind.map(q => -q[1]));
      if (d > deep) {
        deep = d;
        where = `column ${(i / 3) % 31} row ${Math.floor(i / 3 / 31)} at ${legs[near[0][2]].at.map(a => a.toFixed(2)).join(' ')}`;
      }
    }
    return [many, deep, where];
  };
  const dist = (a, b) => Math.hypot(S.x[a * 3] - S.x[b * 3], S.x[a * 3 + 1] - S.x[b * 3 + 1], S.x[a * 3 + 2] - S.x[b * 3 + 2]);
  /** Runs k steps of one scene and looks at the cloth in each of them, at her legs in every sixth. */
  const watch = (name, k, each = () => {}) => {
    const r = (o.scenes[name] ??= { looks: 0, all: 0, worst: 0, deep: 0, at: '', long: 0, high: 0, low: 9, jump: 0, nan: false });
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
        if (!far) r.long = Math.max(r.long, l);
      }
      const now = h.rig.pos('pelvis', new V()),
        d = hips && now.clone().sub(hips); // what it moves beyond what she does herself
      for (let q = 0; q < N; q++) r.low = Math.min(r.low, S.x[q * 3 + 1]);
      if (h.rig.pos('Head', new V()).y > 1.1) for (let q = C * (R - 3); q < N; q++) r.high = Math.max(r.high, S.x[q * 3 + 1] - now.y);
      if (was && !far)
        for (let q = 0; q < was.length; q += 3)
          r.jump = Math.max(r.jump, Math.hypot(S.x[q] - was[q] - d.x, S.x[q + 1] - was[q + 1] - d.y, S.x[q + 2] - was[q + 2] - d.z));
      hips = now;
      was = S.x.slice();
      if (S.x.some(x => !Number.isFinite(x))) r.nan = true;
      if (i % 6 === 0) {
        const [many, deep, where] = inside();
        r.looks++;
        r.all += many;
        r.worst = Math.max(r.worst, many);
        if (deep > r.deep) {
          r.deep = deep;
          r.at = `${where}, step ${i} (${h.act?.name ?? h.swing?.name ?? '-'})`;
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
    return S.x.join();
  };
  o.same = again() === again();
  return o;
};
/** What it costs, ms: a step, and making the picture of it. First the cloth on her hip, then all that swings on her. */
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
  return [lab.hero.cloak.parts[1], lab.hero.cloak].map(S => [each(() => S.step(1 / 120, lab.hero.yaw)), each(() => S.sync())]);
};
export const judge = (o, ok, fast, t, say) => {
  const all = Object.entries(o.scenes),
    list = f => all.map(([n, r]) => `${n} ${f(r)}`).join(', ');
  ok(
    'she wears all of it',
    ['Outfit', 'Cloth', 'Strap', 'Steel', 'Grip'].every(p => o.parts.includes(p)),
    o.parts.join(' '),
  );
  ok('there is no bare skin below the collar', o.bare > 1.45, `down to ${o.bare.toFixed(2)} m`);
  ok('no strap hangs on both of her legs', o.both < 0.05, `at most ${(o.both * 100).toFixed(0)} %`);
  ok('her legs are there to be looked at', o.places > 400, `${o.places} places`);
  for (const [n, r] of all)
    ok(
      `the cloth on her hip stays outside of her legs: ${n}`,
      r.all <= r.looks * o.drawn * 0.005 && r.worst <= o.drawn * 0.03,
      `${((r.all / r.looks / o.drawn) * 100).toFixed(1)} % of it on average, ${((r.worst / o.drawn) * 100).toFixed(1)} % at worst, ${(r.deep * 100).toFixed(1)} cm deep${r.at && ', ' + r.at}`,
    );
  ok(
    'it stays in one piece',
    all.every(([, r]) => !r.nan && r.long < 1),
    list(r => r.long.toFixed(2)) + ' m',
  );
  ok(
    'it does not fly up',
    all.every(([, r]) => r.high < 0.3),
    list(r => r.high.toFixed(2)) + ' m over the hips',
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
  const ms = ([a, b]) => `${a.toFixed(2)} ms a step, ${b.toFixed(2)} ms a picture`;
  fast('the cloth on her hip costs under 0.4 ms per frame', t[0][0] * 2 + t[0][1] < 0.4, ms(t[0]));
  say(`hair and cloth together: ${ms(t[1])}`);
};
