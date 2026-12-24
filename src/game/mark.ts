import { Vector3 } from 'three/webgpu';
import { type Enemy, KNEELS } from './Enemy';
import type { World } from './World';

/** What became of him */
export type Fate = 'struck' | 'fed' | 'spared';
/** m from him, and s she has to stay that far: then she has turned away */
const AWAY = 5.5,
  SURE = 0.5,
  /** m/s he leaves with, and s until he has got up */ LEAVES = 1.5,
  UP = 1.3;
const v = new Vector3();

/** Somebody with a name, on his knees. There is no menu: she strikes, or feeds, or walks away. */
export class Mark {
  fate?: Fate;
  private away = 0;
  private up = 0;
  private exit?: Vector3;
  constructor(
    private world: World,
    readonly e: Enemy,
  ) {
    e.easy = () => e.knees >= KNEELS;
  }
  reset() {
    this.fate = this.exit = undefined;
    this.away = this.up = 0;
  }
  private set(f: Fate) {
    if (this.fate === f) return;
    this.fate = f;
    this.world.onFate(f, this.e);
  }
  /** True once there is nothing left to decide by himself. */
  step(w: World, dt: number) {
    const e = this.e;
    if (e.gone) return true;
    if (!e.alive) {
      this.set(e.drained ? 'fed' : 'struck');
      return true;
    }
    if (this.fate === 'spared') {
      this.leave(w, dt);
      return true;
    }
    if (e.knees < KNEELS || e.gripped) return false;
    this.away = w.hero.pos.distanceTo(e.pos) > AWAY && !w.hero.down ? this.away + dt : 0;
    if (this.away > SURE) {
      this.set('spared');
      e.knees = -1;
      e.perform({ clip: 'Fixing_Kneeling', from: 3.9, rate: 1, blend: 0.16 });
      // enough of his blood for a dead man
      if (w.gore) w.parts?.bleed?.spray(e.pos.clone().setY(0.4), v.set(0.2, -1, 0.1).clone(), 14, 0.7);
      this.exit = (w.level?.exits ?? []).map(([x, z]) => new Vector3(x, 0, z)).sort((a, b) => a.distanceTo(e.pos) - b.distanceTo(e.pos))[0];
    }
    return false;
  }
  private leave(w: World, dt: number) {
    const e = this.e;
    this.up += dt;
    e.eyes = undefined;
    if (this.up < UP) return;
    const goal = this.exit ?? v.copy(e.pos).multiplyScalar(2).sub(w.hero.pos).clone();
    w.fight.guards.walk(w, e, goal, LEAVES, 0, dt);
    if (this.exit ? e.pos.distanceTo(this.exit) < 0.9 : e.pos.distanceTo(w.hero.pos) > 16) {
      e.leave();
      w.onEvent('left', e.pos, 1, e);
    }
  }
}
