import { Vector3 } from 'three/webgpu';
import type { Enemy } from './Enemy';
import { Mark } from './mark';
import type { World } from './World';

/** THE INQUISITOR. Metres, seconds, m/s. How hard he hits is in kinds.ts. */
export const INQUISITOR_ = {
  walk: 1.5,
  run: 3.2,
  hurry: 4.2,
  near: 1.45,
  strike: 1.95,
  pause: [0.45, 1.05],
  lunge: [2.5, 4.6], // he comes at her from there with one long step
  lunges: 0.55, // how often
  shot: [3.2, 11],
  loads: 8, // s until he can shoot again
  stares: 1.9, // s: the ball went into her, and she is still coming
};
const K = INQUISITOR_,
  to = new Vector3(),
  v = new Vector3(),
  wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
export const LUNGE = 2,
  SHOT = 3;

/** He has seen her hang, and wants to buy her. waits: he stands there. What makes him fight is in story/deal.ts. */
export class Inquisitor {
  readonly fights = false;
  mood: 'waits' | 'leaves' | 'fights' | 'stares' | 'knees' = 'waits';
  t = 0;
  /** He turns to her and looks */ watches = false;
  readonly mark: Mark;
  /** Something hit him while he still waited */ onHurt = () => {};
  onLeft = () => {};
  private wait = 0;
  private load = 0;
  private stared = false;
  private at = new Vector3();
  constructor(
    world: World,
    readonly e: Enemy,
  ) {
    this.mark = new Mark(world, e);
    e.onKnees = () => {
      this.turn('knees');
      const v0 = e.forward(new Vector3()).multiplyScalar(0.8).setY(0.4);
      for (const k of ['sword', 'pistol']) e.held[k].drop(v0);
      world.onEvent('knees', e.pos, 1, e);
    };
  }
  reset() {
    this.mood = 'waits';
    this.t = this.wait = 0;
    this.load = 1.6;
    this.since = 0;
    this.stares = false;
    this.stared = this.watches = false;
    this.mark.reset();
  }
  /** Also once he is beaten */ get peaceful() {
    return this.mood === 'waits' || this.mood === 'leaves' || this.mood === 'knees';
  }
  private turn(m: Inquisitor['mood']) {
    this.mood = m;
    this.t = 0;
  }
  /** She has said no. */
  fight() {
    if (this.mood === 'fights') return;
    this.turn('fights');
    this.wait = 0.7;
    const e = this.e;
    e.perform();
    e.held.paper?.drop(e.forward(new Vector3()).multiplyScalar(0.5).setY(0.6));
    if (e.held.pistol.at !== e.hands.l) e.held.pistol.put(e.hands.l);
    e.stance = 'ready';
  }
  /** She has said yes. */
  leave() {
    this.turn('leaves');
    this.e.perform();
  }
  step(w: World, dt: number) {
    const e = this.e;
    e.go.set(0, 0, 0);
    if (this.mark.step(w, dt)) return;
    this.t += dt;
    const h = w.hero,
      d = to.copy(h.pos).sub(e.pos).setY(0).length(),
      off = wrap(Math.atan2(to.x, to.z) - e.yaw),
      hurt = e.hurt;
    e.hurt = false;
    e.mind.after = this.mood !== 'waits';
    e.eyes = this.mood === 'leaves' || (this.mood === 'waits' && !this.watches) ? undefined : h.rig.pos('Head', this.at);
    if (this.mood === 'waits') {
      if (hurt) this.onHurt();
      else if (this.watches) this.face(e.yaw + off, 2, dt);
      return;
    }
    if (this.mood === 'leaves') {
      if (hurt) return this.onHurt();
      const exit = (w.level?.exits ?? [])
        .map(([x, z]) => new Vector3(x, 0, z))
        .sort((a, b) => a.distanceTo(e.pos) - b.distanceTo(e.pos))[0];
      w.fight.guards.walk(w, e, exit, K.walk, 0, dt);
      if (e.pos.distanceTo(exit) < 0.9) {
        e.leave();
        w.onEvent('left', e.pos, 1, e);
        this.onLeft();
      }
      return;
    }
    if (this.mood === 'knees') return;
    if (this.mood === 'stares') {
      // he looks at the pistol, not at her
      e.hands.l.getWorldPosition(this.at);
      this.face(e.yaw + off, 1, dt);
      if (hurt || this.t > K.stares) {
        e.perform();
        this.turn('fights');
        this.wait = 0.3;
      }
      return;
    }
    w.fight.guards.draw(e);
    this.wait -= dt;
    this.load -= dt;
    if (e.strike >= 0) {
      const S = e.claw,
        no = e.no,
        was = e.strike - dt,
        hp = h.hp;
      if (no === SHOT && was < S.hit && e.strike >= S.hit) this.fire(w);
      w.fight.strike(w, e, d, off, dt);
      if (no === SHOT && h.hp < hp) this.stares = !this.stared && !h.down;
      this.since = 0;
      if (e.strike < 0) {
        this.wait = w.fight.r(K.pause);
        if (this.stares) {
          this.stares = false;
          this.stared = true;
          this.turn('stares');
          e.perform({ clip: 'Idle_Lantern_Loop', from: 0, to: 2.4, rate: 0.4, blend: 0.14, hold: true });
          w.onSay('still', e);
        }
      }
      return;
    }
    if (h.down) {
      this.face(e.yaw + off, 2, dt);
      e.fast = false;
      return;
    }
    const ready = this.wait <= 0 && !e.reels,
      clear = () => w.level?.clear(e.pos, h.pos) ?? true;
    if (ready && this.load <= 0 && d > K.shot[0] && d < K.shot[1] && Math.abs(off) < 0.35 && clear()) {
      this.load = K.loads;
      return this.begin(w, SHOT, 0);
    }
    if (ready && d > K.lunge[0] && d < K.lunge[1] && Math.abs(off) < 0.3 && clear()) {
      if (w.fight.r([0, 1]) < K.lunges) return this.begin(w, LUNGE, d - 1);
      this.wait = 0.5;
    }
    if (ready && d < K.strike && Math.abs(off) < 0.6) return this.begin(w, w.fight.r([0, 1]) < 0.5 ? 0 : 1, d - 0.95);
    const runs = d > (e.fast ? K.hurry - 1.4 : K.hurry) && (e.fast || e.vel.length() > 1.1);
    e.fast = runs || (e.fast && e.vel.length() > 1.9); // he slows down first
    w.fight.guards.walk(w, e, h.pos, runs ? K.run : K.walk, K.near, dt);
    this.since += dt;
    e.go.multiplyScalar(Math.max(0, Math.min(1, (this.since - 0.15) / 0.4))); // out of a blow nobody is at full pace at once
  }
  private stares = false;
  /** s since his last strike */ private since = 0;
  private begin(w: World, no: number, room: number) {
    this.e.begin(Math.max(0, room), no);
    this.e.fast = false;
    w.onEvent('claw', this.e.pos, 1, this.e);
  }
  private fire(w: World) {
    const e = this.e,
      at = new Vector3(0.31, 0.065, 0).applyMatrix4(e.hands.l.matrixWorld);
    w.flash.position.copy(at);
    w.flash.color.set(0xffc070);
    w.flash.intensity = 8;
    w.shake += 0.1;
    w.sparks(at, 24);
    if (w.vfx)
      for (let i = 0; i < 9; i++)
        w.smoke.emit({
          x: at,
          v: e
            .forward(v)
            .multiplyScalar(0.5 + i * 0.35)
            .setY(0.2 + 0.05 * i),
          life: 0.9 + 0.08 * i,
          s0: 0.1,
          s1: 0.7,
          rot: i,
          spin: 0.4,
          drag: 2.6,
          alpha: 0.8,
          col: [0.2, 0.19, 0.18],
        });
    w.onEvent('shot', at, 1, e);
  }
  private face(yaw: number, most: number, dt: number) {
    const x = wrap(yaw - this.e.yaw);
    this.e.yaw += Math.max(-most * dt, Math.min(most * dt, x * (1 - Math.exp(-9 * dt))));
  }
}
