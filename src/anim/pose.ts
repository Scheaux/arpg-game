import { AnimationClip, AnimationMixer, Bone, Object3D, Quaternion, Vector3 } from 'three/webgpu';

/** A pose is one local rotation per bone plus the pelvis position. Bone lengths always come from the character's own rig. */
export class Pose {
  q: Float32Array; p = new Vector3();
  constructor(public n: number) { this.q = new Float32Array(n * 4); for (let i = 0; i < n; i++) this.q[i * 4 + 3] = 1; }
  copy(o: Pose) { this.q.set(o.q); this.p.copy(o.p); return this; }
}

export interface Clip { name: string; dur: number; frames: number; q: Float32Array; p: Float32Array }
const FPS = 60;

/** Bakes three.js clips into flat arrays so a pose can be sampled at any time, in any order (needed for scrubbing). */
export class ClipBank {
  clips = new Map<string, Clip>();
  bones: string[] = []; index = new Map<string, number>();
  /** Per bone: its parent, and how it is turned in the rest pose, against the character. */ private up: number[]; private rest: Quaternion[]; private base = new Quaternion();
  constructor(root: Object3D, clips: AnimationClip[]) {
    const bones: Bone[] = []; root.traverse(o => { if ((o as Bone).isBone) bones.push(o as Bone); });
    this.bones = bones.map(b => b.name); this.bones.forEach((b, i) => this.index.set(b, i));
    root.updateMatrixWorld(true);
    this.up = bones.map(b => bones.indexOf(b.parent as Bone)); this.rest = bones.map(b => b.getWorldQuaternion(new Quaternion())); bones[0].parent!.getWorldQuaternion(this.base);
    const pel = bones[this.index.get('pelvis')!], mixer = new AnimationMixer(root), n = bones.length;
    for (const c of clips) {
      const act = mixer.clipAction(c); act.play();
      const frames = Math.max(2, Math.round(c.duration * FPS) + 1), q = new Float32Array(frames * n * 4), p = new Float32Array(frames * 3);
      for (let f = 0; f < frames; f++) {
        act.time = Math.min(c.duration - 1e-5, f / (frames - 1) * c.duration); mixer.update(0);
        for (let b = 0; b < n; b++) {
          const o = (f * n + b) * 4; bones[b].quaternion.toArray(q, o);
          if (f) { const l = o - n * 4; if (q[o] * q[l] + q[o + 1] * q[l + 1] + q[o + 2] * q[l + 2] + q[o + 3] * q[l + 3] < 0) for (let k = 0; k < 4; k++) q[o + k] *= -1; }
        }
        pel.position.toArray(p, f * 3);
      }
      act.stop(); this.clips.set(c.name, { name: c.name, dur: c.duration, frames, q, p });
    }
  }
  /** The same clip with left and right swapped. */
  mirror(name: string, as: string) {
    if (this.clips.has(as)) return;
    const c = this.get(name), n = this.bones.length, q = new Float32Array(c.q.length), p = new Float32Array(c.p.length), G = this.rest.map(() => new Quaternion()), N = this.rest.map(() => new Quaternion()), l = new Quaternion(), hip = this.up[this.index.get('pelvis')!], v = new Vector3();
    const other = this.bones.map(b => this.index.get(b.replace(/_(l|r)$/, (_, s) => (s === 'l' ? '_r' : '_l')))!);
    for (let f = 0; f < c.frames; f++) {
      for (let b = 0; b < n; b++) G[b].copy(this.up[b] < 0 ? this.base : G[this.up[b]]).multiply(l.fromArray(c.q, (f * n + b) * 4));
      for (let b = 0; b < n; b++) { l.copy(this.rest[other[b]]).invert().premultiply(G[other[b]]); N[b].set(l.x, -l.y, -l.z, l.w).multiply(this.rest[b]); } // how far it has turned since the rest pose, seen in a mirror
      for (let b = 0; b < n; b++) {
        const o = (f * n + b) * 4; l.copy(this.up[b] < 0 ? this.base : N[this.up[b]]).invert().multiply(N[b]).toArray(q, o);
        if (f) { const k = o - n * 4; if (q[o] * q[k] + q[o + 1] * q[k + 1] + q[o + 2] * q[k + 2] + q[o + 3] * q[k + 3] < 0) for (let j = 0; j < 4; j++) q[o + j] *= -1; }
      }
      v.fromArray(c.p, f * 3).applyQuaternion(G[hip]); v.x *= -1; v.applyQuaternion(l.copy(N[hip]).invert()).toArray(p, f * 3);
    }
    this.clips.set(as, { ...c, name: as, q, p });
  }
  /** Clips one after the other as one. The last picture of one is the first of the next. */
  join(as: string, ...names: string[]) {
    if (this.clips.has(as)) return;
    const all = names.map(n => this.get(n)), n = this.bones.length, frames = all.reduce((s, c) => s + c.frames - 1, 1), q = new Float32Array(frames * n * 4), p = new Float32Array(frames * 3); let f = 0;
    for (const c of all) { q.set(c.q, f * n * 4); p.set(c.p, f * 3); f += c.frames - 1; }
    for (let o = n * 4; o < q.length; o += 4) { const l = o - n * 4; if (q[o] * q[l] + q[o + 1] * q[l + 1] + q[o + 2] * q[l + 2] + q[o + 3] * q[l + 3] < 0) for (let k = 0; k < 4; k++) q[o + k] *= -1; }
    this.clips.set(as, { name: as, dur: all.reduce((s, c) => s + c.dur, 0), frames, q, p });
  }
  get(name: string) { const c = this.clips.get(name); if (!c) throw new Error(`Unknown clip "${name}"`); return c; }
  sample(name: string, t: number, loop: boolean, out: Pose) {
    const c = this.get(name), last = c.frames - 1;
    let x = t / c.dur; x = loop ? x - Math.floor(x) : Math.min(1, Math.max(0, x));
    const f = x * last, i = Math.min(last - 1, Math.floor(f)), a = f - i, n = this.bones.length, A = i * n * 4, B = A + n * 4;
    for (let k = 0; k < n * 4; k++) out.q[k] = c.q[A + k] * (1 - a) + c.q[B + k] * a;
    normalize(out);
    out.p.set(c.p[i * 3] * (1 - a) + c.p[i * 3 + 3] * a, c.p[i * 3 + 1] * (1 - a) + c.p[i * 3 + 4] * a, c.p[i * 3 + 2] * (1 - a) + c.p[i * 3 + 5] * a);
    return out;
  }
}

