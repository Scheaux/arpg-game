import type { Act, Assassin } from './Assassin';
import type { World } from './World';

/** What a strike does to her, and what happens when there is nothing left. Seconds, m, m/s. */
export const HURT = {
  health: 100,
  rest: 4, // s without a scratch until she recovers
  heal: 9, // per second from then on
  stop: 0.035,
  shake: 0.09,
  push: 1.5,
  // Falling, lying, getting up: [time, clip] of Death01 and LayToIdle, which begins as the other ends
  fall: [0.3, 1.5, 1.3],
  lie: 0.7,
  rise: 1.35,
  clear: 3.2, // whoever stands this close is thrown back as she gets up
};
const H = HURT;

/** She falls, lies there, and gets up again with all her strength. */
export class Fall implements Act {
  readonly name = 'fall';
  free = false;
  readonly safe = true;
  private t = 0;
  private up = false;
  constructor(private world: World) {}
  start(h: Assassin) {
    this.t = 0;
    this.free = this.up = false;
    h.lay();
    h.perform(this);
    this.world.onEvent('fall', h.pos, 1);
  }
  step(h: Assassin, dt: number) {
    const t = (this.t += dt),
      [from, to, time] = H.fall,
      a = time + H.lie,
      k = (t - a) / H.rise;
    h.runW = 0;
    h.vel.multiplyScalar(Math.exp(-5 * dt));
    h.pos.addScaledVector(h.vel, dt);
    if (k < 0) {
      h.enter('fall', 0.07);
      h.bank.sample('Death01', from + (to - from) * Math.min(1, t / time), false, h.pose);
      return true;
    }
    if (!this.up) {
      this.up = true;
      this.world.rise();
    }
    if (k >= 1) return false;
    this.free = k > 0.85;
    h.hp = Math.max(h.hp, H.health * Math.min(1, k * 1.2));
    h.enter('rise', 0.09);
    h.bank.sample('LayToIdle', 1.53 * k, false, h.pose);
    return true;
  }
  end(h: Assassin) {
    h.hp = H.health;
  }
}
