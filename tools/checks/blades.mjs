// What blades sound like: the mix is written to memory instead of being played, and measured there. Whether it sounds good only ears can tell.
export const page = '';
export const run = async () => {
  const { Mixer } = await import('/src/sound/Sound.ts'),
    { SOUNDS, heard } = await import('/src/sound/sounds.ts'),
    o = {},
    W = lab.world,
    h = lab.hero,
    E = lab.enemies,
    e = E[0],
    RATE = 48000,
    bank = new Mixer();
  await bank.load();
  for (const s of Object.values(SOUNDS))
    for (const l of s.layers) if (!((bank.bank.get(l.of)?.length ?? 0) >= 3)) throw new Error(`there are not enough files for ${l.of}`);
  const mixer = (s = 1) => {
      const c = new OfflineAudioContext(2, RATE * s, RATE),
        m = new Mixer(c);
      m.bank = bank.bank;
      return m;
    },
    // both sides, without what small speakers cannot play
    render = async m => {
      const b = await m.ctx.startRendering(),
        c = new OfflineAudioContext(1, b.length, RATE),
        s = new AudioBufferSourceNode(c, { buffer: b });
      s.connect(new BiquadFilterNode(c, { type: 'highpass', frequency: 120 })).connect(c.destination);
      s.start();
      return [b.getChannelData(0), (await c.startRendering()).getChannelData(0)];
    },
    /** The loudest 50 ms between two times: when, and dB */
    loudest = (a, from, to) => {
      let best = [0, 0];
      const w = RATE / 20;
      for (let i = Math.floor(from * RATE); i + w < to * RATE; i += 48) {
        let q = 0;
        for (let j = 0; j < w; j += 2) q += a[i + j] * a[i + j];
        if (q > best[1]) best = [i + w / 2, q];
      }
      return [best[0] / RATE - from, 10 * Math.log10(best[1] / (w / 2) + 1e-12)];
    };
  // Every swing is loudest when the blade gets there
  const HIT = { rising: 0.155, flat: 0.175, leaping: 0.482, dash: 0.09, swipe: 0.16 };
  o.late = {};
  o.loud = {};
  for (const n of [...Object.keys(HIT), 'slash', 'limb', 'sever', 'hurt', 'clink']) {
    const m = mixer(20);
    for (let i = 0; i < 16; i++) m.play(n, { until: HIT[n] }, i * 1.25);
    const [, a] = await render(m),
      all = Array.from({ length: 16 }, (_, i) => loudest(a, i * 1.25, i * 1.25 + 1.2));
    if (HIT[n]) o.late[n] = Math.max(...all.map(x => Math.abs(x[0] - 0.006 - HIT[n]))); // the limiter looks 6 ms ahead
    o.loud[n] = all.reduce((s, x) => s + x[1], 0) / all.length;
  }
  // The game plays them
  const start = (n = 1) => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      E.slice(n).forEach((q, i) => q.pos.set(80, 0, i * 3));
      E.slice(0, n).forEach((q, i) => q.pos.set((i - (n - 1) / 2) * 0.7, 0, 0));
      h.pos.set(0, 0, 1.2);
      h.yaw = Math.PI;
      W.fight.on = false;
    },
    listen = (steps, each, gore = 2) => {
      const m = mixer(),
        ev = [];
      m.gore = gore;
      W.onEvent = (n, at, power) => {
        ev.push(n);
        if (!at?.isVector3 || !(power > 0 && power <= 1)) ev.push(`${n} without a place or strength`);
        const [name, until] = heard(n, W);
        m.play(name, { until, power }, W.time);
      };
      for (let i = 0; i < steps; i++) {
        each?.(i, m);
        lab.step(1);
      }
      W.onEvent = () => {};
      const mine = m.log.filter(x => SOUNDS[x.name].group === 'blows' || /^(swipe|hurt)$/.test(x.name)); // feet and voices are in bodies.mjs
      return {
        m,
        ev,
        played: [...new Set(mine.map(x => `${x.name} ${x.at.toFixed(3)}`))].map(x => x.split(' ')[0]),
        files: mine.map(x => x.file),
      };
    };
  start();
  const one = listen(240, () => e.alive && W.attack(e.pos, e));
  o.one = one.played.filter(x => x !== 'limb').join();
  o.bare = one.ev.filter(x => x.includes('without'));
  start(3);
  o.three = listen(30, i => i || W.attack(e.pos, e)).played.join();
  start(0);
  h.pos.set(0, 0, 4);
  o.air = listen(40, i => i || W.attack(h.pos.clone().setZ(0))).played.join();
  // The gore setting
  o.gore = [0, 1, 2].map(g => {
    start();
    const was = W.gore;
    W.gore = g;
    const f = listen(240, () => e.alive && W.attack(e.pos, e), g).files;
    W.gore = was;
    return [f.some(x => /^wet/.test(x)), f.some(x => /^crack/.test(x)), f.some(x => /^meat/.test(x))].map(Number).join('');
  });
  // A roll ends a blow that has not been struck yet, and its sound
  start();
  const roll = listen(60, (i, m) => {
    if (!i) (W.attack(e.pos, e), W.release());
    if (i === 6) W.press('shadow', { at: e.pos, who: null });
    if (i === 5) o.before = m.voices.filter(v => !v.rank).length;
    if (i === 8) o.after = m.voices.filter(v => !v.rank).length;
  });
  o.roll = roll.played.join();
  // His arm is heard before it gets to her, and not at all if a blow stops him first
  const claw = stop => {
    start();
    h.pos.set(0, 0, 1);
    e.yaw = 0;
    W.fight.on = true;
    e.mind.after = true;
    const r = listen(260, () => stop && e.strike > 0.15 && e.strike < 0.2 && h.blow < 1 && !h.swing && (W.attack(e.pos, e), W.release()));
    W.fight.on = false;
    return r;
  };
  const free = claw(false).m.log,
    swipe = free.find(x => x.name === 'swipe'),
    hurt = free.find(x => x.name === 'hurt');
  o.claw = [hurt.at - swipe.loudest, hurt.at - swipe.at];
  const stopped = claw(true);
  o.stopped = [stopped.ev[0], stopped.ev[1], stopped.played.slice(0, 2).join()];
  // Sound changes nothing in the game
  const play = on => {
    start(3);
    W.fight.on = true;
    const go = i => {
      if (i % 5 === 0 && e.alive) W.attack(e.pos, e);
      if (i === 200) W.press('shadow', { at: e.pos, who: e });
      if (i === 320) W.press('knives', { at: E[1].pos, who: E[1] });
    };
    if (on) o.heard = listen(500, go).played.length;
    else for (let i = 0; i < 500; i++) (go(i), lab.step(1));
    W.fight.on = false;
    return JSON.stringify([h.pos.toArray(), h.hp, [...h.pose.q], E.map(q => [q.pos.toArray(), q.hp, [...q.pose.q]])]);
  };
  o.same = play(false) === play(true);
  lab.ui.setMode('lab');
  return o;
};
export const judge = (o, ok) => {
  const l = o.loud;
  ok(
    'blades: every swing is loudest within 10 ms of the hit',
    Object.values(o.late).every(x => x < 0.0105),
    Object.entries(o.late)
      .map(([n, x]) => `${n} ${(x * 1000).toFixed(0)}`)
      .join(', ') + ' ms',
  );
  ok(
    'blades: the killing blow is louder than a hit, a hit louder than a swing, and heavier blows louder than light ones',
    l.sever > l.slash + 1.5 &&
      l.slash > l.leaping + 1.5 &&
      l.leaping > l.flat &&
      l.flat > l.rising &&
      l.limb > l.leaping &&
      l.sever > l.limb,
    Object.entries(l)
      .map(([n, x]) => `${n} ${x.toFixed(1)}`)
      .join(', ') + ' dB',
  );
  ok('blades: three blows and a kill sound once each', o.one === 'rising,slash,flat,slash,leaping,slash,sever', o.one);
  ok('blades: every event says where and how hard', !o.bare.length, o.bare.join());
  ok('blades: three thralls in one blow are one hit', o.three === 'rising,slash', o.three);
  ok('blades: a miss is only air', o.air === 'rising', o.air);
  ok('blades: with gore off nothing is wet, with blood only no bone breaks', o.gore.join() === '001,101,111', o.gore.join());
  ok(
    'blades: a roll silences the blow it interrupts',
    o.roll === 'rising' && o.before === 1 && o.after === 0,
    `${o.roll} ${o.before} ${o.after}`,
  );
  ok('blades: his arm is heard before it hits her', Math.abs(o.claw[0]) < 0.02 && o.claw[1] > 0.1, o.claw.map(x => x.toFixed(3)).join());
  ok('blades: and not if a blow stops him first', o.stopped[0] === 'claw' && o.stopped[2] === 'rising,slash', o.stopped.join(' '));
  ok('blades: the game is the same with sound and without', o.same && o.heard > 5, `${o.heard} sounds`);
};
