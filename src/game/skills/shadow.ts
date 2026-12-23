import { Vector3 } from 'three/webgpu';
import type { Act, Assassin } from '../Assassin';
import type { Enemy } from '../Enemy';
import { leg } from '../limbs';
import { type Track, ease, track } from '../skill';
import { DASH } from '../slash';
import type { World } from '../World';
import { type Aim, Pool, type Slot } from './slot';

/** SHADOW STEP (Space). A roll that dissolves into smoke, out of anything and through anybody. */
export const SHADOW = {
  far: 4.2,
  again: 0.6, // s from the start of one to the start of the next
  time: 0.55,
  speedUp: 0.045,
  // the clip Roll: head down at .45, on her feet again at .8, up at 1.1
  clip: [
    [0, 0.08],
    [0.2, 0.58],
    [0.31, 0.7], // here she drops onto her back: slower, or it looks like a slam
    [0.38, 0.8],
    [0.55, 1.0],
  ] as Track,
  dissolve: [
    [0, 0],
    [0.06, 0.9],
    [0.28, 0.9],
    [0.42, 0],
  ] as Track,
  safe: [0.03, 0.4],
  free: 0.42,
  near: 0.75, // m from her way: whoever is that close is cut
  open: [3, 1.35] as [number, number],
  leg: 60, // what the leg on her side takes: the second time through it comes off
  past: 1.1, // m behind somebody she ends up at least
  extra: 1.2, // m more than far at most
};
const UP = new Vector3(0, 1, 0),
  S = SHADOW,
  STEP = 1 / 120,
  v = new Vector3();
/** How fast she is, 0..1: up at once, then slower and slower. */
const pace = (t: number) => ease(Math.min(1, t / S.speedUp), 'inOut') * Math.max(0, 1 - t / S.time);
let AREA = 0,
  most = 0;
for (let t = STEP; t < S.time; t += STEP) {
  AREA += pace(t) * STEP;
  if (t < S.free) most = AREA;
}
/** How much of the way lies behind her when something else may take over. */
const FREE = most / AREA;

