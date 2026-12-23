// The surroundings: wind, fires, echo and what is far away. Written to memory and measured there.
export const page = '&look=castle&q=low';
export const run = async () => {
  const { Mixer } = await import('/src/sound/Sound.ts'),
    { PLACES, Place } = await import('/src/sound/place.ts'),
    W = lab.world,
    h = lab.hero,
    o = {},
    RATE = 48000,
    bank = new Mixer();
  await bank.load();
  const mixer = s => {
      const m = new Mixer(new OfflineAudioContext(2, RATE * s, RATE));
      m.bank = bank.bank;
      return m;
    },
    dB = x => 20 * Math.log10(x + 1e-9),
    rms = (a, from, to) => {
      let q = 0;
      for (let i = Math.floor(from * RATE); i < to * RATE; i++) q += a[i] * a[i];
      return Math.sqrt(q / ((to - from) * RATE));
    },
    spot = () => ({ side: 0, near: 1, dull: false });
  // Where a loop begins again: the step there against the steps everywhere else in it, and how loud it is before and after
  o.seams = {};
  for (const [of, n] of [
    ['wind', 0],
    ['wind', 1],
    ['fire', 0],
  ]) {
    const f = bank.bank.get(of)[n],
      long = f.data.duration - 0.2,
      c = new OfflineAudioContext(1, RATE * (long + 3), RATE),
      s = new AudioBufferSourceNode(c, { buffer: f.data, loop: true, loopStart: 0.1, loopEnd: 0.1 + long });
    s.connect(c.destination);
    s.start(0, 0.1 + long - 2);
    const a = (await c.startRendering()).getChannelData(0),
      jump = i => Math.abs(a[i] - 2 * a[i - 1] + a[i - 2]);
    let at = 0,
      all = [];
    const step = t => Math.abs(dB(rms(a, t - 0.3, t)) - dB(rms(a, t, t + 0.3)));
    for (let i = 2 * RATE - 40; i < 2 * RATE + 40; i++) at = Math.max(at, jump(i));
    for (let k = 1; k < 90; k++) {
      let m = 0;
      for (let i = k * 2000; i < k * 2000 + 80; i++) m = Math.max(m, jump(i));
      all.push(m);
    }
    all.sort((x, y) => x - y);
    o.seams[of + n] = [
      at / all.at(-1),
      step(2) / Math.max(...Array.from({ length: Math.floor((long - 1) / 0.2) }, (_, i) => 2.4 + i * 0.2).map(step)),
    ];
  }
  // From the chapel over the bridge into the graveyard, running: how much anything changes from one frame to the next
  const S = PLACES.castle,
    p = new Place(new Mixer(), spot, S);
  let was;
  o.jump = 0;
  o.range = [99, -99];
  const winds = {};
  for (let x = -4, t = 0; x < 40; x += 5.4 / 60, t += 1 / 60) {
    p.t = t;
    const at = { x, z: 0 },
      hall = S.hall(x, 0),
      // what is heard together, and nothing below what anybody hears
      sum = l => Math.max(-60, 10 * Math.log10(l.reduce((q, v) => q + 10 ** (v / 10), 1e-9))),
      now = [
        sum([...p.gusts(x, 0), ...S.fires.map(f => p.glow(f, at))]),
        sum(p.gusts(x, 0)),
        sum([S.echo + dB(Math.sin((hall * Math.PI) / 2)), S.echo - 7 + dB(Math.cos((hall * Math.PI) / 2))]),
      ];
    if (was) now.forEach((v, i) => (o.jump = Math.max(o.jump, Math.abs(v - was[i]))));
    was = now;
    const where = x < 5 ? 'chapel' : x > 13 && x < 20 ? 'bridge' : x > 28 ? 'yard' : '';
    if (where) (winds[where] ??= []).push(now[1]);
    o.range = [Math.min(o.range[0], now[0]), Math.max(o.range[1], now[0])];
  }
  o.wind = Object.fromEntries(Object.entries(winds).map(([k, l]) => [k, l.reduce((a, b) => a + b, 0) / l.length]));
  // How loud all of that is against a hit
  const quiet = {};
  for (const [name, x, z] of [
    ['chapel', 0, 0],
    ['at the fire', 7, -1.4],
    ['bridge', 17, 0],
    ['graveyard', 34, 0],
  ]) {
    const m = mixer(6),
      q = new Place(m, spot, S);
    h.pos.set(x, 0, z);
    q.far = q.groan = 99;
    for (let i = 0; i < 3; i++) q.step(0.001, W);
    const b = await m.ctx.startRendering();
    quiet[name] = Math.max(...[2, 3, 4, 5].map(s => dB(rms(b.getChannelData(0), s, s + 1))));
    o.on = m.steady.length;
  }
  const hit = mixer(2);
  hit.play('slash', {}, 0.5);
  const a = (await hit.ctx.startRendering()).getChannelData(0);
  let top = 0;
  for (let t = 0.45; t < 0.8; t += 0.01) top = Math.max(top, rms(a, t, t + 0.05));
  o.quiet = quiet;
  o.hit = dB(top);
  // The echo: long in the chapel, short outside, and none if there is none
  o.echo = {};
  for (const [name, hall] of [
    ['chapel', 1],
    ['outside', 0],
    ['none', -1],
  ]) {
    const m = mixer(3);
    if (hall >= 0) m.echo(hall, S.echo);
    m.play('slash', {}, 0.5);
    const b = (await m.ctx.startRendering()).getChannelData(0);
    o.echo[name] = [dB(rms(b, 1.05, 1.15)), dB(rms(b, 1.5, 1.6))];
  }
  // Far away: every 20 to 60 s, only what belongs there
  const heard = [],
    far = new Place({ play: (n, s) => heard.push([n, t]), loop() {}, echo() {} }, spot, S);
  let t = 0;
  h.pos.set(17, 0, 0);
  W.fight.on = false;
  for (; t < 1200; t += 0.05) far.step(0.05, W);
  const away = heard.filter(x => S.far(17, 0).includes(x[0]));
  const gaps = away.slice(1).map((x, i) => x[1] - away[i][1]);
  o.far = [away.length, Math.min(...gaps), Math.max(...gaps), new Set(away.map(x => x[0])).size];
  o.other = [...new Set(heard.filter(x => !S.far(17, 0).includes(x[0])).map(x => x[0]))].join();
  // Her heart below 35, faster the less is left
  const beats = hp => {
    const l = [],
      q = new Place({ play: n => n === 'heart' && l.push(1), loop() {}, echo() {} }, spot, undefined);
    h.hp = hp;
    for (let i = 0; i < 600; i++) q.step(1 / 60, W);
    return l.length;
  };
  o.heart = [beats(100), beats(36), beats(34), beats(5)];
  h.hp = 100;
  // The test room, and the other looks
  const names = [];
  const room = new Place({ play: n => names.push(n), loop: n => names.push(n), echo: () => names.push('echo') }, spot, PLACES.room);
  for (let i = 0; i < 100; i++) room.step(0.01, W);
  o.room = names.join();
  o.looks = Object.keys(PLACES).join();
  // It never touches the game
  const state = () => JSON.stringify([h.pos.toArray(), h.hp, W.seed, W.fight.seed, W.enemies.map(e => [e.pos.toArray(), e.yaw])]),
    before = state(),
    c = performance.now(),
    m = mixer(1);
  const cost = new Place(m, spot, S);
  for (let i = 0; i < 5000; i++) cost.step(1 / 60, W);
  o.ms = (performance.now() - c) / 5000;
  o.same = before === state();
  return o;
};
export const judge = (o, ok, fast) => {
  const show = (x, n = 1) =>
    Object.entries(x)
      .map(
        ([k, v]) =>
          `${k} ${[v]
            .flat()
            .map(y => y.toFixed(n))
            .join('/')}`,
      )
      .join(', ');
  ok(
    'place: no click where a loop begins again',
    Object.values(o.seams).every(s => s[0] <= 1.05 && s[1] <= 1.05),
    show(o.seams, 2),
  );
  ok('place: on the way from the chapel to the graveyard nothing jumps by more than 1 dB a frame', o.jump < 1, `${o.jump.toFixed(2)} dB`);
  ok(
    'place: the wind is strongest on the bridge and weakest in the chapel',
    o.wind.bridge > o.wind.yard + 2 && o.wind.yard > o.wind.chapel + 2,
    show(o.wind) + ' dB',
  );
  ok(
    'place: all of it stays at least 12 dB below a hit',
    Object.values(o.quiet).every(x => x < o.hit - 12 && x > -75),
    `${show(o.quiet)}, a hit ${o.hit.toFixed(1)} dB`,
  );
  ok(
    'place: a long echo in the chapel, a short one outside',
    o.echo.chapel[0] > o.echo.outside[0] + 6 && o.echo.chapel[1] > -75 && o.echo.outside[1] < -80 && o.echo.none[0] < -80,
    show(o.echo),
  );
  ok(
    'place: something far away every 20 to 60 s',
    o.far[0] >= 20 && o.far[1] >= 19.9 && o.far[2] <= 60.1 && o.far[3] === 3,
    o.far.map(x => x.toFixed(0)).join(),
  );
  ok(
    'place: her heart is heard below 35 health, faster the less is left',
    o.heart[0] === 0 && o.heart[1] === 0 && o.heart[2] >= 9 && o.heart[3] > o.heart[2] + 3,
    o.heart.join(),
  );
  ok('place: the test room is silent', o.room === '', o.room);
  ok('place: it never touches the game', o.same);
  fast('place: it costs under .05 ms per frame', o.ms < 0.05, `${o.ms.toFixed(4)} ms`);
};
