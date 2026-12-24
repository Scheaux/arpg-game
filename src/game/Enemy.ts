import { Group, Material, Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { ClipBank, Pose, blend } from '../anim/pose';
import { Actor } from './Actor';
import { calm } from './fight';
import { Glide, ease } from './skill';
import { Held } from './held';
import { type Kind, type Strike, THRALL } from './kinds';
import { OWN, measure } from './stride';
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
  /** Not her blow: her hunger and his wounds have nothing to do with it */ flat?: boolean;
  /** Leaves an open wound: seconds, and how much harder everything after it hits meanwhile */ open?: [time: number, exposed: number];
}

/** Seconds until he is whole again. */
const BACK = 4.2;
/** s it takes to go down on one's knees */
export const KNEELS = 1.1;
const /** A thrall's strike from the ground: one arm goes back, up and comes down on her */ GRAB: Strike = {
    clip: 'Swim_Fwd_Loop',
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
    reach: 1.55,
    arc: 40,
    damage: 8,
  },
  /** Crawling is the clip Swim_Fwd_Loop: how much slower, how far his hips are raised, and the arms' pull, 0..1 of the clip */ CRAWL = {
    rate: 0.5,
    lift: 0.265,
    fall: 0.55,
    pull: [0.45, 0.85],
  },
  SWIM = 'Swim_Fwd_Loop',
  LEG = /^(thigh|calf|foot|ball)/,
  /** How deep his hands and feet may go, m */ FLOOR = [
    ['upperarm_l', 'lowerarm_l', 'hand_l', 0.05],
    ['upperarm_r', 'lowerarm_r', 'hand_r', 0.05],
    ['thigh_l', 'calf_l', 'foot_l', 0.05],
    ['thigh_r', 'calf_r', 'foot_r', 0.05],
  ] as const,
  STAGGER = 0.55,
  /** s it takes him to draw his sword */ DRAW = 0.66,
  /** Catching her blade: until when it counts, and the clip */ BLOCK = {
    till: 0.42,
    end: 0.62,
    keys: [
      [0, 0.04],
      [0.1, 0.16],
      [0.4, 0.45],
      [0.62, 0.72],
    ],
  };
const SPINE = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'],
  swimQ = new Quaternion(),
  swimP = new Vector3(),
  at = (keys: number[][], t: number) => {
    const i = Math.max(
        1,
        keys.findIndex(k => t < k[0]),
      ),
      [a, x] = keys[t >= keys.at(-1)![0] ? keys.length - 1 : i - 1],
      [b, y] = keys[t >= keys.at(-1)![0] ? keys.length - 1 : i];
    return b > a ? x + ((y - x) * (t - a)) / (b - a) : x;
  };

/** Something he does on his own: part of a clip, once, over and over, or to and fro. */
export interface Play {
  clip: string;
  from?: number;
  to?: number;
  rate?: number;
  loop?: boolean;
  /** s from one end to the other and back */ sway?: number;
  /** Stays in the last picture */ hold?: boolean;
  then?: Play;
  blend?: number;
  t?: number;
}

