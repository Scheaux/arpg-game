// Running and walking: steps that fit the ground, starts, stops and turns, feet that hold (docs/walking-plan.md, steps 1 to 3)
export const page = '';
export const run = () => {
  const W = lab.world,
    h = lab.hero,
    E = lab.enemies,
    e = E[0],
    V = h.pos.constructor,
    dt = 1 / 120,
    J = ['pelvis', 'spine_03', 'Head', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'hand_l', 'hand_r'];
  lab.ui.setMode('play');
  const start = () => {
    h.pos.set(-20, 0, 6);
    h.yaw = Math.PI / 2;
    W.reset();
    W.fight.on = false;
    E.forEach((q, i) => q.pos.set(80, 0, i * 3));
  };
  const low = (a, s) =>
    Math.min(
      a.rig.pos('foot_' + s, new V()).y - 0.06,
      a.rig.pos('ball_' + s, new V()).y - 0.012,
      a.rig.pos('ball_leaf_' + s, new V()).y + 0.02,
    );
  /** n steps with each(i) before every one: how far feet slide along the ground, and how far joints move in one, seen from her. own: and turned with her */
  const go = (a, n, each, skip = 0, own = false) => {
    const o = { slide: 0, way: 0, steps: 0, air: 0, hips: 0, jump: 0, who: '', move: 0, what: '', n: 0, stretch: 0 },
      was = W.onEvent,
      feet = {},
      at = {},
      mv = {};
    let top = 0,
      bottom = 9,
      from = null;
    W.onEvent = (x, p, power, who) => x === 'step' && (who ?? h) === a && o.steps++;
    for (let i = 0; i < n; i++) {
      each(i);
      lab.step(1);
      if (i < skip) o.steps = 0;
      for (const j of J) {
        const p = a.rig.pos(j, new V()).sub(a.pos);
        if (own) p.applyAxisAngle(new V(0, 1, 0), -a.yaw);
        if (at[j]) {
          const m = p.clone().sub(at[j]),
            c = mv[j] ? m.distanceTo(mv[j]) : 0;
          if (i >= skip && c > o.jump) [o.jump, o.who] = [c, `${j} in step ${i}`];
          if (i >= skip && m.length() > o.move) [o.move, o.what] = [m.length(), `${j} in step ${i}`];
          mv[j] = m;
        }
        at[j] = p;
      }
      let down = 0;
      for (const s of ['l', 'r']) {
        const b = a.rig.pos('ball_' + s, new V()),
          on = low(a, s) < 0.015;
        if (on) down++;
        if (on && feet[s] && i >= skip) o.slide += Math.hypot(b.x - feet[s].x, b.z - feet[s].z);
        feet[s] = on ? b : null;
        const hip = a.rig.pos('thigh_' + s, new V()),
          knee = a.rig.pos('calf_' + s, new V()),
          foot = a.rig.pos('foot_' + s, new V());
        if (i >= skip) o.stretch = Math.max(o.stretch, hip.distanceTo(foot) / (hip.distanceTo(knee) + knee.distanceTo(foot)));
      }
      if (i >= skip) {
        const y = a.rig.pos('pelvis', new V()).y;
        top = Math.max(top, y);
        bottom = Math.min(bottom, y);
        o.n++;
        if (!down) o.air++;
        if (from) o.way += a.pos.distanceTo(from);
      }
      from = a.pos.clone();
    }
    W.onEvent = was;
    o.hips = top - bottom;
    return o;
  };
  const o = { steady: [], changes: {} };
  for (const v of [2, 3.5, 5.4]) {
    start();
    o.steady.push({ v, ...go(h, v > 5 ? 1080 : 480, () => h.wish.set(v, 0, 0), 120) });
  }
  start();
  o.curve = go(h, 480, i => h.wish.set(5.4 * Math.cos(i * 0.015), 0, 5.4 * Math.sin(i * 0.015)), 120);
  o.start = [0, 90, 180, 270].map(d => {
    start();
    h.yaw = 0;
    lab.step(60);
    const a = (d * Math.PI) / 180;
    return { d, ...go(h, 48, () => h.wish.set(5.4 * Math.sin(a), 0, 5.4 * Math.cos(a))) };
  });
  // another key at any moment: every 1/60 s of a whole round of the clip, and just after setting off
  const kinds = { stop: [0, 0], about: [-5.4, 0], side: [0, 5.4] };
  for (const [name, [x, z]] of Object.entries(kinds)) {
    const l = [];
    for (let k = 0; k < 60; k++) {
      start();
      lab.step(10);
      const n = k < 16 ? 2 + k * 2 : 120 + (k - 16) * 2;
      for (let i = 0; i < n; i++) {
        h.wish.set(5.4, 0, 0);
        lab.step(1);
      }
      // two steps more the same way, so that the first change counts
      l.push({ after: n, ...go(h, 72, i => (i < 2 ? h.wish.set(5.4, 0, 0) : h.wish.set(x, 0, z))) });
    }
    o.changes[name] = l;
  }
  // a blow or a leap may cut in at any moment of them
  o.cut = [];
  for (const [name, [x, z]] of Object.entries(kinds))
    for (let k = 0; k < 12; k++)
      for (const act of ['blow', 'roll']) {
        start();
        lab.step(10);
        for (let i = 0; i < 126; i++) {
          h.wish.set(5.4, 0, 0);
          lab.step(1);
        }
        const r = go(
          h,
          60,
          i => {
            h.wish.set(x, 0, z);
            if (i !== 1 + k * 3) return;
            if (act === 'blow') W.attack(new V(h.pos.x + 9, 0, h.pos.z));
            else W.press('shadow', { at: new V(h.pos.x + 3, 0, h.pos.z + 2), who: null });
          },
          0,
          true,
        );
        W.release();
        o.cut.push({ act, name: `${act} ${k * 3} steps into ${name}`, jump: r.jump, who: r.who, move: r.move, what: r.what });
      }
  // the way she goes is not the legs' business: the same run as before there were any
  start();
  const way = [];
  for (let i = 0; i < 600; i++) {
    const a = Math.floor(i / 75) * 2.1;
    if (i % 150 < 110) h.wish.set(5.4 * Math.cos(a), 0, 5.4 * Math.sin(a));
    else h.wish.set(0, 0, 0);
    lab.step(1);
    way.push(h.pos.x, h.pos.z, h.yaw);
  }
  o.way = way.reduce((s, x) => (s * 31 + Math.round(x * 1e6)) % 1e12, 0);
  // thralls: the good foot, while it stands
  o.thralls = E.slice(0, 3).map(q => {
    start();
    q.pos.set(-20, 0, 0);
    q.yaw = Math.PI / 2;
    const s = q.legs.clip.endsWith('_L') ? 'r' : 'l';
    let slide = 0,
      way = 0,
      p = null;
    const r = go(q, 720, i => {
      if (i > 240) {
        const F = q.legs.feet.find(F => F.side === s),
          b = q.rig.pos('ball_' + s, new V());
        if (F.down && p) slide += Math.hypot(b.x - p.x, b.z - p.z);
        p = F.down ? b : null;
        way += q.vel.length() * dt;
      }
      q.go.set(1, 0, 0);
    });
    q.go.set(0, 0, 0);
    return { slide: slide / way, steps: r.steps };
  });
  // standing still
  start();
  lab.step(240);
  o.off = [h, e].map(a => a.legs.mode + a.legs.step(dt, 0));
  // the same moment twice
  const snap = () => {
    start();
    for (let i = 0; i < 200; i++) {
      h.wish.set(i < 140 ? 5.4 : -5.4, 0, i % 50 < 25 ? 0 : 3);
      lab.step(1);
    }
    return JSON.stringify(J.map(j => h.rig.pos(j, new V()).toArray()));
  };
  o.same = snap() === snap();
  start();
  return o;
};
export const alone = () => {
  const h = lab.hero,
    W = lab.world;
  W.reset();
  for (let i = 0; i < 200; i++) {
    h.wish.set(5.4, 0, 0);
    lab.step(1);
  }
  const L = h.legs,
    t = performance.now();
  for (let i = 0; i < 4000; i++) L.step(0, 1);
  const ms = (performance.now() - t) / 4000;
  W.reset();
  return ms;
};
const cm = x => (x * 100).toFixed(1),
  most = (l, f) => l.reduce((a, b) => (f(b) > f(a) ? b : a));
