import { Matrix4, Object3D, Vector3 } from 'three/webgpu';
import { ClipBank, Pose, blend } from '../anim/pose';
import type { Rig } from '../anim/Rig';
import type { Legs } from './stride';
import { EASE, GUARD, HIPS, NAMES, TWIRL, stances } from './stances';

const T = {
    /** m: closer than this somebody puts her on her guard, and beyond that she is at ease again */ near: 7,
    far: 8.5,
    /** s she stays on her guard after a fight */ heat: 3.5,
    /** How much longer than after a run her steps take: from one stance to another, onto the other leg, and out of a blow */ change: 1.7,
    shift: 2.3,
    blow: 1.25,
    /** s in which half of a change of stance is done */ half: 0.11,
    /** s until what she does to pass the time begins again */ round: 27,
  },
  /** What she looks at to pass the time: from, to in s, degrees to her left, degrees down */
  LOOKS = [
    [4, 6.4, -48, 0],
    [6.4, 8.2, 30, 0],
    [14.4, 16.6, -8, 13],
    [22.5, 24.8, 42, 0],
  ],
  /** When she puts her weight on the other leg, s */ SHIFTS = [10.5, 19.5],
  /** and when she spins a knife */ SPIN = 14,
  ease = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

/** Goes from 0 to 1 or back without a jerk. */
class Slide {
  x = 0;
  to = 0;
  private v = 0;
  set(x: number) {
    this.x = this.to = x;
    this.v = 0;
  }
  step(dt: number, half: number) {
    if (this.still) return;
    const y = 1.678 / half, // critically damped: half of the way after `half`
      a = this.x - this.to,
      j = this.v + a * y,
      e = Math.exp(-y * dt);
    this.x = this.to + (a + j * dt) * e;
    this.v = (this.v - j * y * dt) * e;
    if (Math.abs(this.x - this.to) < 0.002 && Math.abs(this.v) < 0.02) this.set(this.to);
  }
  get still() {
    return this.x === this.to && !this.v;
  }
}

