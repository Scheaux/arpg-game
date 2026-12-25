import type { Fate } from '../game/mark';

/** The five of the den, and whoever she has brought there */
export const DEN = ['hangman', 'oldwoman', 'clerk', 'locksmith', 'lookout'] as const;
export type Friend = (typeof DEN)[number] | 'keeper';

export type Hour = 'day' | 'night';
/** Everything the game remembers from one place to the next. No points, and nobody is told. */
export interface Tale {
  /** What became of the gravekeeper */ keeper?: Fate;
  /** and of the inquisitor, if she refused him */ inquisitor?: Fate;
  /** She works for the Vigil */ deal?: 'yes' | 'no';
  /** Who is dead, and who has left the house */ dead: Friend[];
  gone: Friend[];
  /** Who wonders, and who knows what she is and has seen her know it */ wonder: Friend[];
  knows: Friend[];
  /** How many of them she has emptied: that much stronger she is */ drained: number;
  /** Who got away from her. The drawing at the gate */ escaped: number;
  /** She has been home since the gallows */ home: boolean;
  /** How often she has been out */ jobs: number;
  /** How she sets out: s she stays fed */ fed: number;
  /** She has just emptied somebody with a name: that lasts longer */ full: boolean;
  /** When she sets out */ hour: Hour;
  /** The Vigil has been told */ told: boolean;
}
const fresh = (): Tale => ({
    dead: [],
    gone: [],
    wonder: [],
    knows: ['hangman'],
    drained: 0,
    escaped: 0,
    home: false,
    jobs: 0,
    fed: 0,
    full: false,
    hour: 'night',
    told: false,
  }),
  KEY = 'tale',
  q = new URLSearchParams(location.search),
  /** With ?test nothing is read from or left in the browser. ?tale={...} sets it */ test = q.has('test');

let given = q.get('tale');
export function load(): Tale {
  const kept = test ? null : localStorage.getItem(KEY);
  try {
    return { ...fresh(), ...JSON.parse(given ?? kept ?? '{}') };
  } catch {
    return fresh();
  } finally {
    given = null; // it is how the page begins, and from there on the tale goes its own way
  }
}
export function save(t: Tale) {
  if (!test) localStorage.setItem(KEY, JSON.stringify(t));
}
export function forget() {
  if (!test) localStorage.removeItem(KEY);
}
/** Who sits at the table. */
export const home = (t: Tale): Friend[] =>
  [...DEN, ...(t.keeper === 'spared' ? (['keeper'] as const) : [])].filter(f => !t.dead.includes(f) && !t.gone.includes(f));
/** Who lets a little blood into the cup. Nobody who wonders what it is for. The locksmith, once she knows, gives for two. The old woman, once she has been turned, has none to give */
export const give = (t: Tale) =>
  home(t)
    .filter(f => !t.wonder.includes(f) && !(f === 'oldwoman' && t.knows.includes(f)))
    .reduce((n, f) => n + (f === 'locksmith' && t.knows.includes(f) ? 2 : 1), 0);
/** What that means for the night: never hungry, s she stays fed, or 0 */
export const cup = (t: Tale) => (give(t) >= 3 ? Infinity : give(t) >= 1 ? 150 : 0);
