import { Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { ClipBank, Pose, average, blend } from '../anim/pose';
import { Cloak } from '../fx/Cloak';
import type { Cloth } from '../fx/Skirt';
import type { Rig } from '../anim/Rig';
import { BodyU, cloakMaterial } from '../fx/materials';
import { Actor } from './Actor';
import { Enemy } from './Enemy';
import { HURT } from './fall';
import { IMPALE } from './impale';
import { Skill, ease, track } from './skill';
import { Poise } from './poise';
import { HERS, WEIGHT } from './stride';
import { DASH, SLASH, STAND, Swing, clipTime, lifted } from './slash';

export const RUN = 5.4;

/** Takes over her whole body for a while. */
export interface Act {
  readonly name: string;
  /** Sets h.pose and moves her. False once it is over: then nothing has happened, and whatever follows gets this step */
  step(h: Assassin, dt: number): boolean;
  /** Running or another skill may end it now */ free: boolean;
  /** Nothing can hurt her */ safe: boolean;
  /** She is where nobody walks: on a scaffold, on a cart */ readonly lifted?: boolean;
  /** Also when it is cut short */ end?(h: Assassin): void;
}
/** Lies over whatever the rest of her does: a throw while running. */
export interface Layer {
  /** Changes h.pose. False once it is over */ step(h: Assassin, dt: number): boolean;
  /** Also when it is cut short */ end?(h: Assassin): void;
}
/** What a click asks for. choose: decides again whom it is meant for when its turn comes */
interface Order {
  e: Enemy | null;
  yaw: number;
  choose?: () => { e: Enemy | null; yaw: number };
}

/** For somebody on the ground she bows into the blow instead: hips, m, and back, degrees */
const DEEP = [-0.12, -24];
const v = new Vector3(),
  w = new Vector3(),
  q = new Quaternion();

export class Assassin extends Actor {
  cloak: Cloth;
  /** How she stands */ readonly poise: Poise;
  /** 0..1: how much her eyes flare */ readonly glare = uniform(0);
  right = new Object3D();
  left = new Object3D();
  hasRight = true;
  hasLeft = true;
  t = -1;
  target: Enemy | null = null;
  seg = -1;
  wish = new Vector3();
  /** Where she runs by herself when there is no wish */ drive = new Vector3();
  aimYaw = 0;
  skill: Skill = IMPALE;
  /** The basic attack: which blow, how far into it, and what follows. */ blow = -1;
  blowT = 0;
  private next?: Order;
  act?: Act;
  over?: Layer;
  /** Which blow follows the act */ private then = 0;
  private stride = 0;
  /** m/s of running that goes into the blow */ private carry = 0;
  private ghost = 0;
  /** How far she is raised (metres, degrees), and what is left over from the blow before. */ private up = [0, 0];
  private rest = [0, 0];
  private leftT = 0;
  private blows = 0;
  private seen = 0;
  hp = HURT.health;
  /** s since something hurt her */ sound = 0;
  private flinch = -1;
  private flinchClip = 'Hit_Chest';
  private bend = 0;
  /** m/s she is pushed, whichever way she runs or looks */ private shove = new Vector3();
  private upper: Float32Array;
  /** Her left arm in the middle of its swing */ private calm: Pose;
  private arm: Float32Array;
  /** rad her head is turned ahead of her body */ private look = 0;
  /** Degrees her head is bent down */ private nod = 0;
  /** The blow is meant for somebody on the ground */ private deep = false;
  private fist: Pose;
  private fingers: Float32Array;
  /** wear: what hangs on her and moves by itself */
  constructor(
    bank: ClipBank,
    model: Object3D,
    dagger: Object3D,
    wear = (rig: Rig, u: BodyU, _glare: { value: number }): Cloth => new Cloak(rig, cloakMaterial(u)),
  ) {
    super(bank, model, 'Sword_Idle', 'Jog_Fwd_Loop', HERS);
    this.cloak = wear(this.rig, this.u, this.glare);
    this.fist = new Pose(bank.bones.length);
    bank.sample('Melee_Hook', 0.1, false, this.fist);
    this.fingers = this.mask(b => (/^(index|middle|ring|pinky|thumb)/.test(b) ? 1 : 0));
    this.upper = this.mask(b => (/^(spine|neck|Head|clavicle)/.test(b) ? 1 : /^(upperarm|lowerarm)/.test(b) ? 0.6 : 0));
    this.arm = this.mask(b => (/^(clavicle|upperarm|lowerarm|hand)_l$/.test(b) ? 1 : 0));
    this.calm = new Pose(bank.bones.length);
    average(bank, 'Jog_Fwd_Loop', this.calm);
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
    this.poise = new Poise(bank, this.rig, this.legs, this.right);
  }
  /** Throwing and vanishing. It ends with the teleport. */
  get casting() {
    return this.t >= 0;
  }
  get swing(): Swing | undefined {
    return SLASH[this.blow];
  }
  /** Which way she is to run, m/s. */
  get going() {
    return this.wish.lengthSq() > 0.1 ? this.wish : this.drive;
  }
  /** In an act that nothing may cut short. */
  get bound() {
    return !!this.act && !this.act.free;
  }
  /** Nothing else can begin. */
  get busy() {
    return this.casting || this.bound || (!!this.swing && this.blowT < this.swing.free);
  }
  /** Beaten: she lies there, or is getting up. */
  get down() {
    return this.act?.name === 'fall';
  }
  /** Something hits her: she takes it, but goes on with what she is doing. dir: where it pushes her. True if it was the last straw. */
  hurt(dir: Vector3, damage: number, clip = 'Hit_Chest') {
    this.hp = Math.max(0, this.hp - damage);
    this.poise.fight();
    this.sound = this.flinch = 0;
    this.flinchClip = clip;
    this.bend = (dir.dot(this.forward(v)) > 0.3 ? -0.8 : 1) * (this.swing || this.act ? 0.5 : 1.1);
    this.u.flash.value = 0.45;
    if (!this.swing && !this.act) this.shove.copy(dir).multiplyScalar(HURT.push);
    return this.hp <= 0;
  }
  /** Something heavy throws her back, m/s. */
  throw(dir: Vector3, speed: number) {
    if (!this.act && !this.casting) this.shove.copy(dir).multiplyScalar(speed);
  }
  /** Nothing can hurt her. */
  get safe() {
    return this.casting || !!this.act?.safe;
  }
  reset() {
    this.act = this.over = undefined;
    this.hp = HURT.health;
    this.sound = this.u.flash.value = this.glare.value = 0;
    this.flinch = -1;
    this.deep = false;
    this.shove.set(0, 0, 0);
    this.then = 0;
    this.t = this.seg = this.blow = -1;
    this.next = undefined;
    this.target = null;
    this.ghost = 0;
    this.up = [0, 0];
    this.rest = [0, 0];
    this.hasRight = this.hasLeft = true;
    this.vel.set(0, 0, 0);
    this.wish.set(0, 0, 0);
    this.drive.set(0, 0, 0);
    this.carry = 0;
    this.idleT = this.runW = 0;
    this.lean.set(0, 0, 0);
    this.look = this.nod = 0;
    this.u.dissolve.value = 0;
    this.feet.reset();
    this.settled();
  }
  /** She is there, and was never anywhere else. */
  settled() {
    this.inert.reset();
    this.legs.reset();
    this.poise.reset(this.pos);
    this.mode = '';
    this.step(1e-3);
    this.cloak.reset();
  }
  /** Ends whatever she is doing now. What moves her next takes over from there. */
  private stop() {
    this.act?.end?.(this);
    this.act = undefined;
    this.blow = -1;
    this.blows++;
    this.next = undefined;
  }
  /** Begins an act. blow: which one of SLASH follows if there is a click meanwhile. */
  /** Moves her once more after everything else, before her hair and her clothes follow */ after?: (dt: number) => void;
  perform(act: Act, blow = 0) {
    this.stop();
    this.ghost = 0;
    this.act = act;
    this.then = blow;
  }
  /** Lays something over what she does, or takes it away again. */
  lay(l?: Layer) {
    if (this.over !== l) this.over?.end?.(this);
    this.over = l;
    if (l) this.poise.fight();
  }
  cast(e: Enemy, skill: Skill) {
    this.stop();
    this.lay();
    this.skill = skill;
    this.ghost = 0;
    this.target = e;
    this.t = 0;
    this.seg = -1;
    this.vel.multiplyScalar(0.3);
    this.yaw = Math.atan2(e.pos.x - this.pos.x, e.pos.z - this.pos.z);
  }
  /** Strikes at e, or along yaw if there is nobody. During a blow or an act it is remembered for afterwards. */
  attack(e: Enemy | null, yaw: number, choose?: Order['choose']) {
    this.next = { e, yaw, choose };
    if (!this.casting && !this.swing && !this.bound) this.strike(this.act ? this.then : 0);
  }
  private strike(i: number) {
    const o = this.next!,
      { e, yaw } = o.choose?.() ?? o;
    this.act?.end?.(this);
    this.act = this.next = undefined;
    this.blow = i;
    this.blowT = 0;
    this.blows++;
    if (e) this.target = e;
    this.deep = !!e?.crawls;
    this.aimYaw = e ? Math.atan2(e.pos.x - this.pos.x, e.pos.z - this.pos.z) : yaw;
    this.stride = e ? Math.max(-0.25, e.pos.distanceTo(this.pos) - STAND - (e.crawls ? 0.3 : 0)) : SLASH[i].step;
    this.carry = e ? Math.min(this.vel.dot(v.set(Math.sin(this.aimYaw), 0, Math.cos(this.aimYaw))), this.stride / SLASH[i].hit) : 0;
    if (this.carry < 2) this.carry = 0;
    this.stride -= this.carry * SLASH[i].hit;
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
    if (t >= S.end || (t > S.free && this.going.lengthSq() > 0.1)) {
      this.blow = -1;
      this.blows++;
      this.enter('loco', t >= S.end && S.end > 0.5 ? 0.07 : 0.11);
      this.idleT = 0;
      this.locomotion(dt, this.pose, this.going);
      return;
    }
    this.turn(this.aimYaw, 28, dt);
    if (this.carry && t < S.hit)
      this.vel.lerp(v.set(Math.sin(this.aimYaw), 0, Math.cos(this.aimYaw)).multiplyScalar(this.carry), 1 - Math.exp(-30 * dt));
    else this.vel.multiplyScalar(Math.exp(-18 * dt));
    const went = (x: number) => ease(Math.min(1, Math.max(0, x / S.hit)), 'inOut') * this.stride;
    this.pos.addScaledVector(this.forward(v), went(t) - went(t - dt)).addScaledVector(this.vel, dt);
    this.runW = 0;
    this.bank.sample(S.clip, clipTime(S, t), false, this.pose);
  }
  tip(out: Vector3, y = 0.345, o = this.right) {
    return out.set(0, y, 0).applyMatrix4(o.matrixWorld);
  }
  /** Is somewhere else at once, cloak and all. */
  jump(to: Vector3, yaw: number) {
    const before = this.matrix();
    this.pos.copy(to);
    this.yaw = yaw;
    this.cloak.transform(this.matrix().multiply(before.invert()));
    this.inert.reset();
    this.vel.set(0, 0, 0);
  }
  /** Moves behind the target instantly, carrying the cloak along, and comes out of it cutting. */
  teleport(fit = (_: Vector3) => {}) {
    const e = this.target!,
      S = this.skill,
      to = e.pos.clone().addScaledVector(e.forward(v), -S.behind);
    fit(to);
    this.jump(to, Math.atan2(e.pos.x - to.x, e.pos.z - to.z));
    this.cloak.kick(e.forward(v).multiplyScalar(-0.014));
    this.t = this.seg = -1;
    this.blow = DASH;
    this.deep = e.crawls;
    this.blowT = 0;
    this.up = [0, 0];
    this.blows++;
    this.aimYaw = this.yaw;
    this.stride = Math.max(-0.25, e.pos.distanceTo(this.pos) - STAND);
    this.carry = 0;
    this.ghost = 1;
  }
  step(dt: number) {
    if (this.ghost > 0) {
      this.ghost = Math.max(0, this.ghost - dt / this.skill.appear);
      this.u.dissolve.value = 1.05 * ease(this.ghost, 'inOut');
    }
    this.pos.addScaledVector(this.shove, dt);
    this.shove.multiplyScalar(Math.exp(-9 * dt));
    const acting = this.stepAct(dt);
    if (this.casting) this.stepSkill(dt);
    else if (this.swing) this.stepSwing(dt);
    else if (!acting) {
      this.enter('loco', 0.07);
      const acc = v.copy(this.vel);
      this.vel.lerp(this.going, 1 - Math.exp(-(this.going.lengthSq() ? 13 : 17) * dt));
      this.pos.addScaledVector(this.vel, dt);
      acc.sub(this.vel).divideScalar(-Math.max(dt, 1e-4));
      if (this.vel.lengthSq() > 0.3) this.turn(Math.atan2(this.vel.x, this.vel.z), 13 * Math.min(1, (this.idleT + dt) / 0.08), dt); // not all at once out of a blow: her feet are wide apart then
      this.lean.lerp(acc.clampLength(0, 40), 1 - Math.exp(-9 * dt));
      this.locomotion(dt, this.pose, this.going);
    }
    blend(this.pose, this.fist, 1, this.grip());
    if (this.over && !this.over.step(this, dt)) this.lay();
    this.u.flash.value *= Math.exp(-14 * dt);
    const fierce = this.busy && !this.down ? 1 : 0;
    this.glare.value += (fierce - this.glare.value) * (1 - Math.exp(-(fierce ? 26 : 5) * dt));
    if (this.flinch >= 0) {
      this.flinch += dt;
      this.additive(this.pose, this.flinchClip, this.flinch, this.bend * ease(Math.min(1, this.flinch / 0.06), 'inOut'), this.upper);
      if (this.flinch > 0.42) this.flinch = -1;
    }
    this.commit(dt);
    if (this.loco) this.weigh(dt);
    else {
      this.lean.set(0, 0, 0); // what she looks like now is where the next motion starts from
      this.look = this.nod = 0;
      this.poise.fresh = true;
    }
    this.stand(dt);
    this.poise.spin(dt);
    {
      const S = this.swing,
        k = S ? lifted(S, this.blowT) : 0,
        to = [0, 1].map(i => (S ? (this.deep ? DEEP : S.lift)[i] * k : 0));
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
    this.after?.(dt);
    this.ground();
    this.cloak.wind.copy(this.vel).multiplyScalar(-1.5);
    this.cloak.step(dt, this.yaw);
  }
  locomotion(dt: number, out: Pose, goal: Vector3) {
    this.poise.step(dt, this.pos, goal.lengthSq() > 0.0025, this.walks);
    super.locomotion(dt, out, goal);
    if (this.runW > 0.001) blend(out, this.calm, WEIGHT.hand * this.walks, this.arm);
  }
  /** She leans with every change of her speed, her head goes first, and hips and shoulders turn against each other. */
  private weigh(dt: number) {
    const f = this.forward(w),
      on = this.lean.dot(f) * WEIGHT.start,
      into = Math.max(-WEIGHT.over, Math.min(WEIGHT.over, (this.lean.z * f.x - this.lean.x * f.z) * WEIGHT.curve)),
      go = this.going,
      runs = go.lengthSq() > 0.1,
      off = runs && !this.over ? Math.atan2(go.x, go.z) - this.yaw : 0,
      most = (WEIGHT.look * Math.PI) / 180,
      to = Math.atan2(Math.sin(off), Math.cos(off)),
      [side, down] =
        runs || this.over ? [Math.abs(to) > 2.6 ? 0 : Math.max(-most, Math.min(most, to)), 0] : this.poise.gaze(this.pos, this.yaw), // right behind her there is no side to begin with
      by = (side - this.look) * (1 - Math.exp(-(runs ? 25 : 5) * dt));
    this.look += Math.max(-9 * dt, Math.min(9 * dt, by));
    this.nod += (down - this.nod) * (1 - Math.exp(-5 * dt));
    if (Math.abs(into) > 0.05) {
      this.roll('pelvis', into * 0.5);
      this.roll('spine_01', into * 0.5);
    }
    if (this.runW > 0.01) {
      const x = -Math.cos(2 * Math.PI * this.legs.phase) * this.walks; // the left foot is furthest forward where the clip begins
      this.yawBone('pelvis', WEIGHT.twist * x);
      this.yawBone('spine_01', -(WEIGHT.twist + WEIGHT.against * 0.5) * x);
      this.yawBone('spine_03', -WEIGHT.against * 0.5 * x);
      this.yawBone('neck_01', WEIGHT.against * x);
    }
    if (Math.abs(on) > 0.05) {
      this.pitch('spine_01', on);
      this.pitch('spine_02', on * 0.6);
    }
    if (Math.abs(this.look) > 0.01) {
      const deg = (this.look * 180) / Math.PI;
      this.yawBone('neck_01', deg * 0.4);
      this.yawBone('Head', deg * 0.6);
    }
    if (this.nod > 0.05)
      this.rig.rotateWorld(
        'Head',
        q.setFromAxisAngle(v.set(Math.cos(this.yaw + this.look), 0, -Math.sin(this.yaw + this.look)), (this.nod * Math.PI) / 180),
      );
  }
  /** False if there is no act, or it has just ended: then whatever follows gets this step. */
  private stepAct(dt: number) {
    const a = this.act;
    if (!a) return false;
    if (!(a.free && (this.next || this.going.lengthSq() > 0.1)) && a.step(this, dt)) return true;
    a.end?.(this);
    this.act = undefined;
    this.blows++;
    this.idleT = 0;
    if (this.next) this.strike(this.then);
    return false;
  }
  private grip() {
    const S = this.skill,
      open = this.casting && this.t > S.events.release && this.t < S.events.teleport;
    if (!open) return this.fingers;
    this._g ??= this.mask(b => (/_l$/.test(b) && /^(index|middle|ring|pinky|thumb)/.test(b) ? 1 : 0));
    return this._g;
  }
  private _g?: Float32Array;
  get poised() {
    return this.poise.still;
  }
  protected standing(_dt: number, out: Pose) {
    this.poise.sample(this.idleT, out);
  }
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
      const toe = Math.min(this.rig.pos('ball_' + s, v).y - 0.012, this.rig.pos(`ball_leaf_${s}`, v).y + 0.02),
        low = Math.min(toe, this.rig.pos('foot_' + s, w).y - 0.06);
      if (low < 0) this.rig.ik('thigh_' + s, 'calf_' + s, 'foot_' + s, this.rig.pos('foot_' + s, new Vector3()).setY(w.y - low), 1);
    }
  }
  /** Stands her up: hips by m metres with the feet staying put, back by deg degrees. */
  private raise(m: number, deg: number) {
    const r = this.rig;
    if (Math.abs(m) > 0.001) {
      const L = r.pos('foot_l', new Vector3()),
        R = r.pos('foot_r', new Vector3());
      r.map.pelvis.position.z += m; // the bones of this skeleton lie on their backs: z is up
      r.map.pelvis.updateMatrixWorld(true);
      r.ik('thigh_l', 'calf_l', 'foot_l', L, 1);
      r.ik('thigh_r', 'calf_r', 'foot_r', R, 1);
    }
    if (Math.abs(deg) > 0.01) {
      this.pitch('spine_01', -deg * 0.4);
      this.pitch('spine_02', -deg * 0.35);
      this.pitch('spine_03', -deg * 0.25);
    }
  }
}
