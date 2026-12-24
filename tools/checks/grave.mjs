// The graveyard as a place in the story: by day and by night, before and after what she did to the gravekeeper.
export const page = '&chapter=grave&hour=day&q=low';
export const run = async () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    s = lab.stage,
    V = h.pos.constructor,
    { CHAPTERS } = await import('/src/story/chapters.ts'),
    { NAMES } = await import('/src/story/lines.ts'),
    said = [],
    first = structuredClone(s.was),
    start = (t = {}) => {
      s.was = { ...structuredClone(first), ...t };
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      said.length = 0;
      lab.step(10);
    },
    count = t => {
      const all = CHAPTERS.grave.cast({ ...first, ...t }),
        n = k => all.filter(r => r.who === k).length;
      return [
        n('keeper'),
        n('thrall'),
        n('beast'),
        n('guard'),
        n('pilgrim') + n('farmer') + n('widow'),
        all.filter(r => r.has === 'lantern').length,
      ];
    };
  W.onSay = id => said.push(id);
  o.night = count({ hour: 'night' });
  o.day = count({ hour: 'day' });
  o.struck = count({ hour: 'night', keeper: 'struck' });
  o.fed = count({ hour: 'night', keeper: 'fed' });
  o.spared = count({ hour: 'night', keeper: 'spared' });
  o.slip = [CHAPTERS.grave.written(first).length, CHAPTERS.grave.written({ ...first, keeper: 'fed' }).length];
  o.looks = [CHAPTERS.grave.look({ ...first, hour: 'day' }), CHAPTERS.grave.look({ ...first, hour: 'night' })];
  o.names = [NAMES.length, NAMES.filter(n => n[1]).length];
  const K = s.who('keeper'),
    people = lab.enemies.filter(e => s.folk(e)?.flee),
    others = lab.enemies.filter(e => e !== K && !people.includes(e));
  // By day: they mind their own business until she shows what she is
  start();
  h.pos.set(1.5, 0, 0.6);
  lab.step(240);
  o.calm = [said.slice(), people.every(e => !s.folk(e).runs)];
  W.attack(new V(3, 0, 0.6), null);
  lab.step(30);
  o.cry = said.slice();
  lab.step(1200);
  o.fled = [people.filter(e => e.gone).length, W.escaped];
  // Nobody goes home before it is done, or with the dead at her heels
  const away = () => [...others, ...people].forEach(e => e.leave());
  start();
  h.pos.set(38, 0, 0);
  away();
  lab.step(5);
  o.before = W.offer()?.text;
  const end = how => {
    start();
    away();
    h.pos.copy(K.pos).add(new V(-1.6, 0, 0));
    K.hit({ dir: new V(1, 0, 0), damage: 10, knock: 1, bend: 1, clip: 'Hit_Chest' });
    lab.step(200);
    h.hp = 100;
    K.hit({ dir: new V(1, 0, 0), damage: 5000, knock: 1, bend: 1, clip: 'Hit_Chest' });
    lab.step(200);
    how();
    const f = W.offer();
    const r = [s.tale.keeper, f?.text];
    if (f?.text === 'Go home') {
      f.go();
      lab.step(100);
    }
    return [...r, s.next, s.tale.full, s.tale.wonder.join()];
  };
  o.strikes = end(() => {
    K.hit({ dir: new V(1, 0, 0), damage: 5000, knock: 1, bend: 1, clip: 'Hit_Chest' });
    lab.step(60);
  });
  o.feeds = end(() => {
    h.pos.copy(K.pos).add(new V(-1, 0, 0));
    lab.step(1);
    W.offer().go();
    lab.step(330);
  });
  o.leaves = end(() => {
    h.pos.copy(K.pos).add(new V(-7, 0, 0));
    lab.step(120);
  });
  start();
  K.hit({ dir: new V(1, 0, 0), damage: 1, knock: 1, bend: 1, clip: 'Hit_Chest' });
  s.tale.keeper = 'struck';
  W.onFate('struck', K);
  K.leave();
  const T = others.find(e => e.kind.id === 'thrall');
  others.forEach(e => e !== T && e.leave());
  h.pos.copy(T.pos).add(new V(0, 0, T.pos.z > 0 ? -3 : 3));
  lab.step(5);
  o.heels = W.offer()?.text;
  T.leave();
  lab.step(5);
  o.quiet = W.offer()?.text;
  return o;
};
export const judge = (o, ok) => {
  const S = JSON.stringify;
  ok(
    'by night beasts are on the way, by day guards and people',
    o.night[2] >= 2 && !o.night[3] && !o.night[4] && !o.day[2] && o.day[3] === 3 && o.day[4] === 3,
    S([o.night, o.day]),
  );
  ok('the dead are there at every hour', o.night[1] === 4 && o.day[1] === 4);
  ok(
    'dead, he leaves twice as many of them, one with a lantern',
    [o.struck, o.fed].every(x => !x[0] && x[1] === 8 && x[5] === 1),
    S(o.struck),
  );
  ok('spared, there is nobody', !o.spared[0] && !o.spared[1], S(o.spared));
  ok('the slip is read before the first time only', o.slip.join() === '2,0');
  ok('the hour changes the place', o.looks.join() === 'castleday,castle');
  ok('he has seen most of those he buried again', o.names[0] === 8 && o.names[1] === 6, o.names.join());
  ok('people mind their own business', !o.calm[0].length && o.calm[1], S(o.calm));
  ok('one cries out once, and they run', o.cry.join() === 'day' && o.fled[0] === 3 && o.fled[1] === 3, S([o.cry, o.fled]));
  ok('she does not go home before it is decided', o.before === undefined, o.before);
  ok('struck', S(o.strikes) === S(['struck', 'Go home', 'den', false, '']), S(o.strikes));
  ok('fed: it lasts, and somebody begins to wonder', S(o.feeds) === S(['fed', 'Go home', 'den', true, 'clerk']), S(o.feeds));
  ok('spared', S(o.leaves) === S(['spared', 'Go home', 'den', false, '']), S(o.leaves));
  ok('not with one of the dead behind her', o.heels === undefined && o.quiet === 'Go home', S([o.heels, o.quiet]));
};