/** How she stands: at ease or on her guard, the left foot ahead or the right. Her feet step from one to the other. */
export class Poise {
  /** Whoever is closest to her, if anybody is */ foe: Vector3 | null = null;
  wary = false;
  side: 'l' | 'r' = 'l';
  /** s she has stood at ease */ calm = 0;
  /** Something else moved her until now: nothing to slide from */ fresh = false;
  private heat = 0;
  private guard = new Slide();
  private right = new Slide();
  private other = false;
  private tmp: Pose;
  private two: Pose;
  private arm: Float32Array;
  /** Where her feet are in each stance */ private feet: Record<string, [Vector3, Vector3]> = {};
  private spun = 0;
  private held: Matrix4;
  private turn = new Matrix4();
  constructor(
    private bank: ClipBank,
    rig: Rig,
    private legs: Legs,
    private knife: Object3D,
  ) {
    stances(bank, rig);
    this.tmp = new Pose(bank.bones.length);
    this.two = new Pose(bank.bones.length);
    this.arm = new Float32Array(bank.bones.map(b => (/^(clavicle|upperarm|lowerarm|hand)_r$/.test(b) ? 1 : 0)));
    const inv = rig.root.matrixWorld.clone().invert();
    for (const n of [...Object.values(NAMES.ease), ...Object.values(NAMES.guard)]) {
      rig.apply(bank.sample(n, 0, true, this.tmp));
      this.feet[n] = ['ball_l', 'ball_r'].map(b => rig.pos(b, new Vector3()).applyMatrix4(inv).setY(0)) as [Vector3, Vector3];
    }
    this.held = knife.matrix.clone();
    legs.ask = (way, lead) => this.pick(way, lead);
  }
  /** Somebody hurt her, or she threw something. */
  fight() {
    this.heat = T.heat;
  }
  private clip(side = this.side) {
    return NAMES[this.wary ? 'guard' : 'ease'][side];
  }
  reset(at: Vector3) {
    this.wary = !!this.foe && this.foe.distanceTo(at) < T.near;
    this.side = 'l';
    this.heat = this.calm = this.spun = 0;
    this.other = this.fresh = false;
    this.guard.set(+this.wary);
    this.right.set(0);
    this.knife.matrix.copy(this.held);
    this.legs.stand(this.feet[this.clip()]);
  }
  /**
   * She is about to come to rest. The foot that catches her is the one ahead, unless the other one would have to go back for that.
   * If both stand it is the one that has the shorter way.
   */
  private pick(way: (i: number, rest: Vector3) => Vector3, lead: number) {
    const o = this.side === 'l' ? 'r' : 'l',
      at = (s: 'l' | 'r') => this.feet[this.clip(s)],
      far = (s: 'l' | 'r') => way(0, at(s)[0]).length() + way(1, at(s)[1]).length();
    if (lead >= 0) {
      const s = lead ? 'r' : 'l',
        back = way(1 - lead, at(s)[1 - lead]).dot(this.legs.front) < -0.02;
      this.side = back ? (lead ? 'l' : 'r') : s;
    } else if (this.other || far(o) < far(this.side) - 0.03) this.side = o;
    this.other = false;
    this.legs.stand(this.feet[this.clip()]);
    this.right.to = this.side === 'r' ? 1 : 0;
  }
  /** Before her legs know where to go. going: she wants to run; walks: 0..1, how much of her is running */
  step(dt: number, at: Vector3, going: boolean, walks: number) {
    this.heat = Math.max(0, this.heat - dt);
    const { legs } = this,
      busy = this.fresh;
    if (busy) this.fight();
    if (legs.mode !== 'halt') {
      const wary = this.heat > 0 || (!!this.foe && this.foe.distanceTo(at) < (this.wary ? T.far : T.near)),
        change = wary !== this.wary;
      this.wary = wary;
      this.guard.to = +wary;
      const n = Math.floor(this.calm / T.round) * T.round,
        due = SHIFTS.some(s => this.calm < n + s && this.calm + dt >= n + s);
      if (!going && legs.mode === 'off' && !busy && (change || due)) {
        this.other = !change;
        legs.halt(change ? T.change : T.shift);
      }
    }
    if (busy || walks > 0.9) {
      // nobody sees it now
      this.guard.set(this.guard.to);
      if (busy && legs.away && !going) legs.halt(T.blow);
      this.right.set(this.right.to);
    }
    this.fresh = false;
    this.guard.step(dt, T.half);
    this.right.step(dt, T.half * 1.3);
    this.calm = this.wary || going || walks > 0.01 ? 0 : this.calm + dt;
  }
  /** rad her hips are turned to her left */
  get hips() {
    const { guard, right } = this;
    return (((HIPS.ease + (HIPS.guard - HIPS.ease) * guard.x) * Math.PI) / 180) * (1 - 2 * right.x);
  }
  /** Her body has arrived in the stance. */
  get still() {
    return this.guard.still && this.right.still;
  }
  sample(t: number, out: Pose) {
    const { guard, right, bank } = this,
      pair = (n: { l: string; r: string }, dur: number, to: Pose, tmp: Pose) => {
        bank.sample(right.x < 1 ? n.l : n.r, t % dur, true, to);
        if (right.x > 0 && right.x < 1) blend(to, bank.sample(n.r, t % dur, true, tmp), right.x);
        return to;
      };
    if (guard.x < 1) pair(NAMES.ease, EASE, out, this.tmp);
    if (guard.x >= 1) pair(NAMES.guard, GUARD, out, this.tmp);
    else if (guard.x > 0) blend(out, pair(NAMES.guard, GUARD, this.two, this.tmp), guard.x);
    const s = (this.calm % T.round) - SPIN;
    if (s > 0 && s < TWIRL)
      blend(out, bank.sample('Twirl', s, false, this.tmp), ease(0, 0.45, s) * (1 - ease(TWIRL - 0.55, TWIRL, s)), this.arm);
  }
  /** Spins the knife in her hand. Whatever stops it, it first comes round. */
  spin(dt: number) {
    const s = (this.calm % T.round) - SPIN,
      on = !this.fresh && s > 0 && s < TWIRL,
      full = Math.PI * 2;
    if (!on && !this.spun) return;
    if (on) this.spun = full * 3 * ease(0.62, 1.75, s);
    else {
      const end = Math.ceil(this.spun / full - 1e-6) * full;
      this.spun = this.spun + 45 * dt >= end ? 0 : this.spun + 45 * dt;
    }
    this.knife.matrix.copy(this.held).multiply(this.turn.makeRotationX(-this.spun));
  }
  /** Which way she looks while she stands: rad to her left, degrees down. */
  gaze(at: Vector3, yaw: number): [number, number] {
    if (this.wary) {
      if (!this.foe) return [0, 0];
      const a = Math.atan2(this.foe.x - at.x, this.foe.z - at.z) - yaw,
        by = Math.atan2(Math.sin(a), Math.cos(a));
      return [Math.abs(by) > 2.3 ? 0 : Math.max(-1.15, Math.min(1.15, by)), 0];
    }
    const c = this.calm % T.round,
      l = LOOKS.find(([a, b]) => c >= a && c < b);
    return l ? [(l[2] * Math.PI) / 180, l[3]] : [0, 0];
  }
}
