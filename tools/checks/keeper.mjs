// The gravekeeper: he does not care about her until she hits him, his strikes can be seen coming and do what they should, he is on nobody's
// side, his lantern breaks at half his health, and at the end he is on his knees and not dead.
export const page = '&look=castle&q=low&foes=keeper&hero=tace';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    [e, ...dead] = lab.enemies,
    K = W.fight.minds[0],
    V = h.pos.constructor,
    step = (n, f = () => {}) => {
      for (let i = 0; i < n; i++) {
        f(i);
        lab.step(1);
      }
    },
    said = [];
  let ev = [];
  W.onSay = id => said.push(id);
  W.onEvent = (n, at, p, who) => ev.push([n, W.time, who]);
  const start = () => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      W.fight.on = true;
      ev = [];
      dead.forEach((q, i) => q.pos.set(-7 + i, 0, 6));
      dead.forEach(q => q.home.copy(q.pos));
    },
    poke = (d = 1) => e.hit({ dir: new V(0, 0, -1), damage: d, knock: 1, bend: 0.3, clip: 'Hit_Chest' }),
    /** In the middle of the way, awake, and told to do nothing of his own */ awake = () => {
      start();
      poke();
      step(160);
      e.pos.set(30, 0, 0.4);
      e.yaw = 0;
      K.wait = 99;
      e.strike = -1;
      h.pos.set(30, 0, 2.2);
      h.vel.set(0, 0, 0);
      h.hp = 100;
      step(30, () => (K.wait = 99));
      h.pos.copy(e.pos).add(new V(0, 0, 1.8));
      e.yaw = 0;
    },
    strike = (no, f = () => {}) => {
      awake();
      const hp = h.hp,
        at = h.pos.clone();
      K.target = h.pos;
      e.begin(0.3, no);
      step(330, i => {
        K.wait = 99;
        f(i);
      });
      return [hp - h.hp, h.pos.distanceTo(at)];
    };
  const homes = dead.map(q => q.home.clone());
  // He digs, and does not care
  start();
  h.pos.copy(e.pos).add(new V(-1, 0, 0));
  step(700);
  o.calm = [K.mood, h.hp, said.filter(x => x === 'graves').length, ev.filter(x => x[0] === 'dig').length, W.time];
  // Her first hit ends it
  poke();
  let at = -1;
  step(300, i => at < 0 && K.mood === 'fights' && (at = i / 120));
  o.woken = [at, e.held.lantern.at === e.hands.l];
  // What each of his strikes does
  o.sweep = strike(0);
  o.chop = strike(1);
  o.aside = strike(1, i => i > 75 && i < 125 && (h.pos.x += 0.03) /* she runs 5.4 m/s, this is 3.6 */);
  awake();
  e.begin(0, 1);
  let stuck = 0,
    was = e.held.spade.thing.getWorldPosition(new V());
  const edge = () => new V(0, 1, 0).applyMatrix4((e.held.spade.thing.updateWorldMatrix(true, false), e.held.spade.thing.matrixWorld));
  let low = 9;
  step(325, i => {
    const p = edge();
    if (i > 115 && p.distanceTo(was) < 0.004) stuck++;
    if (i > 100 && i < 200) low = Math.min(low, p.y);
    was = p;
  });
  o.stuck = [stuck / 120, low];
  // Oil: seen on its way, burns for a while, 8 a second
  awake();
  h.pos.z += 3;
  h.hp = 100;
  K.target = h.pos;
  e.begin(0, 2);
  let lands = -1,
    first = -1;
  const from = [];
  step(900, i => {
    K.wait = 99;
    K.oils = 99;
    h.sound = 0;
    if (lands < 0 && K.oil.burning.length) lands = i / 120;
    if (first < 0 && h.hp < 100) first = i / 120;
    if (i === 260 || i === 380) from.push(h.hp);
    e.pos.set(30, 0, -3);
  });
  o.oil = [lands, first, from[0] - from[1], K.oil.burning.length];
  // Half his health
  awake();
  o.before = [K.burning, W.dim];
  e.hp = 740;
  step(400, () => (K.wait = 99));
  o.half = [K.burning, W.dim, e.held.lantern.thing.visible, e.alive];
  // The dead come for both, and what his spade cuts stays down
  start();
  poke();
  step(150);
  e.pos.set(30, 0, 0);
  h.pos.set(-6, 0, 0);
  dead.slice(2).forEach((q, i) => q.pos.set(80, 0, i * 3));
  dead[0].pos.set(33, 0, 1);
  dead[0].home.set(33, 0, 1);
  dead[1].pos.set(27, 0, -1);
  dead[1].home.set(27, 0, -1);
  let prey = false,
    hurt = false;
  const hp0 = e.hp;
  step(3000, () => {
    prey ||= dead[0].prey === e || dead[1].prey === e;
    hurt ||= e.hp < hp0;
  });
  dead[2].pos.set(-4, 0, 6);
  dead[2].home.copy(dead[2].pos);
  o.where = [e.pos.x, dead[0].pos.x, dead[1].pos.x, K.mood, e.hp, dead[0].hp, dead[1].hp];
  o.dead = [prey, dead[0].alive || dead[1].alive, dead[0].buried && dead[1].buried, W.time, h.hp];
  // One she kills comes back
  start();
  dead[2].hit({ dir: new V(0, 0, 1), damage: 999, knock: 1, bend: 0, clip: 'Hit_Chest' });
  h.pos.set(8, 0, 0);
  step(700);
  o.back = dead[2].alive;
  // Her skills on him
  awake();
  let hp = e.hp;
  W.press('cuts', { at: e.pos, who: e });
  step(330, () => (K.wait = 99));
  o.cuts = [hp - e.hp, e.alive, e.loose.length];
  awake();
  hp = e.hp;
  h.pos.z += 2;
  W.press('impale', { at: e.pos, who: e });
  let behind = 0;
  ev = [];
  step(200, i => {
    if (i < 100) K.wait = 99;
    if (i === 90) behind = h.pos.z - e.pos.z;
    if (i === 100) K.wait = 0;
  });
  o.impale = [hp - e.hp, behind, ev.some(x => x[0] === 'swipe')];
  // Nothing comes off him while he fights
  awake();
  for (let i = 0; i < 40; i++) {
    for (let k = 0; k < 4; k++) W.maim(e, k, 200, e.chest(new V()), new V(0, 1, 0), new V(0, 0, 1));
    step(2);
  }
  o.whole = !e.lost.some(x => x) && e.alive;
  // On his knees. Whatever she was about to do does not kill him
  awake();
  e.hp = 30;
  poke(999);
  for (let i = 0; i < 5; i++) {
    step(12);
    poke(999);
  }
  o.knees = [e.alive, K.mood, e.held.spade.at];
  step(200);
  o.still = [e.alive, e.rig.pos('pelvis', new V()).y, e.rig.pos('Head', new V()).y];
  poke(75);
  step(20);
  o.last = [e.alive, e.loose.length];
  // A whole fight with somebody who strikes back: every joint, and that it is a fight
  const J = ['pelvis', 'Head', 'hand_l', 'hand_r', 'foot_l', 'foot_r'],
    fight = watch => {
      start();
      h.pos.copy(e.pos).add(new V(-2, 0, 0));
      let a,
        va,
        jump = [0];
      const n = { swipe: 0, falls: 0 };
      ev = [];
      step(5400, i => {
        if (i % 60 === 0 && e.alive && !h.down && e.knees < 0) W.attack(e.pos, e);
        if (!watch || !e.alive || K.mark.fate) return;
        const p = J.map(x => e.rig.pos(x, new V()));
        if (a) {
          const v = p.map((x, k) => x.clone().sub(a[k]));
          if (va)
            v.forEach((x, k) => {
              const d = x.distanceTo(va[k]);
              if (d > jump[0] && !(e.flinch >= 0 && e.flinch < 0.06)) jump = [d, J[k], i, K.mood, e.strike >= 0 ? e.no : -1];
            });
          va = W.stop > 0 ? undefined : v;
        }
        a = p;
      });
      n.swipe = ev.filter(x => x[0] === 'swipe').length;
      n.falls = ev.filter(x => x[0] === 'fall').length;
      return { jump, n, hp: e.hp, mood: K.mood, sum: [...e.pos.toArray(), h.pos.x, h.hp].map(x => x.toFixed(6)).join() };
    };
  o.fight = fight(true);
  o.again = fight(false).sum === o.fight.sum;
  start();
  o.new = [K.mood, e.hp, W.dim, e.held.lantern.thing.visible, e.held.spade.lies];
  dead.forEach((q, i) => q.home.copy(homes[i]));
  return o;
};
export const judge = (o, ok, fast, t, say) => {
  const j = JSON.stringify;
  ok(
    'until she hits him he digs, says one line, and she can stand beside him',
    o.calm[0] === 'digs' && o.calm[1] === 100 && o.calm[2] === 1 && o.calm[3] >= 1,
    j(o.calm),
  );
  ok(
    'her first hit ends that: he lifts the lantern and fights within 1.5 s',
    o.woken[0] > 0.6 && o.woken[0] < 1.5 && o.woken[1],
    j(o.woken),
  );
  ok('the sweep takes 20 and throws her back', Math.abs(o.sweep[0] - 20) < 0.1 && o.sweep[1] > 1, j(o.sweep));
  ok('the chop takes 35, and a step aside is enough', Math.abs(o.chop[0] - 35) < 0.1 && o.aside[0] === 0, j([o.chop, o.aside]));
  ok('then the spade is stuck in the ground for a second', o.stuck[0] > 0.8 && Math.abs(o.stuck[1]) < 0.2, j(o.stuck));
  ok(
    'oil: thrown, lands, burns 8 a second, and goes out',
    o.oil[0] > 0.9 && o.oil[1] >= o.oil[0] && Math.abs(o.oil[2] - 8) < 0.2 && o.oil[3] === 0,
    j(o.oil),
  );
  ok(
    'at half his health the lantern is broken, the blade burns, and it is dark',
    !o.before[0] && o.before[1] < 0.01 && o.half[0] && o.half[1] > 0.9 && !o.half[2] && o.half[3],
    j([o.before, o.half]),
  );
  ok('the dead come for him too, and those his spade cuts stay down', o.dead[0] && !o.dead[1] && o.dead[2], j([o.dead, o.where]));
  ok('those she kills come back', o.back);
  ok('Thousand Cuts takes 400 and does not take him apart', Math.abs(o.cuts[0] - 400) < 0.1 && o.cuts[1] && !o.cuts[2], j(o.cuts));
  ok('Impale takes her behind him, and he turns with the sweep', o.impale[0] > 0 && o.impale[1] < -0.3 && o.impale[2], j(o.impale));
  ok('no arm and no leg comes off while he fights', o.whole);
  ok(
    'with nothing left he goes down on his knees, and what was already under way does not kill him',
    o.knees[0] && o.knees[1] === 'knees' && !o.knees[2] && o.still[0],
    j([o.knees, o.still]),
  );
  ok('kneeling he is a head lower', o.still[1] < 0.75 && o.still[2] < 1.35, j(o.still));
  ok('the last blow takes him apart', !o.last[0] && o.last[1] >= 1, j(o.last));
  ok('no joint jumps in a whole fight, but for the moment he is hit', o.fight.jump[0] < 0.1, j(o.fight.jump));
  ok('he strikes often enough to be dangerous', o.fight.n.swipe >= 5, j(o.fight.n));
  say('INFO against somebody who only strikes: ' + j([o.fight.n, o.fight.hp, o.fight.mood]));
  ok('the same fight twice is the same', o.again);
  ok('afterwards everything is as it was', o.new[0] === 'digs' && o.new[1] === 1500 && o.new[2] === 0 && o.new[3] && !o.new[4], j(o.new));
};
