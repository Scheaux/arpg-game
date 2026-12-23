// Parts falling in the castle.
export const page = '&look=castle&q=low';
export const run = () => {
  // parts falling in the castle
  const o = {},
    P = lab.pieces,
    W = lab.world,
    V = lab.hero.pos.constructor,
    E = lab.enemies,
    names = ['spine_02', 'neck_01', 'thigh_l', 'upperarm_r', 'spine_01', 'calf_r', 'upperarm_l'];
  lab.ui.setMode('play');
  P.keep = true;
  let seed;
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647,
    run = n => {
      for (let i = 0; i < n; i++) P.step(1 / 120);
    };
  const chop = (e, i, n, push) => {
      for (let k = 0; k < n; k++) {
        const q = e.rig.pos(names[(i + k * 2) % 7], new V()),
          d = new V(r() - 0.5, r() * 0.9 + 0.1, r() - 0.5);
        P.cut(e, lab.within(lab.plane(q, d), q, new V(1, 0, 0.2), 0.3, 0.3), push ?? new V(r() - 0.5, 0, r() - 0.5).multiplyScalar(2.5));
      }
    },
    end = () => JSON.stringify(P.parts().map(l => [...l.group.position.toArray(), ...l.group.quaternion.toArray()]));
  const low = l => {
    let m = 9;
    const B = l.bones,
      b = l.body,
      v = new V();
    l.group.updateMatrixWorld(true);
    for (let w = 0; w < b.rep.length; w++) {
      if (!b.body[w]) continue;
      const i = b.rep[w];
      let x = 0,
        y = 0,
        z = 0;
      for (let k = 0; k < 4; k++) {
        const g = b.weight[i * 4 + k],
          j = b.joint[i * 4 + k] * 16,
          X = b.pos[i * 3],
          Y = b.pos[i * 3 + 1],
          Z = b.pos[i * 3 + 2];
        x += g * (B[j] * X + B[j + 4] * Y + B[j + 8] * Z + B[j + 12]);
        y += g * (B[j + 1] * X + B[j + 5] * Y + B[j + 9] * Z + B[j + 13]);
        z += g * (B[j + 2] * X + B[j + 6] * Y + B[j + 10] * Z + B[j + 14]);
      }
      m = Math.min(m, v.set(x, y, z).applyMatrix4(l.group.matrixWorld).y);
    }
    return m;
  };
  const go = () => {
    W.reset();
    seed = 7;
    E.forEach((e, i) => chop(e, i, 3));
    run(960);
  };
  go();
  const a = end();
  o.n = P.parts().length;
  o.rest = P.parts().filter(l => l.rest).length;
  const Y = P.parts()
    .map(low)
    .sort((a, b) => a - b);
  o.deep = Y[0];
  o.high = P.parts().filter(l => !l.of.down).length;
  const before = P.parts().map(l => l.at.clone());
  run(240);
  o.creep = Math.max(...P.parts().map((l, i) => l.at.distanceTo(before[i])));
  go();
  o.same = a === end();
  W.reset();
  seed = 3;
  chop(E[1], 0, 3, new V(0.4, 2, -9));
  chop(E[2], 0, 3, new V(-9, 2, 0));
  run(700);
  o.wall = P.parts().every(l => l.at.z > -6.6 && l.at.x > -9.6 && l.at.y > -0.3);
  o.thrown = P.parts().length; // hard against the north and west walls
  W.reset();
  seed = 5;
  const e = E[0];
  e.pos.set(17, 0, 0);
  e.step(1e-3, 1e-3);
  chop(e, 0, 1, new V(0, 3.4, 7));
  const c = P.parts().length;
  run(700);
  o.off = c > 0 && P.parts().length === 0;
  W.reset();
  e.pos.set(17, 0, 0);
  e.step(1e-3, 1e-3);
  chop(e, 0, 2, new V(0.5, 0, 0.2));
  run(700);
  o.on = P.parts().length > 0 && P.parts().every(l => l.at.y > -0.1); // over the parapet, and left on the deck
  window.time = () => {
    const t = [];
    W.reset();
    seed = 9;
    chop(E[0], 0, 3);
    chop(E[1], 1, 3);
    run(1);
    const n = P.parts().length;
    for (let i = 0; i < 120; i++) {
      const x = performance.now();
      P.step(1 / 120);
      P.step(1 / 120);
      t.push(performance.now() - x);
    }
    W.reset();
    return [t.sort((a, b) => a - b)[60], n];
  };
  W.reset();
  return o;
};
/** Once every other page is done: these numbers are times. */
export const alone = () => time();
export const judge = (o, ok, fast, t) => {
  ok(
    'parts come to rest',
    o.rest === o.n && o.creep < 0.002,
    `${o.rest} of ${o.n} within 8 s, then ${(o.creep * 1000).toFixed(1)} mm in 2 s`,
  );
  ok('parts do not sink into the floor', o.deep > -0.06, `${(o.deep * 100).toFixed(1)} cm at worst`);
  ok('replaying lands them in the same place', o.same);
  ok('walls stop parts thrown at 9 m/s', o.wall && o.thrown > 3, `${o.thrown} parts`);
  ok('parts fall off the bridge, or lie on it', o.off && o.on);
  fast('falling costs under 1 ms per frame', t[0] < 1, `${t[0].toFixed(2)} ms with ${t[1]} parts moving`);
};
