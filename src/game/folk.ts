import { Vector3 } from 'three/webgpu';
import type { Enemy, Play } from './Enemy';
import type { World } from './World';

/** m/s, m */
const RUNS = 3.7,
  SEES = 7,
  OUT = 15,
  to = new Vector3(),
  wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

/** Somebody who does not fight: sits, stands around, walks where he is told, and runs when he has had enough. */
export class Folk {
  readonly fights = false;
  readonly peaceful = true;
  /** What he does where he belongs: sit, lean, talk */ seat?: Play;
  goal?: Vector3;
  pace = 1.3;
  /** He keeps his eyes on her while she is near */ watches = false;
  /** or on this */ sees?: Vector3;
  /** He runs for the nearest way out */ runs = false;
  /** Something hit him, or she let go of him alive */ onHurt = () => {};
  /** He has got away */ onGone = () => {};
  /** He is where he was told to go */ onThere = () => {};
  private at = new Vector3();
  private exit?: Vector3;
  private held = false;
  constructor(
    readonly e: Enemy,
    private first: Partial<Pick<Folk, 'seat' | 'watches' | 'pace'>> = {},
  ) {
    e.easy = () => true;
    Object.assign(this, first);
  }
  reset() {
    this.seat = undefined;
    this.goal = this.sees = this.exit = undefined;
    this.watches = this.runs = this.held = false;
    this.pace = 1.3;
    Object.assign(this, this.first);
  }
  flee() {
    if (this.runs || !this.e.alive) return;
    this.runs = true;
    this.goal = undefined;
    if (this.e.play) this.e.perform();
  }
  step(w: World, dt: number) {
    const e = this.e,
      h = w.hero;
    e.go.set(0, 0, 0);
    e.rooted = false;
    if (!e.alive) return;
    if (e.gripped) {
      this.held = true;
      return;
    }
    if (e.hurt || this.held) {
      e.hurt = this.held = false;
      this.onHurt();
    }
    const d = to.copy(h.pos).sub(e.pos).length();
    e.eyes = this.runs ? undefined : (this.sees ?? (this.watches && d < SEES ? h.rig.pos('Head', this.at) : undefined));
    if (this.runs) {
      this.exit ??= (w.level?.exits ?? []).map(([x, z]) => new Vector3(x, 0, z)).sort((a, b) => this.cost(w, a) - this.cost(w, b))[0];
      e.fast ||= e.vel.length() > 1.2;
      const goal = this.exit ?? to.multiplyScalar(-1).add(e.pos);
      w.fight.guards.walk(w, e, goal, RUNS, 0, dt);
      if (this.exit ? e.pos.distanceTo(this.exit) < 0.9 : d > OUT) {
        e.leave();
        w.onEvent('away', e.pos, 1, e);
        this.onGone();
      }
      return;
    }
    e.fast = false;
    if (this.goal) {
      if (e.play) e.perform();
      w.fight.guards.walk(w, e, this.goal, this.pace, 0.15, dt);
      if (e.pos.distanceTo(this.goal) < 0.25) {
        this.goal = undefined;
        this.onThere();
      }
      return;
    }
    if (this.seat) {
      e.rooted = true;
      if (!e.play) e.perform({ blend: 0.16, ...this.seat });
      return;
    }
    const face = wrap((this.watches && d < SEES ? Math.atan2(to.x, to.z) : e.homeYaw) - e.yaw);
    e.yaw += Math.max(-2.2 * dt, Math.min(2.2 * dt, face * (1 - Math.exp(-6 * dt))));
  }
  /** The way out that is near and does not lead past her */
  private cost(w: World, x: Vector3) {
    return x.distanceTo(this.e.pos) - 0.7 * x.distanceTo(w.hero.pos);
  }
}
