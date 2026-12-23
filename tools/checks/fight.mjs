// Thralls that fight back: noticing, walking up, striking, what it does to her, and that all of it can be switched off.
export const page = '&look=castle&q=low';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    L = lab.level,
    E = lab.enemies,
    e = E[0],
    V = h.pos.constructor,
    ev = [];
  let n = 0;
  W.onEvent = x => ev.push([x, n]);
  const count = x => ev.filter(q => q[0] === x).length,
    step = k => {
      for (let i = 0; i < k; i++) {
        n++;
        lab.step(1);
      }
    },
    // only the first `who` thralls are near
    start = (x, z, who = 1, on = true) => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      W.fight.on = on;
      E.slice(who).forEach((q, i) => q.pos.set(80, 0, i * 3));
      h.pos.set(x, 0, z);
      ev.length = n = 0;
    },
    was = e.homeYaw,
    face = (d, yaw = 0) => {
      e.pos.copy(e.home);
      e.yaw = e.homeYaw = yaw;
      h.pos.set(0, 0, d);
      h.yaw = Math.PI;
    },
    until = (f, most = 1200) => {
      for (let i = 0; i < most && !f(); i++) step(1);
      return f();
    },
    joints = ['pelvis', 'Head', 'hand_r', 'hand_l', 'foot_l', 'foot_r'];
  /** How evenly somebody's joints move over k steps, frozen ones aside. */
  const jerk = (who, k, each = () => {}) => {
    const r = joints.map(() => 0),
      when = [];
    let a, va;
    for (let i = 0; i < k; i++) {
      each(i);
      const was = W.stop;
      step(1);
      const b = joints.map(x => who.rig.pos(x, new V()));
      if (W.stop > 0 || was > 0) {
        a = b;
        continue;
      }
      const vb = a && b.map((p, j) => p.clone().sub(a[j]));
      if (va)
        vb.forEach((x, j) => {
          const d = x.distanceTo(va[j]);
          if (d > r[j]) {
            r[j] = d;
            when[j] = i;
          }
        });
      a = b;
      va = vb;
    }
    return r.map((x, i) => [x, when[i]]);
  };
  // Switched off: they stand there
  start(1.5, 1.5, 3, false);
  const at = E.map(q => q.pos.clone());
  step(600);
  o.off = [Math.max(...E.map((q, i) => q.pos.distanceTo(at[i]))), h.hp, ev.length];
  // Who notices her
  const sees = f => {
    start(-60, 0);
    f();
    step(90);
    return e.mind.after;
  };
  o.sees = [
    sees(() => face(6)),
    sees(() => {
      face(5);
      e.pos.set(18, 0, 0);
      h.pos.set(8.5, 0, 0);
      e.yaw = -Math.PI / 2;
    }),
    sees(() => face(2.5, Math.PI)),
    sees(() => face(6, Math.PI)),
    sees(() => {
      // a wall between them
      e.pos.set(7, 0, 2);
      h.pos.set(12, 0, 4.5);
      e.yaw = Math.PI / 2;
      o.wall = L.clear(e.pos, h.pos);
    }),
    sees(() => {
      face(8, Math.PI);
      e.hit({ dir: new V(0, 0, -1), damage: 1, knock: 0, bend: 0, clip: 'Hit_Chest' });
    }),
  ];
  e.homeYaw = was;
  // Every thrall gets to her, wherever she stands
  const cloth = h.cloak.step;
  h.cloak.step = () => {};
  let seed = 11;
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647,
    ok = (x, z, R = 0.28) => L.inside(x, z) && !L.posts.some(([a, b, q]) => Math.hypot(x - a, z - b) < q + R);
  o.lost = [];
  o.out = o.ways = 0;
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7])
    for (let k = 0; k < 4; k++) {
      const x = E[i],
        p = new V();
      do p.set(x.home.x + (r() - 0.5) * 14, 0, x.home.z + (r() - 0.5) * 14);
      while (!ok(p.x, p.z) || p.distanceTo(x.home) < 3 || p.distanceTo(x.home) > 8);
      start(p.x, p.z, 0);
      x.pos.copy(x.home);
      x.mind.after = true;
      o.ways++;
      let g = 0;
      while (!count('hurt') && g++ < 120 * 22) {
        step(1);
        if (!ok(x.pos.x, x.pos.z)) o.out++;
      }
      if (!count('hurt')) o.lost.push(`${i}: ${p.x.toFixed(1)},${p.z.toFixed(1)} -> ${x.pos.x.toFixed(1)},${x.pos.z.toFixed(1)}`);
    }
  h.cloak.step = cloth;
  // One strike, and ways out of it
  const strike = (f = () => {}, from = 0.2) => {
    start(0, 1);
    face(1);
    until(() => e.strike >= from);
    const hp = h.hp;
    f();
    for (let i = 0; i < 200 && e.strike >= 0; i++) step(1);
    return hp - h.hp;
  };
  o.hit = strike();
  o.aside = strike(() => h.wish.set(5.4, 0, 0), 0.36);
  h.wish.set(0, 0, 0);
  o.back = strike(() => h.wish.set(0, 0, 5.4), 0.36);
  h.wish.set(0, 0, 0);
  o.roll = strike(() => {
    h.wish.set(5.4, 0, 0);
    W.press('shadow', { at: e.pos, who: e });
    step(1);
    h.wish.set(0, 0, 0);
  }, 0.42);
  o.cast = strike(() => W.press('impale', { at: e.pos, who: e }), 0.35);
  o.blow = strike(() => {
    W.attack(e.pos, e);
    W.release();
  }, 0.1);
  o.blowStops = !count('hurt') && e.hp < e.maxHp;
  o.knife = strike(() => W.press('knives', { at: e.pos, who: e }), 0.1);
  // Three at once: they take turns, and nobody stands in anybody
  start(0, 1.4, 3);
  E[1].pos.set(1.8, 0, -1);
  E[2].pos.set(-1.8, 0, -1);
  h.hp = 1e6;
  o.gap = 999;
  o.near = o.close = 9;
  for (let i = 0; i < 1500; i++) {
    step(1);
    if (i > 500)
      for (let a = 0; a < 3; a++) {
        o.close = Math.min(o.close, E[a].pos.distanceTo(h.pos));
        for (let b = 0; b < a; b++) o.near = Math.min(o.near, E[a].pos.distanceTo(E[b].pos));
      }
  }
  const claws = ev.filter(q => q[0] === 'claw').map(q => q[1]);
  for (let i = 1; i < claws.length; i++) o.gap = Math.min(o.gap, claws[i] - claws[i - 1]);
  o.claws = claws.length;
  // It does not stop her: running on, and the blow she is in the middle of
  start(0, 1);
  face(1);
  h.wish.set(5.4, 0, 0);
  step(60);
  W.wound(new V(0, 0, 1), 14, e);
  let slow = 9;
  for (let i = 0; i < 40; i++) {
    step(1);
    slow = Math.min(slow, h.vel.x);
  }
  o.run = [slow, h.forward(new V()).x];
  h.wish.set(0, 0, 0);
  start(0, 1);
  face(1);
  W.attack(e.pos, e);
  step(8);
  W.wound(new V(0, 0, 1), 14, e);
  until(() => count('slash'), 60);
  o.through = count('slash') === 1;
  // Standing there and hit from the front, the side and behind: she still looks the same way
  o.turned = 0;
  for (const a of [0, 1.6, 3.1]) {
    start(0, 1, 0);
    h.yaw = 1;
    step(5);
    W.wound(new V(Math.sin(a), 0, Math.cos(a)), 14, e);
    step(60);
    o.turned = Math.max(o.turned, Math.abs(h.yaw - 1));
  }
  // Beaten: she falls, nothing can hurt her, she gets up with all her strength and room around her
  start(0, 1);
  face(1);
  h.hp = 10;
  until(() => h.down);
  const fell = n;
  let safe = true,
    low = 9;
  while (h.down && n < fell + 900) {
    W.wound(new V(0, 0, 1), 50, e);
    safe &&= h.safe;
    low = Math.min(low, h.rig.pos('Head', new V()).y);
    step(1);
  }
  o.fall = {
    hp: h.hp,
    time: (n - fell) / 120,
    safe,
    low,
    far: e.pos.distanceTo(h.pos),
    falls: count('fall'),
    up: h.rig.pos('Head', new V()).y,
  };
  step(400);
  o.again = e.mind.after;
  // A key pressed meanwhile does not get her up any sooner, running does once she stands
  start(0, 1);
  face(1);
  h.hp = 10;
  until(() => h.down);
  h.wish.set(0, 0, 5.4);
  W.attack(e.pos, e);
  step(120);
  o.stays = h.down;
  h.wish.set(0, 0, 0);
  // She recovers
  start(0, 1, 0);
  W.wound(new V(0, 0, 1), 40, e);
  step(120 * 3.8);
  const before = h.hp;
  step(120 * 5);
  o.heal = [before, h.hp];
  // He gives up when she is far away, and goes home
  start(0, 1);
  face(4);
  until(() => e.mind.after);
  step(240);
  h.pos.set(36, 0, 0);
  step(1500);
  o.home = [e.mind.after, e.pos.distanceTo(e.home)];
  // Dead while she stands at his place
  start(0, 1);
  h.pos.copy(e.home).x += 1.5;
  e.hit({ dir: new V(1, 0, 0), damage: 999, knock: 1, bend: 1, clip: 'Hit_Chest' });
  step(800);
  o.hold = [e.alive];
  h.pos.x += 4;
  step(5);
  o.hold.push(e.alive);
  // While time stands still nobody moves or strikes
  start(0, 1.4, 3);
  until(() => e.strike > 0.1);
  W.press('cuts', { at: h.pos, who: null });
  until(() => W.still, 60);
  const froze = JSON.stringify(E.map(q => [q.pos.toArray(), q.strike]));
  let same = true;
  while (W.still) {
    same &&= JSON.stringify(E.map(q => [q.pos.toArray(), q.strike])) === froze;
    step(1);
  }
  o.still = same && h.hp > 60;
  // How evenly he walks, strikes and flinches, and how she takes it, falls and gets up
  start(0, 1);
  face(3.5);
  o.his = jerk(e, 1300);
  o.struck = count('claw');
  // A flinch is meant to be sharp, but no sharper out of a strike than standing still
  const flinch = on => {
    start(0, 1, 1, on);
    face(1);
    if (on) until(() => e.strike > 0.3);
    else step(30);
    return jerk(e, 90, i => i === 5 && e.hit({ dir: new V(0, 0, -1), damage: 1, knock: 1.5, bend: 1.5, clip: 'Hit_Chest' }));
  };
  o.flinch = [flinch(false), flinch(true)];
  e.homeYaw = was;
  start(0, 1);
  face(1.2);
  h.hp = 30;
  o.hers = jerk(h, 1300);
  o.fellIn = count('fall');
  // The same twice
  const play = () => {
    start(1, 1.5, 3);
    step(30);
    h.wish.set(-5.4, 0, 0);
    step(60);
    h.wish.set(0, 0, 0);
    step(900);
    return JSON.stringify([h.pos.toArray(), h.hp, [...h.pose.q], E.map(q => [q.pos.toArray(), q.yaw, q.strike]), n, ev]);
  };
  o.same = play() === play();
  W.onEvent = () => {};
  window.cost = () => {
    const time = on => {
      start(-60, 0, 8, on);
      E.forEach((q, i) => {
        q.pos.copy(q.home);
        q.mind.after = on;
      });
      h.pos.set(0, 0, 3);
      h.hp = 1e9;
      lab.step(60);
      const t = performance.now();
      lab.step(480);
      return (performance.now() - t) / 480;
    };
    time(false);
    const t = [time(false), time(true)];
    lab.ui.setMode('lab');
    return t;
  };
  return o;
};
export const alone = () => cost();
const even = J => J[0][0] < 0.06 && J[1][0] < 0.1 && J[2][0] < 0.2 && J[3][0] < 0.2 && J[4][0] < 0.1 && J[5][0] < 0.1,
  show = J =>
    ['pelvis', 'Head', 'hand_r', 'hand_l', 'foot_l', 'foot_r']
      .map((x, i) => `${x} ${(J[i][0] * 100).toFixed(1)} at ${J[i][1]}`)
      .join(', ') + ' cm';
