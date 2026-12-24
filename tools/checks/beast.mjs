// Beasts: they go round her and come one after the other, jump at her from afar, can be stopped, are cut apart, and have no blood worth drinking.
export const page = '&foes=beasts&hero=tace';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    E = lab.enemies,
    [e, b] = E,
    B = W.fight.beasts,
    V = h.pos.constructor,
    step = (n, f = () => {}) => {
      for (let i = 0; i < n; i++) {
        f(i);
        lab.step(1);
      }
    };
  let ev = [];
  W.onEvent = (n, at, p, who) => ev.push([n, W.time, who]);
  const start = () => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      W.fight.on = true;
      ev = [];
    },
    alone = () => {
      start();
      b.pos.set(60, 0, 60);
      b.home.copy(b.pos);
      e.pos.set(0, 0, 0);
      e.yaw = 0;
      h.pos.set(0, 0, 1.8);
    },
    was = b.home.clone();
  // Left alone with her: both have noticed her, and they go round her
  start();
  h.pos.set(0, 0, 4);
  let near = 9,
    first = -1,
    most = 0;
  const round = [0, 0],
    turn = [undefined, undefined];
  step(2400, i => {
    if (h.down) return;
    E.forEach((q, k) => {
      const a = Math.atan2(q.pos.x - h.pos.x, q.pos.z - h.pos.z);
      if (turn[k] !== undefined) round[k] += Math.abs(Math.atan2(Math.sin(a - turn[k]), Math.cos(a - turn[k])));
      turn[k] = a;
    });
    near = Math.min(near, e.pos.distanceTo(h.pos), b.pos.distanceTo(h.pos));
    if (first < 0 && h.hp < 100) first = i / 120;
    most = Math.max(most, E.filter(q => q.strike >= 0).length);
  });
  o.hunt = [
    round.map(x => +x.toFixed(1)),
    near,
    first,
    most,
    ev.filter(x => x[0] === 'swipe').length,
    ev.filter(x => x[0] === 'fall').length,
  ];
  // The jump: from 4.4 m, through the air, and it hurts. A step aside is enough
  const jump = (f = () => {}) => {
    alone();
    h.pos.z = 4.4;
    step(2);
    e.begin(4.4 - 0.95, 2);
    let high = 0;
    step(185, i => {
      high = Math.max(high, e.pos.y);
      f(i);
    });
    return [100 - h.hp, high, e.pos.y, e.pos.z];
  };
  o.jump = jump();
  o.aside = jump(i => i > 40 && i < 100 && (h.pos.x += 0.035));
  // One heavy blow in the middle of it, and it is on the ground again
  o.stopped = jump(i => i === 75 && e.hit({ dir: new V(0, 0, -1), damage: 10, knock: 3, bend: 1, clip: 'Hit_Chest' }));
  // Two swipes
  alone();
  step(2);
  e.begin(0.8, 0);
  step(100);
  o.swipe = 100 - h.hp;
  // An arm off is the end of it, and it does not come back
  alone();
  step(2);
  e.hit({ dir: new V(0, 0, -1), damage: 1, knock: 0, bend: 0.2, clip: 'Hit_Chest' });
  for (let i = 0; i < 4 && e.alive; i++) {
    W.maim(e, 1, 200, e.rig.pos('lowerarm_r', new V()), new V(1, 0, 0), new V(-1, 0.5, 0));
    step(3);
  }
  o.arm = [e.alive, e.loose.length];
  step(800);
  o.arm.push(e.alive);
  // Nothing to drink in it
  alone();
  W.hunger.on = true;
  e.hp = 10;
  h.pos.z = 1.2;
  o.feed = !!W.feed.prey();
  W.hunger.on = false;
  // Every joint, and twice the same
  const J = ['pelvis', 'Head', 'hand_l', 'hand_r', 'foot_l', 'foot_r'],
    fight = () => {
      start();
      h.pos.set(0, 0, 4);
      let a,
        va,
        worst = [0];
      step(3000, i => {
        if (i % 80 === 0 && e.alive && !h.down) W.attack(e.pos, e);
        if (!e.alive || e.crawls) return;
        const p = J.map(x => e.rig.pos(x, new V()));
        if (a) {
          const v = p.map((x, k) => x.clone().sub(a[k]));
          if (va)
            v.forEach((x, k) => {
              const d = x.distanceTo(va[k]);
              if (d > worst[0] && !(e.flinch >= 0 && e.flinch < 0.06)) worst = [d, J[k], i, e.mode, e.strike];
            });
          va = W.stop > 0 ? undefined : v;
        }
        a = p;
      });
      return { worst, sum: [...e.pos.toArray(), ...b.pos.toArray(), h.hp].map(x => x.toFixed(6)).join() };
    };
  b.home.copy(was);
  o.fight = fight();
  o.same = fight().sum === o.fight.sum;
  return o;
};
export const judge = (o, ok) => {
  const j = JSON.stringify;
  ok(
    'they go round her',
    o.hunt[0].every(x => x > 2),
    j(o.hunt),
  );
  ok('and strike: the first blood within 8 s, never more than two at once', o.hunt[2] > 0 && o.hunt[2] < 8 && o.hunt[3] <= 2, j(o.hunt));
  ok(
    'a jump goes through the air, lands on the ground and takes 22',
    Math.abs(o.jump[0] - 22) < 0.1 && o.jump[1] > 0.3 && o.jump[2] < 1e-6,
    j(o.jump),
  );
  ok('a step aside is enough', o.aside[0] === 0, j(o.aside));
  ok('a heavy blow stops it in the air, and it comes down', o.stopped[0] === 0 && o.stopped[2] < 1e-6, j(o.stopped));
  ok('a swipe takes 12', Math.abs(o.swipe - 12) < 0.1, String(o.swipe));
  ok('without an arm it dies, and it does not come back', !o.arm[0] && o.arm[1] >= 1 && !o.arm[2], j(o.arm));
  ok('she cannot feed on it', !o.feed);
  ok('no joint jumps', o.fight.worst[0] < 0.045, j(o.fight.worst));
  ok('the same hunt twice is the same', o.same);
};
