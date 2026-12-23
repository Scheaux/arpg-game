import { Skill } from './skill';

/**
 * IMPALE (Q). She throws a dagger, vanishes and reappears behind the target in the middle of a dash, already cutting (DASH in slash.ts).
 * From the teleport on she is free: that cut leads into the basic attack, or she runs on. The dagger leaves a wound that makes every blow hit harder.
 */
export const IMPALE: Skill = {
  name: 'Impale', range: 9,
  segments: [
    { at: 0, to: .13, clip: 'OverhandThrow', from: .1, until: .272, ease: 'out', blend: .03 },      // coil
    { at: .13, to: .2, clip: 'OverhandThrow', from: .272, until: .4, ease: 'linear' },               // snap
    { at: .2, to: .4, clip: 'OverhandThrow', from: .4, until: .56, ease: 'out' },                    // follow through, vanish
  ],
  events: { release: .178, vanish: .27, teleport: .4 },
  flight: .115,              // dagger travel time, whatever the distance
  behind: 1.8,               // metres behind the target after the teleport: the dash covers half of it
  vanishDash: .9,            // metres travelled towards the target while dissolving
  dissolve: [[.27, 0], [.39, 1.05], [.4, 1.05]],
  appear: .1,
  hitstop: .025, shake: .03, damage: 40, flinch: 1.5,
  debuff: 6, exposed: 1.35,  // dagger, dash and two blows are exactly enough for one thrall
};
