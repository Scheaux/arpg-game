// How she stands: at ease and on her guard, how she gets there, and what she does to pass the time (src/game/poise.ts)
export const page = '';
export const run = () => {
  const W = lab.world,
    h = lab.hero,
    E = lab.enemies,
    P = h.poise,
    L = h.legs,
    V = h.pos.constructor,
    J = ['pelvis', 'spine_03', 'Head', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'hand_l', 'hand_r'],
    at = b => h.rig.pos(b, new V());
  lab.ui.setMode('play');
  /** Alone, or with somebody so many m in front of her */
  const start = foe => {
    h.pos.set(-20, 0, 6);
    h.yaw = Math.PI / 2;
    E.forEach((q, i) => q.pos.set(80, 0, i * 3));
    W.reset();
    W.fight.on = false;
    E.forEach((q, i) => q.pos.set(80, 0, i * 3));
    if (foe) E[0].pos.set(-20 + foe, 0, 6);
    lab.step(120);
  };
  const run = n => {
    for (let i = 0; i < n; i++) {
      h.wish.set(5.4, 0, 0);
      lab.step(1);
    }
    h.wish.set(0, 0, 0);
  };
  /** How far her neck is from being right above her hips, degrees */
  const bent = () => {
    const d = at('neck_01').sub(at('pelvis'));
    return (Math.atan2(Math.hypot(d.x, d.z), d.y) * 180) / Math.PI;
  };
  /** n steps: how far a foot slides while it is down, how often feet are moved and how far back, how far joints move, when she is at rest */
  const watch = (n, each = () => {}) => {
    const o = { slide: 0, moves: 0, back: 0, move: 0, jump: 0, who: '', rest: -1, low: 9 },
      was = {},
      mv = {},
      from = [null, null],
      foot = [null, null];
    for (let i = 0; i < n; i++) {
      each(i);
      lab.step(1);
      const f = h.forward(new V());
      for (const j of J) {
        const p = at(j).sub(h.pos);
        if (was[j]) {
          const m = p.clone().sub(was[j]),
            c = mv[j] ? m.distanceTo(mv[j]) : 0;
          o.move = Math.max(o.move, m.length());
          if (c > o.jump) [o.jump, o.who] = [c, `${j} in step ${i}`];
          mv[j] = m;
        }
        was[j] = p;
      }
      L.feet.forEach((F, k) => {
        const p = at('ball_' + F.side).setY(0),
          down = L.mode === 'off' || F.down;
        if (down && foot[k]) o.slide += p.distanceTo(foot[k]);
        foot[k] = down ? p : null;
        if (!down && !from[k]) from[k] = p.clone();
        if (down && from[k]) {
          o.moves++;
          o.back = Math.max(o.back, -p.clone().sub(from[k]).dot(f));
          from[k] = null;
        }
      });
      o.low = Math.min(o.low, at('pelvis').y);
      if (L.mode !== 'off') o.rest = -1;
      else if (o.rest < 0) o.rest = i;
    }
    o.bent = bent();
    o.wary = P.wary;
    return o;
  };
  const o = { stops: [], ways: {} };
  // every moment of a whole round of the clip, alone and with a thrall where she stops
  for (const foe of [0, 9])
    for (let k = 0; k < 24; k++) {
      start();
      if (foe) E[0].pos.set(-20 + 11, 0, 8);
      run(108 + k * 2);
      o.stops.push({ foe, after: 108 + k * 2, ...watch(90) });
    }
  // from one to the other
  start();
  o.ease = { bent: bent(), hips: at('pelvis').y, wary: P.wary };
  E[0].pos.set(-14, 0, 6);
  o.ways['a thrall comes'] = watch(120);
  o.guard = { bent: bent(), hips: at('pelvis').y, wary: P.wary };
  E[0].pos.set(-12.3, 0, 6);
  lab.step(60);
  o.keeps = P.wary;
  E[0].pos.set(-10, 0, 6);
  o.ways['he goes'] = watch(120);
  // whatever moved her before: she steps into her stance
  const acts = {
    'a blow': [2, () => W.attack(new V(-18, 0, 6))],
    impale: [5, () => W.press('impale', { at: new V(-15, 0, 6), who: E[0] })],
    'a leap': [0, () => W.press('shadow', { at: new V(-16, 0, 6), who: null })],
    'thousand cuts': [4, () => W.press('cuts', { at: new V(-16, 0, 6), who: E[0] })],
  };
  for (const [name, [foe, act]] of Object.entries(acts)) {
    start(foe);
    act();
    W.release();
    let i = 0;
    do lab.step(1);
    while (++i < 600 && (h.busy || h.act || h.swing));
    o.ways[name] = { began: i < 600, ...watch(110) };
  }
  start();
  h.hurt(new V(-1, 0, 0), 5);
  o.ways['a hit'] = watch(110);
  // passing the time: one whole round
  start();
  const right = h.right.matrix.clone(),
    same = () => Math.max(...h.right.matrix.elements.map((x, i) => Math.abs(x - right.elements[i])));
  let spun = 0;
  P.calm = 0;
  o.round = watch(27 * 120, () => (spun = Math.max(spun, same())));
  o.round.spun = spun;
  o.round.held = same();
  // and whatever comes in between
  o.breaks = {};
  for (const [name, s] of [
    ['nothing', 2],
    ['shift', 10.6],
    ['spin', 15.2],
    ['spin early', 14.7],
  ])
    for (const [how, act] of [
      ['running', () => h.wish.set(5.4, 0, 0)],
      ['a blow', i => !i && W.attack(new V(-10, 0, 6))],
      ['a throw', i => !i && W.press('knives', { at: new V(-10, 0, 6), who: null })],
    ]) {
      start();
      P.calm = s - 0.3;
      lab.step(36);
      const x = h.pos.x,
        w = watch(30, act);
      W.release();
      o.breaks[`${how} during ${name}`] = { ...w, held: same(), went: h.pos.x - x };
    }
  // running begins as fast as from any other moment
  start();
  const x = h.pos.x;
  watch(30, () => h.wish.set(5.4, 0, 0));
  o.went = h.pos.x - x;
  // her blades stay out of her body: how far their points are from the line of her spine and from her legs
  const seg = (p, a, b) => {
    const d = b.clone().sub(a),
      t = Math.max(0, Math.min(1, p.clone().sub(a).dot(d) / d.lengthSq()));
    return p.distanceTo(a.clone().addScaledVector(d, t));
  };
  o.blades = [];
  for (const foe of [0, 3])
    for (const side of ['l', 'r']) {
      start(foe);
      P.side = side;
      P.right.set(side === 'r' ? 1 : 0);
      L.stand(P.feet[P.clip()]);
      let near = 9;
      for (let i = 0; i < 40; i++) {
        lab.step(27);
        for (const d of [h.right, h.left])
          for (const y of [0.1, 0.2, 0.345]) {
            const p = h.tip(new V(), y, d);
            near = Math.min(
              near,
              seg(p, at('pelvis'), at('spine_03')) - 0.05,
              seg(p, at('thigh_l'), at('calf_l')),
              seg(p, at('thigh_r'), at('calf_r')),
              seg(p, at('calf_l'), at('foot_l')),
              seg(p, at('calf_r'), at('foot_r')),
            );
          }
      }
      o.blades.push(near);
    }
  // the same moment twice
  const snap = () => {
    start();
    P.calm = 9;
    lab.step(700);
    run(60);
    lab.step(50);
    return JSON.stringify(J.map(j => at(j).toArray()));
  };
  o.same = snap() === snap();
  start();
  return o;
};
export const alone = () => {
  const h = lab.hero,
    out = h.pose,
    t = performance.now();
  for (let i = 0; i < 4000; i++) {
    h.poise.step(0, h.pos, false, 0);
    h.poise.sample(i / 120, out);
    h.poise.spin(0);
  }
  const ms = (performance.now() - t) / 4000;
  lab.world.reset();
  return ms;
};
const cm = x => (x * 100).toFixed(1),
  most = (l, f) => l.reduce((a, b) => (f(b) > f(a) ? b : a));
