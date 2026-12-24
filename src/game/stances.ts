import { Vector3 } from 'three/webgpu';
import type { ClipBank } from '../anim/pose';
import type { Rig } from '../anim/Rig';
import { Stand, clip } from '../anim/stances';

/** Which way her blades lie in her hands, in rest pose: the right one forward, the left one back along her arm */
export const BLADES = { r: new Vector3(-0.25, -0.1, 1), l: new Vector3(0.2, -0.1, -1) };

const TAU = Math.PI * 2,
  lift = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  /** One wave, k of them in the loop */ wave = (t: number, dur: number, k: number, at = 0) => Math.sin((t / dur + at) * k * TAU);

/** Degrees her hips are turned to the side of the foot that is ahead, or away from it */
export const HIPS = { ease: 12, guard: -28 };

/** At ease: her weight on one leg, the other one a little ahead. s: 1 if the left one is ahead, -1 the right */
const ease =
  (s: 1 | -1, dur: number) =>
  (t: number): Stand => {
    const breath = wave(t, dur, 3),
      late = wave(t, dur, 3, -0.03),
      sway = wave(t, dur, 1, 0.1),
      front: [number, number, number, number] = [s * 0.14, 0.17, s * 30, 0],
      back: [number, number, number, number] = [-s * 0.082, -0.04, -s * 14, 0];
    return {
      hips: [-s * (0.056 + 0.008 * sway), 0.904 + 0.002 * breath, -0.012 + 0.006 * wave(t, dur, 2)],
      pelvis: [s * HIPS.ease, 5, -s * (7.5 + 0.7 * sway)],
      chest: [-s * (7 - 1.5 * sway), -4 - 1.3 * breath, s * (6 + 0.6 * sway)],
      head: [s * 6 + 5 * sway, 7 - 0.5 * late, -s * 4],
      shrug: 1.2 * breath,
      feet: s > 0 ? { l: front, r: back } : { l: back, r: front },
      hands: {
        r: { at: [-0.13, -0.405 + 0.004 * late, 0.07 + 0.006 * late], elbow: [-0.5, 0, -1], blade: [-0.2, -0.66, 0.72] },
        // the other one rests on her hip
        l: { at: [0.075, -0.315 + 0.003 * late, 0.075], elbow: [1, 0.1, -0.55], blade: [0.35, -0.4, -0.85] },
      },
    };
  };
/** On guard: one foot ahead, that shoulder too, one blade in front of her and the other one drawn back. */
const guard =
  (s: 1 | -1, dur: number) =>
  (t: number): Stand => {
    const breath = wave(t, dur, 2),
      late = wave(t, dur, 2, -0.05),
      sway = wave(t, dur, 1),
      front: [number, number, number, number] = [s * 0.09, 0.285, s * 5, 0],
      back: [number, number, number, number] = [-s * 0.13, -0.23, -s * 46, 16];
    return {
      hips: [s * 0.008 * sway, 0.81 + 0.007 * breath, 0.01 + 0.012 * sway],
      pelvis: [s * HIPS.guard, 7, 0],
      chest: [-s * 33, 18 - 1.2 * breath, 0],
      head: [-s * 3, 5, 0],
      shrug: 3 + breath,
      feet: s > 0 ? { l: front, r: back } : { l: back, r: front },
      hands:
        s > 0
          ? {
              l: { at: [-0.03, -0.15 + 0.006 * late, 0.27], elbow: [0.8, -0.6, 0], blade: [0.7, -0.5, 0.45] },
              r: { at: [-0.1, -0.29 + 0.008 * late, -0.05], elbow: [-0.4, 0.1, -1], blade: [0.25, 0.12, 0.96] },
            }
          : {
              r: { at: [0.03, -0.18 + 0.006 * late, 0.3], elbow: [-0.7, -0.7, -0.2], blade: [0.2, 0.3, 0.92] },
              l: { at: [0.1, -0.24 + 0.008 * late, 0.02], elbow: [0.5, 0, -1], blade: [0.35, -0.3, -0.88] },
            },
    };
  };
/** To pass the time: she lifts the knife in her right hand and looks at it while it spins. Only that arm of it is used. */
const twirl = (t: number): Stand => {
  const s = ease(1, EASE)(0),
    k = lift(0, 0.6, t) * (1 - lift(TWIRL - 0.75, TWIRL, t)),
    { at, blade, elbow } = s.hands.r,
    mix = (a: number[], b: number[]) => a.map((x, i) => x + (b[i] - x) * k) as [number, number, number];
  s.hands.r = {
    at: mix(at, [0.03, -0.17 + 0.015 * Math.sin(t * 9), 0.27]),
    elbow: mix(elbow, [-0.7, -1, -0.3]),
    blade: mix(blade, [0.25, 0.75, 0.6]),
  };
  return s;
};
/** Seconds of each loop, and of the knife */
export const EASE = 9,
  GUARD = 4,
  TWIRL = 2.6;
export const NAMES = { ease: { l: 'Ease_L', r: 'Ease_R' }, guard: { l: 'Guard_L', r: 'Guard_R' } } as const;

/** Makes the clips she stands in: with the left foot ahead and with the right. */
export function stances(bank: ClipBank, rig: Rig) {
  for (const [k, s] of [
    ['l', 1],
    ['r', -1],
  ] as const) {
    clip(bank, rig, NAMES.ease[k], EASE, 'Idle_Loop', BLADES, ease(s, EASE));
    clip(bank, rig, NAMES.guard[k], GUARD, 'Idle_Loop', BLADES, guard(s, GUARD));
  }
  clip(bank, rig, 'Twirl', TWIRL, 'Idle_Loop', BLADES, twirl);
}
