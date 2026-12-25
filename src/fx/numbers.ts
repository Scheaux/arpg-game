import { Vector3 } from 'three/webgpu';
import { float, uniform } from 'three/tsl';

/**
 * Numbers and colours handed to a shader instead of written into it. Two materials that differ only in such numbers share one program, so the graphics
 * card's driver translates it once and not once per coat: most of what a loading screen waits for.
 */
export const num = (x: number) => uniform(x) as unknown as ReturnType<typeof float>;
export const rgb = (c: readonly number[]): any => uniform(new Vector3(c[0], c[1], c[2]));
