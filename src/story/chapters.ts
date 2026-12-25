import { deal } from './deal';
import { den } from './den';
import { grave } from './grave';
import { night } from './night';
import { noon } from './noon';
import type { Chapter, ChapterId } from './stage';

/** The story, one place after the other. ?chapter=noon begins it */
export const CHAPTERS: Record<ChapterId, Chapter> = { noon, night, den, grave, deal };
const KEY = 'chapter';
/** Where the story was left */
export const kept = () => {
  const c = localStorage.getItem(KEY);
  return c && c in CHAPTERS ? (c as ChapterId) : undefined;
};
export const keep = (c: ChapterId) => localStorage.setItem(KEY, c);
/**
 * Goes to a chapter, or to the main menu, and takes along how it is drawn. In the place of the page before it: "back" does not lead into the
 * middle of the story, and a window in which only one page was ever opened may be closed by the game itself.
 */
export function open(c?: ChapterId | { look: string }) {
  const was = new URLSearchParams(location.search),
    q = new URLSearchParams();
  if (typeof c === 'string') q.set('chapter', c);
  else if (c) q.set('look', c.look);
  for (const k of ['q', 'blind']) if (was.has(k)) q.set(k, was.get(k)!);
  location.replace(location.pathname + (q.size ? '?' + q : ''));
}
