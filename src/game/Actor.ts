import { Group, MathUtils, Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { ClipBank, Inertializer, Pose, addDelta, blend } from '../anim/pose';
import { Rig } from '../anim/Rig';
import { bodyUniforms } from '../fx/materials';
import { Feet } from './feet';

export const UP = new Vector3(0, 1, 0);
const q = new Quaternion(),
  ax = new Vector3();

/** Shared body logic: position, facing, locomotion blending and pose output. */
export class Actor {
  group = new Group();
  rig: Rig;
  pose: Pose;
  tmp: Pose;
  ref: Pose;
  inert: Inertializer;
  u = bodyUniforms();
  pos = new Vector3();
  vel = new Vector3();
  yaw = 0;
  lean = new Vector3();
  locoT = 0;
  idleT = 0;
  runW = 0;
  readonly feet = new Feet();
  protected switchHL = 0;
  protected mode = '';
  constructor(
    public bank: ClipBank,
    model: Object3D,
    protected idle: string,
    protected run: string,
    protected runSpeed: number,
  ) {
    this.group.add(model);
    this.group.updateMatrixWorld(true);
    this.rig = new Rig(model, bank);
    const n = bank.bones.length;
    this.pose = new Pose(n);
    this.tmp = new Pose(n);
    this.ref = new Pose(n);
    this.inert = new Inertializer(n);
  }
  mask(f: (b: string) => number) {
    return new Float32Array(this.bank.bones.map(f));
  }
  forward(out = new Vector3()) {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }
  place() {
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    this.group.updateMatrixWorld(true);
  }
  /** Marks a motion change so the inertializer absorbs the jump. */
  enter(mode: string, halflife: number) {
    if (mode !== this.mode) {
      this.mode = mode;
      this.switchHL = halflife;
    }
  }
  turn(to: number, rate: number, dt: number) {
    const d = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw));
    this.yaw += d * (1 - Math.exp(-rate * dt));
  }
  locomotion(dt: number, out: Pose) {
    const sp = this.vel.length(),
      w = MathUtils.clamp(sp / (this.runSpeed * 0.55), 0, 1);
    this.runW += (w - this.runW) * (1 - Math.exp(-14 * dt));
    this.idleT += dt;
    this.locoT += dt * MathUtils.clamp(sp / this.runSpeed, 0.55, 1.3) * (this.runW > 0.01 ? 1 : 0); // stride follows ground speed, so feet stay planted
    if (this.runW < 0.01) this.locoT = 0;
    this.bank.sample(this.idle, this.idleT, true, out);
    if (this.runW > 0.001) blend(out, this.bank.sample(this.run, this.locoT, true, this.tmp), this.runW * this.runW * (3 - 2 * this.runW));
  }
  additive(out: Pose, clip: string, t: number, w: number, mask?: Float32Array) {
    const c = this.bank.get(clip);
    this.bank.sample(clip, t, false, this.tmp);
    this.bank.sample(clip, c.dur, false, this.ref);
    addDelta(out, this.tmp, this.ref, w, mask);
  }
  commit(dt: number) {
    this.inert.update(this.pose, Math.max(dt, 1e-4), this.switchHL);
    this.switchHL = 0;
    this.place();
    this.rig.apply(this.pose);
  }
  /** Looks at him the way he was one step ago. */
  before<T>(look: () => T) {
    this.rig.apply(this.inert.before);
    const x = look();
    this.rig.apply(this.pose);
    return x;
  }
  /** World-space pitch about the actor's own right axis; positive leans forward. */
  pitch(bone: string, deg: number) {
    ax.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.rig.rotateWorld(bone, q.setFromAxisAngle(ax, (deg * Math.PI) / 180));
  }
  matrix() {
    return new Matrix4().makeRotationY(this.yaw).setPosition(this.pos);
  }
}
