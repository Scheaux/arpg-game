import { Ease, ease } from './skill';

/** One blow of the basic attack. Times are seconds since it began, and stop while the game freezes on a hit. */
export interface Swing {
  name: string;
  clip: string;
  from: number;
  /** By this time the clip has reached that point */ keys: [time: number, clip: number, ease: Ease][];
  /** The blade crosses the target */ hit: number;
  /** While it cuts the air */ trail: [number, number];
  /** The next blow may begin, running may cut it short, it is over */ chain: number;
  free: number;
  end: number;
  /** which blow comes next */ then: number;
  /** m she steps when there is nobody to step up to */ step: number;
  damage: number;
  /** m/s he is knocked back */ knock: number;
  /** m/s given to whatever it cuts off */ drag: number;
  stop: number;
  shake: number;
  /** half width of the swing, degrees */ arc: number;
  /** how far he bends */ bend: number;
  /** the clips crouch so low that the blade would pass at his knees: metres her hips rise and degrees she straightens for the blow */ lift: [
    number,
    number,
  ];
}

/**
 * SLASH (left mouse button). A rising cut, a flat one, then a leaping blow down across the body. Together they are worth one thrall,
 * and whoever dies from a blow is cut in two along the path of the blade.
 */
export const SLASH: Swing[] = [
  {
    name: 'Rising cut',
    clip: 'Sword_Regular_A',
    from: 0.03,
    keys: [
      [0.12, 0.2, 'inOut'],
      [0.2, 0.28, 'linear'],
      [0.36, 0.43, 'out'],
    ],
    hit: 0.155,
    trail: [0.12, 0.22],
    chain: 0.27,
    free: 0.3,
    end: 0.42,
    then: 1,
    step: 0.3,
    damage: 60,
    knock: 1.5,
    drag: 1.7,
    stop: 0.04,
    shake: 0.05,
    arc: 55,
    bend: 1.5,
    lift: [0.13, 27],
  },
  {
    name: 'Flat cut',
    clip: 'Sword_Regular_B',
    from: 0.02,
    keys: [
      [0.13, 0.2, 'inOut'],
      [0.23, 0.3, 'linear'],
      [0.42, 0.53, 'out'],
    ],
    hit: 0.175,
    trail: [0.13, 0.24],
    chain: 0.31,
    free: 0.34,
    end: 0.46,
    then: 2,
    step: 0.25,
    damage: 75,
    knock: 1.7,
    drag: 2,
    stop: 0.05,
    shake: 0.06,
    arc: 75,
    bend: 1.9,
    lift: [0.16, 34],
  },
  {
    name: 'Leaping cut',
    clip: 'Sword_Regular_C',
    from: 0.02,
    keys: [
      [0.42, 0.6, 'linear'],
      [0.52, 0.7, 'linear'],
      [0.86, 1.05, 'out'],
      [1.5, 1.95, 'inOut'],
    ],
    hit: 0.482,
    trail: [0.42, 0.54],
    chain: 0.72,
    free: 0.72,
    end: 1.5,
    then: 0,
    step: 0.4,
    damage: 165,
    knock: 2.6,
    drag: 2.4,
    stop: 0.08,
    shake: 0.13,
    arc: 60,
    bend: 2.5,
    lift: [0.14, 29],
  },
  // DASH: how Impale comes out of the teleport. It ends low on her right, where the first blow begins
  {
    name: 'Dash cut',
    clip: 'Sword_Dash',
    from: 0.23,
    keys: [
      [0.05, 0.28, 'in'],
      [0.145, 0.37, 'linear'],
      [0.3, 0.47, 'out'],
      [0.42, 0.9, 'inOut'],
      [0.85, 1.5, 'inOut'],
    ],
    hit: 0.09,
    trail: [0.05, 0.16],
    chain: 0.2,
    free: 0.24,
    end: 0.85,
    then: 0,
    step: 0.9,
    damage: 60,
    knock: 1.2,
    drag: 2,
    stop: 0.045,
    shake: 0.08,
    arc: 75,
    bend: 1.9,
    lift: [0.16, 34],
  },
];
export const DASH = 3;
/** How close she looks for a target, and how far from him she ends up. A blow lands within REACH. */
export const SEEK = 3.1,
  STAND = 0.9,
  REACH = 1.75;
/** 0..1, how much of the lift is in at a time */
export const lifted = (s: Swing, t: number) =>
  ease(Math.min(1, Math.max(0, (t - s.hit + 0.13) / 0.1)), 'inOut') *
  (1 - ease(Math.min(1, Math.max(0, (t - s.hit - 0.06) / 0.2)), 'inOut'));
/** How far past the middle of him a killing blow goes. The blade is shorter than he is thick, but what hangs beyond stays on. */
export const THROUGH = 0.18;
/** Extra freeze when the blade goes right through. */
export const SEVER = 0.05;

export function clipTime(s: Swing, t: number) {
  let a = 0,
    x = s.from;
  for (const [b, y, e] of s.keys) {
    if (t < b) return x + (y - x) * ease((t - a) / (b - a), e);
    a = b;
    x = y;
  }
  return x;
}
