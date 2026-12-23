import { Group, Material, Object3D, Vector3 } from 'three/webgpu';
import { ClipBank } from '../anim/pose';
import { Actor } from './Actor';
import { Skill } from './skill';
import type { Swing } from './slash';
import type { Loose } from '../gore/Pieces';
import type { Carcass } from '../gore/slice';

export class Enemy extends Actor {
  hp = 300;
  readonly maxHp = 300;
  home = new Vector3();
  homeYaw = 0;
  /** Seconds his wound stays open. Blows hit harder until then. */ debuff = 0;
  private exposed = 1;
  private flinch = -1;
  private flinchClip = 'Hit_Chest';
  private bend = 0;
  private shake = 0;
  private push = new Vector3();
  deadT = -1;
  private clock = 0;
  /** Set by Pieces once he is cut: what is left of him, how it is drawn, and what came off. */ body?: Carcass;
  main?: Group;
  loose: Loose[] = [];
  /** Nothing of him stands any more */ down = false;
  stands?: [Carcass, boolean];
  /** Material by name */ look: (n: string) => Material = () => {
    throw new Error('no materials');
  };
  onReset = () => {};
  constructor(bank: ClipBank, model: Object3D) {
    super(bank, model, 'Zombie_Idle_Loop', 'Zombie_Walk_Fwd_Loop', 0.8);
  }
  reset() {
    this.onReset();
    this.hp = this.maxHp;
    this.debuff = 0;
    this.flinch = this.deadT = -1;
    this.shake = this.clock = 0;
    this.push.set(0, 0, 0);
    this.vel.set(0, 0, 0);
    this.pos.copy(this.home);
    this.yaw = this.homeYaw;
    this.idleT = this.home.x * 3 + 5;
    this.runW = this.locoT = 0;
    this.u.dissolve.value = this.u.wound.value = this.u.flash.value = 0;
    this.inert.reset();
    this.mode = '';
    this.step(1e-3, 1e-3);
  }
  get alive() {
    return this.deadT < 0;
  }
  /** Where the dagger went in, front or back. */
  wound(out = new Vector3()) {
    return out
      .copy(this.u.woundPos.value)
      .applyMatrix4(this.rig.rest.get('spine_03')!.clone().invert())
      .applyMatrix4(this.rig.map.spine_03.matrixWorld);
  }
  /** Turns the wound to the side a throw comes from. */
  mark(dir: Vector3) {
    if (dir.dot(this.forward(new Vector3())) < 0) this.u.woundPos.value.set(-0.03, 1.3, 0.13);
    else this.u.woundPos.value.set(0, 1.24, -0.13);
  }
  chest(out = new Vector3()) {
    return out
      .set(-0.03, 1.3, 0.13)
      .applyMatrix4(this.rig.rest.get('spine_03')!.clone().invert())
      .applyMatrix4(this.rig.map.spine_03.matrixWorld);
  }
  hitDagger(dir: Vector3, S: Skill) {
    this.flinch = 0;
    this.bend = this.facing(dir) * S.flinch;
    this.flinchClip = 'Hit_Chest';
    this.hp -= S.damage;
    this.debuff = S.debuff;
    this.exposed = S.exposed;
    this.push.addScaledVector(dir, 1.1);
    this.u.flash.value = 0.8;
    if (this.hp <= 0) this.die();
  }
  /** Hits from behind bend him the other way. */
  private facing(dir: Vector3) {
    return dir.dot(this.forward(new Vector3())) > 0.3 ? -0.8 : 1;
  }
  /** A blow of the basic attack. True if it kills. */
  hitSlash(dir: Vector3, s: Swing) {
    this.flinch = 0;
    this.bend = this.facing(dir) * s.bend;
    this.flinchClip = s.arc > 60 ? 'Hit_Head' : 'Hit_Chest';
    this.hp -= s.damage * (this.debuff > 0 ? this.exposed : 1);
    this.push.addScaledVector(dir, s.knock);
    this.shake = s.stop * 9;
    this.u.flash.value = 1;
    if (this.hp <= 0) this.die();
    return !this.alive;
  }
  private die() {
    this.deadT = this.debuff = 0;
  }
  step(dt: number, real: number) {
    if (this.main) this.u.dry.value = Math.min(1, this.u.dry.value + dt / 20);
    this.clock += real;
    this.u.flash.value *= Math.exp(-22 * real);
    this.shake *= Math.exp(-13 * real);
    this.debuff = Math.max(0, this.debuff - dt);
    const wt = this.debuff > 0 ? Math.min(1, this.debuff) : 0;
    this.u.wound.value += (wt * 0.75 - this.u.wound.value) * (1 - Math.exp(-14 * real));
    this.push.multiplyScalar(Math.exp(-6.5 * dt));
    this.vel.copy(this.push);
    this.pos.addScaledVector(this.push, dt);
    if (this.deadT >= 0) {
      this.deadT += dt;
      this.enter('dead', 0.11);
      this.bank.sample('Death01', 0.2 + this.deadT * 1.25, false, this.pose);
      this.u.dissolve.value = Math.max(0, (this.deadT - 2.6) / 1.1) * 1.05;
      if (this.deadT > 4.2) {
        this.reset();
        return;
      }
    } else {
      this.enter('loco', 0.1);
      this.locomotion(dt, this.pose);
      if (this.flinch >= 0) {
        this.flinch += dt;
        this.additive(this.pose, this.flinchClip, this.flinch, this.bend * Math.min(1, this.flinch / 0.025));
        if (this.flinch > 0.42) this.flinch = -1;
      }
    }
    this.commit(dt);
    if (this.shake > 0.02) {
      this.group.position.x += Math.sin(this.clock * 190) * 0.022 * this.shake;
      this.group.position.z += Math.cos(this.clock * 233) * 0.022 * this.shake;
      this.group.updateMatrixWorld(true);
    }
  }
}