export class Enemy extends Actor {
  hp: number;
  readonly maxHp: number;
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
  /** She has left nothing in him */ drained = false;
  /** Put down for good: he does not get up again */ buried = false;
  /** s since he went down on his knees, or -1. Until KNEELS nothing more can happen to him */ knees = -1;
  /** Whoever a thrall is after, if it is not her */ prey?: Enemy;
  /** He has just gone down on them */ onKnees = () => {};
  /** His mind has the last word on his pose: hands that hold on to something */ after?: (dt: number) => void;
  /** Set by Pieces once he is cut: what is left of him, how it is drawn, and what came off. */ body?: Carcass;
  main?: Group;
  loose: Loose[] = [];
  /** Nothing of him stands any more: he lies there as something loose */ down = false;
  /** The part of that with his hips */ corpse?: Loose;
  stands?: [Carcass, boolean];
  /** What he wants: which way to walk, m/s, and s since his strike began, or -1 */ go = new Vector3();
  strike = -1;
  mind = calm();
  /** Which of his strikes it is */ no = 0;
  /** What he is doing instead of standing and walking */ play?: Play;
  /** One of his kind's bearings */ stance = '';
  /** He runs instead of walking */ fast = false;
  /** Those he is with */ band = -1;
  /** He got away */ gone = false;
  /** He sits or stands where nobody pushes him about */ rooted = false;
  /** s since he raised his blade against hers, or -1 */ block = -1;
  /** What he looks at, if it is not straight ahead */ eyes?: Vector3;
  private head = [0, 0];
  /** How much his left arm only holds the lantern up */ private lamp = new Glide();
  private sunk = NaN;
  private swoon = 0;
  private faint = 0;
  /** What is in his hands or at his belt */ readonly held: Record<string, Held> = {};
  /** Places in his hands, and at his belt */ hands: Record<string, Object3D> = {};
  belt?: Object3D;
  /** s since he reached for his sword, or -1 */ draws = -1;
  /** Which hands are closed around something */ fists = '';
  private fist?: Pose;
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
  constructor(
    bank: ClipBank,
    model: Object3D,
    nth = 0,
    readonly kind: Kind = THRALL,
  ) {
    const left = kind.limps && nth % 2,
      { walk } = kind;
    if (left) bank.mirror(walk, walk + '_L'); // every other one limps on the other leg
    super(bank, model, kind.stances[''].idle, walk + (left ? '_L' : ''), kind.style);
    this.hp = this.maxHp = kind.hp;
    this.own = Enemy.own(nth).map(x => x * kind.own);
    this.legs.long = 1 + this.own[0];
    if (!kind.person) bank.mirror('Zombie_Scratch', 'Zombie_Scratch_L');
    if (kind.person) {
      this.fist = new Pose(bank.bones.length);
      bank.sample('Melee_Hook', 0.1, false, this.fist);
    }
    if (kind.run) measure(bank, this.rig, kind.run, this.tmp);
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
    this.strike = this.block = -1;
    this.no = 0;
    this.play = this.eyes = undefined;
    this.stance = '';
    this.gripped = this.buried = this.drained = false;
    this.knees = -1;
    this.prey = undefined;
    this.fast = this.gone = this.rooted = false;
    this.head = [0, 0];
    this.lamp.set(0);
    this.sunk = NaN;
    this.twice = 0;
    this.swoon = this.faint = 0;
    this.draws = -1;
    this.fists = this.holds();
    this.idle = this.kind.stances[''].idle;
    if (this.kind.run) this.pace(false);
    for (const k in this.held) this.held[k].reset();
    this.group.visible = true;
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
    return this.deadT < 0 && !this.gone;
  }
  /** Out of reach for good. */
  leave() {
    this.gone = true;
    this.group.visible = false;
    for (const k in this.held) if (this.held[k].at) this.held[k].thing.visible = false;
  }
  /** Which of his hands have something in them. */
  private holds() {
    return ['l', 'r'].filter(s => this.hands[s]?.children.length).join('');
  }
  /** Held by the neck he hangs back from her, his head to one side, and less and less of him stands by itself. */
  private limp(dt: number) {
    this.swoon += ((this.gripped ? 1 : 0) - this.swoon) * (1 - Math.exp(-(this.gripped ? 11 : 9) * dt));
    this.faint = this.gripped ? this.faint + dt : Math.max(0, this.faint - 3 * dt);
    const k = this.swoon;
    if (k < 0.004) return;
    const f = Math.min(1, Math.max(0, (this.faint - 0.9) / 1.4)) * k;
    this.pitch('spine_01', -9 * k - 5 * f);
    this.pitch('spine_03', -8 * k);
    this.pitch('neck_01', -14 * k - 8 * f);
    this.roll('spine_02', 6 * k + 7 * f);
    this.roll('Head', 26 * k);
  }
  /** He reaches across to his belt, and by the time his hand is back the sword is in it. */
  private reach(dt: number) {
    const t = (this.draws += dt),
      k = 0.5 - 0.5 * Math.cos(2 * Math.PI * Math.min(1, t / DRAW));
    if (t >= DRAW / 2 && this.held.sword.at === this.belt) {
      this.held.sword.put(this.hands.r);
      this.fists = this.holds();
    }
    if (t >= DRAW) this.draws = -1;
    else this.rig.ik('upperarm_r', 'lowerarm_r', 'hand_r', this.belt!.getWorldPosition(swimP).clone(), k);
  }
  /** Walks, or runs. */
  private pace(fast: boolean) {
    const to = fast ? this.kind.run! : this.kind.walk;
    if (to === this.run) return;
    this.run = to;
    this.legs.use(to);
    this.settle(0.07);
  }
  /** Whether he catches a blow that comes along dir with his own blade. */
  catches(dir: Vector3) {
    return this.block >= 0 && this.block < BLOCK.till && dir.dot(this.forward(new Vector3())) < -0.35;
  }
  /** Raises his blade. */
  parry() {
    this.block = 0;
  }
  /** Goes over from whatever he does now. */
  perform(p?: Play) {
    this.play = p && { ...p, t: 0 };
    this.strike = this.block = -1;
  }
  /** A heavy blow has just stopped him. */
  get reels() {
    return this.reel > 0;
  }
  /** The arm he strikes with: his right if he still has it. */
  get arm() {
    return !this.lost[1] ? 'r' : !this.lost[0] ? 'l' : '';
  }
  get claw(): Strike {
    return this.crawls ? GRAB : this.kind.strikes[this.no];
  }
  /** Too little left to walk or to reach her. */
  get helpless() {
    return this.crawls && this.lost[0] && this.lost[1];
  }
  /** How much harder it hits him right now. */
  /** How much more or less than usual she does to him: see Hunger */ against = 1;
  /** She has him by the neck */ gripped = false;
  /** Whether he lets her come close, or cannot help it. His mind says so */ easy = () => this.hp < this.maxHp * 0.4;
  get weak() {
    return (this.debuff > 0 ? this.exposed : 1) * this.against;
  }
  /** room: how far he can step before he stands in her */
  begin(room: number, no = 0) {
    this.no = no;
    this.block = -1;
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
    if (!this.alive || (this.knees >= 0 && this.knees < KNEELS)) return false;
    this.flinch = 0;
    this.hurt = true;
    if (h.knock >= (this.kind.steady ?? 1)) {
      this.strike = -1;
      this.reel = STAGGER;
    }
    this.bend = this.facing(h.dir) * h.bend;
    this.flinchClip = h.clip;
    this.hp -= h.damage * (h.flat ? 1 : h.open ? this.against : this.weak);
    if (h.open) {
      this.debuff = Math.max(this.debuff, h.open[0]);
      this.exposed = h.open[1];
    }
    this.push.addScaledVector(h.dir, h.knock * (this.kind.heft ?? 1));
    this.shake = Math.max(this.shake, h.shake ?? 0);
    this.u.flash.value = h.flash ?? 1;
    if (this.hp <= 0 && this.kind.yields && this.knees < 0) {
      this.hp = 1;
      this.knees = this.debuff = 0;
      this.perform();
      this.go.set(0, 0, 0);
      this.onKnees();
      this.onVoice('grunt');
      return false;
    }
    if (this.hp <= 0) {
      this.deadT = this.debuff = 0;
      this.go.set(0, 0, 0);
      for (const k in this.held)
        if (this.held[k].at !== this.belt)
          this.held[k].drop(
            h.dir
              .clone()
              .multiplyScalar(0.6 + h.knock * 0.12)
              .setY(1.2),
          );
      this.onDie(h);
    }
    this.onVoice(this.alive ? 'grunt' : 'die');
    return !this.alive;
  }
  /** One long step into his strike. */
  private lunge([from, to]: number[], dt: number) {
    const k = (t: number) => ease(Math.min(1, Math.max(0, (t - from) / (to - from))), 'inOut');
    this.pos.addScaledVector(this.forward(swimP), this.stride * (k(this.strike) - k(this.strike - dt)));
    const S = this.claw;
    if (S.leap) this.pos.y = this.home.y + S.leap * Math.sin(Math.PI * Math.min(1, Math.max(0, (this.strike - from) / (to - from))));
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
  /** One arm, or the fingers of the hands in it. The masks are made once. */
  private masks: Record<string, Float32Array> = {};
  private one(side: string) {
    return (this.masks['arm' + side] ??= this.mask(b => (new RegExp(`^(clavicle|upperarm|lowerarm|hand)_${side}$`).test(b) ? 1 : 0)));
  }
  private closed(sides: string) {
    return (this.masks[sides] ??= this.mask(b => (new RegExp(`^(index|middle|ring|pinky|thumb).*_[${sides}]$`).test(b) ? 1 : 0)));
  }
  /** What he has been told to do. */
  private perforce(dt: number) {
    const p = this.play!,
      { dur } = this.bank.get(p.clip),
      from = p.from ?? 0,
      to = p.to ?? dur;
    this.enter('play' + p.clip + from, p.blend ?? 0.12);
    this.runW = 0;
    this.idleT += dt;
    p.t! += dt * (p.rate ?? 1);
    const x = p.sway
      ? from + (to - from) * (0.5 - 0.5 * Math.cos((2 * Math.PI * p.t!) / p.sway))
      : from + (p.loop ? p.t! % (to - from) : p.t!);
    this.bank.sample(p.clip, Math.min(to, x), false, this.pose);
    if (!p.loop && !p.sway && x >= to) {
      if (p.then) this.perform(p.then);
      else if (!p.hold) this.play = undefined;
    }
  }
  /** What he really looked like in the last two steps: his head, his feet and whatever holds him have moved him after his pose was made. */
  private seen?: Pose[];
  private twice = 0;
  private keep(dt: number) {
    if (dt <= 0) return;
    const [a] = (this.seen ??= [new Pose(this.bank.bones.length), new Pose(this.bank.bones.length)]).reverse();
    this.rig.bones.forEach((b, i) => b.quaternion.toArray(a.q, i * 4));
    a.p.copy(this.rig.map.pelvis.position);
    this.twice++;
  }
  override before<T>(look: () => T) {
    if (!this.kind.mortal) return super.before(look);
    if (!this.seen || this.twice < 2) return look();
    this.rig.apply(this.seen[1]);
    const x = look();
    this.rig.apply(this.seen[0]);
    return x;
  }
  /** The clips were made for other legs: whoever stands in one would be up to his ankles in the floor. */
  private ground(dt: number) {
    let low = this.strike >= 0 && this.claw.stays ? 9 : 0;
    for (const s of ['l', 'r']) {
      this.rig.pos('ball_' + s, swimP);
      low = Math.min(low, swimP.y - this.home.y - 0.012);
      this.rig.pos('foot_' + s, swimP);
      low = Math.min(low, swimP.y - this.home.y - 0.06);
    }
    this.sunk = Number.isNaN(this.sunk) ? -low : this.sunk + (-low - this.sunk) * (1 - Math.exp(-14 * dt));
    if (Math.abs(this.sunk) < 1e-4) return;
    const p = this.rig.map.pelvis;
    p.position.z += this.sunk;
    p.updateMatrixWorld(true);
  }
  /** Which bones the way he holds himself and what he looks at have turned: undoes it */ private up = SPINE.map(() => new Quaternion());
  /** What the next motion starts from is without whatever is laid over that one as well. Otherwise it would be there twice for a moment. */
  protected override saw() {
    if (!this.posed) return super.saw();
    const m = this.rig.map,
      z = this.kind.mortal && Math.abs(this.sunk) >= 1e-4 ? this.sunk : 0;
    SPINE.forEach((b, i) => {
      this.kept[i].copy(m[b].quaternion);
      m[b].quaternion.multiply(this.up[i]);
    });
    m.pelvis.position.z -= z;
    super.saw();
    m.pelvis.position.z += z;
    SPINE.forEach((b, i) => m[b].quaternion.copy(this.kept[i]));
  }
  /** Something is laid over whatever he does */
  private get posed() {
    return !!(this.kind.mortal || this.kind.person || this.kind.hunch);
  }
  private kept = SPINE.map(() => new Quaternion());
  /** His head follows what he looks at, as far as a neck goes. */
  private gaze(dt: number) {
    const H = this.head;
    let yaw = 0,
      down = 0;
    if (this.eyes && this.strike < 0 && this.alive) {
      this.rig.pos('Head', swimP);
      const dx = this.eyes.x - swimP.x,
        dz = this.eyes.z - swimP.z,
        off = Math.atan2(dx, dz) - this.yaw;
      yaw = Math.atan2(Math.sin(off), Math.cos(off));
      yaw = Math.abs(yaw) > 2.2 ? 0 : Math.max(-0.95, Math.min(0.95, yaw));
      down = Math.max(-0.35, Math.min(0.5, Math.atan2(swimP.y - this.eyes.y, Math.hypot(dx, dz))));
    }
    const k = 1 - Math.exp(-6 * dt);
    H[0] += (yaw - H[0]) * k;
    H[1] += (down - H[1]) * k;
    if (Math.abs(H[0]) + Math.abs(H[1]) < 0.01) return;
    const deg = 180 / Math.PI;
    this.yawBone('neck_01', H[0] * deg * 0.4);
    this.yawBone('Head', H[0] * deg * 0.6);
    this.pitch('Head', H[1] * deg * 0.7);
  }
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
    if (this.gone) return;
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
    if (this.knees >= 0) this.knees += dt;
    this.walk.lerp(this.go, 1 - Math.exp(-7 * dt));
    this.vel.copy(this.push).add(this.walk);
    if (this.crawls && this.alive) this.drag(dt);
    this.pos.addScaledVector(this.vel, dt);
    if (this.deadT >= 0) {
      this.deadT += dt;
      if (this.deadT > BACK && !this.hold && !this.buried && !this.kind.mortal) {
        this.reset();
        return;
      }
      if (this.deadT > 0.5) return; // his body lies there by itself (Pieces)
      this.enter('dead', 0.11); // nobody sees this: it is what his muscles still try to do
      this.bank.sample('Death01', 0.2 + this.deadT * 1.25, false, this.pose);
    } else {
      if (this.block >= 0 && (this.block += dt) > BLOCK.end) this.block = -1;
      if (this.strike >= 0 && !this.crawls) {
        const S = this.claw;
        this.enter(this.no ? 'strike' + this.no : 'strike', 0.09);
        this.runW = 0;
        this.idleT += dt;
        this.bank.sample(
          this.arm === 'l' && S.clip === 'Zombie_Scratch' ? 'Zombie_Scratch_L' : S.clip,
          at(S.keys, this.strike),
          false,
          this.pose,
        );
        if (S.legs) {
          this.leg ??= this.mask(b => (LEG.test(b) ? 1 : 0));
          const L = this.bank.sample(S.legs.clip, at(S.legs.keys, this.strike), false, this.tmp);
          blend(this.pose, L, 1, this.leg);
          this.pose.p.copy(L.p);
        }
      } else if (this.block >= 0) {
        this.enter('block', 0.05);
        this.runW = 0;
        this.bank.sample('Sword_Block', at(BLOCK.keys, this.block), false, this.pose);
      } else if (this.knees >= 0) {
        this.enter('knees', 0.16);
        this.runW = 0;
        this.idleT += dt;
        this.bank.sample('Fixing_Kneeling', 0.3 + 0.12 * Math.sin(this.idleT * 0.9), true, this.pose);
      } else if (this.play) this.perforce(dt);
      else {
        const S = this.kind.stances[this.stance];
        this.enter('loco' + this.stance, this.mode === 'strike' ? 0.14 : this.stance ? 0.13 : 0.1);
        this.idle = S.idle;
        if (this.kind.run) this.pace(this.fast);
        this.locomotion(dt, this.pose, this.go);
        if (S.keeps && this.runW > 0.001)
          blend(this.pose, this.bank.sample(S.idle, this.idleT, true, this.tmp), this.walks, this.one(S.keeps));
      }
      if (this.strike >= 0) this.lunge(this.claw.lunge, dt);
      if (this.pos.y > this.home.y && !(this.strike >= 0 && this.claw.leap)) this.pos.y = Math.max(this.home.y, this.pos.y - 4 * dt); // struck down in the middle of a jump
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
    // he keeps his torch away from his face, whatever the rest of him does
    if (this.held.torch && this.held.torch.at === this.hands.l)
      blend(this.pose, this.bank.sample('Idle_Torch_Loop', this.idleT, true, this.tmp), 0.85, this.one('l'));
    if (this.held.lantern) {
      const on = this.held.lantern.at === this.hands.l && !this.play && this.knees < 0 && !(this.strike >= 0 && this.no === 2);
      this.lamp.to(on ? 0.9 : 0, 16, dt);
      if (this.lamp.x > 0.002)
        blend(this.pose, this.bank.sample('Idle_Lantern_Loop', this.idleT, true, this.tmp), this.lamp.x, this.one('l'));
    }
    if (this.fist && this.fists) blend(this.pose, this.fist, 1, this.closed(this.fists));
    this.commit(dt);
    const bare = this.up,
      { posed } = this;
    if (posed) SPINE.forEach((b, i) => bare[i].copy(this.rig.map[b].quaternion));
    if (this.kind.mortal) this.ground(dt);
    if (this.kind.hunch && this.alive) {
      const [back, up] = this.kind.hunch;
      for (const b of ['spine_01', 'spine_02', 'spine_03']) this.pitch(b, back / 3);
      this.pitch('neck_01', -up * 0.4);
      this.pitch('Head', -up * 0.6);
    }
    if (this.kind.person || this.kind.hunch) this.gaze(dt);
    // how those bones were before that, as something that can be taken away again
    if (posed) SPINE.forEach((b, i) => bare[i].premultiply(swimQ.copy(this.rig.map[b].quaternion).invert()));
    if (this.knees >= 0 && this.alive) {
      // upright, his hands in his lap
      const k = ease(Math.min(1, this.knees / KNEELS), 'inOut');
      this.pitch('spine_01', -20 * k);
      this.pitch('spine_03', -14 * k);
      this.pitch('neck_01', -12 * k);
    }
    this.limp(dt);
    this.after?.(dt);
    if (this.draws >= 0 && this.strike < 0) this.reach(dt);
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
    if (this.kind.mortal) this.keep(dt);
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
