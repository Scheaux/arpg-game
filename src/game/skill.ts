/** What a skill is made of. Times are seconds of skill time, which stops during hit-stop. */
export type Ease = 'linear' | 'in' | 'out' | 'inOut';
export interface Segment {
  at: number;
  to: number;
  clip: string;
  from: number;
  until: number;
  ease: Ease;
  /** inertial blend half-life when this segment switches motion */ blend?: number;
}
export type Track = [time: number, value: number][];

/** A throw that ends in a teleport. What follows is a blow like any other, so from there she is free. */
export interface Skill {
  name: string;
  range: number;
  segments: Segment[];
  events: { release: number; vanish: number; teleport: number };
  flight: number;
  behind: number;
  vanishDash: number;
  dissolve: Track;
  /** seconds until she is solid again */ appear: number;
  hitstop: number;
  shake: number;
  damage: number;
  flinch: number;
  /** seconds the wound stays open, and how much harder blows hit him meanwhile */ debuff: number;
  exposed: number;
}

export const ease = (k: number, e: Ease) =>
  e === 'in' ? k * k : e === 'out' ? 1 - (1 - k) ** 2.4 : e === 'inOut' ? k * k * (3 - 2 * k) : k;
export function track(tr: Track, t: number) {
  if (t <= tr[0][0]) return t < tr[0][0] - 1e-6 ? 0 : tr[0][1];
  for (let i = 1; i < tr.length; i++)
    if (t <= tr[i][0]) {
      const [a, x] = tr[i - 1],
        [b, y] = tr[i];
      return x + (y - x) * ease((t - a) / (b - a), 'inOut');
    }
  return tr[tr.length - 1][1];
}
