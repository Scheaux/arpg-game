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

/** Where she can go: a chapter, the test room with some place and some company in it, or, if it is nothing, the main menu */
export type Goal = ChapterId | { look: string; foes?: string } | undefined;
/** Its address, so that a page that is loaded again begins there. How it is drawn goes along */
export function address(to: Goal) {
  const was = new URLSearchParams(location.search),
    q = new URLSearchParams();
  if (typeof to === 'string') q.set('chapter', to);
  else if (to) {
    q.set('look', to.look);
    if (to.foes) q.set('foes', to.foes);
  }
  for (const k of ['q', 'blind', 'test', 'webgl']) if (was.has(k)) q.set(k, was.get(k)!);
  return location.pathname + (q.size ? '?' + q : '');
}
