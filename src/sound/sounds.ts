import { FIGHT } from '../game/fight';
import type { World } from '../game/World';

/** One recording in a sound. Several at once make a hit: the blade, what it goes into, and the weight behind it. */
export interface Layer {
  /** Which files, see files.json. A different version every time */ of: string;
  /** dB */ loud: number;
  /** 1 as recorded, .5 an octave deeper */ pitch?: number;
  /** Heard only from this gore setting on: 1 blood only, 2 full */ gore?: number;
  /** 0..1 how often. Always, if left out */ often?: number;
}
export interface Sound {
  layers: Layer[];
  group: 'blows' | 'bodies' | 'place';
  /** How many at once, and s from one to the next */ most: number;
  gap: number;
  /** dB everything around it steps back for a moment */ duck?: number;
  /** Stops these before they are heard: their reason is gone */ ends?: string[];
}

/** ALL TUNING HAPPENS HERE. Louder and deeper is heavier. Listen to it at /sounds.html */
export const SOUNDS: Record<string, Sound> = {
  // The blade through the air, one for each blow. With no hit this is all there is
  rising: { layers: [{ of: 'quick', loud: -13 }], group: 'blows', most: 2, gap: 0.05 },
  flat: { layers: [{ of: 'flat', loud: -11.5 }], group: 'blows', most: 2, gap: 0.05 },
  leaping: { layers: [{ of: 'heavy', loud: -9 }], group: 'blows', most: 2, gap: 0.05 },
  dash: { layers: [{ of: 'quick', loud: -11, pitch: 0.85 }], group: 'blows', most: 2, gap: 0.05 },
  // A hit that he survives
  slash: {
    layers: [
      { of: 'slice', loud: -10 },
      { of: 'meat', loud: -6 },
      { of: 'wet', loud: -14, gore: 1 },
      { of: 'thump', loud: -5 },
    ],
    group: 'blows',
    most: 3,
    gap: 0.05,
  },
  // The killing blow, one step after the hit
  sever: {
    layers: [
      { of: 'crack', loud: -4, pitch: 0.85, gore: 2 },
      { of: 'wet', loud: -8, pitch: 0.7, gore: 1 },
      { of: 'boom', loud: 0 },
    ],
    group: 'blows',
    most: 3,
    gap: 0.06,
    duck: 4,
  },
  // An arm or a leg comes off
  limb: {
    layers: [
      { of: 'crack', loud: -7, pitch: 1.3, gore: 2 },
      { of: 'wet', loud: -11, gore: 1 },
      { of: 'thump', loud: -7, pitch: 0.9 },
    ],
    group: 'blows',
    most: 2,
    gap: 0.06,
  },
  clink: { layers: [{ of: 'clink', loud: -9 }], group: 'blows', most: 3, gap: 0.04 },
  // A thrall's arm on its way to her
  swipe: { layers: [{ of: 'arm', loud: -10 }], group: 'bodies', most: 2, gap: 0.1 },
  // and what it does
  hurt: {
    layers: [
      { of: 'thud', loud: -6, pitch: 0.85 },
      { of: 'thump', loud: -8, pitch: 0.8 },
      { of: 'breath', loud: -13, often: 0.7 },
    ],
    group: 'bodies',
    most: 2,
    gap: 0.1,
  },
  // Silent, but they put an end to a blow that is still in the air
  roll: { layers: [], group: 'blows', most: 1, gap: 0, ends: ['rising', 'flat', 'leaping', 'dash'] },
  fall: { layers: [], group: 'blows', most: 1, gap: 0, ends: ['rising', 'flat', 'leaping', 'dash'] },
};

/** Which sound an event of the world makes, and in how many seconds it should be loudest. */
export function heard(event: string, w: World): [name: string, until: number] {
  const h = w.hero;
  if (event === 'swing' && h.swing) return [['rising', 'flat', 'leaping', 'dash'][h.blow], h.swing.hit - h.blowT];
  if (event === 'swipe') return [event, FIGHT.swipe];
  return [event, 0];
}
