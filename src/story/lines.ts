/**
 * Everything anybody says or writes, and nothing anywhere else. At most twelve words each. What is said to her waits until the player goes on
 * (Stage.tell); what is called out in passing or in a fight never stops anything (Stage.say). She does not speak. tools/checks/lines.mjs
 * holds it to that.
 * Whoever plays knows nothing of docs/story-plan.md: a line that only makes sense to somebody who has read it is the wrong line.
 */
export interface Line {
  /** Who it is, above the line. Nothing for something written */ who?: string;
  text: string;
}
export const LINES = {
  thief: { who: 'Guard', text: 'Just a thief. Stay there, I have her.' },
  earnest: { who: 'Guard', text: 'She killed him. All of you, now!' },
  away: { who: 'Guard', text: 'That is no thief. That is a beast!' },
  graves: { who: 'Gravekeeper', text: 'Nothing to steal here. Go home.' },
  // noon and night
  tace: { who: 'Inquisitor', text: 'This is Tace, an elf without home or church.' },
  bread: { who: 'Inquisitor', text: 'She stole a loaf of bread, and two candles from our altar.' },
  kneel: { who: 'Inquisitor', text: 'And when our bells rang, she did not kneel.' },
  only: { who: 'Widow', text: 'They hang her for bread?' },
  quiet: { who: 'Guard', text: 'Quiet, or you hang beside her.' },
  theft: { who: 'Inquisitor', text: 'For this she dies by the rope, at noon, before you all.' },
  knots: { who: 'Inquisitor', text: 'No loose knots today, hangman. I am watching you.' },
  dead: { who: 'Hangman', text: 'You were dead. I carried you here myself.' },
  loose: { who: 'Hangman', text: 'For our people I tie loose knots, so they live.' },
  tied: { who: 'Hangman', text: 'Yours I tied properly. The inquisitor was watching me.' },
  sun: { who: 'Hangman', text: 'Only a beast survives that. But you stood in the sun.' },
  knives: { who: 'Hangman', text: 'I will not ask. Here, take your knives.' },
  home: { who: 'Hangman', text: 'Come home. The others will think I saved you too.' },
  // by day, on the way
  day: { who: 'Pilgrim', text: 'It is day! It is day!' },
  // the den: the first time
  house: { text: 'The hangman\u2019s house. Nobody else ever comes here.' },
  lives: { who: 'Lookout', text: 'She lives! I told you he would tie it loose.' },
  job: { who: 'Old woman', text: 'Good. There is work. The gravekeeper has to die.' },
  beast: { who: 'Clerk', text: 'And it must look like a beast did it. As always.' },
  cup: { who: 'Locksmith', text: 'We have all bled into the cup. Pour it away outside.' },
  // and later
  pays: { who: 'Clerk', text: 'One of the three churches paid. We never ask which.' },
  cart: { who: 'Lookout', text: 'Now they say the beast is as big as a cart!' },
  cuff: { who: 'Locksmith', text: 'There is blood on your cuff. Other one.' },
  turn: { who: 'Old woman', text: 'Then make me one too. I have no winter left.' },
  mine: { who: 'Locksmith', text: 'Take mine, then. You only had to ask.' },
  nobody: { who: 'Lookout', text: 'I never saw a thing. Nobody ever does.' },
  all: { who: 'Clerk', text: 'So that is why no beast ever comes near us.' },
  // the slip
  slip: { text: 'The gravekeeper puts the Risen back into their graves.' },
  slip2: { text: 'Let a beast find him.' },
  // the deal
  work: { who: 'Inquisitor', text: 'You hung very still. I have work for you.' },
  offer: { who: 'Inquisitor', text: 'Destroy the other two churches, and your people go free.' },
  still: { who: 'Inquisitor', text: 'That was silver.' },
} satisfies Record<string, Line>;
export type LineId = keyof typeof LINES;
/** On the board beside the gallows: what is written over the picture, and under it. n: how many have got away from her */
export const POSTER = {
  head: 'Beware the Beast',
  foot: (n: number) => ['It drinks blood.', n ? `Seen by ${n} who got away.` : 'Nobody who saw it lived.'],
};
/** On the gravekeeper's board: everybody he buried. True: he has seen them in the fields since */
export const NAMES: [string, boolean][] = [
  ['Anna Rode', true],
  ['Hans Rode', true],
  ['Jost Kemmer', false],
  ['Widow Lange', true],
  ['Peter, a child', false],
  ['Martin Vogt', true],
  ['Els Brandt', true],
  ['Kunz the smith', true],
];
