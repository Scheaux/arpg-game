import { Ease, ease } from './skill';

/** One blow of the basic attack. Times are seconds since it began, and stop while the game freezes on a hit. */
export interface Swing {
  name: string;  clip: string; from: number; /** By this time the clip has reached that point */ keys: [time: number, clip: number, ease: Ease][];
  /** The blade crosses the target */ hit: number; /** While it cuts the air */ trail: [number, number]; /** The next blow may begin, running may cut it short, it is over */ chain: number; free: number; end: number; /** which blow comes next */ then: number;
  /** m she steps when there is nobody to step up to */ step: number; damage: number; /** m/s he is knocked back */ knock: number; /** m/s given to whatever it cuts off */ drag: number; stop: number; shake: number; /** half width of the swing, degrees */ arc: number; /** how far he bends */ bend: number; /** the clips crouch so low that the blade would pass at his knees: metres her hips rise and degrees she straightens for the blow */ lift: [number, number];
}

/**
 * SLASH (left mouse button). A rising cut, a flat one, then a leaping blow down across the body. Together they are worth one thrall,
 * and whoever dies from a blow is cut in two along the path of the blade.
 */
export const SLASH: Swing[] = [
  { name: 'Rising cut', clip: 'Sword_Regular_A', from: .03, keys: [[.12, .2, 'inOut'], [.2, .28, 'linear'], [.36, .43, 'out']], hit: .155, trail: [.12, .22], chain: .27, free: .3, end: .42, then: 1, step: .3, damage: 60, knock: 1.5, drag: 1.7, stop: .04, shake: .05, arc: 55, bend: 1.5, lift: [.13, 27] },
  { name: 'Flat cut', clip: 'Sword_Regular_B', from: .02, keys: [[.13, .2, 'inOut'], [.23, .3, 'linear'], [.42, .53, 'out']], hit: .175, trail: [.13, .24], chain: .31, free: .34, end: .46, then: 2, step: .25, damage: 75, knock: 1.7, drag: 2, stop: .05, shake: .06, arc: 75, bend: 1.9, lift: [.16, 34] },
  { name: 'Leaping cut', clip: 'Sword_Regular_C', from: .02, keys: [[.42, .6, 'linear'], [.52, .7, 'linear'], [.86, 1.05, 'out'], [1.5, 1.95, 'inOut']], hit: .482, trail: [.42, .54], chain: .72, free: .72, end: 1.5, then: 0, step: .4, damage: 165, knock: 2.6, drag: 2.4, stop: .08, shake: .13, arc: 60, bend: 2.5, lift: [.14, 29] },
  // DASH: how Impale comes out of the teleport. It ends low on her right, where the first blow begins
  { name: 'Dash cut', clip: 'Sword_Dash', from: .23, keys: [[.05, .28, 'in'], [.145, .37, 'linear'], [.3, .47, 'out'], [.42, .9, 'inOut'], [.85, 1.5, 'inOut']], hit: .09, trail: [.05, .16], chain: .2, free: .24, end: .85, then: 0, step: .9, damage: 60, knock: 1.2, drag: 2, stop: .045, shake: .08, arc: 75, bend: 1.9, lift: [.16, 34] },
];
export const DASH = 3;
/** How close she looks for a target, and how far from him she ends up. A blow lands within REACH. */
export const SEEK = 3.1, STAND = .9, REACH = 1.75;
/** 0..1, how much of the lift is in at a time */
export const lifted = (s: Swing, t: number) => ease(Math.min(1, Math.max(0, (t - s.hit + .13) / .1)), 'inOut') * (1 - ease(Math.min(1, Math.max(0, (t - s.hit - .06) / .2)), 'inOut'));
/** Extra freeze when the blade goes right through. */
export const SEVER = .05;

export function clipTime(s: Swing, t: number) { let a = 0, x = s.from; for (const [b, y, e] of s.keys) { if (t < b) return x + (y - x) * ease((t - a) / (b - a), e); a = b; x = y; } return x; }
