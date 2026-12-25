import type { Role } from '../game/cast';
import { type Enemy } from '../game/Enemy';
import { openGrave } from '../game/keeper';
import { board } from './props';
import { type Chapter } from './stage';
import { comeHome } from './den';

/** THE GRAVEYARD, and the way there. m: from this x on she is in the yard; nobody who is after her may be closer than that when she goes home */
const YARD = 24.5,
  FREE = 8,
  /** Where the dead come up, once nobody keeps them down */ GRAVES = [
    [28.7, -4.1],
    [44.1, -4.1],
    [36.4, -4.1],
    [31.6, -4.2],
  ],
  PLACES: [number, number, number][] = [
    [30.2, -2.6, 0.4],
    [33.4, 3.1, -0.6],
    [36.6, -3.6, 0.9],
    [39, 3.4, -1.2],
    [43.2, 0.4, -1.4],
    [34.8, 0.2, 1.8],
    [40.2, -1.4, -0.5],
    [28.4, 2.2, -1.6],
  ];

export const grave: Chapter = {
  name: 'Graveyard',
  look: t => (t.hour === 'day' ? 'castleday' : 'castle'),
  start: [-5.6, 1.6, Math.PI / 2],
  mantle: true,
  people: ['beast', 'thrall', 'keeper', 'pilgrim', 'widow', 'farmer', 'guard'],
  places: ['castle', 'castleday'],
  cast: t => {
    const way: Role[] =
        t.hour === 'day'
          ? [
              // the zealot, and those who came with him
              { who: 'pilgrim', at: [1.2, -2.2, Math.PI] },
              { who: 'widow', at: [2.3, -1.7, -2.8] },
              { who: 'farmer', at: [-0.4, -2.6, 2.8] },
              { who: 'guard', at: [12.6, 0.7, -Math.PI / 2], band: 0 },
              { who: 'guard', at: [14, -0.7, -1.2], band: 0 },
              { who: 'guard', at: [20.6, 0.3, -Math.PI / 2], band: 0 },
            ]
          : [
              { who: 'beast', at: [2.4, -1.6, 0.8] },
              { who: 'beast', at: [16.5, 0.3, -Math.PI / 2] },
              { who: 'beast', at: [26.6, -2.2, -1] },
            ],
      yard: Role[] = !t.keeper
        ? [{ who: 'keeper', at: [42.3, 2.2, Math.PI / 2] }, ...PLACES.slice(0, 4).map(at => ({ who: 'thrall', at }) as Role)]
        : t.keeper === 'spared'
          ? []
          : PLACES.map((at, i) => ({ who: 'thrall', at, has: i === 4 ? 'lantern' : undefined }) as Role);
    return [...yard, ...way];
  },
  written: t => (t.keeper ? [] : ['slip', 'slip2']),
  play(s) {
    const w = s.world,
      h = w.hero,
      day = s.tale.hour === 'day';
    s.put(board(40.3, -3.7));
    if (s.tale.keeper && s.tale.keeper !== 'spared') for (const [x, z] of GRAVES) s.put(openGrave(x, z));
    let fate = !!s.tale.keeper,
      said = false;
    const was = w.onFate;
    w.onFate = (f, e) => {
      was(f, e);
      if (e.kind.id !== 'keeper') return;
      s.tale.keeper = f;
      s.tale.full = f === 'fed';
      fate = true;
    };
    /** He would come after her */
    const after = (e: Enemy) =>
      e.alive &&
      e.kind.strikes.length > 0 &&
      e.kind.id !== 'keeper' &&
      !(w.fight.guards.truce && e.kind.id === 'guard') &&
      e.pos.distanceTo(h.pos) < FREE;
    w.offers.push(() => {
      if (s.next || h.act || !fate || h.pos.x < YARD || w.enemies.some(after)) return;
      return {
        text: 'Go home',
        go: () => {
          const t = s.tale,
            seen = t.knows.includes('lookout') ? 0 : w.escaped;
          if (t.knows.includes('lookout')) w.escaped = 0;
          comeHome(
            t,
            w.enemies.some(e => e.drained && e.kind.id !== 'keeper'),
            seen,
          );
          s.go('den');
        },
      };
    });
    const people = s.cast.map((_, i) => w.enemies[i]).filter(e => s.folk(e)?.flee);
    for (const e of people) {
      const f = s.folk(e)!;
      f.onHurt = () => f.flee();
      f.onGone = () => {
        w.escaped++;
      };
    }
    return {
      reset() {
        fate = !!s.tale.keeper;
        said = false;
        if (day)
          for (const [i, e] of people.entries())
            s.folk(e)!.seat = i ? { clip: 'Idle_FoldArms_Loop', from: 0.7 * i, loop: true } : { clip: 'Idle_Talking_Loop', loop: true };
      },
      step() {
        s.tale.full &&= fate;
        if (said || !day) return;
        // somebody is bleeding, or she has him by the neck: in broad daylight
        const seen =
          people.some(e => !e.alive || e.gripped) || w.enemies.some(e => e.kind.id === 'guard' && !e.alive) || (!!h.swing && h.pos.x < 7);
        if (!seen) return;
        said = true;
        const first = people.find(e => e.alive && !e.gripped);
        if (first) s.say('day', first);
        for (const e of people) if (!e.gripped) s.folk(e)!.flee();
      },
    };
  },
};
