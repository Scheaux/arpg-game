import { type Part, prepare } from './slice';

/** Gets somebody ready to be cut, beside the game: it takes a tenth of a second or two, and that would be seen. */
const BODY = ['Skin', 'Maw'];
onmessage = ({ data: { n, parts, legs } }: MessageEvent<{ n: number; parts: Part[]; legs: number[] }>) =>
  postMessage({ n, whole: prepare(parts, BODY, new Set(legs)) });
