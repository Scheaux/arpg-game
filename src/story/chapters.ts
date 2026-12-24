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
/** Goes to a chapter, and takes along how it is drawn. */
export function open(c?: ChapterId) {
  const was = new URLSearchParams(location.search),
    q = new URLSearchParams();
  if (c) q.set('chapter', c);
  for (const k of ['q', 'blind']) if (was.has(k)) q.set(k, was.get(k)!);
  location.search = q.toString();
}
