// Whoever leaves her alone has a yellow line around him, whoever is after her a red one. Her blows do not look for the first kind, and she does not stand on guard before them.
export const early = true;
const ask = async names => {
  const W = lab.world,
    h = lab.hero,
    V = h.pos.constructor,
    { RED, YELLOW } = await import('/src/fx/Outline.ts'),
    who = k => lab.enemies.find(e => e.kind.id === k),
    skill = id => W.skills.find(s => s.id === id),
    /** The colour of the line if the cursor were on him now */
    line = e => {
      lab.outline.clear();
      lab.target.hover = e;
      lab.draw();
      lab.target.hover = null;
      const c = lab.outline.tone.value;
      return c.distanceTo(YELLOW) < 0.01 ? 'yellow' : c.distanceTo(RED) < 0.01 ? 'red' : c.toArray().join();
    },
    start = () => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      lab.step(30);
    },
    before = e => {
      h.pos.set(e.pos.x + Math.sin(e.yaw) * 1.3, 0, e.pos.z + Math.cos(e.yaw) * 1.3);
      h.vel.set(0, 0, 0);
      lab.step(2);
    },
    hit = e => e.hit({ dir: new V(0, 0, 1), damage: 5, knock: 0.3, bend: 0.3, clip: 'Hit_Chest' });
  start();
  const o = {};
  for (const k of names) {
    const e = who(k);
    start();
    before(e);
    o[k] = [line(e), W.nearest(h.pos) === e, h.poise.foe === e.pos];
    if (k === 'lookout') {
      // everything she has, with nobody under the cursor and then with him
      const aim = who => ({ at: e.pos.clone(), who });
      o.blind = [W.attack(e.pos.clone())?.kind.id ?? null, skill('cuts').use(W, aim(null)), skill('impale').use(W, aim(null))];
      start();
      before(e);
      o.meant = [W.attack(e.pos.clone(), e) === e];
      start();
      before(e);
      o.meant.push(skill('cuts').use(W, aim(e)));
      start();
      before(e);
      o.meant.push(skill('impale').use(W, aim(e)));
      start();
    }
    if (k === 'guard') {
      // the test room is asleep until told otherwise
      start();
      W.fight.on = W.fight.guards.truce = true;
      before(e);
      lab.step(60);
      o.truce = [line(e), W.nearest(h.pos)?.kind.id !== 'guard'];
    }
    if (k !== 'inquisitor' && k !== 'keeper' && k !== 'guard') continue;
    hit(e);
    lab.step(40);
    const near = W.nearest(h.pos);
    o[k + ' struck'] = [line(e), near?.kind === e.kind, !!near && h.poise.foe === near.pos];
  }
  return o;
};
export const drive = async ({ open, ok, soft }) => {
  const S = JSON.stringify,
    go = async (q, ...names) => (await open('?test&q=low' + q + (soft ? '&blind' : ''), 640, 400)).evaluate(ask, names);
  const [den, deal, grave, guards] = await Promise.all([
    go('&chapter=den&tale=' + encodeURIComponent('{"jobs":1}'), 'lookout', 'oldwoman', 'hangman'),
    go('&chapter=deal', 'inquisitor'),
    go('&chapter=grave', 'keeper', 'thrall'),
    go('&foes=guards', 'guard'),
  ]);
  const calm = x => S(x) === '["yellow",false,false]',
    after = x => S(x) === '["red",true,true]';
  ok('her own people have a yellow line', calm(den.lookout) && calm(den.oldwoman) && calm(den.hangman), S(den));
  ok('a blow, Thousand Cuts and Impale do not look for them', S(den.blind) === '[null,false,false]', S(den.blind));
  ok(
    'unless she points at one',
    den.meant.every(x => x),
    S(den.meant),
  );
  ok('the inquisitor turns from yellow to red when she strikes him', calm(deal.inquisitor) && after(deal['inquisitor struck']), S(deal));
  ok('and so does the gravekeeper', calm(grave.keeper) && after(grave['keeper struck']), S(grave));
  ok('the dead are red', after(grave.thrall), S(grave.thrall));
  ok(
    'guards are red, yellow under a truce, and red again if she breaks it',
    after(guards.guard) && guards.truce[0] === 'yellow' && guards.truce[1] && after(guards['guard struck']),
    S(guards),
  );
};
