/**
 * Everything anybody says or writes, and nothing anywhere else. At most two lines at a time, at most twelve words each. It never stops a
 * fight and never takes the keys away. She does not speak. tools/checks/lines.mjs holds it to that.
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
  theft: { who: 'Inquisitor', text: 'For theft. By the rope, at noon, before you all.' },
  tied: { who: 'Hangman', text: 'I tied that one properly.' },
  // by day, on the way
  day: { who: 'Pilgrim', text: 'It is day! It is day!' },
  // the den
  cart: { who: 'Lookout', text: 'Big as a cart, it was.' },
  pays: { who: 'Clerk', text: 'Nobody asks who pays. That is what they pay for.' },
  cuff: { who: 'Locksmith', text: 'There is blood on your cuff. Other one.' },
  turn: { who: 'Old woman', text: 'Then make me one too. I have no winter left.' },
  mine: { who: 'Locksmith', text: 'Take mine, then. You only had to ask.' },
  nobody: { who: 'Lookout', text: 'I never saw a thing. Nobody ever does.' },
  all: { who: 'Clerk', text: 'All those years we thought it was the smell.' },
  // the slip
  slip: { text: 'He keeps the dead from the Risen.' },
  slip2: { text: 'A beast will do.' },
  // the deal
  work: { who: 'Inquisitor', text: 'You hung very still. I have work for you.' },
  offer: { who: 'Inquisitor', text: 'Two churches. Then your name is on no list.' },
  still: { who: 'Inquisitor', text: 'That was silver.' },
} satisfies Record<string, Line>;
export type LineId = keyof typeof LINES;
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
