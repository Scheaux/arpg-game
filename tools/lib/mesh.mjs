// Small mesh toolkit for building characters: everything works in rest-pose space, and weights are stored by bone name.
import fs from 'node:fs';
import path from 'node:path';

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
export const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: a => Math.hypot(...a), norm: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
export const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const rigidInv = m => { const t = [m[12], m[13], m[14]], c = i => m[i * 4] * t[0] + m[i * 4 + 1] * t[1] + m[i * 4 + 2] * t[2]; return [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, -c(0), -c(1), -c(2), 1]; };
const pt = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const dir = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];

/** Mesh = { v: [{p,n,uv,w:{bone:weight}}], t: [[a,b,c]] } */
export class Mesh3 {
  constructor(v = [], t = []) { this.v = v; this.t = t; }
  clone() { return new Mesh3(this.v.map(x => ({ p: [...x.p], n: [...x.n], uv: [...x.uv], w: { ...x.w } })), this.t.map(x => [...x])); }
  static merge(...ms) { const o = new Mesh3(); for (const m of ms) { const k = o.v.length; for (const x of m.v) o.v.push(x); for (const t of m.t) o.t.push(t.map(i => i + k)); } return o; }
  each(f) { this.v.forEach(f); return this; }
  compact() { const map = new Map(), v = []; const t = this.t.map(a => a.map(i => { if (!map.has(i)) { map.set(i, v.length); v.push(this.v[i]); } return map.get(i); })); this.v = v; this.t = t; return this; }
  static lerp(a, b, k) { const m = (x, y) => x.map((q, i) => q + (y[i] - q) * k), w = {}; for (const n in a.w) w[n] = (w[n] ?? 0) + a.w[n] * (1 - k); for (const n in b.w) w[n] = (w[n] ?? 0) + b.w[n] * k; return { p: m(a.p, b.p), n: V.norm(m(a.n, b.n)), uv: m(a.uv, b.uv), w }; }
  /** Keeps the part where f(vertex) > 0, cutting triangles exactly along f = 0. */
  clip(f) {
    const d = this.v.map(f), t = [], cut = new Map(), mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (!cut.has(k)) { const [i, j] = a < b ? [a, b] : [b, a]; cut.set(k, this.v.length); this.v.push(Mesh3.lerp(this.v[i], this.v[j], d[i] / (d[i] - d[j]))); } return cut.get(k); };
    for (const T of this.t) { const poly = []; for (let i = 0; i < 3; i++) { const a = T[i], b = T[(i + 1) % 3]; if (d[a] > 0) poly.push(a); if ((d[a] > 0) !== (d[b] > 0)) poly.push(mid(a, b)); } for (let i = 2; i < poly.length; i++) t.push([poly[0], poly[i - 1], poly[i]]); }
    this.t = t; return this.compact();
  }
  subdivide() { const m = new Map(), mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (!m.has(k)) { m.set(k, this.v.length); this.v.push(Mesh3.lerp(this.v[a], this.v[b], .5)); } return m.get(k); }; const t = []; for (const [a, b, c] of this.t) { const x = mid(a, b), y = mid(b, c), z = mid(c, a); t.push([a, x, z], [x, b, y], [z, y, c], [x, y, z]); } this.t = t; return this; }
  /** Groups of vertices sharing a position (UV seams split them). */
  welds() { const g = new Map(); this.v.forEach((x, i) => { const k = x.p.map(q => Math.round(q * 2e4)).join(); (g.get(k) ?? g.set(k, []).get(k)).push(i); }); return [...g.values()]; }
  /** Moves welded vertices together by f(p, n, w) => new p. */
  move(f) { for (const g of this.welds()) { const n = V.norm(g.reduce((a, i) => V.add(a, this.v[i].n), [0, 0, 0])), p = f(this.v[g[0]].p, n, this.v[g[0]].w); for (const i of g) this.v[i].p = [...p]; } return this; }
  normals() { const N = this.v.map(() => [0, 0, 0]); for (const [a, b, c] of this.t) { const n = V.cross(V.sub(this.v[b].p, this.v[a].p), V.sub(this.v[c].p, this.v[a].p)); for (const i of [a, b, c]) N[i] = V.add(N[i], n); } for (const g of this.welds()) { const n = V.norm(g.reduce((a, i) => V.add(a, N[i]), [0, 0, 0])); for (const i of g) this.v[i].n = n; } return this; }
  /** Averages positions with their neighbours. */
  smooth(k = .5, times = 1) { for (let s = 0; s < times; s++) { const W = this.welds(), id = new Int32Array(this.v.length); W.forEach((g, j) => g.forEach(i => { id[i] = j; })); const acc = W.map(() => [0, 0, 0, 0]); for (const T of this.t) for (let i = 0; i < 3; i++) for (const j of [1, 2]) { const a = acc[id[T[i]]], p = this.v[T[(i + j) % 3]].p; a[0] += p[0]; a[1] += p[1]; a[2] += p[2]; a[3]++; } W.forEach((g, j) => { const a = acc[j], p = this.v[g[0]].p, q = p.map((x, c) => x + (a[c] / a[3] - x) * k); for (const i of g) this.v[i].p = [...q]; }); } return this; }
  /** Lifts the surface by h and closes its open borders down to the original surface, giving cloth a visible thickness. */
  shell(h, back = .002) {
    const base = this.clone(); this.move((p, n) => V.add(p, n, typeof h === 'function' ? h(p) : h)); const W = this.welds(), id = new Int32Array(this.v.length); W.forEach((g, j) => g.forEach(i => { id[i] = j; }));
    const e = new Map(); for (const T of this.t) for (let i = 0; i < 3; i++) { const a = T[i], b = T[(i + 1) % 3], k = id[a] + '_' + id[b], r = id[b] + '_' + id[a]; if (e.has(r)) e.delete(r); else e.set(k, [a, b]); }
    for (const [a, b] of e.values()) { const k = this.v.length, lo = i => { const x = base.v[i]; return { ...x, p: V.add(x.p, x.n, -back), n: [...x.n], w: { ...x.w } }; }; this.v.push({ ...this.v[a], p: [...this.v[a].p] }, { ...this.v[b], p: [...this.v[b].p] }, lo(a), lo(b)); this.t.push([k, k + 2, k + 1], [k + 1, k + 2, k + 3]); }
    return this.normals();
  }
  /** Moves the mesh from the rest pose it was made for into another skeleton's rest pose. */
  repose(from, to) { const M = {}; for (const b in from) if (to[b]) M[b] = mul(to[b], rigidInv(from[b])); for (const x of this.v) { let p = [0, 0, 0], n = [0, 0, 0], s = 0; for (const b in x.w) { p = V.add(p, pt(M[b], x.p), x.w[b]); n = V.add(n, dir(M[b], x.n), x.w[b]); s += x.w[b]; } x.p = p.map(q => q / s); x.n = V.norm(n); } return this; }
}

