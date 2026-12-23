import { Group, Material, Matrix4, Object3D, Vector3 } from 'three/webgpu';
import { ClipBank, Pose, blend } from '../anim/pose';
import { Actor } from './Actor';
import { calm } from './fight';
import { ease } from './skill';
import { OWN, THEIRS } from './stride';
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

/** Seconds until he is whole again. */
const BACK = 4.2;
/** His strike: s, and the clip it is made from. aim: until then he turns with her. */
const CLAW = {
    aim: 0.36,
    hit: 0.6,
    end: 1.5,
    lunge: [0.44, 0.64, 0.38], // from, to, m
    keys: [
      [0, 0.12],
      [0.5, 0.5],
      [0.62, 0.62],
      [0.72, 0.72],
      [0.9, 0.95],
      [1.5, 1.72],
    ],
  },
  /** The same from the ground: one arm goes back, up and comes down on her */ GRAB = {
    aim: 0.45,
    hit: 0.68,
    end: 1.35,
    lunge: [0.5, 0.7, 0.3],
    keys: [
      [0, 0.9],
      [0.5, 1.2],
      [0.72, 1.84],
      [0.9, 1.9],
      [1.35, 2.3],
    ],
  },
  /** Crawling is the clip Swim_Fwd_Loop: how much slower, how far his hips are raised, and the arms' pull, 0..1 of the clip */ CRAWL = {
    rate: 0.5,
    lift: 0.265,
    fall: 0.55,
    pull: [0.45, 0.85],
  },
  SWIM = 'Swim_Fwd_Loop',
  WALK = 'Zombie_Walk_Fwd_Loop',
  LEG = /^(thigh|calf|foot|ball)/,
  /** How deep his hands and feet may go, m */ FLOOR = [
    ['upperarm_l', 'lowerarm_l', 'hand_l', 0.05],
    ['upperarm_r', 'lowerarm_r', 'hand_r', 0.05],
    ['thigh_l', 'calf_l', 'foot_l', 0.05],
    ['thigh_r', 'calf_r', 'foot_r', 0.05],
  ] as const,
  STAGGER = 0.55;