export function normalize(p: Pose) {
  const q = p.q;
  for (let o = 0; o < q.length; o += 4) { const l = 1 / Math.hypot(q[o], q[o + 1], q[o + 2], q[o + 3]); q[o] *= l; q[o + 1] *= l; q[o + 2] *= l; q[o + 3] *= l; }
}

/** The pose a clip moves around. */
export function average(bank: ClipBank, name: string, out: Pose) {
  const c = bank.get(name), t = new Pose(out.n), n = c.frames - 1; bank.sample(name, 0, true, out); const first = out.q.slice();
  for (let f = 1; f < n; f++) {
    bank.sample(name, (f / n) * c.dur, true, t); out.p.add(t.p);
    for (let o = 0; o < first.length; o += 4) { const s = first[o] * t.q[o] + first[o + 1] * t.q[o + 1] + first[o + 2] * t.q[o + 2] + first[o + 3] * t.q[o + 3] < 0 ? -1 : 1; for (let j = 0; j < 4; j++) out.q[o + j] += s * t.q[o + j]; }
  }
  out.p.divideScalar(n); normalize(out);
}

/** out = mix(out, b, w), optionally weighted per bone. */
export function blend(out: Pose, b: Pose, w: number, mask?: Float32Array) {
  const x = out.q, y = b.q;
  for (let i = 0, o = 0; i < out.n; i++, o += 4) {
    const k = mask ? w * mask[i] : w; if (k <= 0) continue;
    const s = x[o] * y[o] + x[o + 1] * y[o + 1] + x[o + 2] * y[o + 2] + x[o + 3] * y[o + 3] < 0 ? -k : k;
    for (let j = 0; j < 4; j++) x[o + j] = x[o + j] * (1 - k) + y[o + j] * s;
  }
  out.p.lerp(b.p, mask ? w * mask[1] : w); normalize(out);
}

const _a = new Quaternion(), _b = new Quaternion(), _c = new Quaternion(), I = new Quaternion();
/** Adds the difference (src - ref) on top of out. w above 1 exaggerates it: how light hits play over any other motion. */
export function addDelta(out: Pose, src: Pose, ref: Pose, w: number, mask?: Float32Array) {
  for (let i = 0, o = 0; i < out.n; i++, o += 4) {
    const k = mask ? w * mask[i] : w; if (!k) continue;
    _a.fromArray(src.q, o); _b.fromArray(ref.q, o).invert(); _a.premultiply(_b); // delta in bone space
    if (_a.w < 0) _a.set(-_a.x, -_a.y, -_a.z, -_a.w);
    const ang = 2 * Math.acos(Math.min(1, _a.w)), s = Math.sin(ang / 2);
    if (s < 1e-5) continue;
    const h = ang * k / 2, m = Math.sin(h) / s; _c.set(_a.x * m, _a.y * m, _a.z * m, Math.cos(h));
    _b.fromArray(out.q, o).multiply(_c).toArray(out.q, o);
  }
}

/**
 * Inertialization: when the source motion switches, the pose offset and its velocity are kept and decayed by a
 * critically damped spring. Unlike a cross-fade, the new clip plays at full strength immediately, so hits stay sharp.
 */
