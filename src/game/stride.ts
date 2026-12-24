import { Quaternion, Vector3 } from 'three/webgpu';
import { ClipBank, Pose } from '../anim/pose';
import type { Rig } from '../anim/Rig';
import type { Actor } from './Actor';

/** How somebody gets about. The clip gives the style; this fits it to the ground. Metres, seconds. */
export interface Style {
  /** Steps a second at full speed `at`. 0: as many as the clip has at that speed */ steps: number;
  at: number;
  /** 0..1: how much longer than in the clip a foot stands, and how much shorter she flies */ stand: number;
  /** and by how much of the clip it comes down earlier and leaves later */ hold: number;
  /** How much of the clip's up and down is left, and of how high it lifts the feet */ bounce: number;
  lift: number;
  /** How far the feet are moved back under her */ back: number;
  /** How fast speed dies away once there is nowhere to go, 1/s */ brake: number;
  /** Coming to rest: how long the first foot takes to its place, then the other, and how high they are lifted */ halt: [
    number,
    number,
    number,
  ];
  /** and how far she sinks into it */ dip: number;
  /** The floor is where the soles are. Otherwise the feet stay as deep as the clip has them */ floor: boolean;
}
export const HERS: Style = {
    steps: 2.9,
    at: 5.4,
    stand: 0.66,
    hold: 0.008,
    bounce: 0.4,
    lift: 0.8,
    back: 0.05,
    brake: 17,
    halt: [0.17, 0.2, 0.07],
    dip: 0.05,
    floor: true,
  },
  /** What gives her weight while she runs, in degrees */ WEIGHT = {
    curve: 0.8, // for each m/s²: she leans into a curve
    over: 14, // but never more than this
    start: 0.28, // the same forwards and back
    look: 45, // her head is ahead of her body by at most so much
    twist: 5, // her hips turn with each step
    against: 8, // and her shoulders against them
    hand: 0.45, // 0..1: how much less the empty hand swings
  },
  /** How much each of them differs from the others, at most, to either side */ OWN = {
    long: 0.1, // length of step
    bent: 8, // degrees: forwards or upright
    askew: 5, // to one side
    head: 12,
  },
  THEIRS: Style = {
    steps: 0,
    at: 1,
    stand: 0,
    hold: 0,
    bounce: 1,
    lift: 1,
    back: 0,
    brake: 7,
    halt: [0.34, 0.42, 0.05],
    dip: 0,
    floor: false,
  };

/** s in which half of what is left over from before a change dies away */
const SETTLE = 0.045,
  /** A leg is never longer than this part of itself, and its hips give way by at most so much */ REACH = 0.985,
  GIVE = 0.09,
  /** and from here on it is slowed down */ SOFT = 0.9,
  /** Lower than this it is as good as down when she stops */ CATCH = 0.05,
  /** s in which a foot lands that was about to */ LAND = 0.07,
  /** rad/s. If she turns faster than this, a foot in the air follows by itself instead of being swung around */ SPIN = 5,
  /** How far a foot that stands may be turned against the body, rad */ TWIST = 0.6,
  SIDES = ['l', 'r'] as const,
  UP = new Vector3(0, 1, 0),
  N = 80;

/** What a walking clip does by itself. */
export interface Gait {
  /** From when to when each foot stands, 0..1 of the clip. The second may be above 1 */ down: [number, number][];
  /** m/s at which the standing foot does not slide, and how far it goes in that time */ speed: number;
  travel: number;
  /** Height of the hips on average, and how far they are in front of where he is */ hips: number;
  ahead: number;
  /** Where the feet are in front of the hips, N of them for each */ x: Float32Array[];
}
const known = new WeakMap<ClipBank, Map<string, Gait>>(),
  p = new Vector3(),
  q = new Vector3();
