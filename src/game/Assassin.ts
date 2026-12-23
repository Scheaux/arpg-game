import { Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { ClipBank, Pose, blend } from '../anim/pose';
import { Cloak } from '../fx/Cloak';
import { cloakMaterial } from '../fx/materials';
import { Actor } from './Actor';
import { Enemy } from './Enemy';
import { IMPALE } from './impale';
import { Skill, ease, track } from './skill';
import { SLASH, STAND, Swing, clipTime, lifted } from './slash';

export const RUN = 5.4;
const v = new Vector3(), w = new Vector3();

export class Assassin extends Actor {
  cloak: Cloak; right = new Object3D(); left = new Object3D(); hasRight = true; t = -1; target: Enemy | null = null; seg = -1; wish = new Vector3(); aimYaw = 0;
  skill: Skill = IMPALE; private planted: Vector3 | null = null; private socket = new Matrix4();
  /** The basic attack: which blow, how far into it, and what follows. */ blow = -1; blowT = 0; private next?: { e: Enemy | null; yaw: number }; private stride = 0;
  private fist: Pose; private fingers: Float32Array;
  constructor(bank: ClipBank, model: Object3D, dagger: Object3D) {
    super(bank, model, 'Sword_Idle', 'Jog_Fwd_Loop', 6.45);
    this.cloak = new Cloak(this.rig, cloakMaterial(this.u));
    this.fist = new Pose(bank.bones.length); bank.sample('Melee_Hook', .1, false, this.fist);
    this.fingers = this.mask(b => /^(index|middle|ring|pinky|thumb)/.test(b) ? 1 : 0);
    // Grip sockets, defined in rest pose: fingers run along X, thumb side is +Z.
    for (const [o, s, bone, blade] of [[this.right, -1, 'hand_r', new Vector3(-.25, -.1, 1)], [this.left, 1, 'hand_l', new Vector3(.2, -.1, -1)]] as const) {
      const h = v.setFromMatrixPosition(this.rig.rest.get(bone)!), y = blade.clone().normalize(), x = new Vector3(s, 0, 0).addScaledVector(y, -y.x * s).normalize(), z = new Vector3().crossVectors(x, y);
      const m = new Matrix4().makeBasis(x, y, z).setPosition(h.x + s * .085, h.y - .032, h.z + .012);
      const holder = new Object3D(); this.rig.attachRest(holder, bone); o.matrixAutoUpdate = false; o.matrix.copy(m); holder.add(o); const d = dagger.clone(); d.userData.held = true; o.add(d);
    }
    this.socket.copy(this.right.matrix);
  }
  get casting() { return this.t >= 0; }
  get swing(): Swing | undefined { return SLASH[this.blow]; }
  reset() { this.t = this.seg = this.blow = -1; this.next = undefined; this.target = null; this.planted = null; this.right.matrix.copy(this.socket); this.hasRight = true; this.vel.set(0, 0, 0); this.wish.set(0, 0, 0); this.idleT = this.locoT = this.runW = 0; this.lean.set(0, 0, 0); this.u.dissolve.value = 0; this.inert.reset(); this.mode = ''; this.step(1e-3); this.cloak.reset(); }
  cast(e: Enemy, skill: Skill) { this.skill = skill; this.blow = -1; this.next = undefined; this.planted = null; this.target = e; this.t = 0; this.seg = -1; this.vel.multiplyScalar(.3); this.yaw = Math.atan2(e.pos.x - this.pos.x, e.pos.z - this.pos.z); }
  /** Strikes at e, or along yaw if there is nobody. During a blow it is remembered as the next one of the three. */
  attack(e: Enemy | null, yaw: number) { if (this.casting) return false; this.next = { e, yaw }; if (!this.swing) this.strike(0); return true; }
  private strike(i: number) { const { e, yaw } = this.next!; this.next = undefined; this.blow = i; this.blowT = 0; if (e) this.target = e; this.aimYaw = e ? Math.atan2(e.pos.x - this.pos.x, e.pos.z - this.pos.z) : yaw; this.stride = e ? Math.max(-.25, e.pos.distanceTo(this.pos) - STAND) : SLASH[i].step; this.enter('blow' + i, i ? .025 : .035); }
  private stepSwing(dt: number) {
    let S = this.swing!; this.blowT += dt; if (this.next?.e && !this.next.e.alive) this.next = undefined; if (this.next && this.blowT >= S.chain) { this.strike((this.blow + 1) % SLASH.length); S = this.swing!; }
    const t = this.blowT; if (t >= S.end || t > S.free && this.wish.lengthSq() > .1) { this.blow = -1; this.enter('loco', t >= S.end && S.end > 1 ? .07 : .11); this.idleT = 0; this.locomotion(dt, this.pose); return; }
    this.turn(this.aimYaw, 28, dt); this.vel.multiplyScalar(Math.exp(-18 * dt)); const went = (x: number) => ease(Math.min(1, Math.max(0, x / S.hit)), 'inOut') * this.stride; this.pos.addScaledVector(this.forward(v), went(t) - went(t - dt)).addScaledVector(this.vel, dt);
    this.runW = 0; this.bank.sample(S.clip, clipTime(S, t), false, this.pose);
  }
  tip(out: Vector3, y = .345, o = this.right) { return out.set(0, y, 0).applyMatrix4(o.matrixWorld); }
  /** Moves behind the target instantly, carrying the cloak along. */
  teleport() {
    const e = this.target!, S = this.skill, before = this.matrix(); this.pos.copy(e.pos).addScaledVector(e.forward(v), -S.behind); this.yaw = e.yaw;
    this.cloak.transform(this.matrix().multiply(before.invert())); this.cloak.kick(e.forward(v).multiplyScalar(-.014)); this.inert.reset(); this.vel.set(0, 0, 0);
  }
  step(dt: number) {
    if (this.casting) this.stepSkill(dt); else if (this.swing) this.stepSwing(dt); else {
      this.enter('loco', .07); const acc = v.copy(this.vel);
      this.vel.lerp(this.wish, 1 - Math.exp(-(this.wish.lengthSq() ? 13 : 17) * dt)); this.pos.addScaledVector(this.vel, dt); acc.sub(this.vel).divideScalar(-Math.max(dt, 1e-4));
      if (this.vel.lengthSq() > .3) this.turn(Math.atan2(this.vel.x, this.vel.z), 13, dt);
      this.lean.lerp(acc.clampLength(0, 40), 1 - Math.exp(-9 * dt)); this.locomotion(dt, this.pose);
    }
    blend(this.pose, this.fist, 1, this.grip()); this.commit(dt);
    const f = this.forward(w), ln = this.lean.dot(f) * .28; if (!this.casting && !this.swing && Math.abs(ln) > .05) { this.pitch('spine_01', ln); this.pitch('spine_02', ln * .6); }
    if (this.casting) this.correct(); else if (this.swing) { const S = this.swing, k = lifted(S, this.blowT); this.raise(S.lift[0] * k, S.lift[1] * k); } this.ground();
    this.cloak.wind.copy(this.vel).multiplyScalar(-1.5); this.cloak.step(dt, this.yaw);
  }
  private grip() { const S = this.skill, open = this.casting && this.t > S.events.release && this.t < S.events.teleport; if (!open) return this.fingers; this._g ??= this.mask(b => /_l$/.test(b) && /^(index|middle|ring|pinky|thumb)/.test(b) ? 1 : 0); return this._g; }
  private _g?: Float32Array;
  private stepSkill(dt: number) {
    this.t += dt; const t = this.t, S = this.skill; let i = S.segments.findIndex(s => t < s.to); if (i < 0) i = S.segments.length - 1;
    const s = S.segments[i]; if (i !== this.seg) { this.seg = i; if (s.blend) this.enter('skill' + i, s.blend); }
    this.bank.sample(s.clip, s.from + (s.until - s.from) * ease(Math.min(1, Math.max(0, (t - s.at) / (s.to - s.at))), s.ease), false, this.pose);
    this.runW = 0; this.vel.multiplyScalar(Math.exp(-18 * dt));
    if (t > S.events.vanish && t < S.events.teleport) { const T = S.events.teleport - S.events.vanish; this.vel.copy(this.forward(v)).multiplyScalar(S.vanishDash / T * 1.4 * ((t - S.events.vanish) / T)); }
    if (S.advance) { const A = S.advance, went = (x: number) => ease(Math.min(1, Math.max(0, (x - A.from) / (A.to - A.from))), 'inOut') * A.dist; this.pos.addScaledVector(this.forward(v), went(t) - went(t - dt)); }
    this.right.matrix.copy(this.socket); if (S.spin) this.right.matrix.multiply(new Matrix4().makeRotationZ(-track(S.spin, t) % 360 * Math.PI / 180));
    this.pos.addScaledVector(this.vel, dt); this.u.dissolve.value = track(S.dissolve, t);
    if (t >= S.events.end || (t > S.events.cancel && this.wish.lengthSq() > .1)) { this.t = this.seg = -1; this.u.dissolve.value = 0; this.right.matrix.copy(this.socket); this.idleT = S.segments.at(-1)!.clip === this.idle ? S.segments.at(-1)!.until : 0; this.enter('loco', .09); this.locomotion(dt, this.pose); }
  }
  /** Lifts any foot that a transition pushes into the floor, bending the knee instead of sinking. */
  private ground() {
    for (const s of ['l', 'r']) { const low = Math.min(this.rig.pos('ball_' + s, v).y - .012, this.rig.pos('foot_' + s, w).y - .06); if (low < 0) this.rig.ik('thigh_' + s, 'calf_' + s, 'foot_' + s, this.rig.pos('foot_' + s, new Vector3()).setY(w.y - low), 1); }
  }
  /** Stands her up: hips by m metres with the feet staying put, back by deg degrees. */
  private raise(m: number, deg: number) {
    const r = this.rig; if (m > .001) { const L = r.pos('foot_l', new Vector3()), R = r.pos('foot_r', new Vector3()); r.map.pelvis.position.y += m; r.map.pelvis.updateMatrixWorld(true); r.ik('thigh_l', 'calf_l', 'foot_l', L, 1); r.ik('thigh_r', 'calf_r', 'foot_r', R, 1); }
    if (deg > .01) { this.pitch('spine_01', -deg * .4); this.pitch('spine_02', -deg * .35); this.pitch('spine_03', -deg * .25); }
  }
  /** Procedural fixes on top of the clip: lift the lunge, keep the feet planted, put the blade in the wound. */
  private correct() {
    const t = this.t, S = this.skill, lift = track(S.pelvisLift, t), sp = track(S.spineLift, t), arm = track(S.armAim, t), r = this.rig;
    this.raise(lift, sp);
    if (S.headLift) { const x = track(S.headLift, t); if (x) { this.pitch('neck_01', -x * .5); this.pitch('Head', -x * .5); } }
    const wide = S.elbows ? track(S.elbows, t) : 0, elbow = (side: number, back = 0) => new Vector3(Math.cos(this.yaw) * side * .75 - Math.sin(this.yaw) * back, -.75, -Math.sin(this.yaw) * side * .75 - Math.cos(this.yaw) * back); // side: +1 left, -1 right
    if (S.spineYaw) { const y = track(S.spineYaw, t) * Math.PI / 180; if (y) for (const [b, k] of [['spine_01', .3], ['spine_02', .35], ['spine_03', .35]] as const) r.rotateWorld(b, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), y * k)); }
    if (S.plant && t >= S.plant.from && t < S.plant.land) { // the front foot holds its spot on the floor, then steps to where the stance wants it
      const P = S.plant, foot = r.pos(P.foot, new Vector3()), side = P.foot.slice(-1); this.planted ??= foot.clone(); const k = Math.max(0, (t - P.until) / (P.land - P.until)), goal = this.planted.clone().lerp(foot, ease(k, 'inOut')); if (k > 0) goal.y += Math.sin(k * Math.PI) * P.lift;
      r.ik('thigh_' + side, 'calf_' + side, P.foot, goal, 1);
    }
    const off = S.offHand ? track(S.offHand, t) : 0, turn = S.offAim ? track(S.offAim, t) : off, away = t > (S.offHand?.[2][0] ?? 0), arc = (away ? S.offAway : S.offArc) ?? [0, 0];
    if ((off > 0 || turn > 0) && this.target) { const f = this.forward(new Vector3()); r.ik('upperarm_l', 'lowerarm_l', 'hand_l', this.target.shoulder(new Vector3()).addScaledVector(f, -.07).add(new Vector3(0, .035, 0)).add(new Vector3(Math.cos(this.yaw) * arc[0], arc[1], -Math.sin(this.yaw) * arc[0]).addScaledVector(f, -(arc[2] ?? 0)).multiplyScalar(Math.sin(Math.PI * off))), off, false); r.pole('upperarm_l', 'lowerarm_l', 'hand_l', elbow(1), Math.min(off, wide)); // the hand swings in around the outside, never across her face
      const g = this.left.getWorldPosition(new Vector3()), tip = this.tip(new Vector3(), .345, this.left).sub(g).normalize(); f.y = .12 + (away ? 2 : 6) * (1 - off); r.rotateWorld('hand_l', new Quaternion().slerp(new Quaternion().setFromUnitVectors(tip, f.normalize()), turn)); } // that dagger tips down over his shoulder, beside the neck, and lifts off again point up so it never cuts through his arm
    const fl = track(S.flick, t); if (Math.abs(fl) > .1) { const a = this.forward(new Vector3()); r.rotateWorld('lowerarm_r', new Quaternion().setFromAxisAngle(a, fl * .4 * Math.PI / 180)); r.rotateWorld('hand_r', new Quaternion().setFromAxisAngle(a, fl * Math.PI / 180)); }
    const aim = S.point ? track(S.point, t) : arm;
    if ((arm > 0 || aim > 0) && this.target) {
      const W = this.target.wound(new Vector3()), d = this.forward(new Vector3()); d.y = -.12; d.normalize();
      const pull = S.pull ? track(S.pull, t) : 0, PO = S.pullOut ?? [.02, .26], out = ease(Math.min(1, Math.max(0, (pull - PO[0]) / PO[1])), 'inOut'), seat = 1 - Math.min(1, Math.max(0, pull - PO[0]) / .1);
      const goal = W.clone().addScaledVector(d, -.235 - pull * (1 - .25 * out)).add(new Vector3(-Math.cos(this.yaw) * .2, -.27, Math.sin(this.yaw) * .2).multiplyScalar(out)); r.ik('upperarm_r', 'lowerarm_r', 'hand_r', goal, arm, false);
      const to = d.clone().addScaledVector(new Vector3(0, -1, 0), S.lower ? track(S.lower, t) : 0).normalize(), hold = this.right.parent!, blade = new Vector3().setFromMatrixColumn(this.socket, 1);
      const point = () => r.rotateWorld('hand_r', new Quaternion().slerp(new Quaternion().setFromUnitVectors(blade.clone().transformDirection(hold.matrixWorld), to), aim)); // measured without the finger spin
      point();
      if (S.twist) r.rotateWorld('hand_r', new Quaternion().setFromAxisAngle(d, track(S.twist, t) * Math.PI / 180));
      // the grip sits below the wrist: shift the hand until the blade's own line runs through the wound
      for (let i = 0; i < 2; i++) { const g = this.right.getWorldPosition(new Vector3()), miss = W.clone().sub(g); miss.addScaledVector(d, -miss.dot(d)); goal.addScaledVector(miss, .9 * seat); r.ik('upperarm_r', 'lowerarm_r', 'hand_r', goal, arm, false); r.pole('upperarm_r', 'lowerarm_r', 'hand_r', elbow(-1, out), Math.min(arm, wide)); point(); }
    }
  }
}
