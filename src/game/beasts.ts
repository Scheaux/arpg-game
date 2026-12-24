import { Vector3 } from 'three/webgpu';
import type { Enemy } from './Enemy';
import type { Fight } from './fight';
import type { World } from './World';

/** How beasts hunt. Metres, seconds, m/s. */
export const BEASTS = {
  see: 11,
  pack: 9, // whoever is this close to one that has noticed her has noticed her too
  wake: [0.1, 0.45],
  ring: 4.1, // so far from her they go round her
  creep: 1.7,
  run: 4.4,
  stalk: [0.7, 1.9], // s until one of them comes for her
  rest: [1.1, 2.4], // and after it has struck
  leap: [2.6, 5.2], // it can jump at her from there
  leaps: 0.6, // how often it does, if it can
  near: 1.45,
  close: 0.95,
  twice: 0.6, // how often a second swipe follows the first
  apart: 0.55, // between two of any of them
  lose: 20,
};
const B = BEASTS,
  to = new Vector3(),
  goal = new Vector3(),
  wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

interface Head {
  mood: 'calm' | 'stalks' | 'comes';
  /** s until the next thing */ t: number;
  side: number;
  again: boolean;
}
/** They do not think her anything but prey: they go round her, and one after the other they jump. */
export class Beasts {
  private heads = new Map<Enemy, Head>();
  private n = 0;
  private at: Vector3[] = [];
  constructor(private fight: Fight) {}
  reset() {
    this.heads.clear();
    this.n = 0;
  }
  mood(e: Enemy) {
    return this.heads.get(e)?.mood ?? 'calm';
  }
  step(w: World, all: Enemy[], dt: number) {
    this.n++;
    all.forEach((e, i) => e.alive && this.mind(w, all, e, i, dt));
  }
  private stalk(H: Head, s: readonly number[]) {
    H.mood = 'stalks';
    H.t = this.fight.r([...s]);
    H.side = this.fight.r([0, 1]) < 0.5 ? -1 : 1;
  }
  private mind(w: World, all: Enemy[], e: Enemy, i: number, dt: number) {
    const H = this.heads.get(e) ?? this.heads.set(e, { mood: 'calm', t: -1, side: 1, again: false }).get(e)!,
      h = w.hero,
      d = to.copy(h.pos).sub(e.pos).setY(0).length(),
      away = Math.atan2(-to.x, -to.z),
      off = wrap(Math.atan2(to.x, to.z) - e.yaw),
      r = (x: readonly number[]) => this.fight.r([...x]);
    e.go.set(0, 0, 0);
    const hurt = e.hurt;
    e.hurt = false;
    e.mind.after = H.mood !== 'calm';
    if (e.strike >= 0) {
      this.fight.strike(w, e, d, off, dt);
      if (e.strike < 0) {
        if (H.again && d < B.near + 0.4) {
          H.again = false;
          this.begin(w, e, 1, d);
        } else this.stalk(H, B.rest);
      }
      return;
    }
    if (H.mood === 'calm') {
      e.eyes = undefined;
      e.fast = false;
      if (H.t < 0) {
        const look = (this.n + i * 3) % 10 === 0 && !h.down && d < B.see && (w.level?.clear(e.pos, h.pos) ?? true),
          with_ = all.some(x => x !== e && x.alive && this.mood(x) !== 'calm' && x.pos.distanceTo(e.pos) < B.pack);
        if (hurt || look || with_) H.t = hurt ? 0.02 : r(B.wake);
        else if (e.pos.distanceTo(e.home) > 0.4) this.fight.guards.walk(w, e, e.home, B.creep, 0.2, dt);
        return;
      }
      if ((H.t -= dt) > 0) return;
      w.onEvent('notice', e.pos, 1, e);
      this.stalk(H, B.stalk);
      return;
    }
    e.eyes = h.rig.pos('Head', (this.at[i] ??= new Vector3()));
    if (h.down || d > B.lose) {
      H.mood = 'calm';
      H.t = -1;
      return;
    }
    if (e.reels) return;
    H.t -= dt;
    if (H.mood === 'stalks') {
      // round her, never straight at her
      const a = away + H.side * 0.55;
      goal.copy(h.pos).add(to.set(Math.sin(a) * B.ring, 0, Math.cos(a) * B.ring));
      if (w.level && !w.level.inside(goal.x, goal.z)) H.side *= -1;
      e.fast = d > B.ring + (e.fast ? 1.2 : 2.5) && (e.fast || e.vel.length() > 1.1);
      this.fight.guards.walk(w, e, goal, e.fast ? B.run : B.creep, 0.1, dt);
      if (H.t > 0 || this.fight.gap > 0 || all.filter(x => x.alive && this.mood(x) === 'comes').length > 1) return;
      H.mood = 'comes';
      H.t = 3;
      H.again = r([0, 1]) < B.leaps;
      return;
    }
    // it comes: from far away with one jump, or on foot
    const turn = Math.max(-7 * dt, Math.min(7 * dt, off * (1 - Math.exp(-9 * dt)))),
      jumps = H.again && d > B.leap[0] && d < B.leap[1];
    if (jumps) {
      e.yaw += turn;
      e.fast = false;
      if (Math.abs(off) < 0.25 && this.fight.gap <= 0 && (w.level?.clear(e.pos, h.pos) ?? true)) {
        H.again = false;
        this.begin(w, e, 2, d);
      }
      return;
    }
    e.fast = d > 2 && (e.fast || e.vel.length() > 1.1);
    this.fight.guards.walk(w, e, h.pos, e.fast ? B.run : B.creep, B.near - 0.3, dt);
    if (d < B.near && Math.abs(off) < 0.6 && this.fight.gap <= 0) {
      H.again = r([0, 1]) < B.twice;
      this.begin(w, e, 0, d);
    } else if (H.t < 0) this.stalk(H, B.stalk);
  }
  private begin(w: World, e: Enemy, no: number, d: number) {
    e.begin(d - B.close, no);
    e.fast = false;
    this.fight.gap = B.apart;
    w.onEvent('claw', e.pos, 1, e);
  }
}