/** Finds out by looking: a foot stands while it is low and goes back as fast as it ever steadily does. */
export function measure(bank: ClipBank, rig: Rig, clip: string, tmp: Pose): Gait {
  const all = known.get(bank) ?? known.set(bank, new Map()).get(bank)!,
    old = all.get(clip);
  if (old) return old;
  const dur = bank.get(clip).dur,
    x = [new Float32Array(N), new Float32Array(N)],
    y = [new Float32Array(N), new Float32Array(N)],
    root = rig.root.matrixWorld.clone().invert();
  let hips = 0,
    ahead = 0;
  for (let i = 0; i < N; i++) {
    rig.apply(bank.sample(clip, (dur * i) / N, true, tmp));
    const h = rig.pos('pelvis', p).applyMatrix4(root).clone();
    hips += h.y / N;
    ahead += h.z / N;
    SIDES.forEach((s, k) => {
      rig.pos('ball_' + s, q).applyMatrix4(root);
      x[k][i] = q.z;
      y[k][i] = q.y;
    });
  }
  for (const l of x) for (let i = 0; i < N; i++) l[i] -= ahead;
  const at = (a: Float32Array, i: number) => a[((i % N) + N) % N],
    back = x.map(a => a.map((_, i) => ((at(a, i - 1) - at(a, i + 1)) * N) / 2 / dur)),
    low = y.map(a => Math.min(...a));
  // the speed most of the low, backward moments of the better foot agree on
  const fast = back.map((b, k) => {
      const l = [...b].filter((v, i) => v > 0.3 && y[k][i] < low[k] + 0.045).sort((a, c) => a - c);
      return l[Math.floor(l.length * 0.6)] ?? 0;
    }),
    speed = Math.max(...fast);
  const down = SIDES.map((_, k): [number, number] => {
    const ok = Array.from({ length: N }, (_, i) => y[k][i] < low[k] + 0.045 && back[k][i] > speed * 0.6 && back[k][i] < speed * 1.5);
    let best = [0, 0];
    for (let i = 0; i < N; i++) {
      if (ok[(i + N - 1) % N] || !ok[i]) continue;
      let n = 1;
      while (n < N && ok[(i + n) % N]) n++;
      if (n > best[1]) best = [i, n];
    }
    return [best[0] / N, (best[0] + best[1] - 1) / N];
  });
  const g = { down, speed, travel: 0, hips, ahead, x };
  g.travel = Math.max(...down.map(([a, b], k) => at(x[k], Math.round(a * N)) - at(x[k], Math.round(b * N))));
  all.set(clip, g);
  return g;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)),
  clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)),
  f = new Vector3(),
  side = new Vector3(),
  hip = new Vector3(),
  ball = new Vector3(),
  ankle = new Vector3(),
  to = new Vector3(),
  turn = new Quaternion();

/** In all places here y is not the height of the ball but how far the lowest point of the foot is above the ground. */
class Foot {
  down = false;
  /** Where it was in the last step, and how fast */ at = new Vector3();
  v = new Vector3();
  /** Where the clip has it, now and one step ago */ base = new Vector3();
  was = new Vector3();
  /** What is left of the difference between the two, and how fast that changes */ off = new Vector3();
  dv = new Vector3();
  /** The way it looks while it stands, and how far it is turned against the clip */ yaw = 0;
  turned = 0;
  /** On its way to where she will stand: s since it began, or less than 0 until then */ t = 0;
  from = new Vector3();
  v0 = new Vector3();
  /** How high it is held at least, because it is fast */ clear = 0;
  /** 0..1: in the air its leg gets slower and slower the longer it is, or the knee would snap */ soft = 0;
  /** s it has been in the air */ air = 0;
  /** It comes down here first */ spot?: Vector3;
  /** Its place at rest, seen from her */ readonly rest = new Vector3();
  ankle = new Vector3();
  constructor(readonly side: 'l' | 'r') {}
}

/**
 * The legs of somebody who runs or walks. A foot either stands, and then it does not move at all, or it is on its way to where it will
 * stand next, along the path the clip has for it. The way she goes is never touched: legs follow her, never the other way round.
 */
