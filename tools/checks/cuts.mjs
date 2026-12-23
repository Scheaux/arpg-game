// Thousand Cuts: whom it reaches, that time really stands still, one cut at a time, and that all die at once.
export const page = '&look=castle&q=medium';
export const run = () => {
  const o = {},
    W = lab.world,
    P = lab.pieces,
    h = lab.hero,
    E = lab.enemies,
    slot = W.skills.find(s => s.id === 'cuts'),
    V = h.pos.constructor,
    M = h.group.matrix.constructor,
    ev = [];
  let n = 0; // steps
  W.onEvent = x => ev.push([x, n]);
  const start = (x, z, move) => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      move?.();
      h.pos.set(x, 0, z);
      lab.step(10);
      ev.length = n = 0;
    },
    count = x => ev.filter(q => q[0] === x).length,
    ids = P.names.map((_, i) => i).filter(i => /^(pelvis|spine_03|Head|hand|foot|calf)/.test(P.names[i])),
    // where every part of everybody and everything loose is
    places = x => ids.map(i => new V().setFromMatrixPosition(P.bone(x, i, new M()))),
    // from the key to a moment after the end. prey: who should die
    go = (prey, long = 60) => {
      const r = { moved: 0, dead: [], hp: prey.map(e => e.hp), gap: 9, low: 9, off: 0 };
      let was;
      W.press('cuts', { at: h.pos, who: null });
      const flash = [];
      for (let i = 0; i < 600; i++) {
        n++;
        const before = W.still;
        lab.step(1);
        if (W.still) {
          const now = new Map([...E, ...P.parts()].map(x => [x, places(x)]));
          // whatever is new hangs exactly where its thrall stands
          if (before)
            for (const [x, p] of now) (was.get(x) ?? now.get(x.of)).forEach((q, k) => (r.moved = Math.max(r.moved, q.distanceTo(p[k]))));
          was = now;
          if (prey.some(e => !e.alive || e.hp < e.maxHp)) r.early = true;
        }
        if (h.u.dissolve.value < 0.5 && !lab.level.inside(h.pos.x, h.pos.z)) r.off++;
        prey.forEach((e, k) => {
          if (!e.alive && r.dead[k] === undefined) r.dead[k] = n;
        });
        if (h.act?.name === 'cuts' && !h.act.free && !h.safe) r.open = true;
        if (count('apart')) {
          r.end ??= n;
          if (n === r.end) {
            r.pos = h.pos.clone();
            r.fwd = h.forward(new V());
            r.pieces = prey.map(e => e.loose.length);
            r.cool = slot.pool.left;
          }
          if (n > r.end + long) break;
        }
      }
      const cuts = ev.filter(q => q[0] === 'sever').map(q => q[1]);
      for (let i = 1; i < cuts.length; i++) r.gap = Math.min(r.gap, cuts[i] - cuts[i - 1]);
      r.cuts = cuts.length;
      r.flashes = count('flash');
      r.last = h.target;
      return r;
    },
    grave = E.slice(3),
    mid = grave.reduce((a, e) => a.add(e.home), new V()).divideScalar(grave.length);
  // The graveyard, from its middle
  start(mid.x, mid.z);
  const g = go(grave, 420);
  o.grave = {
    n: grave.length,
    dead: g.dead,
    pieces: g.pieces,
    flashes: g.flashes,
    moved: g.moved,
    gap: g.gap,
    cuts: g.cuts,
    early: g.early,
    open: g.open,
    off: g.off,
  };
  // on the floor, or draped over a gravestone
  const free = l => Math.min(...lab.level.posts.map(([x, z, r]) => Math.hypot(x - l.at.x, z - l.at.z) - r));
  o.lying = Math.max(...P.parts().map(l => (free(l) < 0.25 ? l.at.y - 0.4 : l.at.y)));
  // The chapel, and where she ends
  start(-4.3, 2.7);
  const c = go(E.slice(0, 3));
  o.chapel = {
    dead: c.dead,
    pieces: c.pieces,
    flashes: c.flashes,
    moved: c.moved,
    gap: c.gap,
    cuts: c.cuts,
    early: c.early,
    open: c.open,
    off: c.off,
  };
  o.others = grave.every(e => e.alive && e.hp === e.maxHp);
  o.spent = c.cool;
  // Every thrall alone, also at walls and on the bridge: where she lands and which way she looks
  o.ends = [];
  const spots = [...E.map(e => [e.home.x, e.home.z]), [17, 0], [17, 0.9], [-9, -6], [9, 5], [-9, 7.5]];
  for (const [x, z] of spots) {
    const e = E[0];
    start(x, z, () => {
      E.forEach((q, i) => i && q.pos.set(-60, 0, i * 3)); // out of reach
      e.pos.set(x, 0, z);
    });
    h.pos.set(x - 1.5, 0, z + 0.8);
    lab.level.solve(h.pos);
    const r = go([e], 1),
      to = r.pos.clone().sub(e.pos).setY(0);
    o.ends.push({
      x,
      z,
      flashes: r.flashes,
      far: to.length(),
      away: to.normalize().dot(r.fwd),
      in: lab.level.inside(r.pos.x, r.pos.z),
      off: r.off,
      dead: !e.alive,
      cuts: r.cuts,
    });
  }
  // 13 m away: nothing happens, and it costs nothing
  start(0, 0, () => E.forEach((q, i) => q.pos.set(13.05, 0, i)));
  W.press('cuts', { at: h.pos, who: null });
  lab.step(60);
  o.none = !h.act && slot.pool.left === 1 && E.every(e => e.alive) && !W.still && !W.view;
  // One close, one 13 m away
  start(0, 1.5, () => E.forEach((q, i) => i && q.pos.set(13.5, 0, i - 1)));
  go([E[0]]);
  o.far = !E[0].alive && E.slice(1).every(e => e.alive && e.hp === e.maxHp);
  // Cooldown
  lab.step(120 * 19 - n);
  const early = slot.pool.left;
  lab.step(140);
  o.again = early === 0 && slot.pool.left === 1;
  // Out of a run, out of a blow, out of the end of a roll; running takes over afterwards
  o.from = ['run', 'blow', 'roll'].map(how => {
    start(-4.3, 2.7);
    if (how === 'run') h.wish.set(5.4, 0, 0);
    if (how === 'blow') W.attack(E[0].pos);
    if (how === 'roll') W.press('shadow', { at: E[0].pos, who: null });
    lab.step(how === 'roll' ? 42 : 20);
    W.press('cuts', { at: h.pos, who: null });
    let i = 0;
    for (; i < 24 && h.act?.name !== 'cuts'; i++) lab.step(1);
    const ok = h.act?.name === 'cuts';
    h.wish.set(5.4, 0, 0);
    while (h.act?.name === 'cuts' && i++ < 600) lab.step(1);
    lab.step(110);
    return ok && !E[0].alive && h.vel.length() > 4.5 && !W.still && !W.view && h.u.dissolve.value === 0;
  });
  // How evenly her joints move while she can be seen: crouching, landing, holding, rising, running on
  start(-4.3, 2.7);
  h.wish.set(5.4, 0, 0);
  lab.step(40);
  W.press('cuts', { at: h.pos, who: null });
  const joints = ['pelvis', 'Head', 'hand_r', 'hand_l', 'foot_l', 'foot_r'];
  o.jerk = joints.map(() => 0);
  o.when = [];
  let a,
    va,
    seen = 0;
  for (let i = 0; i < 330; i++) {
    lab.step(1);
    const b = joints.map(x => h.rig.pos(x, new V())),
      vis = h.u.dissolve.value < 0.9;
    seen = vis ? seen + 1 : 0;
    const vb = a && b.map((p, k) => p.clone().sub(a[k]));
    if (seen > 3 && va) vb.forEach((x, k) => x.distanceTo(va[k]) > o.jerk[k] && ((o.jerk[k] = x.distanceTo(va[k])), (o.when[k] = i)));
    a = b;
    va = vb;
  }
  h.wish.set(0, 0, 0);
  // Gore off, blood only: nobody is cut and all die
  o.whole = [0, 1].map(gore => {
    start(-4.3, 2.7);
    W.gore = gore;
    const r = go(E.slice(0, 3), 200);
    W.gore = 2;
    return (
      r.dead.every(x => x === r.dead[0]) &&
      r.cuts === 0 &&
      E.slice(0, 3).every(e => e.loose.length === 1 && e.loose[0].body === P.whole && e.loose[0].at.y < 0.6)
    );
  });
  // The same twice, on the Timeline
  document.querySelector('#skill [data-v=cuts]').click();
  const snap = () => JSON.stringify([h.pos.toArray(), [...h.pose.q], P.parts().map(l => [...l.bones])]);
  o.same = [1.2, 1.75, 2.6].every(t => {
    lab.seek(t);
    const a = snap();
    lab.seek(0.4);
    lab.seek(t);
    return a === snap();
  });
  o.demo = !E[0].alive && !E[1].alive && !E[2].alive;
  // Not in use: nothing of it is drawn, nothing moves its ghosts
  lab.seek(0.1);
  W.sync();
  o.hidden = slot.ghosts.every(g => !g.body.visible) && !slot.mesh.visible && slot.ghosts.length === 6;
  window.cost = () => {
    start(mid.x, mid.z);
    W.press('cuts', { at: h.pos, who: null });
    const t = [];
    for (let i = 0; i < 320; i++) {
      const x = performance.now();
      lab.step(1);
      t.push(performance.now() - x);
    }
    lab.ui.setMode('lab');
    return Math.max(...t);
  };
  return o;
};
export const alone = () => cost();
export const judge = (o, ok, fast, t, say) => {
  const { grave: g, chapel: c } = o,
    once = r => r.dead.length > 1 && r.dead.every(x => x === r.dead[0]);
  ok(
    'cuts: all five in the graveyard die in the same step, in pieces',
    g.n === 5 && once(g) && g.dead.length === 5 && g.pieces.every(x => x >= 2),
    `${g.pieces} pieces, ${g.flashes} flashes`,
  );
  ok(
    'cuts: the three in the chapel too, the others untouched',
    once(c) && c.dead.length === 3 && c.pieces.every(x => x >= 2) && o.others && c.flashes === 6,
    `${c.pieces} pieces, ${c.cuts} cuts`,
  );
  ok(
    'cuts: nothing moves while time stands still',
    Math.max(g.moved, c.moved) < 1e-4 && !g.early && !c.early,
    `${(Math.max(g.moved, c.moved) * 1000).toFixed(3)} mm at most`,
  );
  ok('cuts: never two cuts within three steps', Math.min(g.gap, c.gap) >= 3 && g.cuts >= 5, `${Math.min(g.gap, c.gap)} steps at least`);
  ok('cuts: nothing can hurt or stop her', !g.open && !c.open);
  ok('cuts: they all fall', o.lying < 0.45, `${o.lying.toFixed(2)} m up at most`);
  const E = o.ends,
    bad = E.filter(e => !(e.flashes === 6 && e.dead && e.in && !e.off && e.far > 1.5 && e.away > 0.99));
  ok(
    'cuts: one alone gets six flashes, and she lands on the floor with her back to him',
    !bad.length,
    bad.length ? JSON.stringify(bad) : `${E.length} places, ${Math.min(...E.map(e => e.far)).toFixed(1)} m behind him at least`,
  );
  ok('cuts: nobody near, nothing spent', o.none && o.spent === 0);
  ok('cuts: 13 m away is safe', o.far);
  ok('cuts: ready again after 20 s', o.again);
  ok('cuts: out of a run, a blow and a roll, and running on', o.from.every(Boolean), String(o.from));
  ok(
    'cuts: no joint jumps',
    o.jerk[0] < 0.06 && o.jerk[1] < 0.1 && Math.max(o.jerk[2], o.jerk[3]) < 0.2 && Math.max(o.jerk[4], o.jerk[5]) < 0.1,
    o.jerk.map((x, k) => `${x.toFixed(3)} at ${o.when[k]}`).join(', '),
  );
  ok('cuts: with gore off or blood only nobody is cut and all die', o.whole.every(Boolean), String(o.whole));
  ok('cuts: replaying gives the same', o.same && o.demo);
  ok('cuts: nothing of it is there when it is not in use', o.hidden);
  say(`cuts: the slowest step takes ${t.toFixed(1)} ms`);
};
