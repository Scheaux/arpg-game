import type { Enemy } from '../game/Enemy';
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
  /** place: goes on without an end. far: from somewhere out there, all of it in the echo */ group: 'blows' | 'bodies' | 'place' | 'far';
  /** How many at once, and s from one to the next */ most: number;
  gap: number;
  /** dB everything around it steps back for a moment */ duck?: number;
  /** It comes from a throat. The higher number goes on when there are too many */ voice?: number;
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
  // She falls: this is when she gets to the ground
  fall: {
    layers: [
      { of: 'thud', loud: -8, pitch: 0.7 },
      { of: 'thump', loud: -8, pitch: 0.8 },
      { of: 'cloth', loud: -14 },
    ],
    group: 'bodies',
    most: 1,
    gap: 0,
    ends: ['rising', 'flat', 'leaping', 'dash'],
  },
  rise: { layers: [{ of: 'cloth', loud: -13 }], group: 'bodies', most: 1, gap: 0.3 },
  // Her clothes, when she starts and stops running
  cloth: { layers: [{ of: 'cloth', loud: -24 }], group: 'bodies', most: 1, gap: 0.35 },
  // Little health left
  heart: { layers: [{ of: 'heart', loud: -11 }], group: 'bodies', most: 1, gap: 0.3 },

  // Feet. Hers are quiet, she is an assassin
  'step stone': { layers: [{ of: 'stone', loud: -25 }], group: 'bodies', most: 2, gap: 0.12 },
  'step earth': { layers: [{ of: 'earth', loud: -25, pitch: 0.9 }], group: 'bodies', most: 2, gap: 0.12 },
  'sole stone': {
    layers: [
      { of: 'sole', loud: -17, pitch: 0.75 },
      { of: 'stone', loud: -29, pitch: 0.7 },
    ],
    group: 'bodies',
    most: 3,
    gap: 0.06,
  },
  'sole earth': {
    layers: [
      { of: 'sole', loud: -18, pitch: 0.65 },
      { of: 'earth', loud: -25, pitch: 0.7 },
    ],
    group: 'bodies',
    most: 3,
    gap: 0.06,
  },
  // his bad foot, or all of him if a leg is gone
  'drag stone': { layers: [{ of: 'stone', loud: -21, pitch: 0.5 }], group: 'bodies', most: 3, gap: 0.09 },
  'drag earth': { layers: [{ of: 'earth', loud: -20, pitch: 0.55 }], group: 'bodies', most: 3, gap: 0.09 },
  scrape: {
    layers: [
      { of: 'earth', loud: -15, pitch: 0.5 },
      { of: 'cloth', loud: -17, pitch: 0.7 },
    ],
    group: 'bodies',
    most: 2,
    gap: 0.15,
  },

  // Thralls' voices
  groan: { layers: [{ of: 'groan', loud: -12, pitch: 0.9 }], group: 'bodies', most: 2, gap: 0.3, voice: 1 },
  rasp: { layers: [{ of: 'rasp', loud: -12 }], group: 'bodies', most: 2, gap: 0.1, voice: 2 },
  grunt: { layers: [{ of: 'grunt', loud: -13 }], group: 'bodies', most: 2, gap: 0.1, voice: 3 },
  die: { layers: [{ of: 'die', loud: -9, pitch: 0.92 }], group: 'bodies', most: 2, gap: 0.05, voice: 4 },

  // Voices of people
  huff: { layers: [{ of: 'huff', loud: -13 }], group: 'bodies', most: 2, gap: 0.1, voice: 2 },
  ugh: { layers: [{ of: 'ugh', loud: -11 }], group: 'bodies', most: 2, gap: 0.1, voice: 3 },
  yell: { layers: [{ of: 'yell', loud: -7 }], group: 'bodies', most: 2, gap: 0.05, voice: 4 },
  gasp: { layers: [{ of: 'breath', loud: -9 }], group: 'bodies', most: 2, gap: 0.1, voice: 3 },
  // and of beasts
  snarl: { layers: [{ of: 'snarl', loud: -10, pitch: 0.85 }], group: 'bodies', most: 2, gap: 0.2, voice: 2 },
  bark: { layers: [{ of: 'bark', loud: -9, pitch: 0.9 }], group: 'bodies', most: 2, gap: 0.1, voice: 3 },
  howl: { layers: [{ of: 'howl', loud: -7, pitch: 0.85 }], group: 'bodies', most: 2, gap: 0.05, voice: 4 },
  // Steel on steel: he has caught her blade
  block: {
    layers: [
      { of: 'clash', loud: -8 },
      { of: 'thump', loud: -11 },
    ],
    group: 'blows',
    most: 2,
    gap: 0.06,
    ends: [],
  },
  // His sword through the air
  sword: { layers: [{ of: 'flat', loud: -11, pitch: 0.85 }], group: 'bodies', most: 2, gap: 0.1 },
  // He lets go of what he held
  clatter: { layers: [{ of: 'clink', loud: -12, pitch: 0.8 }], group: 'bodies', most: 3, gap: 0.05 },

  // The gravekeeper: a spade into the earth, what comes off it, a chop that hits only ground, his lantern on iron, and oil that catches fire
  dig: {
    layers: [
      { of: 'earth', loud: -9, pitch: 0.7 },
      { of: 'stone', loud: -16, pitch: 0.8 },
    ],
    group: 'bodies',
    most: 1,
    gap: 0.2,
  },
  dirt: { layers: [{ of: 'rubble', loud: -21, pitch: 1.2 }], group: 'bodies', most: 1, gap: 0.2 },
  chop: {
    layers: [
      { of: 'thump', loud: -3, pitch: 0.8 },
      { of: 'earth', loud: -7, pitch: 0.55 },
      { of: 'clash', loud: -17, pitch: 0.7 },
    ],
    group: 'blows',
    most: 2,
    gap: 0.1,
  },
  glass: {
    layers: [
      { of: 'clash', loud: -7, pitch: 1.25 },
      { of: 'clink', loud: -8, pitch: 1.3 },
      { of: 'boom', loud: -4, pitch: 1.2 },
    ],
    group: 'blows',
    most: 1,
    gap: 0.2,
    duck: 4,
  },
  oil: {
    layers: [
      { of: 'boom', loud: -8, pitch: 1.35 },
      { of: 'heavy', loud: -14, pitch: 0.55 },
    ],
    group: 'bodies',
    most: 2,
    gap: 0.1,
  },
  knees: {
    layers: [
      { of: 'thump', loud: -6 },
      { of: 'cloth', loud: -9, pitch: 0.8 },
    ],
    group: 'bodies',
    most: 1,
    gap: 0.2,
  },

  // A pistol of 1700: it is slow, loud and makes a cloud
  shot: {
    layers: [
      { of: 'boom', loud: 1, pitch: 1.5 },
      { of: 'crack', loud: -3, pitch: 0.7 },
      { of: 'thump', loud: -4, pitch: 1.3 },
    ],
    group: 'blows',
    most: 1,
    gap: 0.2,
    duck: 6,
  },
  // The gallows: a lever, a trapdoor, and a rope that has something on it
  lever: { layers: [{ of: 'knock', loud: -6, pitch: 0.7 }], group: 'bodies', most: 1, gap: 0.2 },
  trap: {
    layers: [
      { of: 'knock', loud: 0, pitch: 0.45 },
      { of: 'thump', loud: 0, pitch: 0.8 },
      { of: 'door', loud: -10, pitch: 0.8 },
    ],
    group: 'blows',
    most: 1,
    gap: 0.2,
  },
  creak: { layers: [{ of: 'door', loud: -16, pitch: 0.6 }], group: 'bodies', most: 1, gap: 0.4 },
  // She takes something, or it is put down
  take: { layers: [{ of: 'knock', loud: -18, pitch: 1.3 }], group: 'bodies', most: 1, gap: 0.1 },

  // She feeds on him
  bite: {
    layers: [
      { of: 'wet', loud: -15, gore: 1 },
      { of: 'cloth', loud: -13 },
      { of: 'huff', loud: -13, pitch: 0.9 },
    ],
    group: 'bodies',
    most: 1,
    gap: 0.2,
  },
  drink: {
    layers: [
      { of: 'heart', loud: -11 },
      { of: 'wet', loud: -27, pitch: 0.75, gore: 1 },
    ],
    group: 'bodies',
    most: 2,
    gap: 0.15,
  },
  // What falls: a trunk, an arm or a leg, a head
  drop: {
    layers: [
      { of: 'thud', loud: -8, pitch: 0.6 },
      { of: 'thump', loud: -8, pitch: 0.75 },
      { of: 'cloth', loud: -17, pitch: 0.8 },
    ],
    group: 'bodies',
    most: 3,
    gap: 0.05,
  },
  slap: {
    layers: [
      { of: 'thud', loud: -13, pitch: 0.95 },
      { of: 'wet', loud: -22, gore: 1 },
    ],
    group: 'bodies',
    most: 3,
    gap: 0.05,
  },
  knock: {
    layers: [
      { of: 'knock', loud: -13, pitch: 0.75 },
      { of: 'thump', loud: -14, pitch: 1.1 },
    ],
    group: 'bodies',
    most: 2,
    gap: 0.05,
  },

  // Far away
  crow: { layers: [{ of: 'crow', loud: -27 }], group: 'far', most: 1, gap: 5 },
  bell: { layers: [{ of: 'bell', loud: -25 }], group: 'far', most: 1, gap: 2 },
  chain: { layers: [{ of: 'chain', loud: -30, pitch: 0.7 }], group: 'far', most: 1, gap: 5 },
  door: { layers: [{ of: 'door', loud: -24, pitch: 0.55 }], group: 'far', most: 1, gap: 5 },
  rubble: { layers: [{ of: 'rubble', loud: -28, pitch: 0.75 }], group: 'far', most: 1, gap: 5 },
};

export type Ground = 'stone' | 'earth';
/** How high somebody's voice is: always the same, so that eight sound like eight. i: which of them */
export const throat = (i: number) => 0.88 + 0.24 * ((i * 0.618 + 0.4) % 1);
/** Which sound an event of the world makes, and in how many seconds it should be loudest. */
export function heard(event: string, w: World, who?: Enemy, ground: Ground = 'stone'): [name: string, until: number] {
  const h = w.hero;
  if (event === 'step') return [(who ? 'sole ' : 'step ') + ground, 0];
  if (event === 'drag') return ['drag ' + ground, 0];
  const own = who?.kind.voice?.[event];
  if (own !== undefined) return [own, event === 'swipe' ? FIGHT.swipe : 0];
  if (event === 'notice') return ['groan', 0];
  if (event === 'claw') return ['rasp', 0];
  if (event === 'fall') return [event, 0.82];
  if (event === 'swing' && h.swing) return [['rising', 'flat', 'leaping', 'dash'][h.blow], h.swing.hit - h.blowT];
  if (event === 'swipe') return [event, FIGHT.swipe];
  return [event, 0];
}
