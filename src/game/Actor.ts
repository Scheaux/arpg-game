import { Group, MathUtils, Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { ClipBank, Inertializer, Pose, addDelta, blend } from '../anim/pose';
import { Rig } from '../anim/Rig';
import { bodyUniforms } from '../fx/materials';
import { Feet } from './feet';
import { Legs, Style } from './stride';

export const UP = new Vector3(0, 1, 0);
const q = new Quaternion(),
  ax = new Vector3();

/** How fast standing turns into walking and back, 1/s */
const BLEND = 18,
  /** Somebody who is pushed but does not want to walk: m/s at which he looks as if he did, and how fast that comes, 1/s */ PUSHED = {
    full: 0.44,
    rate: 14,
  };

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
  idleT = 0;
  runW = 0;
  readonly feet = new Feet();
  readonly legs: Legs;
  /** This step she stands or walks, and does nothing else */ protected loco = false;
  protected switchHL = 0;
  private same = false;
  /** How fast runW changes, 1/s */ private runV = 0;
  protected mode = '';
  constructor(
    public bank: ClipBank,
    model: Object3D,
    protected idle: string,
    protected run: string,
    style: Style,
  ) {
    this.group.add(model);
    this.group.updateMatrixWorld(true);
    this.rig = new Rig(model, bank);
    const n = bank.bones.length;
    this.pose = new Pose(n);
    this.tmp = new Pose(n);
    this.ref = new Pose(n);
    this.inert = new Inertializer(n);
    this.legs = new Legs(this, style, idle, run);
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
      this.same = false;
    }
  }
  turn(to: number, rate: number, dt: number) {
    const d = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw));
    this.yaw += d * (1 - Math.exp(-rate * dt));
  }
  /** She goes on running, but from another moment of the clip: what lies between them dies away with this halflife. */
  settle(halflife: number) {
    if (this.switchHL) return;
    this.switchHL = halflife;
    this.same = true;
  }
  /** Standing or walking. goal: which way she wants to go, m/s */
  locomotion(dt: number, out: Pose, goal: Vector3) {
    this.loco = true;
    this.legs.advance(dt, goal);
    const { mode, gait } = this.legs,
      sp = this.vel.length();
    if (mode === 'off') {
      // only pushed: he totters a little
      this.runW += (Math.min(1, sp / PUSHED.full) - this.runW) * (1 - Math.exp(-PUSHED.rate * dt));
      this.runV = 0;
      this.legs.phase =
        this.runW < 0.01 ? 0 : (this.legs.phase + (dt * MathUtils.clamp(sp / 0.8, 0.55, 1.3)) / this.bank.get(this.run).dur) % 1;
    } else {
      const w = mode === 'halt' ? 0 : MathUtils.clamp(sp / (gait.speed * 0.35), 0, 1),
        a = this.runV + (this.runW - w) * BLEND, // a critically damped spring
        e = Math.exp(-BLEND * dt);
      this.runW = Math.max(0, w + (this.runW - w + a * dt) * e);
      this.runV = (this.runV - a * BLEND * dt) * e;
    }
    this.idleT += dt;
    this.standing(dt, out);
    if (this.runW > 0.001)
      blend(out, this.bank.sample(this.run, this.legs.phase * this.bank.get(this.run).dur, true, this.tmp), this.walks);
  }
  /** What she looks like when she does nothing. */
  protected standing(_dt: number, out: Pose) {
    this.bank.sample(this.idle, this.idleT, true, out);
  }
  /** She has arrived in the stance she wants to be in. */
  get poised() {
    return true;
  }
  /** 0..1: how much of her is walking. */
  get walks() {
    return this.runW * this.runW * (3 - 2 * this.runW);
  }
  /** After commit: her feet. Then what she looks like is what the next motion starts from. */
  protected stand(dt: number) {
    if (this.loco) {
      if (this.legs.step(dt, this.walks) || this.runW > 0.001) this.saw();
    } else this.legs.leave();
    this.loco = false;
  }
  protected saw() {
    this.inert.saw(this.rig.bones, this.rig.map.pelvis.position);
  }
  additive(out: Pose, clip: string, t: number, w: number, mask?: Float32Array) {
    const c = this.bank.get(clip);
    this.bank.sample(clip, t, false, this.tmp);
    this.bank.sample(clip, c.dur, false, this.ref);
    addDelta(out, this.tmp, this.ref, w, mask);
  }
  commit(dt: number) {
    this.inert.update(this.pose, Math.max(dt, 1e-4), this.switchHL, this.same);
    this.switchHL = 0;
    this.place();
    this.rig.apply(this.pose);
  }
  /** Looks at him the way he was one step ago. */
  before<T>(look: () => T) {
    this.rig.apply(this.inert.before);
    const x = look();
    this.rig.apply(this.inert.now ?? this.pose);
    return x;
  }
  /** World-space pitch about the actor's own right axis; positive leans forward. */
  pitch(bone: string, deg: number) {
    ax.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.rig.rotateWorld(bone, q.setFromAxisAngle(ax, (deg * Math.PI) / 180));
  }
  /** The same about the way she looks; positive tips to her right. */
  roll(bone: string, deg: number) {
    this.rig.rotateWorld(bone, q.setFromAxisAngle(this.forward(ax), (deg * Math.PI) / 180));
  }
  /** And about the vertical; positive turns to her left. */
  yawBone(bone: string, deg: number) {
    this.rig.rotateWorld(bone, q.setFromAxisAngle(ax.set(0, 1, 0), (deg * Math.PI) / 180));
  }
  matrix() {
    return new Matrix4().makeRotationY(this.yaw).setPosition(this.pos);
  }
}