/** Reads a .gltf/.glb without touching its images. Returns { rest: {bone: matrix}, meshes: {name: Mesh3}, get(regex) }. */
export function load(file) {
  let d, bin; const raw = fs.readFileSync(file);
  if (raw.readUInt32LE(0) === 0x46546c67) { const l = raw.readUInt32LE(12); d = JSON.parse(raw.subarray(20, 20 + l)); bin = raw.subarray(28 + l); } else { d = JSON.parse(raw); bin = fs.readFileSync(path.join(path.dirname(file), d.buffers[0].uri)); }
  const acc = i => { const a = d.accessors[i], v = d.bufferViews[a.bufferView], n = SIZE[a.type], T = COMP[a.componentType], o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), st = v.byteStride ?? n * T.BYTES_PER_ELEMENT, k = a.normalized ? 1 / (2 ** (8 * T.BYTES_PER_ELEMENT) - 1) : 1, out = []; for (let e = 0; e < a.count; e++) { const s = bin.buffer.slice(bin.byteOffset + o + e * st, bin.byteOffset + o + e * st + n * T.BYTES_PER_ELEMENT); out.push(Array.from(new T(s), x => x * k)); } return out; };
  const names = d.skins?.[0]?.joints.map(j => d.nodes[j].name), rest = {}; if (names) acc(d.skins[0].inverseBindMatrices).forEach((m, i) => { rest[names[i]] = rigidInv(m); });
  const meshes = {}, mats = {};
  for (const node of d.nodes) if (node.mesh !== undefined) d.meshes[node.mesh].primitives.forEach((p, k) => {
    const A = p.attributes, P = acc(A.POSITION), N = acc(A.NORMAL), U = A.TEXCOORD_0 !== undefined ? acc(A.TEXCOORD_0) : null, J = A.JOINTS_0 !== undefined ? acc(A.JOINTS_0) : null, W = J && acc(A.WEIGHTS_0), I = acc(p.indices).flat(), name = node.name + (k ? '#' + k : '');
    const v = P.map((q, i) => { const w = {}; if (J) J[i].forEach((j, c) => { if (W[i][c] > 0) w[names[j]] = (w[names[j]] ?? 0) + W[i][c]; }); return { p: q, n: N[i], uv: U ? U[i] : [0, 0], w }; }), t = []; for (let i = 0; i < I.length; i += 3) t.push([I[i], I[i + 1], I[i + 2]]);
    meshes[name] = new Mesh3(v, t); mats[name] = d.materials?.[p.material]?.name;
  });
  return { rest, meshes, mats, get(r) { return Mesh3.merge(...Object.keys(meshes).filter(n => r.test(n) || r.test(mats[n] ?? '')).map(n => meshes[n].clone())); } };
}
