// People in robes and aprons: what they wear is never cut as if it were flesh, and one cut takes off one piece, also while they sit.
export const page = '&chapter=den';
export const run = () => {
  const P = lab.pieces,
    V = lab.hero.pos.constructor,
    M = lab.hero.group.matrix.constructor,
    o = { who: [], flesh: [], cuts: {} };
  for (const { kind } of lab.enemies) {
    const e = lab.enemies.find(x => x.kind === kind);
    o.who.push(kind.id);
    const b = P.wholeOf(e).whole ?? P.wholeOf(e);
    b.mat.forEach((m, t) => {
      const what = b.mats[m];
      if (b.shells[b.shell[t]].solid === 0 && /Coat|Tabard|Felt/.test(what) && !o.flesh.includes(kind.id + ' ' + what))
        o.flesh.push(kind.id + ' ' + what);
    });
  }
  const at = (e, n) => new V().setFromMatrixPosition(P.bone(e, P.names.indexOf(n), new M()));
  for (const [name, a, b, t, r] of [
    ['neck', 'neck_01', 'Head', 0.4, 0.13],
    ['forearm', 'lowerarm_l', 'hand_l', 0.5, 0.05], // the hangman's arms are folded, and only one of them is meant
    ['shin', 'calf_r', 'foot_r', 0.5, 0.1],
  ])
    for (const id of o.who) {
      lab.seek(1.5);
      const e = lab.enemies.find(x => x.kind.id === id),
        p = at(e, a),
        n = at(e, b).sub(p),
        c = p.clone().addScaledVector(n, t);
      (o.cuts[name] ??= {})[id] = P.cut(e, lab.within(lab.plane(c, n), c, new V(n.y, -n.x, 0.1), r, r), new V());
    }
  return o;
};
export const judge = (o, ok) => {
  const S = JSON.stringify;
  ok(
    'everybody who wears a robe is there',
    ['oldwoman', 'clerk', 'locksmith'].every(x => o.who.includes(x)),
    S(o.who),
  );
  ok('nobody is cut through the coat or the apron as if it were flesh', !o.flesh.length, S(o.flesh));
  for (const k in o.cuts)
    ok(
      `a cut through the ${k} takes off that and nothing else`,
      Object.values(o.cuts[k]).every(n => n === 1),
      S(o.cuts[k]),
    );
};
