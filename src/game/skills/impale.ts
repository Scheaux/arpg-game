import { IMPALE } from '../impale';
import type { World } from '../World';
import { type Aim, Pool, type Slot } from './slot';

/** Impale (Q). What it does step by step is still in World and Assassin, its numbers in ../impale.ts. */
export class Impale implements Slot {
  readonly id = 'impale';
  readonly name = IMPALE.name;
  readonly key = 'KeyQ';
  readonly icon = '<path d="M20 4 9.5 14.5M20 4l-5 1.5M20 4l-1.5 5M7 12l5 5M9.5 14.5 5 19"/><path d="M3 9c1-3 3-5 6-6" opacity=".5"/>';
  readonly repeat = false;
  readonly pool = new Pool(1, 0);
  /** Timeline: the basic attack follows */ combo = true;
  readonly marks = { release: 'Release', vanish: 'Vanish', dagger: 'Dagger hits', teleport: 'Teleport' };
  readonly demo = {
    length: 0,
    play: (w: World, step: number) => {
      const e = w.enemies[0];
      if (!step) w.press(this.id, { at: e.pos, who: e });
      else if (this.combo && !w.hero.casting && e.alive && w.time > 0.1) w.attack(e.pos);
    },
  };
  can(w: World) {
    return !w.hero.casting && !w.hero.bound;
  }
  use(w: World, aim: Aim) {
    const e = aim.who?.alive ? aim.who : w.nearest(aim.at);
    if (!e || !w.cast(e, IMPALE)) return false;
    w.onTake(e);
    return true;
  }
  step() {}
  reset() {}
}
