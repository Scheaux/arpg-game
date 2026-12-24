// Hunger: what it costs her, who she can feed on, that it leaves her open, and that nothing of it is there while it is switched off.
export const page = '&look=castle&q=low&foes=guards&hero=tace&hunger=off';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    [e, b, c] = lab.enemies,
    G = W.fight.guards,
    V = h.pos.constructor,
    step = (n, f = () => {}) => {
      for (let i = 0; i < n; i++) {
        f(i);
        lab.step(1);
      }
    },
    start = (hungry = true, fights = false) => {
      W.hunger.on = hungry;
      W.hunger.start = 0;
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      W.fight.on = fights;
      lab.enemies.slice(1).forEach((q, i) => q.pos.set(80, 0, i * 3));
      e.pos.set(0, 0, 0);
      h.pos.set(0, 0, 1.3);
      h.yaw = Math.PI;
    };
  // Switched off nothing is different
  start(false);
  o.off = [W.offer()?.text ?? null, W.hunger.deals, W.hunger.takes];
  // Three blows
  const three = hungry => {
    start(hungry);
    e.hp = 1000;
    let was = e.hp;
    const did = [];
    step(240, i => {
      if (e.hp < was) did.push(was - e.hp);
      was = e.hp;
      if (i % 10 === 0) W.attack(e.pos, e);
    });
    return did.slice(0, 3).reduce((n, x) => n + x, 0);
  };
  o.three = [three(false), three(true)];
  // How many strikes she stands
  const falls = hungry => {
    start(hungry);
    let n = 0;
    while (!h.down && n < 20) {
      W.wound(new V(0, 0, 1), 14, e);
      n++;
    }
    return n;
  };
  o.falls = [falls(false), falls(true)];
  // Who lets her
  start();
  const may = f => {
    start();
    f();
    return !!W.offer();
  };
  const band = (mood, watch = 0) => {
    G.bands.set(0, { mood, t: 0, watch, asked: false, first: e });
  };
  o.may = {
    calm: may(() => {}),
    laughs: may(() => band('laughs')),
    earnest: may(() => band('earnest')),
    weak: may(() => {
      band('earnest');
      e.hp = 80;
    }),
    far: may(() => h.pos.set(0, 0, 4)),
    dead: may(() => {
      e.hit({ dir: new V(0, 0, -1), damage: 999, knock: 1, bend: 0, clip: 'Hit_Chest' });
    }),
  };
  // From beginning to end
  start();
  step(20);
  h.hp = 50;
  const ev = [];
  W.onEvent = x => ev.push(x);
  W.offer().go();
  let a,
    va,
    jump = [0];
  const J = ['pelvis', 'Head', 'hand_l', 'hand_r', 'foot_l', 'foot_r'],
    look = i => {
      const p = [h, ...(e.alive ? [e] : [])].flatMap(q => J.map(x => q.rig.pos(x, new V())));
      if (a && a.length === p.length) {
        const v = p.map((x, k) => x.clone().sub(a[k]));
        if (va && va.length === v.length)
          v.forEach((x, k) => {
            const d = x.distanceTo(va[k]);
            if (d > jump[0]) jump = [d, (k < 6 ? 'she ' : 'he ') + J[k % 6], i];
          });
        va = v;
      } else va = undefined;
      a = p;
    };
  o.gap = [9, 9];
  let safe = false;
  const mouth = new V(),
    neck = new V();
  step(420, i => {
    look(i);
    safe ||= h.safe && h.act?.name === 'feed';
    if (i > 80 && h.act?.name === 'feed') {
      h.rig.pos('Head', mouth).addScaledVector(h.forward(new V()), 0.09);
      e.rig.pos('neck_01', neck);
      o.gap[0] = Math.min(o.gap[0], mouth.distanceTo(neck));
      if (i > 120) o.gap[1] = o.gap[1] === 9 ? mouth.distanceTo(neck) : Math.max(o.gap[1], mouth.distanceTo(neck));
    }
  });
  o.fed = [e.alive, h.hp, W.hunger.hungry, W.hunger.left, ev.filter(x => x === 'drink').length, safe];
  o.jump = jump;
  o.hair = (h.cloak.ragged ?? 0) === 0;
  // Somebody strikes her meanwhile: she lets go, he lives, and she has had a little
  start();
  W.offer().go();
  step(150);
  const hp = e.hp;
  W.wound(new V(0, 0, 1), 14, b);
  step(30);
  o.broken = [e.alive, e.hp < hp, !!h.act, W.hunger.left, e.gripped];
  // She can let go by herself
  start();
  W.offer().go();
  step(100);
  W.press('shadow', { at: e.pos, who: e });
  step(20);
  o.rolls = [h.act?.name, e.gripped, e.alive];
  // It wears off
  start();
  W.hunger.left = 1;
  step(60);
  const early = W.hunger.hungry;
  step(70);
  o.wears = [early, W.hunger.hungry];
  // The others do not take it well
  start(true, true);
  c.pos.set(4, 0, -2);
  b.pos.set(5, 0, -3);
  W.offer().go();
  step(40);
  o.mood = G.mood(0);
  // A thrall has nothing to give, whatever state he is in
  W.hunger.on = false;
  return o;
};
export const judge = (o, ok) => {
  ok('switched off there is nothing of it', o.off[0] === null && o.off[1] === 1 && o.off[2] === 1, JSON.stringify(o.off));
  ok('hungry, three blows do 255 instead of 300', Math.abs(o.three[0] - 300) < 0.01 && Math.abs(o.three[1] - 255) < 0.01, o.three.join());
  ok('hungry, she falls after 7 strikes instead of 8', o.falls[0] === 8 && o.falls[1] === 7, o.falls.join());
  ok(
    'only somebody who does not expect it, or is too weak, and is close and alive',
    o.may.calm && o.may.laughs && !o.may.earnest && o.may.weak && !o.may.far && !o.may.dead,
    JSON.stringify(o.may),
  );
  ok(
    'fed: he is dead, and she is whole and not hungry',
    !o.fed[0] && o.fed[1] === 100 && !o.fed[2] && o.fed[3] > 100 && o.fed[4] >= 4,
    JSON.stringify(o.fed),
  );
  ok('all that time anybody can hurt her', !o.fed[5]);
  ok('her mouth is at his neck', o.gap[0] < 0.16 && o.gap[1] < 0.22, o.gap.map(x => (x * 100).toFixed(1) + ' cm').join());
  ok('no joint jumps', o.jump[0] < 0.045, JSON.stringify(o.jump));
  ok(
    'struck, she lets go: he lives, weaker, and she had a little',
    o.broken[0] && o.broken[1] && !o.broken[2] && o.broken[3] > 5 && o.broken[3] < 90 && !o.broken[4],
    JSON.stringify(o.broken),
  );
  ok('she can let go with a roll', o.rolls[0] === 'roll' && !o.rolls[1] && o.rolls[2], JSON.stringify(o.rolls));
  ok('it wears off', !o.wears[0] && o.wears[1]);
  ok('the others fight at once', o.mood === 'earnest', o.mood);
};