export class Legs {
  /** off: they are left to the clips. go: she wants to get on. halt: her feet find the place where she will stand */
  mode: 'off' | 'go' | 'halt' = 'off';
  /** 0..1 of the clip */ phase = 0;
  /** Steps a second right now */ rate = 0;
  readonly feet = [new Foot('l'), new Foot('r')];
  /** How far her hips are lowered so that her legs reach */ private give = 0;
  private dip = 0;
  /** s since she wants to stop */ private since = 0;
  private lowered = 0;
  /** What is left after coming to rest dies away */ private left = 0;
  private fresh = 0;
  /** Something else moved her until now */ away = false;
  /** How much longer her steps take while she comes to rest */ private pace = 1;
  /**
   * Asked when she is about to come to rest, before it is clear where. way: how foot i gets to a place, seen from her, in her stance.
   * lead: the foot that is on its way forward and catches her, or -1
   */
  ask?: (way: (i: number, rest: Vector3) => Vector3, lead: number) => void;
  private turning = false;
  private goal = 0;
  /**
   * Setting off and turning round: the clip goes on by how far she has got from the foot that pushes, not by the clock.
   * From place `from` in front of her to `till` it goes from phase p by dp.
   */
  private push?: { F: Foot; from: number; till: number; p: number; dp: number; yaw: number };
  private T = [0, 0];
  /** Which way she looked in the last step */ private yaw = 0;
  gait: Gait;
  private legs = 0.95;
  /** Longer or shorter steps than others take */ long = 1;
  constructor(
    private a: Actor,
    readonly style: Style,
    idle: string,
    public clip: string,
  ) {
    const { rig, bank, tmp } = a;
    this.gait = measure(bank, rig, clip, tmp);
    rig.apply(bank.sample(idle, 0, true, tmp));
    const inv = rig.root.matrixWorld.clone().invert();
    for (const F of this.feet)
      F.rest
        .copy(rig.pos('ball_' + F.side, p))
        .applyMatrix4(inv)
        .setY(0);
    this.legs = rig.pos('thigh_l', p).distanceTo(rig.pos('calf_l', q)) + q.distanceTo(rig.pos('foot_l', p));
  }
  reset() {
    this.mode = 'off';
    this.phase = this.rate = this.dip = this.since = this.give = this.lowered = this.left = this.fresh = this.goal = 0;
    this.turning = this.away = false;
    this.push = undefined;
    for (const F of this.feet) {
      F.clear = F.soft = F.air = 0;
      F.down = false;
      F.turned = F.t = 0;
      F.spot = undefined;
      for (const x of [F.at, F.v, F.base, F.was, F.off, F.dv]) x.set(0, 0, 0);
    }
  }
  /** Another way of getting on, a run instead of a walk: at the same moment of a step, and no foot jumps. */
  use(clip: string) {
    if (clip === this.clip) return;
    const { rig, bank, tmp } = this.a,
      was = [this.middle(0), this.middle(1)],
      one = (x: number) => x - Math.floor(x);
    this.clip = clip;
    this.gait = measure(bank, rig, clip, tmp);
    const now = [this.middle(0), this.middle(1)],
      half = one(was[1] - was[0]) || 0.5,
      x = one(this.phase - was[0]);
    this.phase = one(
      now[0] +
        (x < half ? (x / half) * one(now[1] - now[0]) : one(now[1] - now[0]) + ((x - half) / (1 - half)) * (1 - one(now[1] - now[0]))),
    );
    this.push = undefined;
    if (this.mode === 'go') this.fresh = 2;
  }
  /** Something else moves her now. */
  leave() {
    this.mode = 'off';
    this.left = this.give = this.dip = this.lowered = this.rate = 0;
    this.away = true;
  }
  /** Where her feet are when she stands, seen from her. */
  stand(rest: [Vector3, Vector3]) {
    this.feet.forEach((F, i) => F.rest.copy(rest[i]));
  }
  private middle(i: number) {
    const [a, b] = this.gait.down[i];
    return (a + b) / 2;
  }
  private stands(i: number) {
    const [a, b] = this.gait.down[i],
      hold = this.style.hold,
      x = this.phase - a + hold;
    return x - Math.floor(x) < b - a + 2 * hold;
  }
  /** s for the whole clip, both steps, at speed v. */
  private round(v: number) {
    const S = this.style;
    if (S.steps) return 2 / (S.steps * (0.62 + 0.38 * Math.min(1.1, v / S.at)));
    return (this.a.bank.get(this.clip).dur * this.gait.speed * this.long) / Math.max(v, 0.35 * this.gait.speed);
  }
  /** Which part of the clip's length of step fits this speed. */
  private length(v: number) {
    const [a, b] = this.gait.down[0],
      s = b - a;
    return clamp((v * this.round(v) * (s + (this.style.stand / (2 * Math.PI)) * Math.sin(2 * Math.PI * s))) / this.gait.travel, 0, 1.15);
  }
  /** Before her pose is made: which moment of the clip it is. goal: which way she wants to go, m/s */
  advance(dt: number, goal: Vector3) {
    const a = this.a,
      sp = Math.hypot(a.vel.x, a.vel.z),
      g = Math.hypot(goal.x, goal.z);
    if (g > 0.05) {
      if (this.mode !== 'go') this.begin(goal);
      const off = Math.abs(wrap(Math.atan2(goal.x, goal.z) - a.yaw));
      if (!this.turning && off > 1.75) this.pivot(goal);
      else if (off < 0.8) this.turning = false;
    } else if (this.mode === 'go' || (this.mode === 'off' && sp > 1 && this.style.floor)) this.halt();
    this.goal = g;
    if (this.mode === 'off') return;
    const T = this.round(sp),
      slow = 1 + this.style.stand * Math.cos(4 * Math.PI * (this.phase - this.middle(0)));
    this.rate = this.mode === 'go' ? 1 / T : this.rate * Math.exp(-this.style.brake * dt);
    const by = (dt * this.rate) / slow,
      P =
        this.mode === 'go' && this.push?.F.down && Math.abs(wrap(Math.atan2(goal.x, goal.z) - this.push.yaw)) < 0.3 ? this.push : undefined;
    if (P) {
      const s = clamp((P.from - this.ahead(P.F, goal)) / (P.from - P.till), 0, 1);
      this.phase = Math.max(this.phase + by * 0.15, P.p + P.dp * s); // a little by itself, in case she runs against a wall
      if (s >= 1 || this.phase > P.p + P.dp) this.push = undefined;
    } else {
      this.push = undefined;
      this.phase += by;
    }
    this.phase -= Math.floor(this.phase);
  }
  /** How far a foot is in front of her on her way there. */
  private ahead(F: Foot, goal: Vector3) {
    return ((F.at.x - this.a.pos.x) * goal.x + (F.at.z - this.a.pos.z) * goal.z) / Math.hypot(goal.x, goal.z);
  }
  /** Where she has a foot at a moment of the clip while she runs at speed v. */
  private reach(i: number, n: number, v: number) {
    return this.gait.x[i][n % N] * this.length(v) - this.style.back + this.gait.ahead;
  }
  private shove(i: number, p: number, from: number, goal: Vector3) {
    const till = this.gait.down[i][1];
    this.phase = p;
    this.push = {
      F: this.feet[i],
      from,
      till: Math.min(from - 0.1, this.reach(i, Math.round(till * N), Math.hypot(goal.x, goal.z))),
      p,
      dp: till - p,
      yaw: Math.atan2(goal.x, goal.z),
    };
  }
  /** Takes the feet over from wherever they are now. */
  private take() {
    if (this.mode !== 'off') return;
    const by = f.subVectors(this.a.pos, this.a.group.position); // somebody may have put her somewhere else since the last step
    if (by.length() < 0.3) by.set(0, 0, 0);
    for (const F of this.feet) {
      this.look(F);
      F.at.copy(ball).add(by);
      F.v.set(0, 0, 0);
      F.turned = 0;
      F.down = F.at.y < 0.03;
      F.yaw = this.a.yaw;
    }
    this.give = this.dip = this.lowered = this.left = 0;
    this.yaw = this.a.yaw;
  }
  /** ball: where a foot is. ankle: that joint, as seen from there */
  private look(F: Foot) {
    const r = this.a.rig;
    r.pos('ball_' + F.side, ball);
    r.pos('foot_' + F.side, ankle);
    const low = this.style.floor ? Math.min(ball.y - 0.012, r.pos('ball_leaf_' + F.side, p).y + 0.02, ankle.y - 0.06) : ball.y;
    F.ankle.copy(ankle).sub(ball);
    F.ankle.y += ball.y - low; // from where it touches the ground
    ball.y = low;
  }
  /** She sets off: the foot in front pushes, the other one swings through. */
  private begin(goal: Vector3) {
    this.take();
    const [l, r] = this.feet,
      push = l.down === r.down ? (l.down ? (this.ahead(l, goal) > this.ahead(r, goal) ? 0 : 1) : l.at.y < r.at.y ? 0 : 1) : l.down ? 0 : 1;
    this.away = false;
    this.push = undefined;
    if (this.feet[push].down) this.shove(push, this.middle(push), this.ahead(this.feet[push], goal), goal);
    else this.phase = this.gait.down[push][0] - 0.03;
    this.feet[1 - push].down = false;
    this.fresh = 2;
    this.mode = 'go';
    this.turning = Math.abs(wrap(Math.atan2(goal.x, goal.z) - this.a.yaw)) > 0.8; // she turns on the foot that pushes
  }
  /** About-turn: the foot that stands stays, and it is now early in a step the other way. */
  private pivot(goal: Vector3) {
    const i = this.feet.findIndex(F => F.down);
    if (i < 0) return;
    this.turning = true;
    const a = this.a,
      F = this.feet[i],
      g = Math.hypot(goal.x, goal.z),
      x = this.ahead(F, goal) + Math.max(0, (-a.vel.x * goal.x - a.vel.z * goal.z) / g) * 0.025, // where it is once she has stopped
      [from, till] = this.gait.down[i];
    let best = 9,
      p = from;
    for (let n = Math.ceil(from * N); n <= till * N - 2; n++) {
      const d = Math.abs(this.reach(i, n, g) - x);
      if (d < best) [best, p] = [d, n / N];
    }
    this.shove(i, p, x, goal);
    this.feet[1 - i].down = false;
    this.fresh = 2;
    a.settle(0.05);
  }
  /** Nowhere to go any more: her feet go to where she will come to rest, one after the other. pace: how much longer that takes than after a run */
  halt(pace = 1) {
    this.take();
    this.away = false;
    this.pace = pace;
    const { front } = this;
    this.feet.forEach((F, i) => {
      F.spot = undefined;
      F.clear = 0;
      if (F.down) return;
      if (F.at.y < CATCH) {
        F.down = true; // as good as landed
        F.yaw = this.a.yaw + F.turned;
      } else if (!this.ask && F.at.y < 0.2 && p.subVectors(F.at, this.feet[1 - i].at).dot(front) > 0.3)
        F.spot = F.at
          .clone()
          .addScaledVector(F.v, LAND * 0.3)
          .setY(0); // about to land: then it lands
    });
    const on = this.feet.map(F => (F.down ? -9 : p.subVectors(F.at, this.a.pos).addScaledVector(F.v, 0.1).dot(front))),
      lead = on[0] === on[1] ? -1 : on[0] > on[1] ? 0 : 1;
    this.ask?.((i, rest) => this.place(this.feet[i], rest).sub(this.feet[i].at), lead);
    const [first, second] = this.style.halt.map(t => t * pace),
      far = this.feet.map(F => this.place(F).distanceTo(F.at)),
      air = this.feet.map(F => !F.down && !F.spot),
      one =
        air[0] === air[1]
          ? air[0]
            ? this.ask
              ? lead
              : this.feet[0].at.y < this.feet[1].at.y
                ? 0
                : 1
            : far[0] > far[1]
              ? 0
              : 1
          : air[0]
            ? 0
            : 1;
    this.T[one] = first;
    this.T[1 - one] = air[1 - one] ? first + second * 0.6 : second;
    this.feet[one].t = 0;
    this.feet[1 - one].t = air[1 - one] ? 0 : -first;
    for (const F of this.feet)
      if (F.t === 0 || F.spot) {
        if (F.spot) F.t = 0;
        F.from.copy(F.at);
        F.v0.copy(F.v);
        if (this.style.floor) F.v0.y = Math.max(F.v0.y, -F.from.y / this.T[this.feet.indexOf(F)]); // it comes down once it is above its place, not before
        F.down = false;
      }
    this.mode = 'halt';
    this.since = 0;
    this.turning = false;
  }
  /** Straight ahead of her. */
  get front() {
    return this.a.forward(f);
  }
  /** Where a foot will stand once she has come to rest. */
  private place(F: Foot, rest = F.rest) {
    const a = this.a,
      s = Math.sin(a.yaw),
      c = Math.cos(a.yaw),
      k = 1 / this.style.brake;
    return to.set(a.pos.x + a.vel.x * k + rest.x * c + rest.z * s, 0, a.pos.z + a.vel.z * k - rest.x * s + rest.z * c);
  }
  /** After her pose is on the bones. w: how much of it is the walking clip. False if there was nothing to do */
  step(dt: number, w: number) {
    if (this.mode === 'off' && !this.left) return false;
    const a = this.a,
      r = a.rig,
      S = this.style,
      sp = Math.hypot(a.vel.x, a.vel.z);
    a.forward(f);
    side.set(f.z, 0, -f.x);
    r.pos('pelvis', hip);
    const k = this.length(sp + Math.max(0, this.goal - sp) * 0.6);
    const spun = wrap(a.yaw - this.yaw),
      share = dt > 0 ? Math.max(0, 1 - (SPIN * dt) / Math.max(1e-6, Math.abs(spun))) : 0;
    this.yaw = a.yaw;
    let give = 0;
    this.feet.forEach((F, i) => {
      this.look(F);
      F.was.copy(F.base);
      const x = (ball.x - a.pos.x) * f.x + (ball.z - a.pos.z) * f.z - this.gait.ahead,
        go = this.mode === 'off' ? 0 : w;
      F.base.copy(ball).addScaledVector(f, (x * (k - 1) - S.back) * go);
      if (S.floor) F.base.y = Math.max(0, ball.y) * (1 + (S.lift - 1) * go);
      if (share && !F.down) {
        p.subVectors(F.base, a.pos);
        p.sub(q.copy(p).applyQuaternion(turn.setFromAxisAngle(UP, -spun))).multiplyScalar(share);
        F.off.sub(p);
        F.was.add(p);
      }
      if (this.mode === 'halt') this.settle(F, i, dt);
      else this.follow(F, i, dt, sp);
      // the way it looks
      if (F.down) {
        F.turned = clamp(wrap(F.yaw - a.yaw), -TWIST, TWIST);
        F.yaw = a.yaw + F.turned;
      } else F.turned *= Math.exp(-14 * dt);
      F.ankle.applyQuaternion(turn.setFromAxisAngle(UP, F.turned)).add(to);
      if (dt > 0) F.v.subVectors(to, F.at).divideScalar(dt).clampLength(0, 14);
      F.at.copy(to);
      // how far her hips have to come down for that leg
      r.pos('thigh_' + F.side, p);
      const flat = Math.hypot(F.ankle.x - p.x, F.ankle.z - p.z),
        L = this.legs * REACH;
      if (F.down) give = Math.max(give, flat < L ? p.y + this.hips(w) - F.ankle.y - Math.sqrt(L * L - flat * flat) : GIVE);
    });
    give = clamp(give, 0, GIVE);
    this.give += (give - this.give) * (1 - Math.exp(-(S.floor && this.mode !== 'go' && give < this.give ? 12 : 40) * dt)); // she rises slower than she sinks
    this.since += dt;
    const sink =
      this.mode === 'halt' ? (S.dip * Math.sin(Math.PI * Math.min(1, this.since / (S.halt[0] + S.halt[1]) / this.pace))) / this.pace : 0;
    this.dip += (sink - this.dip) * (1 - Math.exp(-25 * dt));
    this.lowered = this.hips(w) - this.give - this.dip;
    r.map.pelvis.position.z += this.lowered; // the bones of this skeleton lie on their backs: z is up
    r.map.pelvis.updateMatrixWorld(true);
    this.feet.forEach((F, i) => {
      const s = F.side;
      r.pos('thigh_' + s, p);
      const d = q.subVectors(F.ankle, p).length(),
        L = this.legs * REACH,
        near = this.legs * SOFT;
      F.air = F.down || this.mode === 'off' ? 0 : F.air + dt;
      const slow = F.down || !S.floor || this.mode === 'off' ? 0 : this.mode === 'halt' ? Math.min(1, F.air / 0.1) : 1; // she stood on it: then not all at once
      F.soft += (slow - F.soft) * (1 - Math.exp(-30 * dt));
      let to = Math.min(d, L);
      if (d > near && F.soft > 0.001) to += (near + (L - near) * (1 - Math.exp((near - d) / (L - near))) - to) * F.soft;
      if (to < d) F.ankle.copy(p).addScaledVector(q, to / d);
      if (F.down && d > L + 0.01) {
        // too far behind her: it lets go
        if (this.mode === 'go') this.free(F);
        else if (S.floor && F.t < 0) {
          this.T[i] -= F.t; // it sets off now, and lands when it would have
          this.lift(F);
        }
      }
      r.ik('thigh_' + s, 'calf_' + s, 'foot_' + s, F.ankle, 1, true, side);
      if (Math.abs(F.turned) > 1e-3) r.rotateWorld('foot_' + s, turn.setFromAxisAngle(UP, F.turned));
    });
    if (this.fresh && dt > 0) this.fresh--;
    if (this.mode === 'off') this.left = Math.max(0, this.left - dt);
    return true;
  }
  /** How much higher or lower than in the clip her hips are. */
  private hips(w: number) {
    return this.mode === 'off' ? 0 : (hip.y - this.gait.hips) * (this.style.bounce - 1) * w;
  }
  /** It leaves the ground with whatever lies between it and the clip, and loses that on the way. */
  private free(F: Foot) {
    F.down = false;
    F.off.subVectors(F.at, F.base);
    F.dv.set(0, 0, 0);
  }
  /** to: where a foot is while she runs, or stands */
  private follow(F: Foot, i: number, dt: number, sp: number) {
    const still = this.mode === 'off',
      stand = !still && this.stands(i) && !(this.fresh && !F.down);
    if (this.fresh) {
      // the first step lets it fly on as it was, the second one knows how fast the clip moves
      if (!F.down) {
        F.off.subVectors(F.at, F.base).addScaledVector(F.v, dt);
        if (this.fresh === 1 && dt > 0)
          F.dv
            .copy(F.v)
            .addScaledVector(p.subVectors(F.base, F.was), -1 / dt)
            .clampLength(0, 20);
        else F.dv.set(0, 0, 0);
      }
    } else if (F.down && !stand) this.free(F);
    else if (!F.down) {
      const y = (2 * Math.LN2) / SETTLE,
        e = Math.exp(-y * dt);
      p.copy(F.dv).addScaledVector(F.off, y);
      F.off.addScaledVector(p, dt).multiplyScalar(e);
      F.off.y *= Math.exp(-20 * dt); // up first, then forward
      F.dv.addScaledVector(p, -y * dt).multiplyScalar(e);
    }
    if (stand && !F.down && sp > 0.2) {
      F.down = true;
      F.yaw = this.a.yaw + F.turned;
      F.off.set(0, F.off.y, 0);
      if (this.turning) this.turning = false; // it can turn on this one
    }
    if (F.down) {
      F.off.y *= Math.exp(-30 * dt);
      to.copy(F.at).setY(this.style.floor ? 0 : F.base.y);
      if (F.at.y > to.y) to.y += (F.at.y - to.y) * Math.exp(-60 * dt);
      F.clear = 0;
    } else {
      to.addVectors(F.base, F.off);
      if (this.style.floor) {
        const fast = still ? 0 : clamp(Math.hypot(F.v.x, F.v.z) * 0.04, 0, 0.06);
        F.clear += (fast - F.clear) * (1 - Math.exp(-60 * dt));
        to.y = Math.max(to.y, F.clear);
      }
    }
    if (this.style.floor && to.y < 0) to.y = 0;
  }
  /** It begins its step to where it will stand. */
  private lift(F: Foot, t = 0) {
    F.t = t;
    F.from.copy(F.at);
    F.v0.set(0, 0, 0);
    F.down = false;
  }
  /** to: where a foot is while she comes to rest */
  private settle(F: Foot, i: number, dt: number) {
    const T = F.spot ? LAND : this.T[i],
      before = F.t;
    F.t += dt;
    if (before < 0 && F.t >= 0) this.lift(F, F.t);
    if (F.t < 0 || F.down) {
      to.copy(F.at);
      if (this.style.floor) to.y *= Math.exp(-60 * dt);
      if (
        F.t >= T &&
        this.feet.every((o, j) => o.t >= this.T[j]) &&
        Math.hypot(this.a.vel.x, this.a.vel.z) < 0.05 &&
        this.a.runW < 0.02 &&
        this.a.poised
      )
        this.rest();
      return;
    }
    const u = Math.min(1, F.t / T),
      ground = this.style.floor ? 0 : F.base.y,
      up =
        this.style.halt[2] * Math.min(1, F.from.distanceTo(F.spot ?? this.place(F)) / 0.25) * Math.max(0, 1 - Math.max(0, F.from.y) / 0.15);
    // it is above its place a little before it comes down on it
    const n = Math.min(1, u / 0.88),
      over = F.from.distanceTo(F.spot ?? this.place(F));
    if (F.spot) to.copy(F.spot);
    to.multiplyScalar(n * n * (3 - 2 * n))
      .addScaledVector(F.from, (1 + 2 * n) * (1 - n) ** 2)
      .addScaledVector(F.v0, n * (1 - n) ** 2 * T * 0.88);
    to.y = ground * u * u * (3 - 2 * u) + F.from.y * (1 + 2 * u) * (1 - u) ** 2 + F.v0.y * u * (1 - u) ** 2 * T;
    to.y += up * Math.sin(Math.PI * u) ** 2 + (this.style.floor ? 0.25 * Math.min(0.12, over * 0.4) * 9.5 * u ** 3 * (1 - u) : 0);
    if (this.style.floor) to.y = Math.max(0, to.y);
    if (u >= 1) {
      F.down = true;
      F.yaw = this.a.yaw + F.turned;
      if (F.spot) F.t = LAND - this.T[1 - i]; // the other one first
      F.spot = undefined;
    }
  }
  /** Both feet are where they belong: the clip has them again. */
  private rest() {
    this.mode = 'off';
    this.left = 0.4;
    for (const F of this.feet) {
      F.down = false;
      F.off.subVectors(F.at, F.base);
      F.dv.set(0, 0, 0);
    }
  }
}