export class Inertializer {
  off: Float32Array; vel: Float32Array; po = new Vector3(); pv = new Vector3();
  private last: Pose; private prev: Pose; private started = 0;
  /** What her last two poses looked like in the end, where something was moved after the step, and for how many steps in a row that was so */ private shown: Pose[]; private seen = 0; private sure = false;
  /** s that lay between its last two poses. Not always one step: the one that freezes on a hit has no length */ private took = 1;
  halflife = .05;
  constructor(private n: number) { this.off = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.last = new Pose(n); this.prev = new Pose(n); this.shown = [new Pose(n), new Pose(n)]; }
  /** What came out of the step before the last one. */
  /** What she looks like now, if something was moved after the step */ get now() { return this.seen && this.sure ? this.shown[0] : undefined; }
  get before() { return this.seen && !this.sure ? this.shown[0] : this.seen > 1 ? this.shown[1] : this.started > 1 ? this.prev : this.last; }
  reset() { this.off.fill(0); this.vel.fill(0); this.po.set(0, 0, 0); this.pv.set(0, 0, 0); this.started = this.seen = 0; }
  /** Her bones were moved after that step: this is what she really looked like in it, and what another motion starts from. */
  saw(bones: Bone[], hips: Vector3) { const t = this.shown.reverse()[0]; for (let i = 0; i < this.n; i++) bones[i].quaternion.toArray(t.q, i * 4); t.p.copy(hips); this.seen++; this.sure = true; }
  /** Call every step with the raw pose. Pass a halflife on the step where the source switches. same: whatever moves her afterwards goes on doing so. */
  update(pose: Pose, dt: number, switchHalflife = 0, same = false) {
    if (!this.sure) this.seen = 0; this.sure = false;
    if (switchHalflife && this.started > 1) {
      this.halflife = switchHalflife; const took = Math.max(this.took, 1 / 240), /* while a hit freezes everything a step takes next to no time, and how fast something moved in it says nothing */ last = this.seen && !same ? this.shown[0] : this.last, prev = this.seen > 1 && !same ? this.shown[1] : this.prev;
      for (let i = 0; i < this.n; i++) {
        const o = i * 4, v = i * 3;
        rotvec(last.q, pose.q, o, this.off, v);
        rotvec(last.q, prev.q, o, _rv, 0); // outgoing velocity; the incoming clip's own is unknown on frame one
        for (let k = 0; k < 3; k++) this.vel[v + k] = Math.max(-25, Math.min(25, _rv[k] / took));
      }
      this.po.subVectors(last.p, pose.p); this.pv.subVectors(last.p, prev.p).divideScalar(took).clampLength(0, 4);
    }
    const y = 2 * .6931 / this.halflife, e = Math.exp(-y * dt);
    for (let i = 0; i < this.n; i++) {
      const v = i * 3; let any = 0;
      for (let k = v; k < v + 3; k++) { const j = this.vel[k] + this.off[k] * y; this.off[k] = e * (this.off[k] + j * dt); this.vel[k] = e * (this.vel[k] - j * y * dt); any += Math.abs(this.off[k]); }
      if (any < 1e-5) continue;
      const a = Math.hypot(this.off[v], this.off[v + 1], this.off[v + 2]), s = a > 1e-6 ? Math.sin(a / 2) / a : .5;
      _a.set(this.off[v] * s, this.off[v + 1] * s, this.off[v + 2] * s, Math.cos(a / 2)); _b.fromArray(pose.q, i * 4).premultiply(_a).toArray(pose.q, i * 4);
    }
    for (const k of ['x', 'y', 'z'] as const) { const j = this.pv[k] + this.po[k] * y; this.po[k] = e * (this.po[k] + j * dt); this.pv[k] = e * (this.pv[k] - j * y * dt); pose.p[k] += this.po[k]; }
    const t = this.prev; this.prev = this.last; this.last = t; this.last.copy(pose); this.started++; this.took = dt;
  }
}
const _rv = new Float32Array(3);
/** Rotation vector taking b to a (parent space). */
function rotvec(a: Float32Array, b: Float32Array, o: number, out: Float32Array, v: number) {
  _a.fromArray(a, o); _b.fromArray(b, o).invert(); _a.multiply(_b); if (_a.w < 0) _a.set(-_a.x, -_a.y, -_a.z, -_a.w);
  const s = Math.hypot(_a.x, _a.y, _a.z), k = s > 1e-6 ? 2 * Math.atan2(s, _a.w) / s : 2; out[v] = _a.x * k; out[v + 1] = _a.y * k; out[v + 2] = _a.z * k;
}
export const slerpIdentity = (q: Quaternion, w: number) => q.slerp(I, 1 - w);
const _r = new Quaternion(), _p = new Quaternion(), _l = new Quaternion(), _y = new Vector3(0, 1, 0);
/** Turns part of a chain of bones about the body's own up axis. chain: from the root down; the first `from` of them stay, the others turn by ang each. */
export function twist(p: Pose, chain: number[], from: number, ang: number) {
  _r.setFromAxisAngle(_y, ang); _p.identity();
  chain.forEach((b, i) => { _l.fromArray(p.q, b * 4); if (i >= from) { _a.copy(_p).invert().multiply(_r).multiply(_p); _l.premultiply(_a).toArray(p.q, b * 4); } _p.multiply(_l); });
}
