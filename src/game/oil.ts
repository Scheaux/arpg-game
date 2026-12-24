import { Object3D, Sprite, Vector3 } from 'three/webgpu';
import { Fire, flame } from '../looks/kit';
import type { World } from './World';

/** Oil that burns where it lands. */
export const OIL = {
  most: 5, // places at once
  flames: 6, // in each
  r: 1.15, // m
  lasts: 4.5, // s
  burn: 8, // out of her 100, per second
  dead: 90, // to the dead, per second
  fly: 0.55, // s through the air
  high: 1.1, // m
};
const O = OIL,
  v = new Vector3();

interface Pool {
  at: Vector3;
  from: Vector3;
  /** s since it was thrown, or -1 */ t: number;
  /** s it is in the air */ fly: number;
  flames: Sprite[];
  light?: { p: Vector3; i: number };
}

/** All there will ever be of it is in the scene from the start and hidden. */
export class Oil {
  private pools: Pool[] = [];
  private next = 0;
  /** s she has been standing in it */ private hot = 0;
  constructor(scene: Object3D) {
    for (let i = 0; i < O.most; i++) {
      const flames = Array.from({ length: O.flames }, (_, k) => {
        const f = flame(0.5, [1, 0.4, 0.08], i * 3.1 + k * 1.7);
        f.visible = false;
        scene.add(f);
        return f;
      });
      this.pools.push({
        at: new Vector3(),
        from: new Vector3(),
        t: -1,
        fly: O.fly,
        flames,
        light: Fire.here?.light(0, 0.6, 0, 0xff8a3a, 0, 7),
      });
    }
  }
  reset() {
    this.next = this.hot = 0;
    for (const p of this.pools) p.t = -1;
  }
  /** fly: s until it lands. 0: it is there at once */
  throw(from: Vector3, at: Vector3, fly = O.fly) {
    const p = this.pools[this.next++ % O.most];
    p.from.copy(from);
    p.at.copy(at).setY(0);
    p.t = 0;
    p.fly = fly;
  }
  /** Where it burns right now. */
  get burning() {
    return this.pools.filter(p => p.t >= p.fly);
  }
  step(w: World, dt: number) {
    let in_ = false;
    for (const p of this.pools) {
      if (p.t < 0) continue;
      const was = p.t;
      p.t += dt;
      if (was < p.fly && p.t >= p.fly) {
        w.onEvent('oil', p.at, 1);
        w.sparks(v.copy(p.at).setY(0.1), 16);
      }
      if (p.t < p.fly) continue;
      if (p.t > p.fly + O.lasts) {
        p.t = -1;
        continue;
      }
      const r = O.r * Math.min(1, (p.t - p.fly) / 0.2);
      in_ ||= p.at.distanceTo(w.hero.pos) < r + 0.1;
      for (const e of w.enemies)
        if (e.alive && !e.kind.mortal && e.pos.distanceTo(p.at) < r) {
          e.hp -= O.dead * dt;
          if (e.hp <= 0)
            e.hit({
              dir: v.copy(e.pos).sub(p.at).setY(0).normalize().clone(),
              damage: 1,
              knock: 0.2,
              bend: 0.4,
              clip: 'Hit_Chest',
              flat: true,
            });
        }
    }
    const h = w.hero;
    if (!in_ || h.safe || h.down) {
      this.hot = 0;
      return;
    }
    if (this.hot === 0) w.onEvent('hurt', h.pos, 0.3);
    this.hot += dt;
    w.scorch(O.burn * dt);
  }
  sync() {
    for (const p of this.pools) {
      const on = p.t >= 0,
        k = p.t < p.fly ? 0 : Math.min(1, (p.t - p.fly) / 0.25) * Math.min(1, (p.fly + O.lasts - p.t) / 0.9);
      if (p.light) {
        p.light.i = 13 * k;
        p.light.p.copy(p.at).setY(0.7);
      }
      p.flames.forEach((f, i) => {
        f.visible = on && (k > 0 || i === 0);
        if (!f.visible) return;
        if (p.t < p.fly) {
          // on its way
          const u = p.t / p.fly;
          f.position.lerpVectors(p.from, p.at, u).y += O.high * 4 * u * (1 - u) * 0.6;
          f.scale.set(0.2, 0.3, 1);
          return;
        }
        const a = i * 2.4,
          r = i ? O.r * (0.35 + 0.5 * ((i * 0.618) % 1)) : 0,
          s = k * (0.34 + 0.26 * ((i * 0.38) % 1));
        f.scale.set(s, s * 1.5, 1);
        f.position.set(p.at.x + Math.sin(a) * r, s * 0.55, p.at.z + Math.cos(a) * r);
      });
    }
  }
}
