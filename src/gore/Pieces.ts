import {
  BufferAttribute,
  BufferGeometry,
  DetachedBindMode,
  Group,
  type Material,
  Matrix4,
  Object3D,
  Quaternion,
  Scene,
  Skeleton,
  SkinnedMesh,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { Enemy, Hit } from '../game/Enemy';
import { BodyU, bodyUniforms } from '../fx/materials';
import { Q } from '../quality';
import { painter, sendWounds } from './flesh';
import type { Bleed } from './Bleed';
import { CHEST, HEAD, PELVIS, RAD, SEGMENTS, angles, axes, bend, ease, frame, limits } from './joints';
import { Joint, Physics, RigidBody, shapeOf } from './physics';
import { FLESH as MEAT, Carcass, Cut, Part, Piece, SEAL, Wound, prepare, slice } from './slice';

/** One stiff stretch of something loose: a segment, with the slivers of its neighbours that are too small to bend. */
interface Stiff {
  limb: number;
  solid?: RigidBody;
  /** Its bone's place, and how that is turned against the rest pose */ p: Vector3;
  q: Quaternion;
  hulls: Float32Array[];
  /** The middle of it, seen from p and q */ mid: Vector3;
  /** Bones that move with it, and how each sits on it */ bones: number[];
  sit: Matrix4[];
  /** m/s it was falling a step ago, and until which age of his it stays silent */ sinks?: number;
  mute?: number;
  /** Where it was at age look */ was?: { p: Vector3; q: Quaternion };
}
/** Where two of them meet. */
interface Link {
  limb: number;
  a: Stiff;
  b: Stiff;
  joint?: Joint;
  /** Its two sides, and how far it was turned when he fell */ axes?: [Quaternion, Quaternion];
  start: number[];
}
/** Something that came off, or a whole body that has gone limp: its own meshes, and one solid per segment. Cut mode moves `group`. */
export interface Loose {
  group: Group;
  body: Carcass;
  wounds: Wound[];
  side: number;
  skeleton: Still;
  /** Rest pose to where each bone is now, before `group` moves it */ bones: Float32Array;
  /** The same when it was cut */ home: Float32Array;
  /** Direction away from the rest of him, before `group` turns it */ away: Vector3;
  of: Enemy;
  u: BodyU;
  age: number;
  /** Per segment: speed at its bone, and spin, to start falling with */ v: Vector3[];
  w: Vector3[];
  stiff?: Stiff[];
  links: Link[];
  /** Middle of it in the world */ at: Vector3;
  /** An elbow or knee is being forced past its end */ hard?: boolean;
  /** Lies still, and is nailed down until something beside it goes away */ rest: boolean;
  /** Not there any more */ gone?: boolean;
  look: number;
}
/** What came apart, along which plane, and what became of it. side as in Piece: 1 in front of the plane, -1 behind it, 0 both. */
export interface Split {
  from: Enemy | Loose;
  cut?: Cut;
  into: { of: Enemy | Loose; body: Carcass; side: number }[];
}
interface Limb {
  solid: RigidBody;
  joint: number;
}
/** Most parts per thrall in Cut mode, and how deep one falls before it is gone. */
const MOST = 40,
  GONE = -11,
  FADE = 1.1,
  /** m/s from which hitting the ground can be heard */ DROP = 1.5,
  /** s until it is looked at whether it lies still, and until it is slowed down */ LOOK = 1.5,
  SETTLE = 2.5,
  /** rad/s from which a limb strains its joints */ WHIRL = 10;
/** Going limp: s until his muscles have given up, s until every joint is back within its limits, and how hard they pull at first. */
const LIMP = 0.35,
  CLOSE = 0.3,
  PULL = 500,
  /** What is left afterwards: dead limbs do not swing freely */ FLESH = 8,
  /** For a while his legs and back still stretch a little, or he would stay on his knees, folded over */ TONE = 60,
  STRETCH = 1.6,
  /** Hips above this (m) are not lying down */ HIGH = 0.3,
  /** Of the push he gets: what the whole of him takes along, and what the segment that was hit takes on top */ ALL = 0.5,
  THERE = 1,
  /** Less than this much of a segment does not bend by itself */ SLIVER = 0.12;
interface Prepared {
  whole: Carcass;
  full: number[];
}
const skinned = (model: Object3D) => {
  const all: SkinnedMesh[] = [];
  model.traverse(o => {
    if ((o as SkinnedMesh).isSkinnedMesh) all.push(o as SkinnedMesh);
  });
  return all;
};
const one = new Vector3(1, 1, 1),
  spin = new Quaternion(),
  mid = new Vector3(),
  turn = new Quaternion(),
  spot = new Vector3(),
  B = new Matrix4();
/** Bones that go where they are told, instead of along with each other. */
class Still extends Skeleton {
  moved = true;
  constructor(
    of: Skeleton,
    private to: Float32Array,
  ) {
    super(of.bones, of.boneInverses);
  }
  override update() {
    if (!this.moved) return;
    this.moved = false;
    this.boneMatrices!.set(this.to);
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}

/** Turns cuts into things on screen, and lets them fall. One for the whole world; every thrall shares the prepared body until it is cut. */
export class Pieces {
  /** An untouched thrall */ readonly whole: Carcass;
  /** The same for everybody who is something else */ private others = new Map<string, Prepared>();
  private joint: Map<string, number>;
  /** Bones, counted as in his meshes */ readonly names: string[];
  private pelvis: number;
  /** Which segment each bone belongs to */ private limb: Uint8Array;
  /** Each bone in the rest pose */ private rest: Matrix4[];
  /** Points a whole segment has */ private full: number[];
  private M = new Matrix4();
  last = { slice: 0, paint: 0, build: 0 };
  /** Off: parts hang where they were cut, for Cut mode. */ fall = true;
  /** On: parts stay until he is put back together. Cut mode again. */ keep = false;
  /** Parts of thralls who have come back since. */ litter: Loose[] = [];
  /** Blood, once there is any. */ bleed?: Bleed;
  onSplit = (_: Split) => {};
  /** Part of a body hits the ground: which kind, where, and how hard from 0 to 1 */ onDrop = (
    _what: 'drop' | 'slap' | 'knock',
    _at: Vector3,
    _power: number,
  ) => {};
  /** Whether a place is on screen. */ seen = (_: Vector3) => true;
  private limbs = new Map<Enemy, Limb[]>();
  /** model: an untouched thrall, still with the material names from its file. */
  constructor(
    private scene: Scene,
    model: Object3D,
    private all: Enemy[],
    readonly physics: Physics,
  ) {
    const meshes = skinned(model),
      names = (this.names = meshes[0].skeleton.bones.map(b => b.name));
    this.joint = new Map(names.map((n, i) => [n, i]));
    this.pelvis = this.joint.get('pelvis')!;
    this.limb = Uint8Array.from(names, n => SEGMENTS.findIndex(s => s.has.test(n)));
    this.rest = meshes[0].skeleton.boneInverses.map(m => m.clone().invert());
    ({ whole: this.whole, full: this.full } = this.ready(meshes));
  }
  /** Somebody of another kind, still with the material names from his file. */
  add(kind: string, model: Object3D) {
    if (!this.knows(kind)) this.others.set(kind, this.ready(skinned(model)));
  }
  /** The same, worked out beside the game. */
  async learn(kind: string, model: Object3D) {
    if (this.knows(kind)) return;
    const n = this.asked++,
      { worker } = this,
      whole = await new Promise<Carcass>(done => {
        const on = ({ data }: MessageEvent<{ n: number; whole: Carcass }>) => {
          if (data.n !== n) return;
          worker.removeEventListener('message', on);
          done(data.whole);
        };
        worker.addEventListener('message', on);
        worker.postMessage({ n, parts: this.read(skinned(model)), legs: this.legs });
      });
    if (!this.knows(kind)) this.others.set(kind, this.count(whole));
  }
  private asked = 0;
  private helper?: Worker;
  private get worker() {
    return (this.helper ??= new Worker(new URL('./ready.worker.ts', import.meta.url), { type: 'module' }));
  }
  knows(kind: string) {
    return kind === 'thrall' || this.others.has(kind);
  }
  /** What is seen of somebody once he has been cut, still in one piece. To get his shaders ready before anybody is cut. */
  sample(kind: string, look: (n: string) => Material, skeleton: Skeleton) {
    const whole = this.others.get(kind)?.whole ?? this.whole,
      g = this.dress({ look }, whole, skeleton, bodyUniforms(), true),
      wound = new SkinnedMesh((g.children[0] as SkinnedMesh).geometry, look(MEAT));
    wound.bindMode = DetachedBindMode;
    wound.bind(skeleton, new Matrix4());
    wound.userData.body = bodyUniforms();
    wound.castShadow = wound.receiveShadow = true;
    return g.add(wound);
  }
  /** Other people, in another place. After a reset */
  enter() {
    this.limbs.clear();
  }
  /** What of is made of while nothing of him is missing. */
  wholeOf(of: Enemy | Loose) {
    return this.others.get(('skeleton' in of ? of.of : of).kind.id)?.whole ?? this.whole;
  }
  private fullOf(e: Enemy) {
    return this.others.get(e.kind.id)?.full ?? this.full;
  }
  private get legs() {
    return this.names.flatMap((n, i) => (/^(thigh|calf|foot|ball)/.test(n) ? [i] : []));
  }
  private ready(meshes: SkinnedMesh[]): Prepared {
    return this.count(prepare(this.read(meshes), ['Skin', 'Maw'], new Set(this.legs)));
  }
  private read(meshes: SkinnedMesh[]) {
    return meshes.map((m): Part => {
      const g = m.geometry,
        get = (n: string) => {
          const A = g.getAttribute(n),
            z = A.itemSize,
            o = new Float32Array(A.count * z);
          for (let i = 0; i < A.count; i++) for (let k = 0; k < z; k++) o[i * z + k] = A.getComponent(i, k);
          return o;
        };
      /* the file interleaves them */ return {
        mat: (m.material as any).name,
        pos: get('position'),
        nor: get('normal'),
        uv: get('uv'),
        joint: get('skinIndex'),
        weight: get('skinWeight'),
        index: g.index!.array,
      };
    });
  }
  private count(whole: Carcass): Prepared {
    const full = shapeOf(
      whole,
      Float32Array.from({ length: this.names.length * 16 }, (_, i) => +((i % 16) % 5 === 0)),
      this.limb,
    ).size;
    return { whole, full };
  }
  /** Cuts a thrall as it stands right now. Returns how many parts came off, 0 if the blade separated nothing. The part with the pelvis stays the thrall and keeps moving. push: which way the blade drags what it cuts, in m/s. most: do nothing if it would end up in more parts than that. */
  cut(e: Enemy, cut: Cut, push?: Vector3, most = Infinity) {
    if (e.down) return e.corpse ? this.cutLoose(e.corpse, cut, push) : 0;
    const sk = e.rig.meshes[0].skeleton,
      bones = this.pose(e),
      R = this.run(e.body ?? this.wholeOf(e), bones, cut);
    if (!R || R.length > most) return 0;
    const t1 = performance.now();
    this.clear(e.main);
    this.free(e);
    e.main = this.dress(e, R[0].body, sk, e.u);
    e.body = R[0].body;
    e.rig.root.add(e.main);
    for (const m of e.rig.meshes) m.visible = false;
    const as = { bones, home: bones, u: e.u, ...this.speeds(e) };
    for (const p of R.slice(1)) this.release(e, e.loose, p, as, push);
    for (const w of R[0].wounds) this.bleed?.wound(e, w);
    e.u.dry.value = 0;
    this.onSplit({ from: e, cut, into: [{ of: e, body: R[0].body, side: R[0].side }, ...this.newest(e.loose, R.length - 1)] });
    this.last.build = performance.now() - t1;
    this.trim(e);
    return R.length - 1;
  }
  /** Cuts a part that already came off, where it is now. */
  cutLoose(l: Loose, cut: Cut, push?: Vector3) {
    const list = [l.of.loose, this.litter].find(a => a.includes(l));
    if (!list) return 0;
    const now = new Float32Array(l.bones.length);
    for (let i = 0; i < this.names.length; i++) this.moved(l, i, this.M).toArray(now, i * 16);
    const R = this.run(l.body, now, cut);
    if (!R) return 0;
    const t = performance.now();
    list.splice(list.indexOf(l), 1);
    for (const s of l.stiff ?? []) if (s.solid) this.speed(l, s); // what comes off keeps going
    for (const p of R) this.release(l.of, list, p, l, push, l);
    if (l.of.corpse === l) l.of.corpse = list[list.length - R.length]; // the one with his hips
    this.onSplit({ from: l, cut, into: this.newest(list, R.length) });
    this.drop(l);
    this.last.build = performance.now() - t;
    this.trim(l.of);
    return R.length - 1;
  }
  private newest(list: Loose[], n: number) {
    return n ? list.slice(-n).map(of => ({ of, body: of.body, side: of.side })) : [];
  }
  private pose(e: Enemy) {
    const sk = e.rig.meshes[0].skeleton,
      bones = new Float32Array(sk.bones.length * 16);
    sk.bones.forEach((b, i) => this.M.multiplyMatrices(b.matrixWorld, sk.boneInverses[i]).toArray(bones, i * 16));
    return bones;
  }
  /** How fast each segment moves: the difference between his last two steps. */
  private speeds(e: Enemy) {
    const at = () =>
        SEGMENTS.map(s => {
          const p = new Vector3(),
            q = new Quaternion();
          e.rig.map[s.bone].matrixWorld.decompose(p, q, one.clone());
          return { p, q };
        }),
      now = at(),
      was = e.before(at),
      v = now.map((a, i) => a.p.sub(was[i].p).divideScalar(this.physics.dt).clampLength(0, 5).add(e.vel)),
      w = now.map((a, i) => {
        const q = a.q.multiply(was[i].q.invert()),
          s = (q.w < 0 ? -2 : 2) / this.physics.dt;
        return new Vector3(q.x * s, q.y * s, q.z * s).clampLength(0, 15);
      });
    return { v, w };
  }
  /** Reads the speed of a solid, for whatever is made from it next. */
  private speed(l: Loose, s: Stiff) {
    const w = s.solid!.angvel() as Vector3;
    for (let i = 0; i < SEGMENTS.length; i++) {
      if (!s.bones.includes(this.joint.get(SEGMENTS[i].bone)!)) continue;
      spot.setFromMatrixPosition(this.bone(l, this.joint.get(SEGMENTS[i].bone)!, this.M));
      l.v[i].copy(s.solid!.velocityAtPoint(spot) as Vector3);
      l.w[i].copy(w);
    }
  }
  private run(body: Carcass, bones: Float32Array, cut: Cut) {
    const t = performance.now(),
      draw = painter(bones, this.joint, cut.n, cut.d);
    let paint = performance.now() - t;
    const R = slice(
      body,
      bones,
      {
        ...cut,
        paint: f => {
          const t = performance.now(),
            r = draw(f);
          paint += performance.now() - t;
          return r;
        },
      },
      this.pelvis,
    );
    this.last = { slice: performance.now() - t - paint, paint, build: 0 };
    return R;
  }
  /** from: what it was part of. */
  private release(e: Enemy, list: Loose[], p: Piece, from: Pick<Loose, 'bones' | 'home' | 'v' | 'w' | 'u'>, push?: Vector3, was?: Loose) {
    const u = bodyUniforms(),
      bones = from.bones.slice(),
      skeleton = new Still(e.rig.meshes[0].skeleton, bones),
      group = this.dress(e, p.body, skeleton, u, true),
      out = new Vector3(),
      at = new Vector3(...(p.wounds[0]?.center ?? [0, 0, 0]));
    if (was) {
      group.position.copy(was.group.position);
      group.quaternion.copy(was.group.quaternion);
    }
    this.scene.add(group);
    for (const c of p.wounds) out.addScaledVector(new Vector3(...c.normal), -c.area);
    if (out.lengthSq()) out.normalize();
    const drag = push ?? e.forward(new Vector3()).multiplyScalar(-0.7),
      side = was ? p.side || 1 : 1,
      V = out
        .clone()
        .multiplyScalar(0.45)
        .addScaledVector(drag, side > 0 ? 1 : 0.25),
      W = new Vector3().crossVectors(drag, out).multiplyScalar(1.7), // the blade drags at the wound, which tips the part over
      v = from.v.map((x, i) => {
        spot.setFromMatrixPosition(
          this.M.fromArray(bones, this.joint.get(SEGMENTS[i].bone)! * 16).multiply(this.rest[this.joint.get(SEGMENTS[i].bone)!]),
        );
        return new Vector3().crossVectors(W, spot.sub(at)).add(V).add(x);
      }),
      w = from.w.map(x => x.clone().add(W)),
      away = out.multiplyScalar(was ? 0.6 : 1);
    if (was) away.applyQuaternion(spin.copy(group.quaternion).invert()).add(was.away);
    u.wound.value = from.u.wound.value;
    u.woundPos.value.copy(from.u.woundPos.value);
    u.flash.value = from.u.flash.value;
    u.dissolve.value = was?.u.dissolve.value ?? 0;
    list.push({
      group,
      body: p.body,
      wounds: p.wounds,
      side: p.side,
      skeleton,
      bones,
      home: from.home,
      away,
      of: e,
      u,
      age: 0,
      v,
      w,
      links: [],
      at,
      rest: false,
      look: 0,
    });
    for (const c of p.wounds) this.bleed?.wound(e, c, list.at(-1));
  }
  /** He goes limp where he stands, whole or as much of him as is left. h: the blow that did it. */
  collapse(e: Enemy, h?: Hit) {
    if (e.down) return;
    const bones = this.pose(e),
      { v, w } = this.speeds(e),
      u = bodyUniforms(),
      skeleton = new Still(e.rig.meshes[0].skeleton, bones),
      group = new Group();
    if (h) {
      for (const x of v) x.addScaledVector(h.dir, h.knock * ALL);
      v[CHEST].addScaledVector(h.dir, h.knock * THERE);
      if (h.clip === 'Hit_Head') v[HEAD].addScaledVector(h.dir, h.knock * THERE);
    }
    // the same shapes and materials as before, on bones of their own
    group.userData.shared = !e.main;
    for (const o of (e.main?.children as SkinnedMesh[]) ?? e.rig.meshes) {
      const m = new SkinnedMesh(o.geometry, o.material);
      m.name = o.name;
      m.userData.body = u;
      m.bindMode = DetachedBindMode;
      m.bind(skeleton, o.bindMatrix);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      group.add(m);
    }
    e.main?.removeFromParent();
    e.main = new Group();
    for (const m of e.rig.meshes) m.visible = false;
    this.scene.add(group);
    this.free(e);
    for (const k of ['wound', 'flash', 'dry'] as const) u[k].value = e.u[k].value;
    u.woundPos.value.copy(e.u.woundPos.value);
    const l: Loose = {
      group,
      body: e.body ?? this.wholeOf(e),
      wounds: [],
      side: 1,
      skeleton,
      bones,
      home: bones.slice(),
      away: new Vector3(),
      of: e,
      u,
      age: 0,
      v,
      w,
      links: [],
      at: e.rig.pos('spine_01', new Vector3()),
      rest: false,
      look: 0,
    };
    if (e.ready?.body === l.body) {
      l.stiff = e.ready.stiff;
      l.links = e.ready.links;
    }
    e.ready = undefined;
    e.loose.push(l);
    e.corpse = l;
    e.down = true;
    this.bleed?.hand(e, l);
    this.onSplit({ from: e, into: this.newest(e.loose, 1) });
    this.trim(e);
  }
  /** Works out ahead of time how he will fall if he dies exactly as he stands now, so that many can die in one step. */
  prepare(of: Enemy | Loose) {
    if ('skeleton' in of) {
      if (!of.stiff) this.build(of, of.of);
      return;
    }
    const body = of.body ?? this.wholeOf(of),
      l = { body, bones: this.pose(of), stiff: undefined, links: [] };
    this.build(l, of);
    of.ready = l;
  }
  /** Too many parts. While they are kept the smallest go first, otherwise the oldest out of sight. */
  private trim(e: Enemy) {
    if (this.keep) {
      while (e.loose.length > MOST) {
        const l = e.loose.reduce((a, b) => (b.body.mat.length < a.body.mat.length ? b : a));
        e.loose.splice(e.loose.indexOf(l), 1);
        this.drop(l);
      }
      return;
    }
    for (let L = this.parts(); L.length > Q.parts; L = this.parts()) {
      const old = L.sort((a, b) => Math.floor(b.age) - Math.floor(a.age) || a.body.mat.length - b.body.mat.length), // of those that came off together the crumbs go first
        l = old.find(l => !this.seen(l.at)) ?? old[0];
      this.lose(l);
    }
  }
  /** Where bone i of a thrall, or of a part that came off one, is right now. i counts as in his meshes. */
  bone(of: Enemy | Loose, i: number, out: Matrix4): Matrix4 {
    if (!('skeleton' in of)) return out.copy(of.rig.meshes[0].skeleton.bones[i].matrixWorld);
    return this.moved(of, i, out).multiply(this.rest[i]);
  }
  /** The same from the rest pose: what its skin moves by. */
  moved(of: Enemy | Loose, i: number, out: Matrix4): Matrix4 {
    if (!('skeleton' in of)) return this.bone(of, i, out).multiply(of.rig.meshes[0].skeleton.boneInverses[i]);
    return out.compose(of.group.position, of.group.quaternion, one).multiply(B.fromArray(of.bones, i * 16));
  }
  /** The same for one point of the skin, which may follow several bones at once. Without the stretching that comes with it. */
  skin(of: Enemy | Loose, v: number, out: Matrix4): Matrix4 {
    const { joint, weight } = of.body ?? this.wholeOf(of),
      sum = new Array<number>(16).fill(0);
    for (let k = v * 4; k < v * 4 + 4; k++)
      if (weight[k]) this.moved(of, joint[k], out).elements.forEach((x, i) => (sum[i] += weight[k] * x));
    out.fromArray(sum).decompose(spot, spin, new Vector3());
    // where that point is, turned the way it is turned
    const p = (of.body ?? this.wholeOf(of)).pos;
    spot.set(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]).applyMatrix4(out);
    return out.compose(spot, spin, one);
  }
  /** The bone closest to a point. Fingers do not count. */
  nearest(of: Enemy | Loose, p: Vector3, only = /^(?!index|middle|ring|pinky|thumb)/) {
    let best = 1e9,
      j = 0;
    for (let i = 0; i < this.names.length; i++) {
      if (!only.test(this.names[i])) continue;
      const l = mid.setFromMatrixPosition(this.bone(of, i, this.M)).distanceToSquared(p);
      if (l < best) {
        best = l;
        j = i;
      }
    }
    return j;
  }
  /** Every loose part there is, always in the same order. */
  parts() {
    return [...this.litter, ...this.all.flatMap(e => e.loose)];
  }
  private lose(l: Loose) {
    for (const a of [l.of.loose, this.litter]) {
      const i = a.indexOf(l);
      if (i >= 0) a.splice(i, 1);
    }
    this.drop(l);
  }
  private drop(l: Loose) {
    l.gone = true;
    this.bleed?.close(l.of, l);
    this.clear(l.group);
    l.skeleton.dispose();
    this.lift(l);
    for (const o of this.parts()) if (o.rest && o.stiff?.[0].solid && o.at.distanceTo(l.at) < 1.8) this.pin(o, false); // it may have lain on this one
  }

  /** Finds out what bends in it. */
  private build(l: Pick<Loose, 'body' | 'bones' | 'stiff' | 'links'>, e: Enemy) {
    const s = shapeOf(l.body, l.bones, this.limb),
      N = SEGMENTS.length,
      full = this.fullOf(e),
      own = Array.from({ length: N }, (_, i) => s.limbs.includes(i) && s.size[i] >= full[i] * SLIVER);
    if (!own.some(Boolean))
      own[s.limbs.length ? s.limbs.reduce((a, b) => (s.size[b] > s.size[a] ? b : a)) : this.limb[l.body.joint[0]]] = true;
    // everything else goes with the closest one that is there
    const near = (i: number) => {
        const seen = [i];
        for (const k of seen) {
          if (own[k]) return k;
          for (let n = 0; n < N; n++) if (!seen.includes(n) && (SEGMENTS[n].on === k || SEGMENTS[k].on === n)) seen.push(n);
        }
        return i;
      },
      to = own.map((_, i) => near(i));
    // joints between what is really there; whatever has none is stuck to the first
    const root = own.map((_, i) => i),
      find = (i: number): number => (root[i] === i ? i : find(root[i])),
      meet: number[] = [];
    for (let i = 1; i < N; i++) {
      const on = SEGMENTS[i].on;
      if (i === on || !s.limbs.includes(i) || !s.limbs.includes(on) || to[i] === to[on]) continue;
      meet.push(i);
      root[find(to[i])] = find(to[on]);
    }
    const first = to.find((x, i) => own[i])!;
    for (let i = 0; i < N; i++) if (find(to[i]) !== find(first)) to[i] = first;
    const L = own.flatMap((yes, i) => (yes && to[i] === i ? [i] : []));
    l.stiff = L.map(limb => {
      const p = new Vector3(),
        q = new Quaternion(),
        j = this.joint.get(SEGMENTS[limb].bone)!;
      frame(this.M.fromArray(l.bones, j * 16), spot.setFromMatrixPosition(this.rest[j]), p, q);
      const back = new Matrix4().compose(p, q, one).invert(),
        bones = this.names.flatMap((_, i) => (to[this.limb[i]] === limb ? [i] : [])),
        mid = new Vector3();
      let n = 0;
      const hulls = s.hulls.flatMap((h, i) => {
        if (to[s.limbs[i]] !== limb) return [];
        const o = new Float32Array(h.length);
        for (let k = 0; k < h.length; k += 3, n++) {
          mid.add(spot.fromArray(h, k).applyMatrix4(back));
          spot.toArray(o, k);
        }
        return [o];
      });
      return {
        limb,
        p,
        q,
        hulls,
        mid: mid.divideScalar(n || 1),
        bones,
        sit: bones.map(i => back.clone().multiply(B.fromArray(l.bones, i * 16))),
      };
    });
    const by = (i: number) => l.stiff!.find(x => x.limb === to[i])!;
    l.links = meet.filter(i => by(i) !== by(SEGMENTS[i].on)).map(limb => ({ limb, a: by(SEGMENTS[limb].on), b: by(limb), start: [] }));
  }
  /** Makes it solid, joints and all, from where it is. */
  private wake(l: Loose) {
    const g = l.group;
    if (!l.stiff) this.build(l, l.of);
    for (const s of l.stiff!) {
      s.p.applyQuaternion(g.quaternion).add(g.position);
      s.q.premultiply(g.quaternion);
      s.was = undefined;
      s.solid = this.physics.part(
        s.hulls,
        s.p,
        s.q,
        !l.links.length || /^(neck|foot|lowerarm)/.test(SEGMENTS[s.limb].bone),
        !!l.links.length,
      );
      this.physics.push(s.solid, l.v[s.limb], l.w[s.limb]);
    }
    g.position.set(0, 0, 0);
    g.quaternion.identity();
    this.settle(l);
    for (const k of l.links) {
      const S = SEGMENTS[k.limb],
        Q = this.between(l, k.limb, turn),
        at = this.joint.get(S.bone)!;
      // the bone it turns about may sit on a neighbour's sliver
      const hub = new Vector3().setFromMatrixPosition(this.bone(l, at, this.M));
      k.axes = axes(S, Q);
      const A = k.axes[0].clone(),
        Z = k.axes[1].clone(),
        qa = this.turned(l, SEGMENTS[S.on].bone, new Quaternion()),
        qb = this.turned(l, S.bone, new Quaternion());
      A.premultiply(qa).premultiply(spin.copy(k.a.q).invert());
      Z.premultiply(qb).premultiply(spin.copy(k.b.q).invert());
      k.joint = this.physics.join(
        k.a.solid!,
        k.b.solid!,
        hub.clone().sub(k.a.p).applyQuaternion(spin.copy(k.a.q).invert()),
        hub.clone().sub(k.b.p).applyQuaternion(spin.copy(k.b.q).invert()),
        [A, Z],
        !!S.hinge,
      );
      k.start = angles(k.axes, Q);
    }
    const S = l.stiff!;
    for (let i = 0; i < S.length; i++)
      for (let j = 0; j < i; j++)
        if (!l.links.some(k => (k.a === S[i] && k.b === S[j]) || (k.a === S[j] && k.b === S[i])))
          this.physics.excuse(S[i].solid!, S[j].solid!);
    // cut out of someone who still stands, it would catch on him
    for (const x of this.limbs.get(l.of) ?? [])
      for (const s of S) this.physics.excuse(s.solid!, x.solid, 0.02 + l.v[s.limb].length() * 0.05);
    l.rest = l.hard = false;
  }
  /** How a bone is turned against the rest pose. */
  private turned(of: Loose | Enemy, bone: string, out: Quaternion) {
    this.moved(of, this.joint.get(bone)!, this.M).decompose(spot, out, one.clone());
    return out;
  }
  /** How a segment is turned against the one it hangs on. */
  private between(of: Loose | Enemy, limb: number, out: Quaternion) {
    const S = SEGMENTS[limb];
    this.turned(of, SEGMENTS[S.on].bone, out).invert();
    return out.multiply(this.turned(of, S.bone, spin));
  }
  /** Takes its solids away. */
  private lift(l: Loose) {
    for (const s of l.stiff ?? []) {
      if (s.solid) this.physics.remove(s.solid);
      s.solid = undefined;
    }
    for (const k of l.links) k.joint = undefined;
  }
  /** Bones and skin follow its stiff parts. */
  private settle(l: Loose) {
    let n = 0;
    l.at.set(0, 0, 0);
    for (const s of l.stiff!) {
      this.M.compose(s.p, s.q, one);
      s.bones.forEach((j, i) => B.multiplyMatrices(this.M, s.sit[i]).toArray(l.bones, j * 16));
      const k = s.hulls.reduce((a, h) => a + h.length, 0) || 1;
      l.at.addScaledVector(spot.copy(s.mid).applyMatrix4(this.M), k);
      n += k;
    }
    l.at.divideScalar(n);
    if (l.group.position.lengthSq()) l.at.applyQuaternion(l.group.quaternion).add(l.group.position);
    l.skeleton.moved = true;
  }
  /** While he goes limp: his joints still pull towards the way he would have fallen, those bent too far come back, and then he stretches out. */
  private slacken(l: Loose, dt: number) {
    const t = l.age + dt,
      e = l.of,
      pull = e.deadT >= 0 && e.loose.includes(l) ? Math.max(0, 1 - t / LIMP) : 0,
      open = Math.max(0, 1 - t / CLOSE),
      tone = t > LIMP ? TONE * Math.max(0, 1 - (t - LIMP) / (STRETCH - LIMP)) : 0;
    for (const k of l.links) {
      if (!k.joint) continue;
      const S = SEGMENTS[k.limb],
        rest = tone ? ease(S) : undefined,
        to = pull > 0 ? angles(k.axes!, this.between(e, k.limb, turn)) : (rest ?? k.start),
        stiff = pull > 0 ? PULL * pull * pull : rest ? tone : 0;
      limits(S).forEach((far, i) => {
        const x = k.start[i];
        k.joint!.limit(i, Math.min(0, x + far) * open - far, Math.max(0, x - far) * open + far);
        k.joint!.motor(i, Math.min(far, Math.max(-far, to[i])), stiff, Math.max(FLESH, 2 * Math.sqrt(PULL) * pull));
      });
    }
  }
  /** On his knees he would balance for good. The longer he does, the harder whatever is highest leans to one side. */
  private tip(l: Loose, dt: number) {
    const s = l.stiff!.find(s => s.limb === PELVIS),
      c = l.stiff!.find(s => s.limb === CHEST);
    if (!s || !c) return;
    const a = mid.copy(s.mid).applyQuaternion(s.q).add(s.p),
      b = spot.copy(c.mid).applyQuaternion(c.q).add(c.p),
      up = b.y > a.y + 0.05 ? c : s,
      way = new Vector3(1, 0, 0).applyQuaternion(s.q).setY(0).normalize();
    if (Math.max(a.y, b.y) < HIGH) return;
    if (b.sub(a).dot(way) < 0 !== (up === s)) way.negate(); // the way it leans already
    mid.copy(up.solid!.linvel() as Vector3);
    if (mid.dot(way) < 1.5) up.solid!.setLinvel(mid.addScaledVector(way, 18 * (l.age - LIMP) * dt), true);
  }
  /** One fixed step of falling. */
  step(dt: number) {
    if (this.fall) {
      for (const e of this.all)
        if (e.main && !e.down) {
          if (e.crawls || this.stands(e)) this.follow(e);
          else this.collapse(e);
        }
      const L = this.parts();
      for (const l of L) {
        if (!l.stiff?.[0].solid) this.wake(l);
        if (l.links.length && l.age < STRETCH + dt) this.slacken(l, dt);
        if (l.links.length && l.age > LIMP && l.age < SETTLE + 0.5) this.tip(l, dt);
      }
      for (const l of L) if (l.links.length && !l.rest) this.mind(l);
      if (L.length) this.physics.step();
      let busy = 0;
      for (const l of L) {
        const S = l.stiff!;
        if (l.rest) continue;
        for (const s of S) {
          const y = s.p.y;
          s.p.copy(s.solid!.translation() as Vector3);
          s.q.copy(s.solid!.rotation() as Quaternion);
          const sinks = (y - s.p.y) / dt;
          if (s.sinks! > DROP && sinks < s.sinks! * 0.4 && l.age > (s.mute ?? 0)) this.land(l, s);
          s.sinks = sinks;
        }
        this.settle(l);
        if (l.age > LOOK && l.age > l.look + 0.5) {
          let still = true;
          for (const s of S) {
            if (l.age > SETTLE) {
              s.solid!.setAngularDamping(4);
              s.solid!.setLinearDamping(1);
            }
            mid.copy(s.mid).applyQuaternion(s.q).add(s.p);
            if (
              !s.was ||
              s.was.p.distanceTo(mid) > 0.006 * Math.max(1, l.age - SETTLE) ||
              (s.was.q.angleTo(s.q) > 0.09 && l.age < SETTLE + 2)
            )
              still = false;
            s.was = { p: mid.clone(), q: s.q.clone() };
          }
          // round ones would rock for ages, thin ones shiver: whatever has gone nowhere in half a second is done, at the end even if it still spins
          if (still) this.pin(l, true);
          l.look = l.age;
        }
        if (l.links.length) busy += S.length;
        if (l.at.y < GONE) this.lose(l);
      }
      // Too many at once: the one that has been at it for longest stays as it is, but never in the air
      if (busy > Q.bodies * SEGMENTS.length) {
        const l = L.filter(l => l.links.length && !l.rest && !l.gone && l.age > 1.2 && this.slow(l)).sort((a, b) => b.age - a.age)[0];
        if (l) this.pin(l, true);
      }
    }
    for (const l of this.parts()) {
      l.age += dt;
      l.u.dry.value = Math.min(1, l.u.dry.value + dt / 20);
      l.u.wound.value *= Math.exp(-3 * dt);
      l.u.flash.value *= Math.exp(-22 * dt);
      if (!this.keep && l.age > Q.fade) {
        l.u.dissolve.value = (l.age - Q.fade) / FADE;
        if (l.age > Q.fade + FADE) this.lose(l);
      }
    }
    this.bleed?.step(dt);
  }
  /** The ground has just stopped it. */
  private land(l: Loose, s: Stiff) {
    s.mute = l.age + 0.35;
    const what = s.limb === HEAD ? 'knock' : s.limb === PELVIS || s.limb === CHEST ? 'drop' : 'slap',
      power = Math.min(1, (s.sinks! / 4) * Math.min(1, Math.sqrt(s.solid!.mass() / (what === 'drop' ? 12 : 3))));
    if (power > 0.12) this.onDrop(what, mid.copy(s.mid).applyQuaternion(s.q).add(s.p), power);
  }
  /** Whether his head has come off him: whatever most of it is on has no chest. A collar may still be there. */
  headless(e: Enemy) {
    const head = this.joint.get('Head')!;
    let most = 0,
      off = false;
    for (const b of [e.body, ...e.loose.map(l => l.body)]) {
      let n = 0,
        chest = 0;
      for (let i = 0; b && i < b.joint.length; i += 4) {
        if (b.joint[i] === head) n++;
        else if (this.limb[b.joint[i]] === CHEST) chest++;
      }
      if (n > most) [most, off] = [n, chest < n * 0.5];
    }
    return off;
  }
  /** Nothing may whirl, and joints under strain get more care: an elbow with his weight on it, or a limb that is flung about. */
  private mind(l: Loose) {
    let hard = l.links.some(k => {
      const S = SEGMENTS[k.limb];
      return S.hinge && bend(S, this.between(l, k.limb, turn)) < (S.hinge.from - 2) * RAD;
    });
    mid.set(0, 0, 0);
    let m = 0;
    for (const { solid } of l.stiff!) {
      mid.addScaledVector(solid!.linvel() as Vector3, solid!.mass());
      m += solid!.mass();
    }
    mid.divideScalar(m);
    for (const s of l.stiff!) if (this.physics.calm(s.solid!, mid) > WHIRL) hard = true;
    if (hard !== l.hard) for (const s of l.stiff!) this.physics.care(s.solid!, hard);
    l.hard = hard;
  }
  private pin(l: Loose, on: boolean) {
    l.rest = on;
    l.look = l.age;
    for (const s of l.stiff!) {
      this.physics.pin(s.solid!, on);
      s.was = undefined;
    }
  }
  private slow(l: Loose) {
    return l.stiff!.every(s => mid.copy(s.solid!.linvel() as Vector3).lengthSq() < 0.16);
  }
  /** Whether both his feet are still on him. */
  private stands(e: Enemy) {
    const b = e.body!;
    let l = false,
      r = false;
    if (e.stands?.[0] === b) return e.stands[1];
    for (let i = 0; i < b.joint.length && !(l && r); i += 4) {
      const k = this.limb[b.joint[i]];
      if (k === 10) l = true;
      else if (k === 11) r = true;
    }
    e.stands = [b, l && r];
    return l && r;
  }
  /** What still stands stops falling parts: one solid per segment, moving with its bone. */
  private follow(e: Enemy) {
    let L = this.limbs.get(e);
    const pose = (j: number) => {
      const p = new Vector3(),
        q = new Quaternion();
      this.moved(e, j, this.M).decompose(p, q, one.clone());
      return { p, q };
    };
    if (!L) {
      const s = shapeOf(e.body!, this.pose(e), this.limb);
      L = s.hulls.map((h, i) => {
        const joint = this.joint.get(SEGMENTS[s.limbs[i]].bone)!,
          a = pose(joint),
          back = new Matrix4().compose(a.p, a.q, one).invert();
        for (let k = 0; k < h.length; k += 3) spot.fromArray(h, k).applyMatrix4(back).toArray(h, k);
        return { solid: this.physics.limb(h, a), joint };
      });
      this.limbs.set(e, L);
      return;
    }
    for (const l of L) {
      const a = pose(l.joint);
      l.solid.setNextKinematicTranslation(a.p);
      l.solid.setNextKinematicRotation(a.q);
    }
  }
  private free(e: Enemy) {
    for (const l of this.limbs.get(e) ?? []) this.physics.remove(l.solid);
    this.limbs.delete(e);
  }
  /** Holds the parts a little apart so the wounds show, wherever they have fallen. */
  spread(far: number, dt: number) {
    const k = 1 - Math.exp(-9 * dt);
    for (const l of this.parts()) {
      if (l.stiff) {
        // it had fallen: back to where it was cut
        this.lift(l);
        for (const s of l.stiff) {
          const j = this.joint.get(SEGMENTS[s.limb].bone)!;
          frame(this.M.fromArray(l.home, j * 16), spot.setFromMatrixPosition(this.rest[j]), mid, turn);
          s.p.lerp(mid, k);
          s.q.slerp(turn, k);
        }
      }
      for (const x of [...l.v, ...l.w]) x.set(0, 0, 0);
      l.group.position.lerp(mid.copy(l.away).multiplyScalar(far), k);
      l.group.quaternion.slerp(spin.identity(), k);
      if (l.stiff) this.settle(l);
    }
  }
  /** Makes a thrall whole again. leave: what came off him stays on the ground. */
  restore(e: Enemy, leave = false) {
    if (!e.main) return;
    this.bleed?.close(e);
    this.free(e);
    this.clear(e.main);
    if (leave) this.litter.push(...e.loose);
    else for (const l of e.loose) this.drop(l);
    e.loose = [];
    e.main = e.body = e.stands = e.corpse = undefined;
    e.down = false;
    e.u.dry.value = 0;
    for (const m of e.rig.meshes) m.visible = true;
  }
  /** Everyone whole, nothing on the ground, and the solid world as new. */
  reset() {
    for (const e of this.all) this.restore(e);
    for (const l of this.litter) this.drop(l);
    this.litter = [];
    this.physics.reset();
    this.bleed?.clear();
  }
  /** Call before drawing. */
  sync(renderer: WebGPURenderer) {
    sendWounds(renderer);
  }
  private clear(g?: Group) {
    if (!g) return;
    g.removeFromParent();
    if (g.userData.shared) return;
    g.traverse(o => {
      const m = o as SkinnedMesh;
      if (m.isMesh) m.geometry.dispose();
    });
  }
  /** One mesh per material, all reading the same vertices. */
  private dress(e: Pick<Enemy, 'look'>, b: Carcass, skeleton: Skeleton, u: BodyU, still = false) {
    const g = new Group(),
      at = {
        position: new BufferAttribute(b.pos, 3),
        normal: new BufferAttribute(b.nor, 3),
        uv: new BufferAttribute(b.uv, 2),
        skinIndex: new BufferAttribute(b.joint, 4),
        skinWeight: new BufferAttribute(b.weight, 4),
      },
      count = new Uint32Array(b.mats.length),
      maw = [b.mats.indexOf('Maw'), b.mats.indexOf(MEAT)].find(i => i >= 0)!, // the living have no open mouth: their own flesh then
      as = b.mats.map((n, i) => (n === SEAL ? maw : i));
    for (const m of b.mat) count[as[m]]++; // the hidden triangles show once the clothes over them are gone: dark flesh
    const index = b.mats.map((_, i) => new Uint32Array(count[i] * 3)),
      fill = new Uint32Array(b.mats.length);
    for (let t = 0; t < b.mat.length; t++) {
      const m = as[b.mat[t]],
        I = index[m],
        o = fill[m];
      fill[m] = o + 3;
      I[o] = b.tri[t * 3];
      I[o + 1] = b.tri[t * 3 + 1];
      I[o + 2] = b.tri[t * 3 + 2];
    }
    b.mats.forEach((n, i) => {
      if (!index[i].length) return;
      const q = new BufferGeometry();
      for (const k in at) q.setAttribute(k, at[k as keyof typeof at]);
      q.setIndex(new BufferAttribute(index[i], 1));
      const m = new SkinnedMesh(q, e.look(n));
      m.name = n;
      m.userData.body = u;
      if (still) m.bindMode = DetachedBindMode;
      m.bind(skeleton, new Matrix4());
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      g.add(m);
    });
    return g;
  }
}
/** Plane through a point. */
export function plane(p: Vector3, n: Vector3): Cut {
  const q = n.clone().normalize();
  return { n: [q.x, q.y, q.z], d: q.dot(p) };
}
/** Limits a cut to a rectangle around p: along is one of its directions, w and h its half sizes. */
export function within(c: Cut, p: Vector3, along: Vector3, w: number, h: number): Cut {
  const n = new Vector3(...c.n),
    a = along.clone().addScaledVector(n, -along.dot(n)).normalize().multiplyScalar(w),
    b = new Vector3().crossVectors(n, a).setLength(h);
  return {
    ...c,
    reach: (
      [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ] as const
    ).map(([i, j]) => {
      const q = p.clone().addScaledVector(a, i).addScaledVector(b, j);
      return [q.x, q.y, q.z] as [number, number, number];
    }),
  };
}
/** Limits a cut to what a blade swung around from can touch: ahead is the middle of the swing, r how far out it gets, half how far it turns to either side (radians, less than a quarter turn). */
export function fan(c: Cut, from: Vector3, ahead: Vector3, r: number, half: number): Cut {
  const n = new Vector3(...c.n),
    o = from.clone().addScaledVector(n, c.d - n.dot(from)),
    a = ahead.clone().addScaledVector(n, -ahead.dot(n)).normalize(),
    b = new Vector3().crossVectors(n, a),
    at = (p: Vector3) => p.toArray() as [number, number, number],
    turns = [-1, -0.5, 0, 0.5, 1].map(k => k * half);
  return {
    ...c,
    reach: [
      at(o),
      ...turns.map(t =>
        at(
          o
            .clone()
            .addScaledVector(a, Math.cos(t) * r)
            .addScaledVector(b, Math.sin(t) * r),
        ),
      ),
    ],
  };
}
