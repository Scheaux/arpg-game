import { Ray, Vector3 } from 'three/webgpu';
import type { Assassin } from './Assassin';
import type { Enemy } from './Enemy';
import { SEEK } from './slash';

const a = new Vector3(),
  b = new Vector3();
/** m around a body that still count as pointing at him, and how much more it takes to let go of him again. */
const AROUND = 0.4,
  STICKY = 0.12;

/** Who she is after. Whoever the cursor is on comes first, then whoever she is already fighting. The outline always shows `now`: red, or yellow if he leaves her alone. */
export class Target {
  hover: Enemy | null = null;
  lock: Enemy | null = null;
  /** Impale's victim stays the target after the button is let go */ private kept = false;
  get now() {
    return this.hover ?? this.lock;
  }
  /** cursor: the line of sight through it, or null if it is not over the game. */
  look(cursor: Ray | null, all: Enemy[]) {
    let best = 1e9,
      to: Enemy | null = null;
    if (cursor)
      for (const e of all) {
        if (!e.alive) continue;
        const d = near(cursor, e) - (e === this.hover ? STICKY : 0);
        if (d < AROUND && d < best) {
          best = d;
          to = e;
        }
      }
    this.hover = to;
  }
  /** kept: until he dies, she leaves him, or goes for somebody else. Otherwise only while the button is held. */
  take(e: Enemy, kept = false) {
    if (e !== this.lock || kept) this.kept = kept;
    this.lock = e;
  }
  release() {
    if (!this.kept) this.lock = null;
  }
  clear() {
    this.hover = this.lock = null;
    this.kept = false;
  }
  /** after: whom she is running to. He stays, however far away he is. */
  step(hero: Assassin, after?: Enemy) {
    const e = this.lock;
    if (e && (!e.alive || (!hero.casting && e !== after && e.pos.distanceTo(hero.pos) > SEEK + 0.6))) {
      this.lock = null;
      this.kept = false;
    }
    if (this.hover && !this.hover.alive) this.hover = null;
  }
}
/** Distance from a line of sight to his body: trunk and both legs. */
function near(r: Ray, e: Enemy) {
  let m = 1e9;
  for (const [x, y] of [
    ['pelvis', 'Head'],
    ['pelvis', 'foot_l'],
    ['pelvis', 'foot_r'],
  ])
    m = Math.min(m, r.distanceSqToSegment(e.rig.pos(x, a), e.rig.pos(y, b)));
  return Math.sqrt(m);
}
