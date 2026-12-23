// Losing limbs while alive: what it takes, that only that limb comes off, and how he goes on without it.
export const page = '&look=castle&q=low';
export const run = () => {
  const o = {},
    W = lab.world,
    P = lab.pieces,
    h = lab.hero,
    E = lab.enemies,
    e = E[0],
    V = h.pos.constructor,
    ev = [],
    home = e.homeYaw;
  let n = 0;
  W.onEvent = x => ev.push([x, n]);
  const count = x => ev.filter(q => q[0] === x).length,
    step = k => {
      for (let i = 0; i < k; i++) {
        n++;
        lab.step(1);
      }
    },
    start = (d = 1, on = true) => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      W.fight.on = on;
      E.slice(1).forEach((q, i) => q.pos.set(80, 0, i * 3));
      h.pos.set(0, 0, d);
      h.yaw = Math.PI;
      e.yaw = e.homeYaw = 0;
      ev.length = n = 0;
    },
    until = (f, most = 1200) => {
      for (let i = 0; i < most && !f(); i++) step(1);
      return f();
    },
    blow = () => {
      W.attack(e.pos, e);
      W.release();
    },
    ends = ['hand_l', 'hand_r', 'foot_l', 'foot_r'],
    /** Which of these are still on a body */
    has = (b, of = [...ends, 'Head', 'pelvis', 'spine_03']) => {
      const at = of.map(x => P.names.indexOf(x)),
        seen = of.map(() => false);
      for (let i = 0; i < b.joint.length; i++) if (b.weight[i] > 0.5) at.forEach((j, k) => j === b.joint[i] && (seen[k] = true));
      return of.filter((_, k) => seen[k]);
    },
    take = (i, normal = new V(0.2, 1, 0.1), push = new V(1, 0.5, 0)) => {
      const at = e.rig.pos(['lowerarm_l', 'lowerarm_r', 'calf_l', 'calf_r'][i], new V());
      W.maim(e, i, 999, at, normal.normalize(), push);
      step(2);
    };
  // Any limb, in any pose, from any side: it comes off, and nothing else does
  let seed = 3;
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  o.tried = 0;
  o.wrong = [];
  for (let k = 0; k < 36; k++) {
    start(6);
    e.mind.after = true;
    step(40 + Math.floor(r() * 150));
    if (k % 3 === 0) {
      h.pos.copy(e.pos).z += 1;
      until(() => e.strike > 0.1 + r() * 0.8, 300);
    }
    const i = k % 4,
      m = new V(r() - 0.5, r() * 0.8, r() - 0.5);
    take(i, m);
    o.tried++;
    const left = has(e.body ?? P.whole),
      off = e.loose.flatMap(l => has(l.body));
    if (
      !e.alive ||
      e.down ||
      left.join() !== [...ends, 'Head', 'pelvis', 'spine_03'].filter(x => x !== ends[i]).join() ||
      off.join() !== ends[i] ||
      e.loose.length !== 1
    )
      o.wrong.push(`${ends[i]} ${m.toArray().map(x => x.toFixed(2))}: left ${left}, off ${off} in ${e.loose.length}, alive ${e.alive}`);
  }
  // It adds up: two rising cuts take his left arm, and he strikes with the other one
  start();
  step(5);
  blow();
  step(80);
  o.first = [e.lost.some(Boolean), e.wear[0]];
  blow();
  until(() => count('limb'), 90);
  o.second = [e.lost.join(), e.hp, e.alive, e.loose.length];
  h.hp = 100;
  until(() => count('hurt'));
  o.right = 100 - h.hp;
  // Without his right arm the left one strikes, as far and as hard
  const reach = (...gone) => {
    start(1.05);
    gone.forEach(i => take(i));
    h.hp = 100;
    let far = 0;
    until(() => e.strike >= 0);
    while (e.strike >= 0) {
      const p = e.rig.pos(gone.includes(1) ? 'hand_l' : 'hand_r', new V()).sub(e.pos);
      if (p.y > 0.7) far = Math.max(far, p.dot(e.forward(new V())));
      step(1);
    }
    return [100 - h.hp, far];
  };
  o.arms = [reach(), reach(1), reach(0, 1)];
  // Twice through him: a leg comes off, he goes down but not out, and crawls to her
  start();
  h.pos.set(-1.5, 0, 0);
  for (const x of [5.4, -5.4]) {
    h.wish.set(x, 0, 0);
    W.press('shadow', { at: e.pos, who: e });
    step(2);
    h.wish.set(0, 0, 0);
    step(100);
  }
  o.rolls = [e.crawls, e.alive, e.down, e.hp];
  const from = e.pos.distanceTo(h.pos.set(0, 0, 4));
  let low = 9,
    top = 0,
    hips = 0;
  h.hp = 1e6;
  step(60);
  ev.length = n = 0;
  for (let i = 0; i < 1500 && !count('hurt'); i++) {
    step(1);
    for (const b of ['hand_l', 'hand_r', 'foot_l', 'foot_r', 'Head', 'pelvis']) low = Math.min(low, e.rig.pos(b, new V()).y);
    top = Math.max(top, e.rig.pos('Head', new V()).y);
    hips = Math.max(hips, e.rig.pos('pelvis', new V()).y);
  }
  o.crawl = { from, to: e.pos.distanceTo(h.pos), low, top, hips, hit: count('hurt'), time: n / 120 };
  // Her blade comes down to him, and he can be cut apart there
  o.deep = [];
  h.pos.copy(e.pos).z += 1.7;
  h.yaw = Math.PI;
  W.fight.on = false;
  e.hp = 300;
  const parts = e.loose.length;
  for (let i = 0; i < 260 && e.alive; i++) {
    const t = h.blowT,
      b = h.blow;
    if (h.blow < 2) W.attack(e.pos, e);
    step(1);
    if (h.swing && h.blow === b && t < h.swing.hit && h.blowT >= h.swing.hit) o.deep.push(h.tip(new V()).y);
  }
  step(20);
  o.killed = [e.alive, e.loose.length - parts];
  // Nothing left to reach her with
  start(3);
  take(3);
  take(0);
  o.helpless = [e.alive];
  take(1);
  o.helpless.push(e.alive);
  step(300);
  o.helpless.push(e.corpse.at.y);
  // Whole again when he comes back
  h.pos.set(0, 0, 6);
  until(() => e.alive, 900);
  o.back = [e.crawls, e.lost.some(Boolean), e.wear.join(), has(e.body ?? P.whole).length, !e.main];
  // The gore setting
  o.gore = [0, 1].map(g => {
    start();
    W.gore = g;
    [0, 1, 2, 3].forEach(i => take(i));
    W.gore = 2;
    return e.alive && !e.crawls && !e.lost.some(Boolean) && !e.loose.length;
  });
  // How evenly he goes down, crawls and strikes from the ground
  const joints = ['pelvis', 'Head', 'hand_r', 'hand_l', 'foot_l'];
  start(1.5);
  take(3);
  o.jerk = joints.map(() => [0, 0]);
  let a, va;
  for (let i = 0; i < 900; i++) {
    const was = W.stop;
    step(1);
    const b = joints.map(x => e.rig.pos(x, new V()));
    if (W.stop > 0 || was > 0) {
      a = b;
      continue;
    }
    const vb = a && b.map((p, k) => p.clone().sub(a[k]));
    if (va) vb.forEach((x, k) => x.distanceTo(va[k]) > o.jerk[k][0] && (o.jerk[k] = [x.distanceTo(va[k]), i]));
    a = b;
    va = vb;
  }
  o.grabs = count('claw');
  // The same twice
  const play = () => {
    start();
    step(5);
    blow();
    step(80);
    blow();
    step(90);
    take(2);
    step(400);
    return JSON.stringify([h.pos.toArray(), h.hp, e.pos.toArray(), [...e.pose.q], e.wear, P.parts().map(l => [...l.bones])]);
  };
  o.same = play() === play();
  e.homeYaw = home;
  lab.ui.setMode('lab');
  W.onEvent = () => {};
  return o;
};
export const judge = (o, ok) => {
  ok(
    'limbs: any limb comes off in any pose, and only that',
    !o.wrong.length,
    `${o.tried - o.wrong.length} of ${o.tried} ${o.wrong.slice(0, 4).join(' | ')}`,
  );
  ok(
    'limbs: blows add up, the second one takes his arm and he lives',
    !o.first[0] && o.first[1] === 60 && o.second.join('|') === 'true,false,false,false|180|true|1',
    `${o.first} ${o.second.join('|')}`,
  );
  ok(
    'limbs: he strikes with the arm he still has',
    o.right === 14 && o.arms[1][0] === 14 && Math.abs(o.arms[0][1] - o.arms[1][1]) < 0.05,
    JSON.stringify(o.arms),
  );
  ok('limbs: without arms it hurts less', o.arms[2][0] === 8, String(o.arms[2][0]));
  ok('limbs: rolling through him twice takes a leg, and he goes on', o.rolls.join() === 'true,true,false,300', o.rolls.join());
  const c = o.crawl;
  ok(
    'limbs: he crawls to her and strikes from the ground',
    c.from > 3 && c.to < 1.7 && c.hit === 1 && c.top > 0.2 && c.top < 0.75 && c.hips < 0.35 && c.low > 0.02,
    `${c.from.toFixed(1)} m, ${c.time.toFixed(1)} s, head below ${c.top.toFixed(2)} m, lowest ${(c.low * 100).toFixed(1)} cm`,
  );
  ok('limbs: her blade comes down to him', o.deep.length >= 3 && Math.max(...o.deep) < 0.5, o.deep.map(x => x.toFixed(2)).join() + ' m');
  ok('limbs: dying on the ground he is cut apart too', !o.killed[0] && o.killed[1] >= 2, o.killed.join());
  ok('limbs: with nothing left to reach her he dies', o.helpless[0] && !o.helpless[1] && o.helpless[2] < 0.35, o.helpless.join());
  ok('limbs: he comes back whole', o.back.join() === 'false,false,0,0,0,0,7,true', o.back.join());
  ok('limbs: with gore off or blood only they stay on', o.gore.every(Boolean), String(o.gore));
  ok(
    'limbs: going down, crawling and striking there is even',
    o.grabs > 0 && o.jerk.every(([x], i) => x < [0.06, 0.1, 0.2, 0.2, 0.1][i]),
    o.jerk.map(([x, i]) => `${(x * 100).toFixed(1)} at ${i}`).join(', '),
  );
  ok('limbs: the same input gives the same', o.same);
};
