import type { Act, Assassin } from '../game/Assassin';

const soft = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};

/** Part of a clip, once. */
export class Once implements Act {
  readonly name = 'once';
  free = false;
  readonly safe = false;
  private t = 0;
  private done = false;
  constructor(
    private clip: string,
    private from: number,
    private to: number,
    private rate = 1,
    /** s into it, and what happens then */ private when = 0.3,
    private then = () => {},
  ) {}
  step(h: Assassin, dt: number) {
    this.t += dt;
    h.vel.multiplyScalar(Math.exp(-14 * dt));
    h.pos.addScaledVector(h.vel, dt);
    h.runW = 0;
    h.enter('once' + this.clip, 0.1);
    if (!this.done && this.t >= this.when) {
      this.done = true;
      this.then();
    }
    const x = this.from + this.t * this.rate;
    h.bank.sample(this.clip, x, false, h.pose);
    this.free = this.done && this.t > this.when + 0.2;
    return x < this.to;
  }
}
/** She stands on the trapdoor, her hands behind her back. Then there is no trapdoor. */
export class Stand implements Act {
  readonly name = 'stand';
  readonly free = false;
  readonly safe = true;
  readonly lifted = true;
  /** s since it opened, or -1 */ falls = -1;
  constructor(private up: number) {}
  step(h: Assassin, dt: number) {
    if (this.falls >= 0) this.falls += dt;
    h.vel.set(0, 0, 0);
    h.runW = 0;
    h.enter('stand', 0.1);
    h.idleT += dt;
    h.pos.y = this.up - (this.falls > 0 ? Math.min(0.55, 4.9 * this.falls * this.falls) : 0);
    h.bank.sample('Idle_Loop', h.idleT, true, h.pose);
    return true;
  }
}
/** She lies on a cart, comes back, and climbs down. */
export class Wake implements Act {
  readonly name = 'wake';
  free = false;
  readonly safe = true;
  readonly lifted = true;
  /** s since she began to move, or -1 */ t = -1;
  private from = [0, 0];
  constructor(
    /** m above the ground */ private up: number,
    /** Where she comes down */ private to: [x: number, z: number, yaw: number],
  ) {}
  step(h: Assassin, dt: number) {
    if (this.t >= 0) this.t += dt;
    const t = Math.max(0, this.t),
      hop = (t - 1.98) / 0.42;
    h.vel.set(0, 0, 0);
    h.runW = 0;
    if (t <= 1.6) this.from = [h.pos.x, h.pos.z];
    if (t < 1.75) {
      h.enter('wake', 0.1);
      h.pos.y = this.up;
      h.bank.sample('LayToIdle', Math.min(1.53, t * 0.95), false, h.pose);
      if (t > 1.2) h.turn(this.to[2], Math.min(7, (t - 1.2) * 13), dt);
      return true;
    }
    const k = soft(hop);
    h.enter('hop', 0.2);
    h.turn(this.to[2], 7, dt);
    h.pos.x = this.from[0] + (this.to[0] - this.from[0]) * k;
    h.pos.z = this.from[1] + (this.to[1] - this.from[1]) * k;
    h.pos.y = hop <= 0 ? this.up : Math.max(0, this.up * (1 - Math.max(0, hop) ** 2) + 0.14 * Math.sin(Math.PI * Math.min(1, hop)));
    // crouched, then in the air, then down: the two halves of a jump
    h.bank.sample(
      'Leap',
      hop <= 0 ? 0.12 + 0.24 * ((t - 1.75) / 0.23) ** 2 : hop < 1 ? 0.36 + 0.58 * hop : 0.94 + (t - 2.4),
      false,
      h.pose,
    );
    this.free = hop > 1.4;
    return t < 3.45;
  }
}
