import { Matrix4, Object3D, Vector3 } from 'three/webgpu';
import { ClipBank, Pose, blend } from '../anim/pose';
import { Cloak } from '../fx/Cloak';
import { cloakMaterial } from '../fx/materials';
import { Actor } from './Actor';
import { Enemy } from './Enemy';
import { IMPALE } from './impale';
import { Skill, ease, track } from './skill';
import { DASH, SLASH, STAND, Swing, clipTime, lifted } from './slash';

export const RUN = 5.4;
const v = new Vector3(),
  w = new Vector3();

export class Assassin extends Actor {
  cloak: Cloak;
  right = new Object3D();
  left = new Object3D();
  hasRight = true;
  t = -1;
  target: Enemy | null = null;
  seg = -1;
  wish = new Vector3();
  aimYaw = 0;
  skill: Skill = IMPALE;
  /** The basic attack: which blow, how far into it, and what follows. */ blow = -1;
  blowT = 0;
  private next?: { e: Enemy | null; yaw: number };
  private stride = 0;
  private ghost = 0;
  /** How far she is raised (metres, degrees), and what is left over from the blow before. */ private up = [0, 0];
  private rest = [0, 0];
  private leftT = 0;
  private blows = 0;
  private seen = 0;
  private fist: Pose;
  private fingers: Float32Array;
  constructor(bank: ClipBank, model: Object3D, dagger: Object3D) {
    super(bank, model, 'Sword_Idle', 'Jog_Fwd_Loop', 6.45);
    this.cloak = new Cloak(this.rig, cloakMaterial(this.u));
    this.fist = new Pose(bank.bones.length);
    bank.sample('Melee_Hook', 0.1, false, this.fist);
    this.fingers = this.mask(b => (/^(index|middle|ring|pinky|thumb)/.test(b) ? 1 : 0));
    // Grip sockets, defined in rest pose: fingers run along X, thumb side is +Z.
    for (const [o, s, bone, blade] of [
      [this.right, -1, 'hand_r', new Vector3(-0.25, -0.1, 1)],
      [this.left, 1, 'hand_l', new Vector3(0.2, -0.1, -1)],
    ] as const) {
      const h = v.setFromMatrixPosition(this.rig.rest.get(bone)!),
        y = blade.clone().normalize(),
        x = new Vector3(s, 0, 0).addScaledVector(y, -y.x * s).normalize(),
        z = new Vector3().crossVectors(x, y);
      const m = new Matrix4().makeBasis(x, y, z).setPosition(h.x + s * 0.085, h.y - 0.032, h.z + 0.012);
      const holder = new Object3D();
      this.rig.attachRest(holder, bone);
      o.matrixAutoUpdate = false;
      o.matrix.copy(m);
      holder.add(o);
      const d = dagger.clone();
      d.userData.held = true;
      o.add(d);
    }
  }
  /** Throwing and vanishing. It ends with the teleport. */
  get casting() {
    return this.t >= 0;
  }
  get swing(): Swing | undefined {
    return SLASH[this.blow];
  }
  reset() {
    this.t = this.seg = this.blow = -1;
    this.next = undefined;
    this.target = null;
    this.ghost = 0;
    this.up = [0, 0];
    this.rest = [0, 0];
    this.hasRight = true;
    this.vel.set(0, 0, 0);
    this.wish.set(0, 0, 0);
    this.idleT = this.locoT = this.runW = 0;
    this.lean.set(0, 0, 0);
    this.u.dissolve.value = 0;
    this.inert.reset();
    this.mode = '';
    this.step(1e-3);
    this.cloak.reset();
  }
  cast(e: Enemy, skill: Skill) {
    this.skill = skill;
    this.blow = -1;
    this.blows++;
    this.next = undefined;
    this.ghost = 0;
    this.target = e;
    this.t = 0;
    this.seg = -1;
    this.vel.multiplyScalar(0.3);
    this.yaw = Math.atan2(e.pos.x - this.pos.x, e.pos.z - this.pos.z);
  }
  /** Strikes at e, or along yaw if there is nobody. During a blow it is remembered as the next one of the three. */
  attack(e: Enemy | null, yaw: number) {
    this.next = { e, yaw };
    if (!this.casting && !this.swing) this.strike(0);
  }
  private strike(i: number) {
    const { e, yaw } = this.next!;
    this.next = undefined;
    this.blow = i;
    this.blowT = 0;
    this.blows++;
    if (e) this.target = e;
    this.aimYaw = e ? Math.atan2(e.pos.x - this.pos.x, e.pos.z - this.pos.z) : yaw;
    this.stride = e ? Math.max(-0.25, e.pos.distanceTo(this.pos) - STAND) : SLASH[i].step;
    this.enter('blow' + i, i ? 0.025 : 0.035);
  }
  private stepSwing(dt: number) {
    let S = this.swing!;
    this.blowT += dt;
    if (this.next?.e && !this.next.e.alive) this.next = undefined;
    if (this.next && this.blowT >= S.chain) {
      this.strike(S.then);
      S = this.swing!;
    }
    const t = this.blowT;
    if (t >= S.end || (t > S.free && this.wish.lengthSq() > 0.1)) {
      this.blow = -1;
      this.blows++;
      this.enter('loco', t >= S.end && S.end > 0.5 ? 0.07 : 0.11);
      this.idleT = 0;
      this.locomotion(dt, this.pose);
      return;
    }
    this.turn(this.aimYaw, 28, dt);
    this.vel.multiplyScalar(Math.exp(-18 * dt));
    const went = (x: number) => ease(Math.min(1, Math.max(0, x / S.hit)), 'inOut') * this.stride;
    this.pos.addScaledVector(this.forward(v), went(t) - went(t - dt)).addScaledVector(this.vel, dt);
    this.runW = 0;
    this.bank.sample(S.clip, clipTime(S, t), false, this.pose);
  }
  tip(out: Vector3, y = 0.345, o = this.right) {
    return out.set(0, y, 0).applyMatrix4(o.matrixWorld);
  }
  /** Moves behind the target instantly, carrying the cloak along, and comes out of it cutting. */
  teleport(fit = (_: Vector3) => {}) {
    const e = this.target!,
      S = this.skill,
      before = this.matrix();
    this.pos.copy(e.pos).addScaledVector(e.forward(v), -S.behind);
    fit(this.pos);
    this.yaw = Math.atan2(e.pos.x - this.pos.x, e.pos.z - this.pos.z);
    this.cloak.transform(this.matrix().multiply(before.invert()));
    this.cloak.kick(e.forward(v).multiplyScalar(-0.014));
    this.inert.reset();
    this.vel.set(0, 0, 0);
    this.t = this.seg = -1;
    this.blow = DASH;
    this.blowT = 0;
    this.up = [0, 0];
    this.blows++;
    this.aimYaw = this.yaw;
    this.stride = Math.max(-0.25, e.pos.distanceTo(this.pos) - STAND);
    this.ghost = 1;
  }
  step(dt: number) {
    if (this.ghost > 0) {
      this.ghost = Math.max(0, this.ghost - dt / this.skill.appear);
      this.u.dissolve.value = 1.05 * ease(this.ghost, 'inOut');
    }
    if (this.casting) this.stepSkill(dt);
    else if (this.swing) this.stepSwing(dt);
    else {
      this.enter('loco', 0.07);
      const acc = v.copy(this.vel);
      this.vel.lerp(this.wish, 1 - Math.exp(-(this.wish.lengthSq() ? 13 : 17) * dt));
      this.pos.addScaledVector(this.vel, dt);
      acc.sub(this.vel).divideScalar(-Math.max(dt, 1e-4));
      if (this.vel.lengthSq() > 0.3) this.turn(Math.atan2(this.vel.x, this.vel.z), 13, dt);
      this.lean.lerp(acc.clampLength(0, 40), 1 - Math.exp(-9 * dt));
      this.locomotion(dt, this.pose);
    }
    blend(this.pose, this.fist, 1, this.grip());
    this.commit(dt);
    const f = this.forward(w),
      ln = this.lean.dot(f) * 0.28;
    if (!this.casting && !this.swing && Math.abs(ln) > 0.05) {
      this.pitch('spine_01', ln);
      this.pitch('spine_02', ln * 0.6);
    }
    {
      const S = this.swing,
        k = S ? lifted(S, this.blowT) : 0,
        to = [0, 1].map(i => (S ? S.lift[i] * k : 0));
      if (this.seen !== this.blows) {
        this.seen = this.blows;
        this.rest = to.map((x, i) => this.up[i] - x);
        this.leftT = 0;
      } // whatever the last blow left over dies away, it is never dropped
      const y = 34 * this.leftT,
        f = (1 + y) * Math.exp(-y);
      this.leftT += dt;
      this.up = to.map((x, i) => x + this.rest[i] * f);
      this.raise(this.up[0], this.up[1]);
    }
    this.ground();
    this.cloak.wind.copy(this.vel).multiplyScalar(-1.5);
    this.cloak.step(dt, this.yaw);
  }
  private grip() {
    const S = this.skill,
      open = this.casting && this.t > S.events.release && this.t < S.events.teleport;
    if (!open) return this.fingers;
    this._g ??= this.mask(b => (/_l$/.test(b) && /^(index|middle|ring|pinky|thumb)/.test(b) ? 1 : 0));
    return this._g;
  }
  private _g?: Float32Array;
  private stepSkill(dt: number) {
    this.t += dt;
    const t = this.t,
      S = this.skill;
    let i = S.segments.findIndex(s => t < s.to);
    if (i < 0) i = S.segments.length - 1;
    const s = S.segments[i];
    if (i !== this.seg) {
      this.seg = i;
      if (s.blend) this.enter('skill' + i, s.blend);
    }
    this.bank.sample(
      s.clip,
      s.from + (s.until - s.from) * ease(Math.min(1, Math.max(0, (t - s.at) / (s.to - s.at))), s.ease),
      false,
      this.pose,
    );
    this.runW = 0;
    this.vel.multiplyScalar(Math.exp(-18 * dt));
    if (t > S.events.vanish && t < S.events.teleport) {
      const T = S.events.teleport - S.events.vanish;
      this.vel.copy(this.forward(v)).multiplyScalar((S.vanishDash / T) * 1.4 * ((t - S.events.vanish) / T));
    }
    this.pos.addScaledVector(this.vel, dt);
    this.u.dissolve.value = track(S.dissolve, t);
  }
  /** Lifts any foot that a transition pushes into the floor, bending the knee instead of sinking. */
  private ground() {
    for (const s of ['l', 'r']) {
      const low = Math.min(this.rig.pos('ball_' + s, v).y - 0.012, this.rig.pos('foot_' + s, w).y - 0.06);
      if (low < 0) this.rig.ik('thigh_' + s, 'calf_' + s, 'foot_' + s, this.rig.pos('foot_' + s, new Vector3()).setY(w.y - low), 1);
    }
  }
  /** Stands her up: hips by m metres with the feet staying put, back by deg degrees. */
  private raise(m: number, deg: number) {
    const r = this.rig;
    if (m > 0.001) {
      const L = r.pos('foot_l', new Vector3()),
        R = r.pos('foot_r', new Vector3());
      r.map.pelvis.position.y += m;
      r.map.pelvis.updateMatrixWorld(true);
      r.ik('thigh_l', 'calf_l', 'foot_l', L, 1);
      r.ik('thigh_r', 'calf_r', 'foot_r', R, 1);
    }
    if (deg > 0.01) {
      this.pitch('spine_01', -deg * 0.4);
      this.pitch('spine_02', -deg * 0.35);
      this.pitch('spine_03', -deg * 0.25);
    }
  }
}
