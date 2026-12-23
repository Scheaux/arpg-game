import { Group, Material, Object3D, Vector3 } from 'three/webgpu';
import { ClipBank } from '../anim/pose';
import { Actor } from './Actor';
import { Skill } from './skill';
import type { Swing } from './slash';
import type { Loose } from '../gore/Pieces';
import type { Carcass } from '../gore/slice';

export class Enemy extends Actor {
  hp = 300; readonly maxHp = 300; home = new Vector3(); homeYaw = 0; debuff = 0; /** 0..1 while a blade holds him up */ hold = 0; private S!: Skill;
  private flinch = -1; private flinchClip = 'Hit_Chest'; private bend = 0; private arch = -1; private shake = 0; private push = new Vector3(); deadT = -1; private clock = 0;
  /** Set by Pieces once he is cut: what is left of him, how it is drawn, and what came off. */ body?: Carcass; main?: Group; loose: Loose[] = []; /** Nothing of him stands any more */ down = false; stands?: [Carcass, boolean]; /** Material by name */ look: (n: string) => Material = () => { throw new Error('no materials'); }; onReset = () => {};
  constructor(bank: ClipBank, model: Object3D) { super(bank, model, 'Zombie_Idle_Loop', 'Zombie_Walk_Fwd_Loop', .8); }
  reset() { this.onReset(); this.hp = this.maxHp; this.debuff = 0; this.flinch = this.arch = this.deadT = -1; this.hold = this.shake = this.clock = 0; this.push.set(0, 0, 0); this.vel.set(0, 0, 0); this.pos.copy(this.home); this.yaw = this.homeYaw; this.idleT = this.home.x * 3 + 5; this.runW = this.locoT = 0; this.u.dissolve.value = this.u.wound.value = this.u.flash.value = 0; this.inert.reset(); this.mode = ''; this.step(1e-3, 1e-3); }
  get alive() { return this.deadT < 0; }
  /** World position of the wound on the back. */
  wound(out = new Vector3()) { return out.set(0, 1.24, -.13).applyMatrix4(this.rig.rest.get('spine_03')!.clone().invert()).applyMatrix4(this.rig.map.spine_03.matrixWorld); }
  chest(out = new Vector3()) { return out.set(-.03, 1.3, .13).applyMatrix4(this.rig.rest.get('spine_03')!.clone().invert()).applyMatrix4(this.rig.map.spine_03.matrixWorld); }
  /** Top of his left shoulder, where her free hand lands. */
  shoulder(out = new Vector3()) { return out.set(.165, 1.485, -.085).applyMatrix4(this.rig.rest.get('spine_03')!.clone().invert()).applyMatrix4(this.rig.map.spine_03.matrixWorld); }
  hitDagger(dir: Vector3, S: Skill) { this.S = S; this.flinch = 0; this.bend = S.enemy.flinch; this.flinchClip = 'Hit_Chest'; this.hp -= S.damage.dagger; this.debuff = S.debuff; this.push.addScaledVector(dir, 1.1); this.u.flash.value = .8; }
  hitBack(dir: Vector3, S: Skill) { this.S = S; this.arch = 0; this.flinch = -1; this.shake = 1; this.hp -= S.damage.backstab; this.push.addScaledVector(dir, 5.2 * S.enemy.stumble); this.u.flash.value = 1.5; }
  hitTwist(dir: Vector3) { this.arch = 0; this.shake = .7; this.hp -= this.S.damage.twist ?? 0; this.push.addScaledVector(dir, -(this.S.enemy.drag ?? 0)); this.u.flash.value = .7; }
  /** A blow of the basic attack. True if it kills. */
  hitSlash(dir: Vector3, s: Swing) { this.flinch = 0; this.bend = s.bend; this.flinchClip = s.arc > 60 ? 'Hit_Head' : 'Hit_Chest'; this.hp -= s.damage; this.push.addScaledVector(dir, s.knock); this.shake = s.stop * 9; this.u.flash.value = 1; if (this.hp <= 0) this.deadT = 0; return !this.alive; }
  /** The blade tearing free jerks the body a second time. */
  hitRip(dir: Vector3) { if (this.hp <= 0) this.deadT = 0; /* the blade was holding the body up */ this.arch = Math.min(this.arch, .12); this.push.addScaledVector(dir, this.S.enemy.rip); this.hold = 0; this.u.flash.value = .5; }
  step(dt: number, real: number) {
    if (this.main) this.u.dry.value = Math.min(1, this.u.dry.value + dt / 20);
    this.clock += real; this.u.flash.value *= Math.exp(-22 * real); this.shake *= Math.exp(-13 * real);
    this.debuff = Math.max(0, this.debuff - dt); const wt = this.debuff > 0 ? Math.min(1, this.debuff) : 0; this.u.wound.value += (wt * (this.arch >= 0 && this.arch < .5 ? 1.5 : .75) - this.u.wound.value) * (1 - Math.exp(-14 * real));
    this.push.multiplyScalar(Math.exp(-6.5 * dt)); this.vel.copy(this.push); this.pos.addScaledVector(this.push, dt);
    if (this.hp <= 0 && this.deadT < 0 && this.arch > .5 && !this.hold) { this.deadT = 0; }
    if (this.deadT >= 0) {
      this.deadT += dt; this.enter('dead', .11); this.bank.sample('Death01', .2 + this.deadT * 1.25, false, this.pose);
      this.u.dissolve.value = Math.max(0, (this.deadT - 2.6) / 1.1) * 1.05; if (this.deadT > 4.2) { this.reset(); return; }
    } else {
      this.enter('loco', .1); this.locomotion(dt, this.pose);
      if (this.flinch >= 0) { this.flinch += dt; this.additive(this.pose, this.flinchClip, this.flinch, this.bend * Math.min(1, this.flinch / .025)); if (this.flinch > .42) this.flinch = -1; }
    }
    if (this.arch >= 0) { // spine whips backwards around the blade, then folds forward
      this.arch += dt; const t = this.arch, w = Math.max(this.hold * .55 * (1 + .12 * Math.sin(this.clock * 21)), Math.min(1, t / .035) * Math.exp(-Math.max(0, t - .2) * 5.5));
      if (this.deadT < 0 || this.deadT < .4) this.additive(this.pose, 'Hit_Chest', 0, this.S.enemy.arch * w); if (t > 1.4) this.arch = -1;
    }
    this.commit(dt);
    if (this.shake > .02) { this.group.position.x += Math.sin(this.clock * 190) * .022 * this.shake; this.group.position.z += Math.cos(this.clock * 233) * .022 * this.shake; this.group.updateMatrixWorld(true); }
  }
}
