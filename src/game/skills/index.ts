import { Impale } from './impale';
import type { Slot } from './slot';

/** Every skill, in the order of the bar. */
export const makeSkills = (): Slot[] => [new Impale()];
