import { Vector3 } from 'three/webgpu';
import type { Act, Assassin } from './Assassin';
import type { Enemy } from './Enemy';
import { HURT } from './fall';
import type { World } from './World';

/** FEEDING (E). On the living only. She is open to everybody for as long as it takes. Seconds, m, degrees. */
export const FEED = {
  reach: 2.3, // from here she has him
  weak: 0.4, // of his health: below that somebody who fights cannot keep her off
  come: 0.2, // s until she is at his neck
  near: 0.25, // m between them
  time: 2.5,
  free: 0.45, // from then on she can let go of him and do something else
  sip: 0.42, // one swallow
  bend: 33, // she over him. How he hangs back from her is in Enemy.limp
};
const F = FEED,
  v = new Vector3(),
  w = new Vector3(),
  soft = (x: number) => {
    const k = Math.max(0, Math.min(1, x));
    return k * k * (3 - 2 * k);
  };

export class Feed implements Act {
  readonly name = 'feed';
  free = false;
  readonly safe = false;
  /** Whose blood it is */ who?: Enemy;
  /** Somebody has been drained: nothing is left of him */ onDone = (_: Enemy) => {};
  private t = 0;
  private hp = 0;
  private from = new Vector3();
  private sips = 0;
  /** 0..1: how much of her hold on him is there. Never lets go all at once */ private hold = 0;
  private pull = 0; // how fast that changes: neither taking hold nor letting go starts with a jerk
  private hands = [new Vector3(), new Vector3()];
  constructor(private world: World) {}
  reset() {
    this.who = undefined;
    this.hold = this.pull = this.t = 0;
  }
  /** Whoever she could feed on right now: he does not expect it, or cannot keep her off. */
  prey(): Enemy | undefined {
    const { hero: h, enemies } = this.world;
    if (h.down || h.act || h.casting) return;
    let best: Enemy | undefined,
      least = F.reach;
    for (const e of enemies) {
      if (!e.alive || !e.kind.person || e.gripped || !e.easy()) continue;
      const d = e.pos.distanceTo(h.pos);
      if (d < least) {
        least = d;
        best = e;
      }
    }
    return best;
  }
  start(who: Enemy) {
    const w = this.world,
      h = w.hero;
    this.who = who;
    this.t = this.sips = 0;
    this.hp = h.hp;
    this.free = false;
    this.from.copy(h.pos);
    who.gripped = who.hurt = true;
    who.perform();
    who.go.set(0, 0, 0);
    h.lay();
    h.perform(this);
    w.onEvent('bite', who.chest(new Vector3()), 1, who);
  }
  step(h: Assassin, dt: number) {
    const e = this.who!,
      t = (this.t += dt);
    if (h.hp < this.hp || !e.alive) return false; // somebody has hit her: she lets go of him
    this.hp = h.hp;
    const k = soft(t / F.come),
      to = v.copy(this.from).sub(e.pos).setY(0);
    if (to.lengthSq() < 1e-4) to.set(0, 0, 1);
    to.normalize();
    h.pos.copy(this.from).lerp(w.copy(e.pos).addScaledVector(to, F.near), k).setY(0);
    h.vel.set(0, 0, 0);
    h.runW = 0;
    const face = Math.atan2(-to.x, -to.z);
    h.turn(face, 22, dt);
    e.turn(face + Math.PI, 16, dt);
    this.free = t > F.free;
    h.enter('feed', 0.09);
    h.idleT += dt;
    h.bank.sample('Idle_Loop', h.idleT, true, h.pose);
    if (t > 0.3 && Math.floor((t - 0.3) / F.sip) >= this.sips && t < F.time - 0.2) {
      this.sips++;
      const at = e.rig.pos('neck_01', new Vector3());
      this.world.onEvent('drink', at, 1, e);
      this.world.bleed(at, to, 3, 0.7);
    }
    if (t < F.time) return true;
    this.world.hunger.feed(1);
    h.hp = HURT.health;
    e.gripped = false;
    e.hit({ dir: to.clone().negate(), damage: e.maxHp * 2, knock: 0.3, bend: 0.2, clip: 'Hit_Chest', flat: true });
    this.onDone(e);
    this.who = undefined;
    return false;
  }
  /** Over, for whatever reason. */
  end() {
    const e = this.who;
    this.who = undefined;
    if (!e) return;
    e.gripped = false;
    if (!e.alive) return;
    // not finished: he staggers away from her, and she has had what she has had
    const k = Math.min(1, this.t / F.time);
    this.world.hunger.feed(k * 0.6);
    e.hit({
      dir: v.copy(e.pos).sub(this.world.hero.pos).setY(0).normalize().clone(),
      damage: e.hp * k * 0.6,
      knock: 2.6,
      bend: 0.8,
      clip: 'Hit_Chest',
      flat: true,
    });
  }
  /** Once she has her pose for this step, and he his: her hands are on him and her mouth is at his neck. */
  pose(dt: number) {
    const h = this.world.hero,
      e = this.who,
      on = e && h.act === this;
    if (!on && this.hold < 0.004) {
      this.hold = this.pull = 0;
      return;
    }
    const w = on ? 22 : 18;
    this.pull += (((on ? 1 : 0) - this.hold) * w * w - 2 * w * this.pull) * dt;
    this.hold += this.pull * dt;
    const k = this.hold;
    h.pitch('spine_01', F.bend * 0.35 * k);
    h.pitch('spine_03', F.bend * 0.45 * k);
    h.roll('neck_01', -16 * k);
    h.pitch('Head', F.bend * 0.3 * k);
    if (e) {
      // one hand behind his head, the other one holds his shoulder
      e.rig.pos('Head', this.hands[0]).addScaledVector(e.forward(v), -0.07);
      e.rig.pos('upperarm_l', this.hands[1]).addScaledVector(e.forward(v), -0.03);
    }
    h.rig.ik('upperarm_l', 'lowerarm_l', 'hand_l', this.hands[0], k * 0.9);
    h.rig.ik('upperarm_r', 'lowerarm_r', 'hand_r', this.hands[1], k * 0.9);
  }
}
