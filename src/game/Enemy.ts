import { Group, Material, Object3D, Vector3 } from 'three/webgpu';
import { ClipBank } from '../anim/pose';
import { Actor } from './Actor';
import type { Loose } from '../gore/Pieces';
import type { Carcass } from '../gore/slice';

/** What a blow does to him. */
export interface Hit {
  dir: Vector3;
  damage: number;
  /** m/s he is knocked back */ knock: number;
  /** How far he bends, and with which flinch */ bend: number;
  clip: 'Hit_Chest' | 'Hit_Head';
  /** How much he trembles, and lights up */ shake?: number;
  flash?: number;
  /** Leaves an open wound: seconds, and how much harder everything after it hits meanwhile */ open?: [time: number, exposed: number];
}

export class Enemy extends Actor {
  hp = 300;
  readonly maxHp = 300;
  /** Goes up whenever he is made new */ life = 0;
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
    this.life++;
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
  /** Hits from behind bend him the other way. */
  private facing(dir: Vector3) {
    return dir.dot(this.forward(new Vector3())) > 0.3 ? -0.8 : 1;
  }
  /** Every way of hurting him. True if it kills. */
  hit(h: Hit) {
    if (!this.alive) return false;
    this.flinch = 0;
    this.bend = this.facing(h.dir) * h.bend;
    this.flinchClip = h.clip;
    this.hp -= h.damage * (this.debuff > 0 && !h.open ? this.exposed : 1);
    if (h.open) {
      this.debuff = Math.max(this.debuff, h.open[0]);
      this.exposed = h.open[1];
    }
    this.push.addScaledVector(h.dir, h.knock);
    this.shake = Math.max(this.shake, h.shake ?? 0);
    this.u.flash.value = h.flash ?? 1;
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
