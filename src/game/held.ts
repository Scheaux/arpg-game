import { Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Rig } from '../anim/Rig';

const v = new Vector3(),
  p = new Vector3(),
  q = new Quaternion(),
  s = new Vector3(),
  y = new Vector3(),
  UP = new Vector3(0, 1, 0),
  tip = new Quaternion(),
  turn = new Quaternion();
/** m/s², how much is left of its speed when it hits the ground, and s until it lies flat */
const G = 9.8,
  BOUNCE = 0.28,
  FLAT = 0.16;

/** A place in a hand, defined in the rest pose as hers are: fingers run along X, the thumb is at +Z. What is in it is modelled with its handle around the origin, along +Y. */
export function socket(rig: Rig, side: 'l' | 'r', lean = new Vector3(side === 'r' ? -0.25 : 0.2, -0.1, 1)) {
  const n = side === 'r' ? -1 : 1,
    h = v.setFromMatrixPosition(rig.rest.get('hand_' + side)!),
    y = lean.clone().normalize(),
    x = new Vector3(n, 0, 0).addScaledVector(y, -y.x * n).normalize(),
    z = new Vector3().crossVectors(x, y);
  return fixed(rig, 'hand_' + side, new Matrix4().makeBasis(x, y, z).setPosition(h.x + n * 0.085, h.y - 0.032, h.z + 0.012));
}
/** A place on somebody, given in the rest pose, that goes with one bone. */
export function fixed(rig: Rig, bone: string, m: Matrix4) {
  const holder = new Object3D(),
    o = new Object3D();
  rig.attachRest(holder, bone);
  o.matrixAutoUpdate = false;
  o.matrix.copy(m);
  holder.add(o);
  return o;
}

/** Something he carries, wears at his belt, or has dropped. */
export class Held {
  /** Where it is: a place on him, or null on its way to the ground or lying there */ at: Object3D | null;
  private vel = new Vector3();
  private spin = new Vector3();
  private rests = false;
  /** s since it touched the ground */ private t = 0;
  /** s since he let go of it */ loose = 0;
  /** What came of it */ readonly thing: Object3D;
  /** It hangs from the hand and swings, as a lantern does */ hangs = false;
  private sway = new Vector3();
  private rate = new Vector3();
  private last?: Vector3;
  private lastV = new Vector3();
  /** scene: where it lies once it has been dropped. long: how far its other end is from the handle, m. home: where it is when everything begins */
  constructor(
    private scene: Object3D,
    thing: Object3D,
    readonly home: Object3D,
    readonly long = 0.8,
    /** How thick it is, m: that far above the ground it lies */ private thick = 0.02,
  ) {
    this.thing = thing;
    this.at = home;
    home.add(thing);
  }
  reset() {
    this.last = undefined;
    this.sway.set(0, 0, 0);
    this.rate.set(0, 0, 0);
    this.put(this.home);
    this.thing.visible = true;
  }
  put(at: Object3D) {
    if (this.at !== at || this.thing.parent !== at) at.add(this.thing);
    this.at = at;
    this.loose = 0;
    this.rests = false;
    this.thing.position.set(0, 0, 0);
    this.thing.quaternion.identity();
  }
  /** Straight down from the hand, but a little behind whatever the hand does. */
  private swing(dt: number) {
    this.at!.matrixWorld.decompose(p, q, s);
    const V = v
        .copy(p)
        .sub(this.last ?? p)
        .divideScalar(dt),
      ax = Math.max(-40, Math.min(40, (V.x - this.lastV.x) / dt)),
      az = Math.max(-40, Math.min(40, (V.z - this.lastV.z) / dt));
    (this.last ??= new Vector3()).copy(p);
    this.lastV.copy(V);
    const W = this.sway,
      R = this.rate;
    R.x += (-ax * 2.2 - W.x * 60 - R.x * 5) * dt;
    R.z += (-az * 2.2 - W.z * 60 - R.z * 5) * dt;
    W.addScaledVector(R, dt).clampLength(0, 0.9);
    y.set(-W.x, 1, -W.z).normalize();
    const facing = Math.atan2(this.at!.matrixWorld.elements[8], this.at!.matrixWorld.elements[10]);
    this.thing.quaternion.copy(q.invert()).multiply(tip.setFromUnitVectors(UP, y)).multiply(turn.setFromAxisAngle(UP, facing));
  }
  get lies() {
    return !this.at && this.rests;
  }
  /** Lets go of it. vel: how fast it goes on, m/s */
  drop(vel: Vector3) {
    if (!this.at) return;
    this.thing.updateWorldMatrix(true, false);
    this.thing.matrixWorld.decompose(p, q, s);
    this.scene.add(this.thing);
    this.thing.position.copy(p);
    this.thing.quaternion.copy(q);
    this.at = null;
    this.rests = false;
    this.t = 0;
    this.vel.copy(vel);
    // it tips over the way it flies
    this.spin
      .crossVectors(UP, vel)
      .multiplyScalar(1.4)
      .add(v.set(1.1, 0.8, 1.7));
  }
  /** hear: it hits the ground, and how hard from 0 to 1 */
  step(dt: number, hear?: (at: Vector3, power: number) => void) {
    if (this.at) {
      if (this.hangs && dt > 0) this.swing(dt);
      return;
    }
    this.loose += dt;
    if (this.rests || dt <= 0) return;
    const o = this.thing;
    this.vel.y -= G * dt;
    o.position.addScaledVector(this.vel, dt);
    const w = this.spin.length();
    if (w > 1e-3) o.quaternion.premultiply(q.setFromAxisAngle(s.copy(this.spin).divideScalar(w), w * dt));
    // the lower end of it touches first
    y.set(0, 1, 0).applyQuaternion(o.quaternion);
    const low = Math.min(0, y.y * this.long) - this.thick;
    if (o.position.y + low > 0 && !this.t) return;
    if (o.position.y + low <= 0) {
      if (this.vel.y < -0.6) {
        hear?.(o.position, Math.min(1, -this.vel.y / 4));
        this.vel.y *= -BOUNCE;
      } else this.vel.y = Math.max(0, this.vel.y);
      o.position.y = -low;
    }
    this.t += dt;
    const k = Math.exp(-dt / FLAT);
    this.vel.x *= k;
    this.vel.z *= k;
    this.spin.multiplyScalar(k);
    s.crossVectors(y, v.set(y.x, 0, y.z).normalize()); // down flat
    const a = Math.asin(Math.min(1, s.length()));
    if (a > 1e-4) o.quaternion.premultiply(q.setFromAxisAngle(s.normalize(), a * (1 - k)));
    this.rests = this.t > 1.4;
  }
}
