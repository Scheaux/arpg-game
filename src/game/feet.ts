import { Vector3 } from 'three/webgpu';
import type { Actor } from './Actor';

/** Metres. A foot counts as lifted from this height of its ankle on; it stands at .07 */
const LIFT = 0.11,
  LOW = 0.13,
  FLAT = 0.072,
  /** It has to come this far forward before it can come down again */ REACH = 0.06,
  /** and this far on the ground before it drags */ SCRAPE = 0.14,
  p = new Vector3(),
  SIDES = ['foot_l', 'foot_r'];

/** Notices when a foot comes down, or drags. It only looks at the pose and changes nothing. A foot that was lifted is down once it is as low as it stands, or stops coming forward with its ankle low. Hers know by themselves when they stand. */
export class Feet {
  /** Furthest back, furthest forward, and highest since it last stood */ private back = [0, 0];
  private front = [0, 0];
  private high = [0, 0];
  private state = [-1, -1]; // -1 not watched, 0 stands, 1 comes forward, 2 the same and drags
  reset() {
    this.state.fill(-1);
  }
  /** walks: only then it counts. hear: what a foot did, and where */
  step(a: Actor, walks: boolean, hear: (what: 'step' | 'drag', at: Vector3) => void) {
    if (!walks) {
      if (this.state[0] >= 0) this.reset();
      return;
    }
    const s = Math.sin(a.yaw),
      c = Math.cos(a.yaw);
    for (let i = 0; i < 2; i++) {
      a.rig.pos(SIDES[i], p);
      const x = (p.x - a.pos.x) * s + (p.z - a.pos.z) * c,
        F = a.legs.feet[i];
      if (this.state[i] <= 0) {
        this.back[i] = this.state[i] < 0 ? x : Math.min(this.back[i], x);
        this.state[i] = 0;
        if (x < this.back[i] + REACH) continue;
        this.state[i] = 1;
        this.front[i] = x;
        this.high[i] = p.y;
      }
      this.front[i] = Math.max(this.front[i], x);
      this.high[i] = Math.max(this.high[i], p.y);
      if (this.state[i] === 1 && x > this.back[i] + SCRAPE && this.high[i] < LIFT) {
        this.state[i] = 2;
        hear('drag', p);
      } else if (
        a.legs.style.floor
          ? F.down && F.at.y < 0.012
          : p.y < LOW && (x < this.front[i] - 0.004 || (this.state[i] === 1 && this.high[i] >= LIFT && p.y < FLAT))
      ) {
        if (this.state[i] === 1 && this.high[i] >= LIFT) hear('step', p);
        this.state[i] = 0;
        this.back[i] = this.front[i] = x;
      }
    }
  }
}
