import { Bone, BufferAttribute, BufferGeometry, DetachedBindMode, Group, Matrix4, Object3D, Scene, Skeleton, SkinnedMesh, Vector3, WebGPURenderer } from 'three/webgpu';
import type { Enemy } from '../game/Enemy';
import { painter, sendWounds } from './flesh';
import { Carcass, Cut, Part, Piece, SEAL, Wound, prepare, slice } from './slice';

/** A severed part: its own meshes, frozen in the pose it was cut in. Moving `group` moves it as one solid thing. */
export interface Loose { group: Group; body: Carcass; wounds: Wound[]; side: number; skeleton: Skeleton; /** Rest pose to where it was cut, before `group` moves it */ bones: Float32Array; /** Direction away from the rest of him */ away: Vector3 }
const MOST = 40;

/** Turns cuts into things on screen. One for the whole world; every thrall shares the prepared body until it is cut. */
export class Pieces {
  private whole: Carcass; private joint: Map<string, number>; private pelvis: number; private M = new Matrix4(); private to = new Vector3(); last = { slice: 0, paint: 0, build: 0 };
  /** model: an untouched thrall, still with the material names from its file. */
  constructor(private scene: Scene, model: Object3D) {
    const meshes: SkinnedMesh[] = []; model.traverse(o => { if ((o as SkinnedMesh).isSkinnedMesh) meshes.push(o as SkinnedMesh); }); const names = meshes[0].skeleton.bones.map(b => b.name); this.joint = new Map(names.map((n, i) => [n, i])); this.pelvis = this.joint.get('pelvis')!;
    const parts = meshes.map((m): Part => { const g = m.geometry, get = (n: string) => { const A = g.getAttribute(n), z = A.itemSize, o = new Float32Array(A.count * z); for (let i = 0; i < A.count; i++) for (let k = 0; k < z; k++) o[i * z + k] = A.getComponent(i, k); return o; }; /* the file interleaves them */ return { mat: (m.material as any).name, pos: get('position'), nor: get('normal'), uv: get('uv'), joint: get('skinIndex'), weight: get('skinWeight'), index: g.index!.array }; });
    this.whole = prepare(parts, ['Skin', 'Maw'], new Set(names.flatMap((n, i) => /^(thigh|calf|foot|ball)/.test(n) ? [i] : [])));
  }
  /** Cuts a thrall as it stands right now. Returns how many parts came off, 0 if the blade separated nothing. The part with the pelvis stays the thrall and keeps moving. */
  cut(e: Enemy, cut: Cut) {
    const sk = e.rig.meshes[0].skeleton, bones = new Float32Array(sk.bones.length * 16); sk.bones.forEach((b, i) => this.M.multiplyMatrices(b.matrixWorld, sk.boneInverses[i]).toArray(bones, i * 16));
    const R = this.run(e.body ?? this.whole, bones, cut); if (!R) return 0; const t1 = performance.now();
    this.clear(e.main); e.main = this.dress(e, R[0].body, sk); e.body = R[0].body; e.rig.root.add(e.main); for (const m of e.rig.meshes) m.visible = false;
    const still = new Skeleton(sk.bones.map(b => { const c = new Bone(); c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false; c.matrixWorld.copy(b.matrixWorld); return c; }), sk.boneInverses);
    for (const p of R.slice(1)) this.release(e, p, still, bones, new Vector3());
    e.u.dry.value = 0; this.last.build = performance.now() - t1; this.trim(e); return R.length - 1;
  }
  /** Cuts a part that already came off, where it is now. */
  cutLoose(e: Enemy, l: Loose, cut: Cut) {
    if (!e.loose.includes(l)) return 0; l.group.updateMatrixWorld(true); const now = new Float32Array(l.bones.length), B = new Matrix4(); for (let i = 0; i < now.length; i += 16) this.M.multiplyMatrices(l.group.matrixWorld, B.fromArray(l.bones, i)).toArray(now, i);
    const R = this.run(l.body, now, cut); if (!R) return 0; const t = performance.now(); e.loose.splice(e.loose.indexOf(l), 1); for (const p of R) this.release(e, p, l.skeleton, l.bones, l.away, l.group); this.clear(l.group); this.last.build = performance.now() - t; this.trim(e); return R.length - 1;
  }
  private run(body: Carcass, bones: Float32Array, cut: Cut) {
    const t = performance.now(), draw = painter(bones, this.joint, cut.n, cut.d); let paint = performance.now() - t; const R = slice(body, bones, { ...cut, paint: f => { const t = performance.now(), r = draw(f); paint += performance.now() - t; return r; } }, this.pelvis); this.last = { slice: performance.now() - t - paint, paint, build: 0 }; return R;
  }
  private release(e: Enemy, p: Piece, skeleton: Skeleton, bones: Float32Array, was: Vector3, at?: Group) {
    const group = this.dress(e, p.body, skeleton, true), away = new Vector3(); if (at) { group.position.copy(at.position); group.quaternion.copy(at.quaternion); } this.scene.add(group);
    for (const w of p.wounds) away.addScaledVector(new Vector3(...w.normal), -w.area); away.normalize().multiplyScalar(at ? .6 : 1).add(was); e.loose.push({ group, body: p.body, wounds: p.wounds, side: p.side, skeleton, bones, away });
  }
  /** Too many parts: the smallest go first. */
  private trim(e: Enemy) { while (e.loose.length > MOST) { const l = e.loose.reduce((a, b) => b.body.mat.length < a.body.mat.length ? b : a); this.clear(l.group); e.loose.splice(e.loose.indexOf(l), 1); } }
  /** Pulls the parts apart so the wounds show. For Cut mode, until they can fall. */
  spread(all: Enemy[], far: number, dt: number) { const k = 1 - Math.exp(-9 * dt); for (const e of all) for (const l of e.loose) l.group.position.lerp(this.to.copy(l.away).multiplyScalar(far), k); }
  /** Makes a thrall whole again. */
  restore(e: Enemy) { if (!e.main) return; this.clear(e.main); for (const l of e.loose) this.clear(l.group); e.loose = []; e.main = e.body = undefined; e.u.dry.value = 0; for (const m of e.rig.meshes) m.visible = true; }
  /** Call before drawing. */
  sync(renderer: WebGPURenderer) { sendWounds(renderer); }
  private clear(g?: Group) { if (!g) return; g.removeFromParent(); g.traverse(o => { const m = o as SkinnedMesh; if (m.isMesh) m.geometry.dispose(); }); }
  /** One mesh per material, all reading the same vertices. */
  private dress(e: Enemy, b: Carcass, skeleton: Skeleton, still = false) {
    const g = new Group(), at = { position: new BufferAttribute(b.pos, 3), normal: new BufferAttribute(b.nor, 3), uv: new BufferAttribute(b.uv, 2), skinIndex: new BufferAttribute(b.joint, 4), skinWeight: new BufferAttribute(b.weight, 4) }, count = new Uint32Array(b.mats.length), maw = b.mats.indexOf('Maw'), as = b.mats.map((n, i) => n === SEAL ? maw : i); for (const m of b.mat) count[as[m]]++; // the hidden triangles show once the clothes over them are gone: dark flesh
    const index = b.mats.map((_, i) => new Uint32Array(count[i] * 3)), fill = new Uint32Array(b.mats.length); for (let t = 0; t < b.mat.length; t++) { const m = as[b.mat[t]], I = index[m], o = fill[m]; fill[m] = o + 3; I[o] = b.tri[t * 3]; I[o + 1] = b.tri[t * 3 + 1]; I[o + 2] = b.tri[t * 3 + 2]; }
    b.mats.forEach((n, i) => { if (!index[i].length) return; const q = new BufferGeometry(); for (const k in at) q.setAttribute(k, at[k as keyof typeof at]); q.setIndex(new BufferAttribute(index[i], 1)); const m = new SkinnedMesh(q, e.look(n)); m.name = n; m.userData.body = e.u; if (still) m.bindMode = DetachedBindMode; m.bind(skeleton, new Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); });
    return g;
  }
}
/** Plane through a point. */
export function plane(p: Vector3, n: Vector3): Cut { const q = n.clone().normalize(); return { n: [q.x, q.y, q.z], d: q.dot(p) }; }
/** Limits a cut to a rectangle around p: along is one of its directions, w and h its half sizes. */
export function within(c: Cut, p: Vector3, along: Vector3, w: number, h: number): Cut { const n = new Vector3(...c.n), a = along.clone().addScaledVector(n, -along.dot(n)).normalize().multiplyScalar(w), b = new Vector3().crossVectors(n, a).setLength(h); return { ...c, reach: ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).map(([i, j]) => { const q = p.clone().addScaledVector(a, i).addScaledVector(b, j); return [q.x, q.y, q.z] as [number, number, number]; }) }; }
