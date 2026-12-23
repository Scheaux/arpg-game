/** What a skill is made of. Times are seconds of skill time, which stops during hit-stop. */
export type Ease = 'linear' | 'in' | 'out' | 'inOut';
export interface Segment { at: number; to: number; clip: string; from: number; until: number; ease: Ease; /** inertial blend half-life when this segment switches motion */ blend?: number }
export type Track = [time: number, value: number][];

export interface Skill {
  name: string; length: number; range: number; segments: Segment[];
  events: { release: number; vanish: number; teleport: number; contact: number; twist?: number; rip: number; flick: number; cancel: number; end: number };
  flight: number; behind: number; vanishDash: number;
  advance?: { from: number; to: number; dist: number }; plant?: { foot: string; from: number; until: number; land: number; lift: number };
  dissolve: Track; pelvisLift: Track; spineLift: Track; spineYaw?: Track; /** degrees, raises the head */ headLift?: Track; /** keeps both elbows low and wide, clear of her own head */ elbows?: Track; /** metres [left, up] the off hand swings around on its way to the shoulder */ offArc?: [number, number]; /** the same on its way back: metres [left, up, back] */ offAway?: [number, number, number]; /** how firmly that dagger is kept pointing past his neck */ offAim?: Track; /** metres of pull after which the hand turns down and out, and how gradually */ pullOut?: [number, number]; armAim: Track; /** wrist aim, when it should outlast the arm's */ point?: Track; /** how far that aim sinks towards the floor */ lower?: Track; pull?: Track; twist?: Track; offHand?: Track; spin?: Track; flick: Track; hold?: Track;
  hitstop: { contact: number; dagger: number; twist?: number; /** seconds the blade sinks in before the freeze */ sink?: number }; shake: { contact: number; dagger: number }; damage: { dagger: number; backstab: number; twist?: number };
  enemy: { flinch: number; arch: number; stumble: number; /** pulled back towards her on the twist */ drag?: number; rip: number }; debuff: number;
}

export const ease = (k: number, e: Ease) => e === 'in' ? k * k : e === 'out' ? 1 - (1 - k) ** 2.4 : e === 'inOut' ? k * k * (3 - 2 * k) : k;
export function track(tr: Track, t: number) {
  if (t <= tr[0][0]) return t < tr[0][0] - 1e-6 ? 0 : tr[0][1];
  for (let i = 1; i < tr.length; i++) if (t <= tr[i][0]) { const [a, x] = tr[i - 1], [b, y] = tr[i]; return x + (y - x) * ease((t - a) / (b - a), 'inOut'); }
  return tr[tr.length - 1][1];
}