// how far a joint may move in one step of 1/120 s, cm: as far as it did before there were legs (measured in the same way: 6.5, 8.4, 26.3,
// 7.9, 21.5, 26.1), and how much that may change from one step to the next (before: 4.1, 4.9, 23.2, 4.2, 13.7, 20.9). A foot that really
// stands comes to a stop when it lands and is pulled off the ground later, which is why the second is a little more in three of them
const MOST = { steady: [6.5, 5.5], stop: [8.6, 4.9], about: [20, 18], side: [7.9, 7.5], blow: [21.7, 14.5], roll: [26.1, 20.9] };
export function judge(o, ok, fast, t, say) {
  const calm = (name, l, where) => {
    const a = most(l, s => s.move),
      b = most(l, s => s.jump);
    ok(
      `${name}: no joint moves further in one step than it did before`,
      a.move * 100 <= MOST[name][0],
      `${cm(a.move)} cm, ${a.what} ${where(a)}`,
    );
    ok(`${name}: nor does any jump`, b.jump * 100 <= MOST[name][1], `${cm(b.jump)} cm, ${b.who} ${where(b)}`);
  };
  const full = o.steady.at(-1),
    rate = (full.steps / full.n) * 120;
  ok('at full speed she takes 2.7 to 3.2 steps a second', rate >= 2.7 && rate <= 3.2, rate.toFixed(2));
  ok('her hips go up and down by 12 cm at most', full.hips <= 0.12, cm(full.hips));
  ok('both feet are in the air for half of the time at most', full.air / full.n <= 0.5, Math.round((full.air / full.n) * 100) + '%');
  for (const s of o.steady) ok(`her feet hold at ${s.v} m/s`, s.slide / s.way < 0.01, cm(s.slide / s.way) + ' cm for each metre');
  ok('and in a curve', o.curve.slide / o.curve.way < 0.01, cm(o.curve.slide / o.curve.way));
  const long = most([...o.steady, o.curve, ...o.start, ...Object.values(o.changes).flat()], s => s.stretch);
  ok('a leg is never fully stretched', long.stretch < 0.995, long.stretch.toFixed(4));
  const st = most(o.start, s => s.slide);
  ok('setting off, whichever way she looks, her feet slide less than 10 cm', st.slide < 0.1, `${cm(st.slide)} at ${st.d}°`);
  for (const [name, l] of Object.entries(o.changes)) {
    const a = most(l, s => s.slide);
    ok(`${name}: feet slide less than 10 cm at any moment`, a.slide < 0.1, `${cm(a.slide)} after ${a.after} steps`);
    calm(name, l, s => `after ${s.after}`);
  }
  for (const act of ['blow', 'roll'])
    calm(
      act,
      o.cut.filter(s => s.act === act),
      s => s.name,
    );
  calm('steady', [full], () => '');
  ok('she goes where she went before', o.way === -513477149150, o.way);
  o.thralls.forEach((s, i) => ok(`thrall ${i + 1}: his good foot holds`, s.slide < 0.01, cm(s.slide) + ' cm for each metre'));
  ok(
    'nothing is done while they stand',
    o.off.every(x => x === 'offfalse'),
    o.off.join(' '),
  );
  ok('the same moment twice is the same', o.same);
  fast('legs cost less than .05 ms', t < 0.05, t.toFixed(4) + ' ms');
}
