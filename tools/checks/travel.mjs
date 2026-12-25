// From place to place in one page: whoever comes from somewhere else finds the same as whoever begins there, and nothing of the old place is left.
export const page = '&chapter=grave&hour=night';
export const run = async () => {
  const { world, hero, enemies, pieces, seek, go, casting } = lab,
    { CHAPTERS } = await import('/src/story/chapters.ts'),
    { LOOKS } = await import('/src/looks/looks.ts'),
    { DEN } = await import('/src/story/tale.ts'),
    numbers = o => [...o.position.toArray(), ...o.quaternion.toArray()],
    /** Where every part of somebody lies */
    bodies = () => [...pieces.litter, ...enemies.flatMap(e => e.loose)].map(l => Array.from(l.bones)),
    /** Everything the game knows about that moment, as text */
    moment = t => {
      seek(t);
      const all = [hero, ...enemies].map(a => {
        const n = [a.hp, a.pos.x, a.pos.z, a.yaw];
        a.group.traverse(o => o.isBone && n.push(...numbers(o)));
        return n;
      });
      return JSON.stringify([all, world.time, world.dim, world.blood.live, bodies(), lab.focus.toArray(), lab.stage?.tale, hero.hp]);
    },
    /** How much there is */
    amount = () => {
      let things = 0,
        lamps = 0,
        dark = 0;
      hero.group.parent.traverse(o => (things++, o.isLight && lamps++));
      hero.group.parent.traverseVisible(o => o.isPointLight && dark++);
      return {
        things,
        lamps,
        dark,
        scenes: world.scenes.length,
        minds: world.fight.minds.length,
        offers: world.offers.length,
        people: enemies.length,
        lit: casting.lit.length,
        hers: hero.group.children.length,
        page: document.querySelectorAll('*').length,
      };
    },
    /** Something happens before she leaves: a skill, blood, somebody in two */
    busy = () => {
      seek(1.4);
      const e = enemies[0],
        p = e.pos.clone().setY(1.1);
      if (e.alive) pieces.cut(e, lab.plane(p, p.clone().set(0.2, 1, 0.1)));
      lab.step(90);
    };
  const o = { off: [], amounts: {}, same: enemies === world.enemies };
  const grave = moment(2.4);
  busy();
  const way = [
    'noon',
    'night',
    { look: 'castle', foes: 'keeper' },
    'den',
    { look: 'room' },
    'deal',
    undefined,
    { look: 'castle', foes: 'guards' },
  ];
  for (const round of [1, 2, 3]) {
    for (const [i, to] of way.entries()) {
      await go(to);
      const now = moment(i === 7 ? 2.6 : 1.6),
        name = typeof to === 'string' ? to : to ? to.look + ' with ' + (to.foes ?? 'thralls') : 'menu';
      if (round === 1) o.amounts[name] = [now];
      else if (o.amounts[name][0] !== now) o.off.push(`${name} in round ${round}`);
      o.amounts[name].push(amount());
      busy();
    }
    await go('grave');
    if (moment(2.4) !== grave) o.off.push(`grave in round ${round}`);
    busy();
  }
  // From one round to the next nothing may grow
  o.grown = Object.entries(o.amounts).flatMap(([name, [, , b, c]]) =>
    Object.keys(b)
      .filter(k => b[k] !== c[k])
      .map(k => `${name}: ${k} ${b[k]} to ${c[k]}`),
  );
  o.menu = o.amounts.menu[3];
  o.long = lab.trips.length;
  delete o.amounts;
  // Whatever has happened, a chapter only needs what it says it needs
  o.unsaid = [];
  o.tales = 0;
  for (const [id, c] of Object.entries(CHAPTERS))
    for (const hour of ['day', 'night'])
      for (const keeper of [undefined, 'dead', 'spared', 'drained', 'escaped'])
        for (const inquisitor of [undefined, 'dead', 'spared', 'drained', 'escaped'])
          for (const deal of [undefined, 'yes', 'no'])
            for (const gone of [[], DEN.slice(0, 2), [...DEN]])
              for (const jobs of [0, 1, 3]) {
                const t = {
                  ...{ dead: [], wonder: [], knows: ['hangman'], drained: 0, escaped: 0, home: jobs > 0, fed: 0, full: false, told: false },
                  ...{ hour, keeper, inquisitor, deal, gone, jobs },
                };
                o.tales++;
                if (!c.places.includes(c.look(t))) o.unsaid.push(`${id}: ${c.look(t)}`);
                for (const r of c.cast(t)) if (!c.people.includes(r.who)) o.unsaid.push(`${id}: ${r.who}`);
              }
  o.unsaid = [...new Set(o.unsaid)];
  o.unknown = Object.values(CHAPTERS).flatMap(c => c.places.filter(p => !(p in LOOKS)));
  return o;
};
export const judge = (o, ok) => {
  ok(
    'a place is the same whether she begins there or comes from somewhere else, to the last joint',
    !o.off.length,
    o.off.join(', ') || `${o.long} journeys`,
  );
  ok('nothing of the places before is left, however often she goes round', !o.grown.length, o.grown.slice(0, 6).join(', '));
  ok(
    'behind the main menu nobody else is there, and nothing of the chapters',
    o.menu.people === 1 && o.menu.offers === 1 && o.menu.minds === 1 && o.menu.scenes === 1,
    JSON.stringify(o.menu),
  );
  ok('the game always looks at the same list of people', o.same);
  ok(
    'every chapter names everybody and every place it may need, whatever has happened before',
    !o.unsaid.length && !o.unknown.length,
    [...o.unsaid, ...o.unknown].join(', ') || `${o.tales} tales`,
  );
};
