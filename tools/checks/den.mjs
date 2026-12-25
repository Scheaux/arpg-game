// The den: who is at the table, what the cup is worth, who finds out and what that costs. Everything is seen, nothing is counted out loud.
export const page = '&chapter=den&q=low&tale=' + encodeURIComponent('{"jobs":1,"escaped":3}');
export const run = async () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    s = lab.stage,
    V = h.pos.constructor,
    T = await import('/src/story/tale.ts'),
    D = await import('/src/story/den.ts'),
    said = [];
  W.onSay = id => said.push(id);
  const first = structuredClone(s.was),
    start = (t = {}) => {
      s.was = { ...structuredClone(first), ...t };
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      said.length = 0;
      lab.step(20);
    },
    who = id => s.who(id),
    at = (x, z) => {
      h.pos.set(x, 0, z);
      h.vel.set(0, 0, 0);
      lab.step(2);
      return W.offer();
    },
    e = (x, z, n = 90) => {
      const f = at(x, z);
      f?.go();
      lab.step(n);
      return f?.text;
    };
  // What the cup is worth
  const tale = (x = {}) => ({ ...structuredClone(first), ...x });
  o.worth = [
    T.cup(tale()),
    T.cup(tale({ dead: ['clerk', 'lookout', 'oldwoman'] })),
    T.cup(tale({ dead: ['clerk', 'lookout', 'oldwoman', 'locksmith', 'hangman'] })),
    T.give(tale({ knows: ['locksmith'] })) - T.give(tale()),
    T.give(tale({ knows: ['oldwoman'] })) - T.give(tale()),
    T.give(tale({ wonder: ['lookout'] })) - T.give(tale()),
    T.give(tale({ keeper: 'spared' })) - T.give(tale()),
  ];
  // The first time: they say what she is here for, and only then is there anywhere to go
  start({ jobs: 0, home: false, escaped: 0 });
  o.black = [D.den.written({ ...first, jobs: 0, home: false }).join(), D.den.written(s.tale).length, s.tale.home];
  o.wait = at(4.1, 0.8)?.text;
  h.pos.set(3.4, 0, 0.9);
  lab.step(2400);
  o.first = said.slice();
  o.where = at(4.1, 0.8)?.text;
  // Out with the cup
  start();
  lab.step(1200);
  o.talk = said.slice();
  o.home = lab.enemies.map(e => e.alive);
  o.fell = lab.enemies.map(e => e.pos.distanceTo(e.home));
  o.steps = [e(0.3, 1.35), h.hasLeft, at(4.1, 0.8)?.text];
  e(4.1, 0.8);
  o.out = [s.next, s.tale.fed, s.tale.jobs];
  // Without it
  start();
  e(4.1, 0.8);
  o.bare = [s.next, s.tale.fed];
  // She drinks at the table, and one of them sees it
  start();
  e(0.3, 1.35);
  o.drink = [e(0.3, 1.5), s.tale.wonder.slice(), W.hunger.left > 100];
  lab.step(100);
  const old = who('oldwoman');
  o.stares = [!!s.folk(old).watches, old.easy(), said.length];
  o.quiet = lab.enemies.filter(e => e.play?.clip === 'Sitting_Talking_Loop').length;
  // the truth
  o.truth = [e(-2.4, 0.9), s.tale.knows.includes('oldwoman'), s.tale.wonder.length, said.at(-1)];
  // or she leaves it at that
  start({ wonder: ['clerk'] });
  o.silent = said.length;
  e(4.1, 0.8);
  o.left = [s.tale.gone.slice(), s.tale.told];
  // The clerk cannot live with it: he says so first, and then he goes
  start({ wonder: ['clerk'] });
  o.stays = [e(-0.6, -1.9, 300), said.at(-1), !s.folk(who('clerk')).runs];
  lab.step(600);
  o.clerk = [o.stays[0], s.tale.gone.includes('clerk'), s.tale.told, who('clerk').gone];
  // She kills one: whoever does not know better runs, whoever knows stays
  start();
  who('lookout').hit({ dir: new V(1, 0, 0), damage: 999, knock: 1, bend: 1, clip: 'Hit_Chest' });
  lab.step(700);
  o.killed = [s.tale.dead.slice(), s.tale.gone.slice().sort(), who('hangman').alive];
  // She empties one: that makes her stronger, for good
  start();
  const deals = W.hunger.deals;
  o.feed = at(2.6, 0.9)?.text;
  W.offer().go();
  lab.step(330);
  o.drained = [s.tale.drained, s.tale.dead.slice(), W.hunger.deals / deals];
  // Day and night
  start();
  o.window = [e(-2.3, -2.6), s.next, s.tale.hour];
  // What one job brings home
  const back = (x, ...a) => {
    const t = tale(x);
    D.comeHome(t, ...a);
    return t;
  };
  o.back = [
    back({ keeper: 'fed' }, false, 0).wonder,
    back({}, true, 5).wonder,
    back({}, false, 4).wonder,
    back({}, false, 0).wonder,
    back({ jobs: 4 }, false, 0).dead,
  ];
  o.job = [D.job(tale()), D.job(tale({ keeper: 'struck' })), D.job(tale({ keeper: 'struck', deal: 'no' }))];
  return o;
};
export const judge = (o, ok) => {
  const S = JSON.stringify;
  ok(
    'three who give are enough for the whole night, two for a while, nobody for nothing',
    o.worth[0] === Infinity && o.worth[1] === 150 && o.worth[2] === 0,
    S(o.worth),
  );
  ok('the truth changes what they give: the locksmith twice, the old woman nothing', o.worth[3] === 1 && o.worth[4] === -1);
  ok('whoever wonders gives nothing, and the gravekeeper gives too', o.worth[5] === -1 && o.worth[6] === 1);
  ok('they sit where they sit', o.home.every(x => x) && o.fell.every(d => d < 0.02), S(o.fell.map(d => +d.toFixed(3))));
  ok('the first time it says on black whose house it is', o.black[0] === 'house' && o.black[1] === 0 && o.black[2], S(o.black));
  ok(
    'they tell her what the work is, who gets the blame and what the cup is for',
    o.first.join() === 'lives,job,beast,cup',
    o.first.join(),
  );
  ok('until then the door is just a door', o.wait === undefined && o.where === 'Go out to the graveyard', `${o.wait} ${o.where}`);
  ok('after a job: what people say of the beast, and who paid', o.talk.join() === 'cart,pays', o.talk.join());
  ok(
    'she takes the cup and carries it out',
    o.steps[0] === 'Take the cup' && !o.steps[1] && o.steps[2] === 'Carry the cup out',
    S(o.steps),
  );
  ok('so she sets out fed', o.out[0] === 'grave' && o.out[1] === Infinity && o.out[2] === 2, S(o.out));
  ok('without it she does not', o.bare[0] === 'grave' && o.bare[1] === 0, S(o.bare));
  ok('drinking at the table is seen', o.drink[0] === 'Drink' && o.drink[1].join() === 'oldwoman' && o.drink[2], S(o.drink));
  ok('then the talk stops, and one does not take her head off her', o.stares[0] && !o.stares[1] && o.quiet === 0, S([o.stares, o.quiet]));
  ok('she can show her the truth', o.truth[0] === 'Show the truth' && o.truth[1] && !o.truth[2] && o.truth[3] === 'turn', S(o.truth));
  ok('nobody says anything while somebody wonders', o.silent === 0);
  ok('left alone with it the clerk is gone, and the Vigil knows', o.left[0].join() === 'clerk' && o.left[1], S(o.left));
  ok(
    'told the truth he goes there as well, once he has said it',
    o.clerk.every(x => x) && o.stays[1] === 'all' && o.stays[2],
    S([o.stays, o.clerk]),
  );
  ok(
    'a death empties the table of those who did not know',
    o.killed[0].join() === 'lookout' && o.killed[1].join() === 'clerk,locksmith,oldwoman' && o.killed[2],
    S(o.killed),
  );
  ok(
    'whoever she empties makes her stronger for good',
    o.feed === 'Feed' && o.drained[0] === 1 && o.drained[1].join() === 'lookout' && o.drained[2] > 1.05,
    S(o.drained),
  );
  ok(
    'at the window she waits for the day',
    o.window[0] === 'Wait for the day' && o.window[1] === 'den' && o.window[2] === 'day',
    S(o.window),
  );
  ok(
    'one job gives one of them something to think about',
    S(o.back) === '[["clerk"],["locksmith"],["lookout"],[],["oldwoman"]]',
    S(o.back),
  );
  ok('first the graves, then the inquisitor, then the graves again', o.job.join() === 'grave,deal,grave', o.job.join());
};
