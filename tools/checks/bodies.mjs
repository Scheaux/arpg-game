// Feet, voices and what falls: that they are heard when they should be, and that nobody is heard who stands, lies or has no head.
export const page = '&look=castle&q=low';
export const run = async () => {
  const { Mixer } = await import('/src/sound/Sound.ts'),
    { heard, throat } = await import('/src/sound/sounds.ts'),
    W = lab.world,
    h = lab.hero,
    E = lab.enemies,
    e = E[0],
    V = h.pos.constructor,
    o = {},
    bank = new Mixer();
  await bank.load();
  let ev = [],
    hear = null;
  W.onEvent = (n, at, power, who) => {
    ev.push({ n, t: W.time, who, y: at.y, power });
    hear?.(n, at, power, who);
  };
  const names = l => l.map(x => x.n),
    count = n => ev.filter(x => x.n === n).length,
    start = (who = 1) => {
      hear = null;
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      W.fight.on = false;
      E.forEach((q, i) => i >= who && q.pos.set(80, 0, i * 3));
      ev = [];
    },
    low = (a, s) => Math.min(a.rig.pos('foot_' + s, new V()).y - 0.066, a.rig.pos('ball_' + s, new V()).y - 0.018);
  // Her steps against her feet, at every speed: the moment one of them touches the ground
  o.off = {};
  o.missed = {};
  for (const speed of [1.5, 2.5, 3.5, 4.5, 5.4]) {
    start(0);
    h.pos.set(26, 0, 0);
    const down = [],
      up = { l: false, r: false };
    for (let i = 0; i < 360; i++) {
      h.wish.set(speed, 0, 0);
      lab.step(1);
      for (const s of ['l', 'r']) {
        const y = low(h, s);
        if (y > 0.02) up[s] = true;
        else if (y < 0.012 && up[s]) {
          up[s] = false;
          // a foot comes down in front of her; behind her it only rolls over its toes
          if (h.rig.pos('ball_' + s, new V()).x > h.pos.x) down.push(W.time);
        }
      }
    }
    const steps = ev.filter(x => x.n === 'step' && x.t > 0.5 && x.t < 2.9).map(x => x.t),
      near = steps.map(t => Math.min(...down.map(d => Math.abs(d - t))));
    o.off[speed] = Math.max(...near);
    o.missed[speed] = down.filter(d => d > 0.55 && d < 2.8 && !ev.some(x => x.n === 'step' && Math.abs(x.t - d) < 0.05)).length;
    o.steps = (o.steps ?? 0) + steps.length;
  }
  // Nobody steps while standing, rolling, striking or lying
  h.wish.set(0, 0, 0);
  lab.step(90);
  ev = [];
  lab.step(400);
  o.stands = names(ev).join();
  W.press('shadow', { at: h.pos.clone().add(new V(2, 0, 0)), who: null });
  let bad = 0;
  hear = n => (n === 'step' && h.act ? bad++ : 0);
  lab.step(200);
  h.hp = 1;
  W.wound(new V(1, 0, 0), 5, e);
  lab.step(360);
  o.acts = [bad, count('roll'), count('fall'), count('rise')];
  // He limps: one foot steps, the other drags, one after the other
  start();
  W.fight.on = true;
  e.pos.set(28, 0, 0);
  e.yaw = Math.PI / 2;
  h.pos.set(34, 0, 0);
  e.mind.after = true;
  lab.step(500);
  o.limp = ev
    .filter(x => x.who === e && x.t > 1 && x.t < 4 && (x.n === 'step' || x.n === 'drag'))
    .map(x => x.n[0])
    .join('');
  // On the ground he scrapes, once for each pull, and has no steps
  start();
  W.fight.on = true;
  e.crawls = true;
  e.lost[2] = true;
  e.pos.set(26, 0, 0);
  h.pos.set(36, 0, 0);
  e.mind.after = true;
  lab.step(500);
  const from = e.stroke;
  ev = [];
  h.pos.set(36, 0, 0);
  lab.step(500);
  o.pulls = (e.stroke - from) * 2;
  o.crawl = [ev.filter(x => x.who === e && x.n === 'scrape').length, ev.filter(x => x.who === e && x.n === 'step').length];
  // He dies: what falls is heard, then never again
  o.falls = [];
  o.late = 0;
  o.crowd = 0;
  for (const side of [-1, 1]) {
    start();
    h.pos.set(e.pos.x + side * 0.4, 0, e.pos.z + 1.3);
    for (let i = 0; i < 200; i++) {
      if (e.alive) W.attack(e.pos, e);
      lab.step(1);
    }
    W.release();
    const t = ev.find(x => x.n === 'die').t;
    lab.step(200);
    const f = ev.filter(x => /drop|slap|knock/.test(x.n) && x.t >= t);
    o.falls.push([f.length, f.filter(x => x.n === 'drop').length, Math.max(...f.map(x => x.power)), Math.max(...f.map(x => x.t)) - t]);
    o.voice = [count('grunt'), count('die'), ev.find(x => x.n === 'die').t - ev.filter(x => x.n === 'slash').at(-1).t];
  }
  // The same through the mixer: who talks, and how many at once
  const listen = (steps, each) => {
    const m = new Mixer(new OfflineAudioContext(2, 4800, 48000));
    m.bank = bank.bank;
    o.most ??= 0;
    hear = (n, at, power, who) => {
      const [name, until] = heard(n, W, who, lab.place.ground(at));
      m.play(name, { until, power, who, pitch: who ? throat(E.indexOf(who)) : 1 }, W.time);
      const talk = m.voices.filter(v => v.rank && v.end > W.time);
      o.most = Math.max(o.most, talk.length);
      if (new Set(talk.map(v => v.who)).size < talk.length) o.twice = true;
      const f = m.log.filter(x => /^(drop|slap|knock)/.test(x.name) && x.at > W.time - 0.1);
      o.crowd = Math.max(
        o.crowd,
        new Set(f.filter(x => x.name === 'slap').map(x => x.at)).size,
        new Set(f.filter(x => x.name === 'drop').map(x => x.at)).size,
      );
    };
    for (let i = 0; i < steps; i++) (each?.(i), lab.step(1));
    hear = null;
    return m;
  };
  start(8);
  W.fight.on = true;
  h.pos.set(34, 0, 0);
  E.forEach((q, i) => (q.pos.set(34 + Math.sin(i) * 3, 0, Math.cos(i) * 3), (q.mind.after = true)));
  const m = listen(900, i => {
    h.hp = 100;
    const q = W.nearest(h.pos);
    if (q && i % 4 === 0) W.attack(q.pos, q);
  });
  W.release();
  o.fight = [...new Set(m.log.map(x => x.name))];
  o.earth = m.log.filter(x => /stone$/.test(x.name)).length;
  o.throats = [...new Set(E.map((_, i) => throat(i).toFixed(3)))].map(Number);
  // A head that comes off falls silent
  const P = lab.pieces,
    q = E.find(x => x.alive);
  o.head = [P.headless(q)];
  const neck = q.rig.pos('neck_01', new V());
  neck.y += 0.05;
  P.cut(q, lab.plane(neck, new V(0, 1, 0)), new V(0, 1, 0));
  o.head.push(P.headless(q));
  const mm = new Mixer(new OfflineAudioContext(2, 4800, 48000));
  mm.bank = bank.bank;
  mm.play('die', { who: q }, 0);
  const talks = mm.voices.length;
  mm.mute(q);
  o.head.push(talks, mm.voices.length);
  // Rank: a groan never cuts a dying man short, a dying man cuts a groan
  const r = new Mixer(new OfflineAudioContext(2, 4800, 48000));
  r.bank = bank.bank;
  r.play('groan', { who: E[1] }, 0);
  r.play('groan', { who: E[2] }, 0.31);
  r.play('groan', { who: E[3] }, 0.62);
  const one = r.log.length;
  r.play('die', { who: E[3] }, 0.7);
  r.play('rasp', { who: E[3] }, 0.75);
  o.rank = [one, r.log.length, r.voices.filter(v => v.rank).length];
  W.onEvent = () => {};
  W.fight.on = false;
  lab.ui.setMode('lab');
  return o;
};
/** What feet and falling bodies cost. */
export const alone = () => {
  const W = lab.world,
    E = lab.enemies,
    h = lab.hero;
  lab.ui.setMode('play');
  h.wish.set(4, 0, 0);
  lab.step(60);
  const t = performance.now();
  for (let i = 0; i < 20000; i++) W.walk();
  const ms = (performance.now() - t) / 20000;
  h.wish.set(0, 0, 0);
  lab.ui.setMode('lab');
  return ms * 2;
};
export const judge = (o, ok, fast, t) => {
  const list = x => Object.entries(x).map(([k, v]) => `${k}: ${(v * 1000).toFixed(0)}`);
  ok(
    'bodies: her steps are heard within a frame of her feet touching the ground',
    o.steps > 15 && Object.values(o.off).every(x => x < 0.0175),
    `${o.steps} steps, ${list(o.off).join(', ')} ms`,
  );
  ok(
    'bodies: no step is missing',
    Object.values(o.missed).every(x => x === 0),
    JSON.stringify(o.missed),
  );
  ok('bodies: nobody steps while standing', o.stands === '', o.stands);
  ok('bodies: nor while rolling, falling or lying', o.acts.join() === '0,1,1,1', o.acts.join());
  ok('bodies: a thrall limps, one foot steps and the other drags', /^(sd){2,}s?$|^(ds){2,}d?$/.test(o.limp), o.limp);
  ok(
    'bodies: on the ground he scrapes and has no steps',
    o.crawl[0] >= 2 && Math.abs(o.crawl[0] - o.pulls) < 1 && o.crawl[1] === 0,
    `${o.crawl.join()} of ${o.pulls.toFixed(1)}`,
  );
  ok(
    'bodies: whoever dies is heard falling',
    o.falls.every(f => f[0] >= 2 && f[1] >= 1 && f[2] > 0.4),
    JSON.stringify(o.falls),
  );
  ok(
    'bodies: and once he lies there he is silent',
    o.falls.every(f => f[3] < 2.2),
    o.falls.map(f => f[3].toFixed(2)).join(),
  );
  ok('bodies: he groans when hit and once when he dies', o.voice[0] === 2 && o.voice[1] === 1 && o.voice[2] === 0, o.voice.join());
  ok('bodies: never more than two voices, and nobody talks twice at once', o.most === 2 && !o.twice, String(o.most));
  ok('bodies: at most three of a kind fall within a tenth of a second', o.crowd > 0 && o.crowd <= 3, String(o.crowd));
  ok(
    'bodies: a fight has steps, voices and falling bodies',
    ['sole earth', 'drag earth', 'rasp', 'grunt', 'die', 'drop'].every(x => o.fight.includes(x)),
    o.fight.join(', '),
  );
  ok('bodies: in the graveyard nobody walks on stone', o.earth === 0);
  ok(
    'bodies: every thrall has a voice of his own',
    o.throats.length === 8 && o.throats.every(x => x >= 0.88 && x <= 1.12),
    o.throats.join(),
  );
  ok('bodies: without his head he is silent', o.head.join() === 'false,true,1,0', o.head.join());
  ok('bodies: a last breath cuts a groan short, not the other way round', o.rank.join() === '2,3,2', o.rank.join());
  fast('bodies: watching feet costs under .02 ms per frame', t < 0.02, `${t.toFixed(4)} ms`);
};