const swimP = new Vector3(),
  at = (keys: number[][], t: number) => {
    const i = Math.max(
        1,
        keys.findIndex(k => t < k[0]),
      ),
      [a, x] = keys[t >= keys.at(-1)![0] ? keys.length - 1 : i - 1],
      [b, y] = keys[t >= keys.at(-1)![0] ? keys.length - 1 : i];
    return b > a ? x + ((y - x) * (t - a)) / (b - a) : x;
  };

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
  /** Nothing of him stands any more: he lies there as something loose */ down = false;
  /** The part of that with his hips */ corpse?: Loose;
  stands?: [Carcass, boolean];
  /** What he wants: which way to walk, m/s, and s since his strike began, or -1 */ go = new Vector3();
  strike = -1;
  mind = calm();
  /** Something has just hit him */ hurt = false;
  /** s until he can strike or walk again */ private reel = 0;
  private walk = new Vector3();
  /** He stays dead for now: she stands where he comes back */ hold = false;
  /** Damage each of LIMBS has taken, and which are gone */ wear = [0, 0, 0, 0];
  lost = [false, false, false, false];
  /** A leg is gone: he is on the ground. low: how far down he is, s */ crawls = false;
  private stride = 0;
  private low = 0;
  private stroke = 0;
  private side: Pose;
  private trail: Pose;
  /** How he will fall, worked out ahead */ ready?: Pick<Loose, 'body' | 'bones' | 'stiff' | 'links'>;
  /** Material by name */ look: (n: string) => Material = () => {
    throw new Error('no materials');
  };
  onReset = () => {};
  /** He makes a noise: groans, or drags himself along */ onVoice = (_: 'grunt' | 'die' | 'scrape') => {};
  /** He has just died of h */ onDie = (_: Hit) => {};
  /** What is his own in the way he walks: length of step, and degrees he is bent, askew and holds his head */ private own: number[];
  static own(nth: number) {
    return [OWN.long, OWN.bent, OWN.askew, OWN.head].map((most, i) => most * (2 * ((0.5 + nth * [0.618, 0.755, 0.57, 0.82][i]) % 1) - 1));
  }
  /** nth: which of them he is */
  constructor(bank: ClipBank, model: Object3D, nth = 0) {
    if (nth % 2) bank.mirror(WALK, WALK + '_L'); // every other one limps on the other leg
    super(bank, model, 'Zombie_Idle_Loop', WALK + (nth % 2 ? '_L' : ''), THEIRS);
    this.own = Enemy.own(nth);
    this.legs.long = 1 + this.own[0];
    bank.mirror('Zombie_Scratch', 'Zombie_Scratch_L');
    this.side = new Pose(bank.bones.length);
    this.trail = new Pose(bank.bones.length);
    bank.sample(SWIM, 0.44, true, this.trail);
  }
  reset() {
    this.onReset();
    this.ready = undefined;
    this.life++;
    this.hp = this.maxHp;
    this.debuff = 0;
    this.flinch = this.deadT = -1;
    this.shake = this.clock = 0;
    this.push.set(0, 0, 0);
    this.vel.set(0, 0, 0);
    this.go.set(0, 0, 0);
    this.walk.set(0, 0, 0);
    this.mind = calm();
    this.strike = -1;
    this.hurt = this.hold = this.crawls = false;
    this.reel = this.low = this.stroke = 0;
    this.wear.fill(0);
    this.lost.fill(false);
    this.pos.copy(this.home);
    this.yaw = this.homeYaw;
    this.idleT = this.home.x * 3 + 5;
    this.runW = 0;
    this.legs.reset();
    this.u.dissolve.value = this.u.wound.value = this.u.flash.value = 0;
    this.inert.reset();
    this.feet.reset();
    this.mode = '';
    this.step(1e-3, 1e-3);
  }
  get alive() {
    return this.deadT < 0;
  }
  /** A heavy blow has just stopped him. */
  get reels() {
    return this.reel > 0;
  }
  /** The arm he strikes with: his right if he still has it. */
  get arm() {
    return !this.lost[1] ? 'r' : !this.lost[0] ? 'l' : '';
  }
  get claw() {
    return this.crawls ? GRAB : CLAW;
  }
  /** Too little left to walk or to reach her. */
  get helpless() {
    return this.crawls && this.lost[0] && this.lost[1];
  }
  /** How much harder it hits him right now. */
  get weak() {
    return this.debuff > 0 ? this.exposed : 1;
  }
  /** room: how far he can step before he stands in her */
  begin(room: number) {
    this.strike = 0;
    this.stride = Math.max(0, Math.min(room, this.claw.lunge[2]));
    this.stroke = 0;
  }
  /** Where the dagger went in, front or back. */
  wound(out = new Vector3()) {
    return this.onChest(out.copy(this.u.woundPos.value));
  }
  /** Turns the wound to the side a throw comes from. */
  mark(dir: Vector3) {
    if (dir.dot(this.forward(new Vector3())) < 0) this.u.woundPos.value.set(-0.03, 1.3, 0.13);
    else this.u.woundPos.value.set(0, 1.24, -0.13);
  }
  chest(out = new Vector3()) {
    return this.onChest(out.set(-0.03, 1.3, 0.13));
  }
  /** From the rest pose to where that part of his chest is now, also when he lies there. */
  private onChest(p: Vector3) {
    const m = this.rig.map.spine_03,
      l = this.corpse;
    if (l) return p.applyMatrix4(new Matrix4().fromArray(l.bones, this.rig.meshes[0].skeleton.bones.indexOf(m) * 16)).add(l.group.position);
    return p.applyMatrix4(this.rig.rest.get('spine_03')!.clone().invert()).applyMatrix4(m.matrixWorld);
  }
  /** Hits from behind bend him the other way. */
  private facing(dir: Vector3) {
    return dir.dot(this.forward(new Vector3())) > 0.3 ? -0.8 : 1;
  }
  /** Every way of hurting him. True if it kills. */
  hit(h: Hit) {
    if (!this.alive) return false;
    this.flinch = 0;
    this.hurt = true;
    if (h.knock >= 1) {
      this.strike = -1;
      this.reel = STAGGER;
    }
    this.bend = this.facing(h.dir) * h.bend;
    this.flinchClip = h.clip;
    this.hp -= h.damage * (h.open ? 1 : this.weak);
    if (h.open) {
      this.debuff = Math.max(this.debuff, h.open[0]);
      this.exposed = h.open[1];
    }
    this.push.addScaledVector(h.dir, h.knock);
    this.shake = Math.max(this.shake, h.shake ?? 0);
    this.u.flash.value = h.flash ?? 1;
    if (this.hp <= 0) {
      this.deadT = this.debuff = 0;
      this.onDie(h);
    }
    this.onVoice(this.alive ? 'grunt' : 'die');
    return !this.alive;
  }
  /** One long step into his strike. */
  private lunge([from, to]: number[], dt: number) {
    const k = (t: number) => ease(Math.min(1, Math.max(0, (t - from) / (to - from))), 'inOut');
    this.pos.addScaledVector(this.forward(swimP), this.stride * (k(this.strike) - k(this.strike - dt)));
  }
  /** On the ground he only gets on while an arm pulls. */
  private drag(dt: number) {
    const [a, b] = CRAWL.pull,
      n = Math.hypot(this.walk.x, this.walk.z) / 0.5;
    this.low = Math.min(CRAWL.fall, this.low + dt);
    const was = this.stroke;
    if (this.strike < 0) this.stroke += (dt * CRAWL.rate * Math.min(1, n)) / this.bank.get(SWIM).dur;
    const pull = (x: number, gone: boolean) => {
      x -= Math.floor(x);
      return gone || x < a || x > b ? 0 : Math.sin((Math.PI * (x - a)) / (b - a));
    };
    // an arm begins to pull
    for (const [i, off] of [
      [1, 0],
      [0, 0.5],
    ])
      if (!this.lost[i] && n > 0.3 && Math.floor(this.stroke + off - a) > Math.floor(was + off - a)) this.onVoice('scrape');
    const k = Math.max(pull(this.stroke, this.lost[1]), pull(this.stroke + 0.5, this.lost[0]));
    this.vel.copy(this.push).addScaledVector(this.walk, this.low < CRAWL.fall ? 0 : 0.15 + 1.5 * k);
  }
  /** Down on his belly, arms half a stroke apart, what is left of his legs behind him. */
  private prone(dt: number) {
    const { bank, tmp: P, side: Q } = this,
      T = bank.get(SWIM).dur,
      t = this.stroke * T,
      hits = this.strike >= 0 ? at(GRAB.keys, this.strike) : -1,
      arm = this.arm;
    if (hits >= 0) this.enter('grab', 0.08);
    else if (this.mode === 'grab') this.enter('crawl', 0.12);
    bank.sample(SWIM, hits >= 0 && arm === 'r' ? hits : t, true, P);
    bank.sample(SWIM, hits >= 0 && arm === 'l' ? hits : t + T / 2, true, Q);
    this.left ??= this.mask(b => (/_l$/.test(b) && !LEG.test(b) ? 1 : 0));
    this.leg ??= this.mask(b => (LEG.test(b) ? 1 : 0));
    blend(P, Q, 1, this.left);
    blend(P, this.trail, 1, this.leg);
    P.p.z += CRAWL.lift; // the bones of this skeleton lie on their backs: z is up
    const k = this.low / CRAWL.fall;
    blend(this.pose, P, k * k * (3 - 2 * k));
    this.runW = 0;
    this.idleT += dt;
  }
  private left?: Float32Array;
  private leg?: Float32Array;
  /** Looks up at her, hands on the floor. */
  private touch() {
    const k = this.low / CRAWL.fall,
      s =
        this.strike < 0
          ? 0
          : ease(Math.min(1, this.strike / 0.4), 'inOut') * (1 - ease(Math.min(1, Math.max(0, (this.strike - 0.45) / 0.35)), 'inOut')),
      up = k * k * (3 - 2 * k);
    for (const b of ['spine_01', 'spine_02', 'spine_03']) this.pitch(b, -11 * s * up);
    this.pitch('neck_01', -22 * up);
    this.pitch('Head', -20 * up);
    for (const [a, b, c, low] of FLOOR) {
      const p = this.rig.pos(c, swimP);
      if (p.y < low) this.rig.ik(a, b, c, p.clone().setY(low), 1);
    }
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
    this.reel -= dt;
    if (this.strike >= 0) this.strike += dt;
    this.walk.lerp(this.go, 1 - Math.exp(-7 * dt));
    this.vel.copy(this.push).add(this.walk);
    if (this.crawls && this.alive) this.drag(dt);
    this.pos.addScaledVector(this.vel, dt);
    if (this.deadT >= 0) {
      this.deadT += dt;
      if (this.deadT > BACK && !this.hold) {
        this.reset();
        return;
      }
      if (this.deadT > 0.5) return; // his body lies there by itself (Pieces)
      this.enter('dead', 0.11); // nobody sees this: it is what his muscles still try to do
      this.bank.sample('Death01', 0.2 + this.deadT * 1.25, false, this.pose);
    } else {
      if (this.strike >= 0 && !this.crawls) {
        const S = CLAW;
        this.enter('strike', 0.09);
        this.runW = 0;
        this.idleT += dt;
        this.bank.sample(this.arm === 'l' ? 'Zombie_Scratch_L' : 'Zombie_Scratch', at(S.keys, this.strike), false, this.pose);
      } else {
        this.enter('loco', this.mode === 'strike' ? 0.14 : 0.1);
        this.locomotion(dt, this.pose, this.go);
      }
      if (this.strike >= 0) this.lunge(this.claw.lunge, dt);
      if (this.crawls) {
        this.prone(dt);
        this.loco = false;
      }
      if (this.flinch >= 0) {
        this.flinch += dt;
        this.additive(this.pose, this.flinchClip, this.flinch, this.bend * Math.min(1, this.flinch / 0.025));
        if (this.flinch > 0.42) this.flinch = -1;
      }
    }
    this.commit(dt);
    if (this.loco && this.runW > 0.01) {
      const [, bent, askew, head] = this.own,
        k = this.walks;
      this.pitch('spine_01', bent * 0.6 * k);
      this.pitch('spine_03', bent * 0.4 * k);
      this.pitch('neck_01', -bent * 0.5 * k); // he still looks ahead
      this.roll('spine_02', askew * k);
      this.roll('Head', head * k);
    }
    this.stand(dt);
    if (this.crawls && this.alive) this.touch();
    if (this.shake > 0.02) {
      const x = Math.sin(this.clock * 190) * 0.022 * this.shake,
        z = Math.cos(this.clock * 233) * 0.022 * this.shake;
      this.group.position.x += x;
      this.group.position.z += z;
      this.group.updateMatrixWorld(true);
      if (this.down && dt === 0) for (const l of this.loose) l.group.position.set(x, 0, z); // the freeze of the blow that killed him
    }
    if (this.down && dt === 0) for (const l of this.loose) l.u.flash.value = this.u.flash.value;
  }
}
