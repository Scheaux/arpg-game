import type { Vector3 } from 'three/webgpu';
import type { Enemy } from '../Enemy';
import type { World } from '../World';
import type { Split } from '../../gore/Pieces';

/** Where the cursor is, and who is outlined. */
export interface Aim {
  at: Vector3;
  who: Enemy | null;
}

/** Charges that come back one after another. */
export class Pool {
  left: number;
  private t = 0;
  /** charges, seconds per charge. per 0: always full */
  constructor(
    readonly most: number,
    readonly per: number,
  ) {
    this.left = most;
  }
  /** 0..1 of the way to the next charge */
  get fill() {
    return this.left < this.most ? this.t / this.per : 1;
  }
  spend() {
    if (!this.left) return false;
    if (this.per) this.left--;
    return true;
  }
  step(dt: number) {
    if (this.left >= this.most) return;
    this.t += dt;
    if (this.t < this.per - 1e-6) return; // many small steps never add up exactly
    this.left++;
    this.t = this.left < this.most ? Math.max(0, this.t - this.per) : 0;
  }
  reset() {
    this.left = this.most;
    this.t = 0;
  }
}

/** One skill: what its key does. A skill is a file beside this one, and a line in index.ts. */
export interface Slot {
  readonly id: string;
  readonly name: string;
  /** KeyboardEvent.code, or 'Mouse2' */ readonly key: string;
  /** What the bar shows: the inside of a 24 by 24 SVG */ readonly icon: string;
  /** Holding the key goes on using it */ readonly repeat: boolean;
  readonly pool: Pool;
  /** Whether she could use it right now, charges aside */ can(w: World): boolean;
  /** False: not possible right now */ use(w: World, aim: Aim): boolean;
  /** Every step, whether it is in use or not. dt is 0 while the game freezes on a hit */ step(w: World, dt: number): void;
  reset(): void;
  /** Once, while loading: puts everything it will ever draw into the scene, hidden */ init?(w: World): void;
  /** Somebody, or a loose part, has just come apart */ split?(s: Split): void;
  /** Before drawing */ sync?(w: World): void;
  /** What the Timeline shows */ readonly demo: Demo;
  /** Events of the world that get a mark on the Timeline, and their names there */ readonly marks?: Record<string, string>;
}
/** Called before every step with its number, so it can press things at set times. */
export interface Demo {
  /** s, or 0: until a little after the last mark */ length: number;
  play(w: World, step: number): void;
}
