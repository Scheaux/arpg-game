import { Skill } from './skill';

/**
 * IMPALE (Q). She throws a dagger, vanishes, reappears behind the target and stabs. The blade stays in while she rises with a hand
 * on his shoulder, twists, pulls it straight out and spins it clean. All timing and feel lives here; Vite reloads the lab on save.
 */
export const IMPALE: Skill = {
  name: 'Impale', length: 2.3, range: 9,
  segments: [
    { at: 0, to: .13, clip: 'OverhandThrow', from: .1, until: .272, ease: 'out', blend: .03 },      // coil
    { at: .13, to: .2, clip: 'OverhandThrow', from: .272, until: .4, ease: 'linear' },               // snap
    { at: .2, to: .4, clip: 'OverhandThrow', from: .4, until: .56, ease: 'out' },                    // follow through, vanish
    { at: .4, to: .49, clip: 'Melee_Hook', from: .1, until: .195, ease: 'inOut', blend: .001 },      // reappear, already coiled
    { at: .49, to: .55, clip: 'Melee_Hook', from: .195, until: .267, ease: 'in' },                   // stab
    { at: .55, to: .69, clip: 'Melee_Hook', from: .267, until: .33, ease: 'out' },                       // bury it
    { at: .69, to: .97, clip: 'Melee_Hook_Rec', from: .1, until: .31, ease: 'inOut', blend: .05 },       // rise behind him, blade still in
    { at: .97, to: 1.05, clip: 'Melee_Hook_Rec', from: .31, until: .34, ease: 'out' },                   // pull it out
    { at: 1.05, to: 1.48, clip: 'Sword_Idle', from: 0, until: .43, ease: 'linear', blend: .085 },        // settle into the combat stance
  ],
  events: { release: .178, vanish: .27, teleport: .4, contact: .55, twist: .84, rip: .97, flick: 1.3, cancel: 1.12, end: 1.48 },
  flight: .115,              // dagger travel time, whatever the distance
  behind: 1.28,              // metres behind the target after the teleport
  vanishDash: .9,            // metres travelled towards the target while dissolving
  dissolve: [[.27, 0], [.39, 1.05], [.4, 1.05], [.49, 0]],
  advance: { from: .69, to: .9, dist: .2 },                                                             // she closes in as she rises
  plant: { foot: 'foot_l', from: .55, until: 1.14, land: 1.32, lift: .045 },                              // front foot stays put, then takes one small step
  pelvisLift: [[.4, .06], [.49, .1], [.55, .2], [.69, .16], [.92, .02], [1, 0]],
  spineLift: [[.4, 0], [.49, 6], [.55, 24], [.7, 30], [.95, 24], [1.12, 0]],                              // degrees, straightens the lunge so it hits the back
  headLift: [[.5, 0], [.62, 30], [.96, 28], [1.2, 0]],                                                    // chin up, eyes on his neck: also keeps the hood out from between her arms
  elbows: [[.5, 0], [.6, 1], [1.04, 1], [1.2, 0]],                                                       // both elbows low and wide
  spineYaw: [[.69, 0], [.84, 7], [.96, 12], [1.05, -26], [1.16, -18], [1.4, 0]],                          // degrees, right shoulder drives in, then snaps back
  armAim: [[.5, 0], [.545, 1], [1.06, 1], [1.2, 0]],                                                      // right hand IK towards the wound
  point: [[.5, 0], [.545, 1], [1.2, 1], [1.38, 0]],                                                       // the blade keeps facing forward until the hand is down at her hip
  lower: [[1.04, 0], [1.2, .9]],
  pull: [[.955, 0], [1.07, .34]],                                                                         // metres the hand draws back: straight out of the wound, then down past her ribs
  twist: [[.8, 0], [.88, 95], [.96, 80], [1.06, 60], [1.2, 0]],                                           // degrees around the blade
  offHand: [[.68, 0], [.9, 1], [1, 1], [1.17, 0]],                                                       // left fist on his shoulder
  offArc: [.4, -.25],                                                                                    // that hand comes in low around the outside, never across her face
  offAway: [.3, .05, .45],                                                                                // and it is drawn back off him before it drops
  offAim: [[.7, 0], [.8, 1], [1.05, 1], [1.2, 0]],
  pullOut: [.09, .2],                                                                                     // the blade leaves straight, only then does the hand turn down
  spin: [[1.2, 0], [1.46, 360]],                                                                          // degrees, dagger rolls once through her fingers
  flick: [[1.12, 0], [1.22, -28], [1.32, 24], [1.47, 0]],
  hold: [[.58, 0], [.66, 1], [.96, 1], [1.04, 0]],                                                        // he hangs on the blade
  hitstop: { contact: .075, dagger: .025, twist: .035, sink: .025 },
  damage: { dagger: 40, backstab: 120, twist: 65 },
  enemy: { flinch: 1.5, arch: 2.6, stumble: .1, drag: 1.2, rip: .45 },
  shake: { contact: .16, dagger: .03 },
  debuff: 6,
};
