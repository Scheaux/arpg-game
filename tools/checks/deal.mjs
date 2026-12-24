// The inquisitor's deal: she says yes by taking the paper, and no by striking or by walking away. Then he fights, and one shot can be stepped away from.
export const page = '&chapter=deal&q=low';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    s = lab.stage,
    e = s.who('inquisitor'),
    M = W.fight.minds[0],
    V = h.pos.constructor,
    said = [],
    first = structuredClone(s.was);
  let ev = [];
  W.onSay = id => said.push(id);
  W.onEvent = n => ev.push([n, W.time]);
  const start = (t = {}) => {
      s.was = { ...structuredClone(first), ...t };
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      said.length = 0;
      ev = [];
      lab.step(60);
    },
    at = (x, z) => {
      h.pos.set(x, 0, z);
      h.vel.set(0, 0, 0);
    },
    poke = (d = 10) => e.hit({ dir: new V(-1, 0, 0), damage: d, knock: 1, bend: 0.4, clip: 'Hit_Chest' });
  // He waits, and says two lines
  start();
  at(3, 3);
  lab.step(600);
  o.says = [said.slice(), M.mood, h.hp, e.pos.distanceTo(e.home)];
  // Yes
  at(0.8, 2.2);
  lab.step(3);
  const f = W.offer();
  o.yes = [f?.text];
  f?.go();
  lab.step(1500);
  o.yes.push(s.tale.deal, W.fight.guards.truce, e.gone, h.hp);
  at(7, 5.2);
  lab.step(3);
  o.home = W.offer()?.text;
  // No, twice over
  start();
  at(0.8, 2.2);
  lab.step(120);
  poke();
  lab.step(30);
  o.strikes = [s.tale.deal, M.mood, W.fight.guards.truce];
  start();
  at(1.5, 2.5);
  lab.step(200);
  o.before = M.mood;
  at(7.6, 6.4);
  e.pos.set(-3, 0, 0.6);
  lab.step(5);
  o.turns = [s.tale.deal, M.mood];
  // The shot
  const awake = () => {
      start();
      at(1, 2);
      lab.step(100);
      poke(1);
      lab.step(200, (M.wait = 99));
      e.perform();
      e.strike = -1;
      M.wait = 99;
      M.load = 99;
      W.fight.gap = 0;
      e.pos.set(-1, 0, 2.5);
      e.yaw = Math.PI / 2;
      at(5, 2.5);
      h.hp = 100;
      e.vel.set(0, 0, 0);
      ev = [];
    },
    shoot = f => {
      awake();
      const hp = h.hp;
      e.begin(0, 3);
      const t = W.time;
      let fired = -1,
        stared = 0;
      for (let i = 0; i < 420; i++) {
        M.wait = 99;
        M.load = 99;
        f(i);
        lab.step(1);
        if (fired < 0 && ev.some(x => x[0] === 'shot')) fired = W.time - t;
        if (i < 110) e.go.set(0, 0, 0);
        stared += M.mood === 'stares';
      }
      return [hp - Math.min(...[h.hp]), fired, stared / 120, said.includes('still')];
    };
  o.hit = shoot(i => i < 118 && at(5, 2.5));
  o.aside = shoot(i => {
    at(5, 2.5 + Math.max(0, Math.min(1, (i - 60) / 50)) * 1.6);
  });
  // The fight itself: he uses everything, and nothing about him jumps
  awake();
  const seen = new Set(),
    joints = ['Head', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'pelvis'];
  M.wait = M.load = 0;
  let was,
    went,
    jump = 0,
    hard = 0,
    where = '',
    idle = 0,
    most = 0;
  const wish = [new V(), new V(-5, 0, 0), new V(5, 0, 0)];
  for (let i = 0; i < 120 * 40; i++) {
    h.hp = 100;
    if (i % 500 === 0) h.wish.copy(wish[(i / 500) % 3]);
    if (i % 500 === 120) h.wish.set(0, 0, 0);
    if (e.strike >= 0) {
      seen.add(e.no);
      idle = 0;
    } else most = Math.max(most, ++idle);
    lab.step(1);
    const p = joints.map(j => e.rig.pos(j, new V()));
    // a jump is a sudden change of how fast something goes
    const go = was && p.map((q, k) => q.clone().sub(was[k]));
    if (went) {
      const d = go.map((v, k) => v.distanceTo(went[k]));
      const x = Math.max(...d);
      if (e.strike >= 0) x > hard && ((hard = x), (where = [joints[d.indexOf(x)], e.no, +e.strike.toFixed(3)].join(' ')));
      else jump = Math.max(jump, ...d);
    }
    went = W.stop > 0 ? undefined : go;
    was = p;
  }
  o.fight = [[...seen].sort().join(), jump, most / 120, hard, where];
  // His end is hers to choose
  poke(9000);
  lab.step(250);
  o.knees = [M.mood, e.alive, e.held.sword.at === null, e.held.pistol.at === null];
  h.wish.set(0, 0, 0);
  at(e.pos.x > 0 ? e.pos.x - 7 : e.pos.x + 7, 3);
  lab.step(120);
  o.fate = s.tale.inquisitor;
  // What it means for everybody else
  start({ deal: 'no' });
  o.after = [W.fight.guards.warned, W.fight.guards.truce];
  start({ deal: 'yes' });
  o.after.push(W.fight.guards.warned, W.fight.guards.truce);
  return o;
};
export const judge = (o, ok) => {
  const S = JSON.stringify;
  ok(
    'he waits for her, and says two lines',
    o.says[0].join() === 'work,offer' && o.says[1] === 'waits' && o.says[2] === 100 && o.says[3] < 0.05,
    S(o.says),
  );
  ok('she takes the paper, and he goes', S(o.yes) === S(['Take the paper', 'yes', true, true, 100]), S(o.yes));
  ok('then she can go home', o.home === 'Go home', o.home);
  ok('a blow is a no', S(o.strikes) === S(['no', 'fights', false]), S(o.strikes));
  ok('so is walking away', o.before === 'waits' && S(o.turns) === S(['no', 'fights']), S(o.turns));
  ok('he aims for most of a second before he shoots', o.hit[1] > 0.8 && o.hit[1] < 1.1, `${o.hit[1].toFixed(2)} s`);
  ok('the shot costs a third of her', o.hit[0] >= 25 && o.hit[0] <= 35, String(o.hit[0]));
  ok('then he looks at his pistol, and cannot believe it', o.hit[2] > 1 && o.hit[3], S(o.hit));
  ok('a step aside is enough', o.aside[0] === 0 && o.aside[1] > 0 && !o.aside[3], S(o.aside));
  ok('he uses all he has', o.fight[0] === '0,1,2,3', o.fight[0]);
  ok('no joint of his jumps, and a sword swings no harder than a sword', o.fight[1] < 0.045 && o.fight[3] < 0.08, S(o.fight));
  ok('he does not let her be for long', o.fight[2] < 6, `${o.fight[2].toFixed(1)} s`);
  ok('beaten he is on his knees, without his weapons', S(o.knees) === S(['knees', true, true, true]), S(o.knees));
  ok('walking away spares him', o.fate === 'spared', o.fate);
  ok('refused, the guards know her. Taken, they let her be', o.after.join() === 'true,false,false,true', o.after.join());
};