class Roll implements Act {
  readonly name = 'roll';
  free = false;
  safe = false;
  private t = 0;
  private dir = new Vector3();
  private far = S.far;
  private was = new Vector3();
  private d0 = 0;
  private who: Enemy | null = null;
  cut: Enemy[] = [];
  constructor(private world: World) {}
  start(h: Assassin, who: Enemy | null) {
    this.t = 0;
    this.free = this.safe = false;
    this.who = who;
    this.cut = [];
    this.d0 = h.u.dissolve.value;
    this.was.copy(h.vel);
    if (h.wish.lengthSq() > 0.1) this.dir.copy(h.wish).normalize();
    else h.forward(this.dir);
    this.far = S.far + this.beyond(h.pos);
    h.perform(this, DASH);
  }
  /** How much further she has to go so as not to come out inside somebody. */
  private beyond(from: Vector3) {
    let more = 0;
    for (let i = 0; i < 2; i++)
      for (const e of this.world.enemies) {
        if (!e.alive) continue;
        v.copy(e.pos).sub(from).setY(0);
        const along = v.dot(this.dir),
          past = (S.far + more) * FREE - along; // m behind him where it may end
        if (v.addScaledVector(this.dir, -along).length() < S.near && past > -0.6 && past < S.past)
          more = Math.min(S.extra, more + (S.past - past) / FREE);
      }
    return more;
  }
  step(h: Assassin, dt: number) {
    const w = this.world,
      t = (this.t += dt);
    if (t >= S.time) {
      h.vel.set(0, 0, 0);
      return false;
    }
    this.free = t >= S.free;
    this.safe = t > S.safe[0] && t < S.safe[1];
    h.enter('roll', 0.025);
    h.bank.sample('Roll', at(S.clip, t), false, h.pose);
    h.runW = 0;
    h.vel
      .copy(this.was)
      .multiplyScalar(1 - ease(Math.min(1, t / S.speedUp), 'inOut'))
      .addScaledVector(this.dir, (pace(t) * this.far) / AREA);
    h.pos.addScaledVector(h.vel, dt);
    h.u.dissolve.value = Math.max(track(S.dissolve, t), this.d0 * (1 - t / 0.06));
    // Into her direction within three steps, and round to whoever she went through while there is nothing of her to see
    const last = this.who && this.cut.includes(this.who) ? this.who : this.cut.at(-1);
    if (last && t > 0.27 && h.wish.lengthSq() < 0.1) h.turn(Math.atan2(last.pos.x - h.pos.x, last.pos.z - h.pos.z), 34, dt);
    else if (dt > 0) {
      const to = Math.atan2(this.dir.x, this.dir.z),
        d = Math.atan2(Math.sin(to - h.yaw), Math.cos(to - h.yaw));
      h.yaw += d / Math.max(1, 4 - Math.round(t / STEP));
    }
    if (dt > 0 && t < 0.36) w.puff(h.pos, 2);
    for (const e of w.enemies) {
      if (!e.alive || this.cut.includes(e) || Math.hypot(e.pos.x - h.pos.x, e.pos.z - h.pos.z) > S.near) continue;
      this.cut.push(e);
      const i = leg(e, h.pos);
      w.maim(e, i, S.leg / e.weak, e.rig.pos(i === 2 ? 'calf_l' : 'calf_r', new Vector3()), UP, this.dir.clone().multiplyScalar(1.6));
      e.mark(this.dir);
      e.hit({ dir: this.dir, damage: 0, knock: 0.4, bend: 0.6, clip: 'Hit_Chest', flash: 0.6, open: S.open });
      w.bleed(e.wound(new Vector3()), v.copy(this.dir).setY(0.15), 7, 2.1);
      w.onEvent('through', e.pos, 1);
    }
    return true;
  }
  end(h: Assassin) {
    h.u.dissolve.value = 0;
  }
}
/** Straight lines between the points. */
function at(tr: Track, t: number) {
  const i = Math.max(
      1,
      tr.findIndex(p => t < p[0]),
    ),
    [a, x] = tr[i - 1],
    [b, y] = tr[i];
  return x + ((y - x) * (t - a)) / (b - a);
}

export class Shadow implements Slot {
  readonly id = 'shadow';
  readonly name = 'Shadow Step';
  readonly key = 'Space';
  readonly icon =
    '<path d="M14 5a2 2 0 1 0 0 .1M13 9c-4 0-5 3-4 6l4 1 1 4M13 9l4 2 3-1"/><path d="M3 8c2-1 3 1 5 0M2 13c2-1 3 1 5 0M4 18c2-1 3 1 5 0" opacity=".5"/>';
  readonly repeat = false;
  readonly pool = new Pool(1, 0);
  readonly marks = { roll: 'Roll', through: 'Through him' };
  readonly tune = SHADOW;
  private wait = 0;
  private roll!: Roll;
  readonly demo = {
    length: 1.8,
    play: (w: World, step: number) => {
      const e = w.enemies[0],
        h = w.hero;
      if (!step) h.wish.copy(e.pos).sub(h.pos).setY(0).setLength(5.4);
      if (step === 60) w.press(this.id, { at: e.pos, who: e });
      if (step === 61) h.wish.set(0, 0, 0);
      if (step === 92) w.attack(e.pos, e);
    },
  };
  init(w: World) {
    this.roll = new Roll(w);
  }
  reset() {
    this.wait = 0;
  }
  can(w: World) {
    return !w.hero.casting && !w.hero.bound && this.wait <= 1e-6;
  }
  use(w: World, aim: Aim) {
    if (!this.can(w)) return false;
    const h = w.hero;
    this.wait = S.again;
    w.leaveGhost();
    w.puff(h.pos, 12);
    h.lay();
    this.roll.start(h, aim.who);
    w.onEvent('roll', h.pos, 1);
    return true;
  }
  step(_: World, dt: number) {
    this.wait = Math.max(0, this.wait - dt);
  }
}
