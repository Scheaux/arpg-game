// The guards: one comes to fetch her, the others watch, then they fight, and the last one may run. They are alive: they do not go on without an arm, and do not come back.
export const page = '&look=castle&q=low&foes=guards';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    L = lab.level,
    E = lab.enemies.slice(0, 3),
    [e, lit, other] = E,
    V = h.pos.constructor;
  let ev = [],
    said = [];
  W.onEvent = (x, at, power, who) => ev.push([x, W.time, who]);
  W.onSay = x => said.push([x, W.time]);
  const first = x => ev.find(q => q[0] === x)?.[1] ?? -1,
    step = (k, f = () => {}) => {
      for (let i = 0; i < k; i++) {
        f(i);
        lab.step(1);
      }
    },
    start = (x, z) => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      W.fight.on = true;
      lab.enemies.slice(3).forEach((q, i) => q.pos.set(80, 0, i * 3));
      h.pos.set(x, 0, z);
      ev = [];
      said = [];
    },
    mood = () => W.fight.guards.mood(0),
    until = (f, s = 10) => {
      for (let i = 0; i < s * 120 && !f(); i++) lab.step(1);
      return f();
    };
  o.first = E.map(q => [q.kind.id, q.hp, q.name, Object.keys(q.held).join()]);
  // From everywhere around: how long until he is in reach, and who comes
  o.reach = [];
  for (const [x, z] of [
    [-6.4, 3],
    [-3.5, 3],
    [-2, 1.4],
    [-5, -2],
    [-6.8, 0.4],
  ]) {
    start(x, z);
    if (!until(() => mood() !== 'calm', 1)) {
      o.reach.push([x, z, 'nobody saw her']);
      continue;
    }
    const who = W.fight.guards.bands.get(0).first,
      rest = E.filter(q => q !== who),
      at = rest.map(q => q.pos.clone()),
      t = W.time,
      far = who.pos.distanceTo(h.pos);
    until(() => who.pos.distanceTo(h.pos) < 1.5, 5);
    const when = W.time - t;
    until(() => mood() === 'earnest', 5);
    o.reach.push([
      far,
      when,
      Math.max(...rest.map((q, i) => q.pos.distanceTo(at[i]))),
      100 - h.hp,
      !!who.held.torch,
      said.map(q => q[0]).join(),
    ]);
  }
  // She strikes first: he feels it, and it costs her nothing
  start(-3.5, 3);
  until(() => e.pos.distanceTo(h.pos) < 1.6);
  W.attack(e.pos);
  until(() => first('slash') >= 0, 1);
  step(12);
  o.early = [first('slash') - first('swing'), e.hp, h.hp, mood()];
  // He falls: the others come
  until(() => mood() === 'earnest', 2);
  const n = [];
  step(120 * 4, i => {
    if (i % 5 === 0 && e.alive) W.attack(e.pos);
    n.push(E.slice(1).filter(q => q.strike >= 0).length);
  });
  o.fell = [e.alive, said.map(q => q[0]).join(), E.slice(1).map(q => q.pos.distanceTo(h.pos)), first('claw')];
  // What he held lies on the ground, flat, and stays there
  const lying = q => [q.lies, q.thing.position.y, Math.abs(new V(0, 1, 0).applyQuaternion(q.thing.quaternion).y)];
  o.sword = lying(e.held.sword);
  const was = e.held.sword.thing.position.clone();
  step(120);
  o.stays = e.held.sword.thing.position.distanceTo(was);
  step(120 * 4);
  o.back = e.deadT > 4.4 && !e.alive;
  // In one piece he goes down, and nowhere else
  o.falls = [];
  for (const stance of ['', 'ready']) {
    start(-60, 0);
    W.fight.on = false;
    e.stance = stance;
    step(60);
    e.hit({ dir: new V(0, 0, -1), damage: 999, knock: 1, bend: 0.3, clip: 'Hit_Chest' });
    let top = 0;
    step(300, () => (top = Math.max(top, e.loose[0]?.at.y ?? 0)));
    o.falls.push([top, e.loose[0].at.y, e.loose.length]);
  }
  // An arm off is the end of him
  const cloth = h.cloak.step;
  start(-3.5, 3);
  other.pos.set(-3.5, 0, 4.2);
  other.yaw = Math.PI;
  step(2);
  const p = other.rig.pos('lowerarm_r', new V());
  W.maim(other, 1, 999, p, new V(1, 0.2, 0).normalize(), new V(0, 0, 1));
  step(12);
  o.arm = [[...other.lost], other.alive];
  step(60);
  o.armless = [other.alive, other.crawls];
  // The torch goes out on the ground
  start(-3.5, 3);
  step(3);
  lit.hit({ dir: new V(0, 0, -1), damage: 999, knock: 2, bend: 0.3, clip: 'Hit_Chest' });
  step(120 * 3);
  lab.draw();
  const f = lab.casting.lit[0];
  o.torch = [lying(f.held), f.light.i];
  step(120 * 4);
  lab.draw();
  o.out = [f.light.i, f.flame.visible];
  // Whole fights, with her standing there and hitting whoever is close: nothing jumps, it is the same again, and now and then one gets away or parries
  const joints = ['pelvis', 'Head', 'hand_r', 'hand_l', 'foot_l', 'foot_r'];
  const fight = (seed, look) => {
    start(-3.5 + seed * 0.13, 3 - seed * 0.09);
    let a,
      va,
      worst = [0],
      hard = 0,
      stuck = 0;
    for (let i = 0; i < 120 * 14; i++) {
      const near = E.filter(q => q.alive).sort((x, y) => x.pos.distanceTo(h.pos) - y.pos.distanceTo(h.pos))[0];
      if (i > 240 + seed * 7 && i % 11 === 0 && near && h.hp > 0 && near.pos.distanceTo(h.pos) < 2.4) W.attack(near.pos);
      const frozen = W.stop > 0;
      lab.step(1);
      if (!look) continue;
      const b = E.map(q => (q.alive && !q.gone ? joints.map(x => q.rig.pos(x, new V())) : undefined));
      // a blow itself is sudden
      if (!frozen && W.stop <= 0 && a && !E.some(q => q.flinch >= 0 && q.flinch < 0.05)) {
        const vb = b.map((r, k) => r && a[k] && r.map((x, j) => x.clone().sub(a[k][j])));
        if (va)
          vb.forEach((r, k) =>
            r?.forEach((x, j) => {
              const d = va[k] ? x.distanceTo(va[k][j]) : 0;
              if (E[k].strike < 0 ? d > worst[0] : d > hard)
                E[k].strike >= 0 ? (hard = d) : (worst = [d, joints[j], k, W.time.toFixed(2), E[k].mode]);
            }),
          );
        va = vb;
        for (const q of E) if (q.alive && !L.inside(q.pos.x, q.pos.z)) stuck++;
      } else va = undefined;
      a = b;
    }
    return {
      end: [W.escaped, h.hp, ...E.map(q => [q.hp, q.pos.x, q.pos.z])]
        .flat()
        .map(x => x.toFixed(4))
        .join(),
      worst,
      hard,
      stuck,
      away: W.escaped,
      ran: said.some(q => q[0] === 'away'),
      parried: ev.some(q => q[0] === 'block'),
      lines: said.length,
    };
  };
  o.fights = [0, 1, 2].map(s => fight(s, true));
  h.cloak.step = () => {};
  for (let s = 3; s < 14; s++) o.fights.push(fight(s));
  h.cloak.step = cloth;
  o.again = fight(1).end === o.fights[1].end;
  // Left alone, the last one who runs is gone and counted
  start(-3.5, 3);
  until(() => mood() === 'earnest', 6);
  const B = W.fight.guards.bands.get(0);
  B.watch = 0;
  B.asked = true;
  for (const q of [e, lit]) q.hit({ dir: new V(0, 0, -1), damage: 999, knock: 2, bend: 0.3, clip: 'Hit_Chest' });
  B.runs = other;
  B.exit = W.fight.guards.way(W, other);
  const t0 = W.time;
  until(() => other.gone, 25);
  o.run = [other.gone, W.escaped, W.time - t0, other.group.visible];
  return o;
};
export const judge = (o, ok) => {
  ok(
    'they are guards, with sword and torch',
    o.first.every(q => q[0] === 'guard') && o.first[1][3] === 'sword,torch',
    JSON.stringify(o.first),
  );
  ok(
    'the first one is in reach within two seconds, from everywhere',
    o.reach.every(r => r[1] <= 2),
    o.reach.map(r => `${(+r[0]).toFixed(1)} m: ${(+r[1]).toFixed(2)} s`).join(', '),
  );
  ok(
    'the others stay where they are and watch',
    o.reach.every(r => r[2] < 0.05),
    o.reach.map(r => (+r[2]).toFixed(3)).join(),
  );
  ok(
    'one with a free hand comes, says one line, and has her by the collar without hurting her much',
    o.reach.every(r => !r[4] && r[5] === 'thief' && r[3] > 0 && r[3] <= 6),
    JSON.stringify(o.reach.map(r => r.slice(3))),
  );
  ok(
    'she strikes first: it works as always and costs her nothing',
    o.early[0] < 0.3 && o.early[1] < 240 && o.early[2] === 100 && o.early[3] === 'earnest',
    JSON.stringify(o.early),
  );
  ok('he falls: the others come', !o.fell[0] && o.fell[1].includes('earnest') && Math.min(...o.fell[2]) < 2.7, JSON.stringify(o.fell));
  ok(
    'his sword lies flat on the ground and stays there',
    o.sword[0] && o.sword[1] < 0.06 && o.sword[2] < 0.12 && o.stays < 1e-6,
    JSON.stringify([o.sword, o.stays]),
  );
  ok('he does not come back', o.back);
  ok(
    'in one piece he falls down and nowhere else',
    o.falls.every(f => f[0] < 1.15 && f[1] < 0.45 && f[2] === 1),
    JSON.stringify(o.falls),
  );
  ok(
    'without an arm he is dead, and does not crawl',
    o.arm[0].some(Boolean) && !o.arm[1] && !o.armless[0] && !o.armless[1],
    JSON.stringify([o.arm, o.armless]),
  );
  ok(
    'a torch burns on for a moment on the ground, then goes out',
    o.torch[0][0] && o.torch[1] > 0 && o.out[0] === 0 && !o.out[1],
    JSON.stringify([o.torch, o.out]),
  );
  const F = o.fights,
    worst = F.reduce((a, f) => (f.worst[0] > a[0] ? f.worst : a), [0]);
  ok(
    'no joint jumps in three whole fights, but for the moment he is hit, and a sword swings no harder than a sword',
    worst[0] < 0.045 && Math.max(...F.slice(0, 3).map(f => f.hard)) < 0.08,
    JSON.stringify([...worst, 'in a strike', F.slice(0, 3).map(f => +f.hard.toFixed(3))]),
  );
  ok(
    'nobody leaves the ground there is',
    F.every(f => !f.stuck),
    F.map(f => f.stuck).join(),
  );
  ok('the same fight ends the same', o.again);
  const some = k => F.filter(f => f[k]).length;
  ok(
    'sometimes the last one runs, sometimes he does not',
    some('ran') > 0 && some('ran') < F.length,
    `${some('ran')} of ${F.length}, ${some('away')} got away`,
  );
  ok('now and then one catches her blade', some('parried') > 0 && some('parried') < F.length, `in ${some('parried')} of ${F.length}`);
  ok(
    'nobody talks much',
    F.every(f => f.lines <= 3),
    F.map(f => f.lines).join(),
  );
  ok('who gets away is gone, and counted', o.run[0] && o.run[1] === 1 && !o.run[3], JSON.stringify(o.run));
};
