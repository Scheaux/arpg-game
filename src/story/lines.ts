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
} satisfies Record<string, Line>;
export type LineId = keyof typeof LINES;