export const judge = (o, ok, fast, t) => {
  ok('fight: switched off they stand there', o.off[0] < 1e-6 && o.off[1] === 100 && !o.off[2], o.off.join());
  ok(
    'fight: they notice her in front, close by and when hit, not far off, behind them or through a wall',
    o.sees.join() === 'true,false,true,false,false,true' && !o.wall,
    o.sees.join(),
  );
  ok('fight: every thrall gets to her and strikes', !o.lost.length, `${o.ways - o.lost.length} of ${o.ways} ${o.lost.join(' | ')}`);
  ok('fight: none of them leaves the floor or walks through things', o.out === 0, String(o.out));
  ok('fight: a strike hurts', o.hit === 14, String(o.hit));
  ok(
    'fight: stepping aside, rolling and Impale get her out of it',
    !o.aside && !o.back && !o.roll && !o.cast,
    [o.aside, o.back, o.roll, o.cast].join(),
  );
  ok('fight: a blow stops a strike, a knife does not', o.blow === 0 && o.blowStops && o.knife === 14, [o.blow, o.knife].join());
  ok('fight: never two strikes at once', o.claws > 8 && o.gap >= 47, `${o.claws} strikes, ${(o.gap / 120).toFixed(2)} s apart at least`);
  ok('fight: nobody stands in anybody', o.near > 0.55 && o.close > 0.55, `${o.near.toFixed(2)} m, ${o.close.toFixed(2)} m from her`);
  ok(
    'fight: being hit does not stop her run or her blow',
    o.run[0] > 4 && o.run[1] > 0.95 && o.through,
    o.run.map(x => x.toFixed(2)).join(),
  );
  ok('fight: being hit does not turn her', o.turned < 0.02, o.turned.toFixed(3));
  const f = o.fall;
  ok(
    'fight: beaten she falls, is left alone and gets up with full health',
    f.falls === 1 && f.safe && f.hp === 100 && f.time > 2 && f.time < 4 && f.low < 0.3 && f.up > 1.2,
    `${f.time.toFixed(1)} s, head ${f.low.toFixed(2)} m, then ${f.up.toFixed(2)} m`,
  );
  ok('fight: she has room then, and they come back', f.far > 1.7 && o.again, `${f.far.toFixed(1)} m`);
  ok('fight: she stays down whatever is pressed', o.stays);
  ok('fight: she recovers after a while without a scratch', o.heal[0] === 60 && o.heal[1] > 95, o.heal.map(x => x.toFixed(0)).join());
  ok('fight: they go home when she is gone', !o.home[0] && o.home[1] < 0.3, o.home.join());
  ok('fight: nobody comes back to life on top of her', !o.hold[0] && o.hold[1], o.hold.join());
  ok('fight: Thousand Cuts stops them as well', o.still);
  ok('fight: his joints move evenly', even(o.his) && o.struck > 2, show(o.his));
  ok(
    'fight: he flinches out of a strike as he does standing still',
    o.flinch[1].every((x, i) => x[0] < o.flinch[0][i][0] * 1.5 + 0.03),
    o.flinch.map(show).join(' | '),
  );
  ok('fight: hers too, hit, falling and getting up', even(o.hers) && o.fellIn === 1, show(o.hers));
  ok('fight: the same input gives the same fight', o.same);
  fast('fight: eight of them cost under .3 ms per frame', (t[1] - t[0]) * 2 < 0.3, `${((t[1] - t[0]) * 2).toFixed(2)} ms`);
};