export function judge(o, ok, fast, t) {
  for (const foe of [0, 9]) {
    const l = o.stops.filter(s => s.foe === foe),
      name = foe ? 'stopping near a thrall' : 'stopping',
      say = (s, x) => `${x} after ${s.after} steps`;
    ok(
      `${name}: she ends up ${foe ? 'on her guard' : 'at ease'}`,
      l.every(s => s.wary === !!foe),
    );
    const m = most(l, s => s.moves),
      b = most(l, s => s.back),
      r = most(l, s => (s.rest < 0 ? 999 : s.rest)),
      s = most(l, s => s.slide);
    ok(`${name}: two steps at any moment, no more`, m.moves <= 2, say(m, m.moves));
    ok(`${name}: neither foot goes back by more than 12 cm`, b.back < 0.12, say(b, cm(b.back)));
    ok(`${name}: she stands within half a second`, r.rest >= 0 && r.rest <= 60, say(r, r.rest));
    ok(`${name}: a foot that is down stays there`, s.slide < 0.03, say(s, cm(s.slide)));
  }
  ok('at ease she stands upright', !o.ease.wary && o.ease.bent < 10 && o.ease.hips > 0.9, `${o.ease.bent.toFixed(1)}°, ${cm(o.ease.hips)}`);
  ok(
    'on her guard she is lower',
    o.guard.wary && o.guard.bent < 25 && o.guard.hips < 0.85,
    `${o.guard.bent.toFixed(1)}°, ${cm(o.guard.hips)}`,
  );
  ok('and stays on it until he is well away', o.keeps && !o.ways['he goes'].wary);
  for (const [name, w] of Object.entries(o.ways)) {
    ok(`${name}: she steps into her stance`, w.began !== false && w.rest >= 0 && w.moves <= 2, `${w.moves} steps, rest ${w.rest}`);
    ok(`${name}: feet that are down stay there`, w.slide < 0.05, cm(w.slide));
    ok(`${name}: no joint jumps`, w.jump < 0.03, `${cm(w.jump)} cm, ${w.who}`);
  }
  const r = o.round;
  ok('passing the time: she puts her weight on the other leg twice', r.moves === 4, r.moves);
  ok('passing the time: her feet stay where they are', r.slide < 0.06, cm(r.slide));
  ok('passing the time: no joint jumps', r.jump < 0.012, `${cm(r.jump)} cm, ${r.who}`);
  ok('she spins her knife, and it lies in her hand as before', r.spun > 1 && r.held === 0, `${r.spun.toFixed(2)} ${r.held}`);
  for (const [name, b] of Object.entries(o.breaks)) {
    ok(`${name}: the knife is back in her hand`, b.held === 0, b.held.toFixed(3));
    const plain = o.breaks[name.split(' during')[0] + ' during nothing'].jump;
    ok(`${name}: no joint jumps more than otherwise`, b.jump < plain + 0.015, `${cm(b.jump)} cm, ${b.who}, otherwise ${cm(plain)}`);
    if (name.startsWith('running')) ok(`${name}: she sets off just as fast`, Math.abs(b.went - o.went) < 1e-6, cm(b.went));
  }
  ok(
    'her blades stay out of her body',
    o.blades.every(x => x > 0.07),
    o.blades.map(cm).join(' '),
  );
  ok('the same moment twice is the same', o.same);
  fast('standing costs less than .05 ms', t < 0.05, t.toFixed(4) + ' ms');
}
