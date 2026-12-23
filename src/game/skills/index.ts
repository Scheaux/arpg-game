import { Impale } from './impale';
import { Knives } from './knives';
import type { Slot } from './slot';

/** Every skill, in the order of the bar. */
export const makeSkills = (): Slot[] => [new Impale(), new Knives()];
