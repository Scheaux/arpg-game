// Builds the heroines and the crypt thrall from CC0 Quaternius parts (see assets-src/quaternius/*/License.txt).
//   node tools/build-characters.mjs [assassin|maid|tace|thrall|guard]   -> public/assets/<name>.glb
// Heads, hands and skin come from the base characters and are re-posed onto each outfit's skeleton. Straps and wraps are cut
// from the body surface itself, so they deform exactly like it.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, unpartition } from '@gltf-transform/functions';
import { Mesh3, V, load, ss } from './lib/mesh.mjs';

const Q = 'assets-src/quaternius/', TAU = Math.PI * 2, only = process.argv[2];
const org = (rest, b) => [rest[b][12], rest[b][13], rest[b][14]];
/** Smooth value noise, deterministic. */
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295 * 2 - 1; };
const noise = (x, y = 0, z = 0) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), L = (a, b, t) => a + (b - a) * t, c = (i, j, k) => hash(X + i, Y + j, Z + k); return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w); };

// ---------- hard-surface helpers ----------
/** Sweeps a closed profile through frames {o,x,y}; profile points are [along x, along y]. */
function sweep(frames, profile, w, closed = false, cap = true) {
  const m = new Mesh3(), n = profile.length, k = frames.length, P = frames.map((f, i) => (typeof profile === 'function' ? profile(i / (k - 1)) : profile).map(([a, b]) => V.add(V.add(f.o, f.x, a), f.y, b)));
  const quad = (a, b, c, d) => { const s = m.v.length; [a, b, c, d].forEach(p => m.v.push({ p: [...p], n: [0, 0, 0], uv: [0, 0], w: { ...w } })); m.t.push([s, s + 1, s + 2], [s, s + 2, s + 3]); };
  for (let i = 0; i < (closed ? k : k - 1); i++) for (let j = 0; j < n; j++) quad(P[i][j], P[i][(j + 1) % n], P[(i + 1) % k][(j + 1) % n], P[(i + 1) % k][j]);
  if (!closed && cap) for (const [R, flip] of [[P[0], 1], [P[k - 1], 0]]) for (let j = 1; j + 1 < n; j++) { const s = m.v.length, T = flip ? [R[0], R[j + 1], R[j]] : [R[0], R[j], R[j + 1]]; T.forEach(p => m.v.push({ p: [...p], n: [0, 0, 0], uv: [0, 0], w: { ...w } })); m.t.push([s, s + 1, s + 2]); }
  // make the winding face outwards
  let vol = 0; for (const [a, b, c] of m.t) vol += V.dot(m.v[a].p, V.cross(m.v[b].p, m.v[c].p)); if (vol < 0) m.t = m.t.map(([a, b, c]) => [a, c, b]);
  for (const [a, b, c] of m.t) { const N = V.norm(V.cross(V.sub(m.v[b].p, m.v[a].p), V.sub(m.v[c].p, m.v[a].p))); for (const i of [a, b, c]) if (!V.len(m.v[i].n)) m.v[i].n = N; }
  return m;
}
const basis = axis => { const a = V.norm(axis), x = V.norm(V.cross(Math.abs(a[1]) > .9 ? [0, 0, 1] : [0, 1, 0], a)); return [x, V.cross(a, x), a]; };
/** An iron band around an axis. rx/ry are the inner radii. */
const band = (o, axis, rx, ry, h, th, w, n = 28) => { const [x, y, a] = basis(axis); return sweep(Array.from({ length: n }, (_, i) => { const t = i / n * TAU, d = V.add(V.add([0, 0, 0], x, Math.cos(t) * rx), y, Math.sin(t) * ry), r = V.norm(d); return { o: V.add(o, d), x: r, y: a }; }), [[0, -h / 2], [th * .7, -h / 2], [th, -h / 2 + th * .3], [th, h / 2 - th * .3], [th * .7, h / 2], [0, h / 2]], w, true); };
const box = (o, [x, y, z], [a, b, c], w) => sweep([-c, c].map(k => ({ o: V.add(o, z, k), x, y })), [[-a, -b], [a, -b], [a, b], [-a, b]], w);
/** Oval chain links from a to b. */
function chain(a, b, w, size = .021, wire = .0042) { const d = V.sub(b, a), L = V.len(d), n = Math.max(1, Math.round(L / (size * 1.35))), [x, y, z] = basis(d), out = []; for (let i = 0; i < n; i++) { const c = V.add(a, z, L * (i + .5) / n), s = i % 2 ? x : y, o = V.cross(s, z); out.push(sweep(Array.from({ length: 12 }, (_, j) => { const t = j / 12 * TAU, p = V.add(V.add(c, z, Math.cos(t) * size), s, Math.sin(t) * size * .62), r = V.norm(V.sub(p, c)); return { o: p, x: r, y: o }; }), Array.from({ length: 6 }, (_, j) => [Math.cos(j / 6 * TAU) * wire, Math.sin(j / 6 * TAU) * wire]), w, true)); } return Mesh3.merge(...out); }
/** A belt pulled tight around a body: rays find the outermost surface, then the loop is tightened so it bridges hollows.
 *  o: centre, x/y: the plane of the loop, arc: [from, to] in radians (omit for a closed belt). */
function belt(m, o, x, y, half, th, arc, n = 72, reach = .5, taut = 30) {
  const N = V.norm(V.cross(x, y)), rows = [-1, 0, 1], closed = !arc, [a0, a1] = arc ?? [0, TAU], hits = [];
  for (let i = 0; i < n; i++) { const t = a0 + (a1 - a0) * i / (closed ? n : n - 1), d = V.norm(V.add(V.add([0, 0, 0], x, Math.cos(t)), y, Math.sin(t))); hits.push(rows.map(k => { const O = V.add(o, N, k * half); let best = 0, w = null; for (const [A, B, C] of m.t) { const a = m.v[A], b = m.v[B], c = m.v[C], e1 = V.sub(b.p, a.p), e2 = V.sub(c.p, a.p), h = V.cross(d, e2), q = V.dot(e1, h); if (Math.abs(q) < 1e-12) continue; const s = V.sub(O, a.p), u = V.dot(s, h) / q; if (u < 0 || u > 1) continue; const g = V.cross(s, e1), v = V.dot(d, g) / q; if (v < 0 || u + v > 1) continue; const l = V.dot(e2, g) / q; if (l > best && l < reach) { best = l; w = Mesh3.lerp(Mesh3.lerp(a, b, u + v > 1e-6 ? u / (u + v + (1 - u - v)) : 0), c, v).w; } } return { l: best, w }; })); hits[i].d = d; }
  const at = i => closed ? hits[(i + n) % n] : hits[Math.max(0, Math.min(n - 1, i))]; for (const h of hits) for (const q of h) if (!q.w) { const g = hits.flat().find(z => z.w); q.w = g.w; q.l = g.l; }
  let R = hits.map(h => Math.max(...h.map(q => q.l))); const pick = (A, i) => closed ? A[(i + n) % n] : A[Math.max(0, Math.min(n - 1, i))];
  for (let s = 0; s < taut; s++) R = R.map((q, i) => Math.max(q, (pick(R, i - 1) + pick(R, i + 1)) / 2)); for (let s = 0; s < 3; s++) R = R.map((q, i) => (q * 2 + pick(R, i - 1) + pick(R, i + 1)) / 4);
  const mesh = new Mesh3(), prof = [[-1, -.004], [-1, th * .6], [-.82, th], [.82, th], [1, th * .6], [1, -.004]], len = TAU * .15; // cross-section of a leather strap
  for (let i = 0; i < n; i++) for (const [k, up] of prof) { const h = at(i), w = {}; for (const j of [-2, -1, 0, 1, 2]) for (const q of at(i + j)) for (const b in q.w) w[b] = (w[b] ?? 0) + q.w[b] / 15; mesh.v.push({ p: V.add(V.add(o, N, k * half), h.d, R[i] + up), n: [0, 0, 0], uv: [i / n * len * 2, k * half * 2], w }); }
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let j = 0; j < 5; j++) { const a = i * 6 + j, b = ((i + 1) % n) * 6 + j; mesh.t.push([a, a + 1, b + 1], [a, b + 1, b]); }
  mesh.normals(); let s = 0; for (let i = 0; i < n; i++) s += V.dot(mesh.v[i * 6 + 2].n, hits[i].d); if (s < 0) { mesh.t = mesh.t.map(([a, b, c]) => [a, c, b]); mesh.normals(); }
  return { mesh, at: t => { const i = Math.round((t - a0) / (a1 - a0) * (n - 1)), v = mesh.v[i * 6 + 2], q = mesh.v[i * 6 + 3]; return { p: Mesh3.lerp(v, q, .5).p, n: hits[i].d, w: v.w }; } };
}
/** Closest surface vertex to a point, optionally in a direction. */
const nearest = (m, p, d) => { let b = null, bd = 1e9; for (const x of m.v) { if (d && V.dot(x.n, d) < .3) continue; const q = V.len(V.sub(x.p, p)); if (q < bd) { bd = q; b = x; } } return b; };
/** Places a prop modelled around the origin (blade along +Y, flat side +Z) onto a surface point, riding that point's weights. */
const place = (m, o, up, out, s, w) => { const z = V.norm(V.add(out, up, -V.dot(out, V.norm(up)))), y = V.norm(up), x = V.cross(y, z), f = p => [0, 1, 2].map(i => x[i] * p[0] + y[i] * p[1] + z[i] * p[2]); const c = m.clone(); for (const q of c.v) { q.p = V.add(o, f(q.p), s); q.n = V.norm(f(q.n)); q.w = { ...w }; } return c; };

// ---------- output ----------
async function write(template, file, parts, extras) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), d = await io.read(template), root = d.getRoot(), skin = root.listSkins()[0], names = skin.listJoints().map(j => j.getName()), buf = root.listBuffers()[0];
  root.listNodes().filter(n => n.getMesh()).forEach(n => n.dispose()); root.listMeshes().forEach(m => m.dispose()); root.listMaterials().forEach(m => m.dispose()); root.listTextures().forEach(t => t.dispose());
  const mesh = d.createMesh('Body'), acc = (type, arr) => d.createAccessor().setType(type).setArray(arr).setBuffer(buf); let tris = 0; const bb = [[9, 9, 9], [-9, -9, -9]];
  for (const [name, m] of Object.entries(parts)) {
    m.compact(); for (const x of m.v) if (x.w.root) { x.w = { ...x.w }; delete x.w.root; } // the library's boots hang on the ground a little: they would stretch when a foot goes up
    const n = m.v.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), C = m.v.some(x => x.c) ? new Uint8Array(n * 4) : null, J = new Uint8Array(n * 4), W = new Float32Array(n * 4);
    m.v.forEach((x, i) => { if (x.p.some(q => !Number.isFinite(q))) throw new Error('bad position in ' + name); P.set(x.p, i * 3); N.set(V.norm(x.n), i * 3); U.set(x.uv, i * 2); if (C && x.c) C.set(x.c.map(q => Math.round(Math.max(0, Math.min(1, q)) * 255)), i * 4); const w = Object.entries(x.w).sort((a, b) => b[1] - a[1]).slice(0, 4), s = w.reduce((a, q) => a + q[1], 0); w.forEach(([b, q], k) => { J[i * 4 + k] = names.indexOf(b); W[i * 4 + k] = q / s; }); x.p.forEach((q, c) => { bb[0][c] = Math.min(bb[0][c], q); bb[1][c] = Math.max(bb[1][c], q); }); });
    const prim = d.createPrimitive().setMaterial(d.createMaterial(name)).setIndices(acc('SCALAR', n > 65535 ? new Uint32Array(m.t.flat()) : new Uint16Array(m.t.flat()))).setAttribute('POSITION', acc('VEC3', P)).setAttribute('NORMAL', acc('VEC3', N)).setAttribute('TEXCOORD_0', acc('VEC2', U)).setAttribute('JOINTS_0', acc('VEC4', J)).setAttribute('WEIGHTS_0', acc('VEC4', W)); if (C) prim.setAttribute('COLOR_0', acc('VEC4', C).setNormalized(true)); mesh.addPrimitive(prim); tris += m.t.length;
  }
  const node = d.createNode('Body').setMesh(mesh).setSkin(skin).setExtras(extras ?? {}), sk = skin.getSkeleton(); (sk?.getParentNode()?.getParentNode?.() ? sk.getParentNode() : root.listScenes()[0]).addChild(node);
  await d.transform(prune({ keepAttributes: true }), unpartition()); await io.write(file, d);
  console.log(file, tris, 'triangles', 'joints', names.length, 'box', bb.map(b => b.map(x => +x.toFixed(2)).join()).join(' .. '), Object.entries(parts).map(([n, m]) => n + ':' + m.t.length).join(' '));
}
/** Pulls a patch taut like stretched cloth: it relaxes, but may never sink closer than `gap` to the surface it lies on. */
function drape(m, gap, times = 30) { const W = m.welds(), o = W.map(g => [...m.v[g[0]].p]), f = m.clone(); f.smooth(.7, 40).normals(); const n = W.map(g => f.v[g[0]].n); for (let s = 0; s < times; s++) { m.smooth(.6); W.forEach((g, i) => { const p = m.v[g[0]].p, d = V.dot(V.sub(p, o[i]), n[i]); if (d < gap) { const q = V.add(p, n[i], gap - d); g.forEach(k => { m.v[k].p = [...q]; }); } }); } return m.normals(); }
const scaleAbout = (m, c, s) => m.each(x => { x.p = x.p.map((q, i) => c[i] + (q - c[i]) * (Array.isArray(s) ? s[i] : s)); });

// ---------- assassin ----------
async function assassin() {
  const R = load(Q + 'outfits/Female_Ranger.gltf'), B = load(Q + 'base/Superhero_Female_FullBody.gltf'), D = load('public/assets/props.glb');
  const outfit = R.get(/MI_Ranger/), rest = R.rest;
  // Head: only what the hood leaves visible, set a little back so the brow stays in shadow.
  const fit = m => scaleAbout(m.repose(B.rest, rest), [0, 1.6, -.06], .95).each(x => { x.p[2] -= .012; });
  const isHead = x => (x.w.Head ?? 0) + (x.w.neck_01 ?? 0) - .5;
  const head = fit(B.get(/Superhero_Female/)).clip(isHead).clip(x => x.p[1] - 1.44), eyes = fit(B.get(/^Eyes/)), brows = fit(B.get(/^Eyebrows/));
  // Face wrap: nose bridge down to the collar, with folds pulled across the face.
  const top = p => 1.606 + .012 * ss(.0, .07, Math.abs(p[0])) - .02 * ss(.02, -.1, p[2]) + .003 * noise(p[0] * 60, 3);
  const wrap = head.clone().clip(x => top(x.p) - x.p[1]).subdivide(); // The cloth hangs from the nose to the chin instead of tracing the lips.
  wrap.move(p => { const k = Math.max(0, Math.min(1, (p[1] - 1.538) / .055)), z = .024 + .024 * k - 13 * p[0] ** 2; return p[1] > 1.53 && p[1] < 1.602 && p[2] > -.01 ? [p[0], p[1], Math.max(p[2], z)] : p; }).normals(); drape(wrap, .003, 24);
  wrap.shell(p => { const s = p[1] * 95 + p[0] * 26 + noise(p[0] * 22, p[1] * 22, p[2] * 22) * 1.7; return .002 + .0032 * (1 - Math.abs(Math.sin(s))) ** 1.5 + .002 * noise(p[0] * 30, p[1] * 30, p[2] * 30); }, .004);
  const skin = head.clip(x => x.p[1] - top(x.p) + .012);
  // Bandolier: a strip of her own torso surface, lifted off the cloth.
  const body = R.get(/Female_Ranger_Body$|Female_Ranger_Body\b(?!_)/);
  const sx = V.norm([.66, -.75, 0]), bandolier = belt(body, [.012, 1.3, -.03], sx, [0, 0, 1], .0155, .006, [-.2, Math.PI - .02]), strap = bandolier.mesh;
  const knives = { Steel: [], Grip: [], Brass: [] }, blade = D.get(/Steel/), grip = D.get(/Grip/);
  const pouch = [];
  for (let i = 0; i < 4; i++) { // throwing knives sit in loops along the strap
    const h = bandolier.at(1.12 + i * .3), out = V.norm([h.n[0], h.n[1] * .3, h.n[2]]), up = V.norm([-.42, -1, 0]), o = V.add(h.p, out, .0035), side = V.norm(V.cross(up, out));
    knives.Steel.push(place(blade, V.add(o, up, -.004), up, out, .34, h.w)); knives.Grip.push(place(grip, V.add(o, up, -.012), up, out, .55, h.w)); pouch.push(box(V.add(o, up, .014), [side, up, V.cross(side, up)], [.0125, .012, .0055], h.w));
  }
  // Two empty sheaths strapped to the thighs.
  const legs = R.get(/Female_Ranger_Legs/), sheaths = [], bands = [];
  for (const [s, bone] of [[1, 'thigh_l'], [-1, 'thigh_r']]) {
    const w = { [bone]: 1 }, at = nearest(legs, [s * .3, .82, -.05], [s, 0, 0]), o = V.add(at.p, [s, 0, 0], .016), up = V.norm([-s * .04, 1, .16]), out = [s, 0, 0], z = V.norm(V.add(out, up, -V.dot(out, up))), x = V.cross(up, z);
    sheaths.push(sweep([[.1, 1.12], [.088, 1.05], [.08, 1], [0, .98], [-.1, .85], [-.17, .6], [-.19, .3]].map(([d, k]) => ({ o: V.add(o, up, d), x: x.map(q => q * k), y: z.map(q => q * k) })), Array.from({ length: 10 }, (_, j) => [Math.cos(j / 10 * TAU) * .026, Math.sin(j / 10 * TAU) * .012]), w));
    for (const h of [.86, .765]) bands.push(belt(legs.clone().clip(x => x.p[0] * s - .001), [s * .082, h, -.045], [1, 0, 0], V.norm([0, .12, 1]), .011, .005, null, 48, .15).mesh);
  }
  await write(Q + 'outfits/Female_Ranger.gltf', 'public/assets/assassin.glb', { Outfit: outfit, Skin: skin, Eyes: eyes, Hair: brows, Wrap: wrap, Strap: Mesh3.merge(strap, ...bands, ...sheaths, ...pouch), Steel: Mesh3.merge(...knives.Steel), Grip: Mesh3.merge(...knives.Grip) });
}

// ---------- maid ----------
/** Relaxes a surface but leaves its open borders where they are. */
function calm(m, k, times) {
  const W = m.welds(), id = new Map(); W.forEach((g, j) => g.forEach(i => id.set(i, j))); const E = new Map(); for (const T of m.t) for (let i = 0; i < 3; i++) { const a = id.get(T[i]), b = id.get(T[(i + 1) % 3]), q = a < b ? a + '_' + b : b + '_' + a; E.set(q, (E.get(q) ?? 0) + 1); }
  const rim = new Set(); for (const [q, c] of E) if (c === 1) q.split('_').forEach(i => rim.add(+i)); const keep = W.map((g, j) => rim.has(j) ? [...m.v[g[0]].p] : null);
  for (let s = 0; s < times; s++) { m.smooth(k); W.forEach((g, j) => { if (keep[j]) for (const i of g) m.v[i].p = [...keep[j]]; }); } return m.normals();
}
/** Only the large connected parts: no buttons, no buckles. */
function whole(m, size = .12) {
  const id = new Int32Array(m.v.length), up = m.welds().map((g, j) => { g.forEach(i => { id[i] = j; }); return j; }), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (const T of m.t) for (const i of T) up[root(id[i])] = root(id[T[0]]);
  const box = new Map(); m.v.forEach((x, i) => { const k = root(id[i]), b = box.get(k) ?? box.set(k, [9, -9]).get(k); b[0] = Math.min(b[0], x.p[1]); b[1] = Math.max(b[1], x.p[1]); }); m.t = m.t.filter(T => { const b = box.get(root(id[T[0]])); return b[1] - b[0] > size; }); return m.compact();
}
/** Cloth is woven in metres, whatever it was cut from. */
const woven = (m, along) => m.each(x => { const [a, b, c] = x.p; x.uv = along ? [a, Math.atan2(c + .08, b - 1.4) * .06] : [Math.atan2(a, c + .04) * .16, b]; });
/** The outermost point of a surface on a ray: how far, and its weights. */
function cast(m, o, d, reach = .5) {
  let l = 0, w = null; for (const [A, B, C] of m.t) { const a = m.v[A], b = m.v[B], c = m.v[C], e1 = V.sub(b.p, a.p), e2 = V.sub(c.p, a.p), h = V.cross(d, e2), q = V.dot(e1, h); if (Math.abs(q) < 1e-12) continue; const s = V.sub(o, a.p), u = V.dot(s, h) / q; if (u < 0 || u > 1) continue; const g = V.cross(s, e1), v = V.dot(d, g) / q; if (v < 0 || u + v > 1) continue; const k = V.dot(e2, g) / q; if (k > l && k < reach) { l = k; w = Mesh3.lerp(Mesh3.lerp(a, b, u + v > 1e-6 ? u / (u + v + (1 - u - v)) : 0), c, v).w; } }
  return { l, w };
}
/** A grid of points as a surface, open or closed around its columns. f(i, j) => {p, w} */
function grid(cols, rows, f, closed) {
  const m = new Mesh3(); for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const { p, w } = f(i, j); m.v.push({ p, n: [0, 0, 0], uv: [i / cols, j / rows], w }); }
  for (let j = 0; j + 1 < rows; j++) for (let i = 0; i < (closed ? cols : cols - 1); i++) { const a = j * cols + i, b = j * cols + (i + 1) % cols; m.t.push([a, a + cols, b], [b, a + cols, b + cols]); }
  return m.normals();
}
async function maid() {
  const R = load(Q + 'outfits/Female_Ranger.gltf'), B = load(Q + 'base/Superhero_Female_FullBody.gltf'), rest = R.rest, j = b => org(rest, b), HEAD = { Head: 1 };
  const fit = m => scaleAbout(m.repose(B.rest, rest), [0, 1.55, -.07], .97), base = fit(B.get(/Superhero_Female/)), part = w => (w.Head ?? 0) + (w.neck_01 ?? 0);
  const head = base.clone().clip(x => part(x.w) - .3).clip(x => x.p[1] - 1.43), eyes = fit(B.get(/^Eyes/)), brows = fit(B.get(/^Eyebrows/));
  // Bare forearms and hands below the rolled sleeves. The hands are the heroic kind and get smaller.
  const arms = base.clone().clip(x => Math.abs(x.p[0]) - .33); for (const s of [1, -1]) { const h = j(s > 0 ? 'hand_l' : 'hand_r'); arms.each(x => { if (x.p[0] * s > 0) { const k = 1 - .16 * ss(-.03, .03, x.p[0] * s - h[0] * s); x.p = [0, 1, 2].map(i => h[i] + (x.p[i] - h[i]) * (i && x.p[0] * s < h[0] * s ? .92 : k)); } }); }
  // Bodice: the ranger's vest, ironed flat, down to the waist.
  const bodice = calm(whole(R.get(/Female_Ranger_Body$/)), .5, 10).clip(x => x.p[1] - 1.06).clip(x => 1.482 - x.p[1] + (x.p[2] < -.08 ? .01 : 0)), torso = bodice.clone();
  // Sleeves: loose, gathered at the shoulder, rolled above the elbow.
  const sleeve = R.get(/Female_Ranger_Arms$/).clip(x => .372 - Math.abs(x.p[0])).subdivide(); sleeve.move((p, n) => { const a = Math.abs(p[0]), puff = .016 * ss(.13, .19, a) + .006 * ss(.24, .34, a), an = Math.atan2(p[2] + .09, p[1] - 1.4); return V.add(p, n, puff + .0035 * Math.sin(an * 9 + noise(a * 20) * 2) * ss(.16, .2, a) + .004 * noise(p[0] * 22, p[1] * 30, p[2] * 30)); }).normals();
  const rolls = []; for (const [s, side] of [['l', 1], ['r', -1]]) { const e = j('lowerarm_' + s), w = { ['upperarm_' + s]: .55, ['lowerarm_' + s]: .45 }; for (const [dx, r, k] of [[-.03, .055, 1], [-.002, .058, 2]]) { const n = 26, o = [e[0] + dx * side, e[1] - .002, e[2] + .012]; rolls.push(sweep(Array.from({ length: n }, (_, i) => { const t = i / n * TAU, q = r + .003 * noise(Math.cos(t) * 2, Math.sin(t) * 2, k); return { o: V.add(o, [side * .004 * noise(Math.cos(t), Math.sin(t), k + 5), Math.cos(t) * q, Math.sin(t) * q]), x: [0, Math.cos(t), Math.sin(t)], y: [1, 0, 0] }; }), Array.from({ length: 8 }, (_, i) => [Math.cos(i / 8 * TAU) * .0085, Math.sin(i / 8 * TAU) * .0175]), w, true)); } }
  // Apron: a bib on the chest, straps over the shoulders and down the back, a band around the waist with a bow behind. What hangs is cloth and is made in the game.
  const over = (o, d) => cast(torso, o, d), wk = { pelvis: .3, spine_01: .7 }, WAIST = 1.12, ground = (rows, up, taut) => { const R = rows.map(q => q.map(h => h.l)); for (let s = 0; s < taut; s++) for (let j = 0; j < R.length; j++) for (let i = 0; i < R[0].length; i++) { const at = (a, b) => R[Math.max(0, Math.min(R.length - 1, a))][Math.max(0, Math.min(R[0].length - 1, b))]; R[j][i] = Math.max(R[j][i], (at(j - 1, i) + at(j + 1, i) + at(j, i - 1) + at(j, i + 1)) / 4); } return (i, j) => { const h = rows[j][i], q = h.w ? h : rows[j].find(x => x.w) ?? rows.flat().find(x => x.w); return { p: V.add(h.o, h.d, R[j][i] + up), w: q.w }; }; };
  const sheet = (cols, rows, ray, up, taut) => { const at = ground(Array.from({ length: rows }, (_, j) => Array.from({ length: cols }, (_, i) => { const [o, d] = ray(i / (cols - 1) * 2 - 1, j / (rows - 1)); return { o, d: V.norm(d), ...over(o, V.norm(d)) }; })), up, taut); return grid(cols, rows, at).shell(.0015, .0015); };
  const bib = sheet(15, 16, (u, k) => [[u * (.078 + .012 * k), 1.352 - (1.352 - WAIST) * k, -.05], [0, 0, 1]], .009, 12);
  const straps = [1, -1].map(s => sheet(4, 34, (u, k) => { const a = -.02 + k * (Math.PI + .02), down = Math.max(0, k - .72) / .28, y = 1.33; return a < Math.PI * .72 ? [[s * (.066 + .008 * Math.sin(a)) + u * .013, y, -.055], [0, Math.sin(a), Math.cos(a)]] : [[s * (.0735 - .032 * down) + u * .013, y + .02 - (y + .02 - WAIST) * down, -.055], [0, Math.max(0, .55 - down * 3), -1]]; }, .006, 2));
  const waist = grid(64, 6, (i, r) => { const t = i / 64 * TAU, d = [Math.sin(t), 0, Math.cos(t)], o = [0, WAIST + .021 - r * .0084, -.03]; return { p: V.add(o, d, over(o, d).l + .0125 + .0015 * Math.sin(r / 5 * Math.PI)), w: { ...wk } }; }, true).shell(.0015, .004), knot = nearest(waist, [0, WAIST, -.4], [0, 0, -1]).p, bow = [];
  for (const s of [1, -1]) bow.push(sweep(Array.from({ length: 15 }, (_, i) => { const t = i / 14 * TAU, c = 1 - Math.cos(t); return { o: V.add(knot, [s * (.006 + .04 * c), -.014 * c + .02 * Math.sin(t), -.012 - .007 * c]), x: [0, 0, 1], y: V.norm([-s * .02 * Math.cos(t), .036 * Math.sin(t), 0]) }; }), [[-.014, -.001], [.014, -.001], [.014, .001], [-.014, .001]], wk));
  bow.push(sweep(Array.from({ length: 8 }, (_, i) => ({ o: V.add(knot, [0, .017 - i * .0049, -.014 - .005 * Math.sin(i / 7 * Math.PI)]), x: [1, 0, 0], y: [0, 0, 1] })), Array.from({ length: 8 }, (_, i) => [Math.cos(i / 8 * TAU) * .012, Math.sin(i / 8 * TAU) * .007]), wk));
  // Turned-down collar.
  const nk = { neck_01: .35, spine_03: .65 }, no = [0, 1.492, -.072], collar = grid(49, 6, (i, r) => { const t = .05 + r * .012 + i / 48 * (TAU - .1 - r * .024), c = Math.cos(t), s = Math.sin(t), k = r / 5, q = cast(head, no, [s, 0, c]).l + .006 + .034 * k + .008 * k * Math.max(0, c) + .004 * Math.sin(k * Math.PI); return { p: V.add(no, [s * q, .012 - .008 * c - (.034 + .008 * Math.max(0, c) + .012 * Math.max(0, -c)) * k * k, c * q]), w: nk }; }).shell(.002, .0015);
  // Cap: grown from the skull, puffed out over hair that is pinned up, gathered into a band with a limp edge.
  const skull = head.clone().clip(x => x.p[1] - 1.5), box3 = skull.v.reduce((a, x) => a.map((q, i) => i < 3 ? Math.min(q, x.p[i]) : Math.max(q, x.p[i - 3])), [9, 9, 9, -9, -9, -9]), c0 = [0, 1.668, (Math.min(...skull.v.filter(x => x.p[1] > 1.64).map(x => x.p[2])) + Math.max(...skull.v.filter(x => x.p[1] > 1.7).map(x => x.p[2]))) / 2];
  const far = d => cast(skull, c0, d).l;
  // how far down from the crown the edge runs: over the forehead in front, over the tops of the ears, to the nape
  const turn = t => { const c = Math.cos(t); return c > 0 ? 1.6 - .66 * c * c : 1.6 + .4 * c * c; }, dirOf = (t, a) => [Math.sin(t) * Math.sin(a), Math.cos(a), Math.cos(t) * Math.sin(a)], N = 112, M = 24;
  const cap = grid(N, M, (i, r) => { const t = i / N * TAU, k = Math.min(1, r / 15), edge = Math.max(0, Math.min(1, (r - 15) / 3)), brim = Math.max(0, r - 18) / 5, a = turn(t) * k * .9 + turn(t) * .1 * edge + .02, d = dirOf(t, a), c = Math.cos(t), back = Math.max(0, -d[2]), pleat = Math.sin(t * 28 + noise(c * 3, Math.sin(t) * 3) * 2.5) + .5 * noise(t * 9, k * 3);
    const puff = edge ? .009 : .011 + .012 * Math.sin(k ** 1.15 * Math.PI) ** .7 + .034 * back * back * Math.sin(k * Math.PI) ** .6 + .012 * (1 - k), p = V.add(c0, d, Math.max(.07, far(d) + puff + .0034 * pleat * ss(.3, .95, k) * (1 - edge))), out = [Math.sin(t), 0, c];
    return { p: V.add(V.add(p, out, .011 * Math.sin(brim * 1.9) + .0065 * pleat * brim), [0, -1, 0], (.024 + .01 * back) * brim - .003 * pleat * brim), w: HEAD }; }, true).shell(.0013, .0013);
  // Hair: what the cap leaves visible of it.
  const hair = skull.clone().subdivide().clip(x => { const d = V.norm(V.sub(x.p, c0)), t = Math.atan2(d[0], d[2]), a = Math.acos(d[1]), c = Math.cos(t), line = c > 0 ? 1.72 - .06 * Math.sin(t) ** 2 - .38 * c ** 4 : 1.98 + .12 * c * c - .32 * Math.exp(-(((Math.abs(t) - 1.66) / .22) ** 2)); return line - a + .02 * noise(t * 14, 3); });
  hair.move((p, n) => V.add(p, n, .0045 + .0016 * noise(p[0] * 170, p[1] * 30, p[2] * 60) + .004 * ss(1.2, .8, Math.acos(Math.min(1, V.norm(V.sub(p, c0))[1]))))).normals(); const locks = [];
  for (const s of [1, -1]) for (const [t, len, th, sway] of [[1.12, .088, .0036, .7], [1.24, .066, .003, 1.6], [.98, .05, .0022, 2.4]]) { const d = dirOf(s * t, 1.6), o = V.add(c0, d, far(d) + .006); locks.push(sweep(Array.from({ length: 12 }, (_, i) => { const k = i / 11; return { o: V.add(o, [s * (.004 * Math.sin(k * 5 + sway) + .003 * k), -len * k, .006 * Math.sin(k * 4 + sway) + .004 * k]), x: [1 - k * .9, 0, 0], y: [0, 0, 1 - k * .9] }; }), Array.from({ length: 6 }, (_, i) => [Math.cos(i / 6 * TAU) * th * .7, Math.sin(i / 6 * TAU) * th * 1.5]), HEAD)); }
  // Her legs are drawn in towards the bone: trousers become stockings, boots lose the bulk that would press through the skirt.
  const slim = k => p => { const s = Math.sign(p[0]) || 1, leg = ss(1.05, .92, p[1]), x = s * .088 * leg, z = -.04 - .035 * ss(.75, .45, p[1]), f = 1 - (1 - k) * ss(.1, .22, p[1]); return [x + (p[0] - x) * f, p[1], z + (p[2] - z) * f]; };
  const stockings = calm(R.get(/Female_Ranger_Legs/).move((p, n) => V.add(p, n, -.014 * ss(.68, .56, p[1]))), .5, 4).move(slim(.62)).normals(), boots = R.get(/Female_Ranger_Feet_Boots/).move(slim(.87)).normals();
  await write(Q + 'outfits/Female_Ranger.gltf', 'public/assets/maid.glb', { Dress: Mesh3.merge(woven(bodice), woven(sleeve, 1), ...rolls.map(m => woven(m, 1))), Linen: Mesh3.merge(...[bib, ...straps, waist, ...bow, collar, cap].map(m => woven(m))), Skin: head, Arms: arms, Eyes: eyes, Hair: Mesh3.merge(brows, hair, ...locks), Stockings: woven(stockings), Boots: boots });
}

// ---------- crypt thrall ----------
async function thrall() {
  const O = load(Q + 'outfits/Male_Peasant.gltf'), B = load(Q + 'base/Superhero_Male_FullBody.gltf'), rest = O.rest, outfit = O.get(/MI_Peasant/);
  const j = b => org(rest, b), axes = {}; // starve the heroic body: pull flesh in towards the bones
  for (const s of ['l', 'r']) { axes['upperarm_' + s] = [j('upperarm_' + s), j('lowerarm_' + s), .7]; axes['lowerarm_' + s] = [j('lowerarm_' + s), j('hand_' + s), .72]; axes['clavicle_' + s] = [j('clavicle_' + s), j('upperarm_' + s), .82]; }
  axes.neck_01 = [j('neck_01'), j('Head'), .76];
  const body = B.get(/MI_Superhero_Male/).repose(B.rest, rest);
  body.move((p, n, w) => {
    let q = [...p]; for (const b in w) { const a = axes[b]; if (a) { const d = V.norm(V.sub(a[1], a[0])), r = V.sub(p, a[0]), perp = V.add(r, d, -V.dot(r, d)); q = V.add(q, perp, w[b] * (a[2] - 1)); } else if (/spine|pelvis/.test(b)) { q[0] += p[0] * -.16 * w[b]; q[2] += (p[2] + .02) * -.22 * w[b]; } }
    const g = (c, r) => Math.exp(-(((Math.abs(p[0]) - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2) / (r * r)));
    const h = w.Head ?? 0; if (h > .3) q = V.add(q, n, -h * (.013 * g([.062, 1.642, .045], .024) + .011 * g([.034, 1.699, .085], .02) + .008 * g([.075, 1.725, .03], .035) - .004 * g([.066, 1.665, .055], .016)));
    return q;
  });
  const inMouth = i => { const p = body.v[i].p; return Math.abs(p[0]) < .031 && p[1] > 1.6 && p[1] < 1.6275 && p[2] > .05 && p[2] < .0845 - 9 * p[0] ** 2; }, mawT = new Set(body.t.filter(t => t.some(inMouth)));
  // Slack jaw: everything below the lip line swings open around the hinge under the ears.
  const H = [1.658, .012], jaw = 15 * Math.PI / 180;
  body.move((p, n, w) => { const h = (w.Head ?? 0) + .5 * (w.neck_01 ?? 0); if (h < .05 || p[2] < H[1] - .01) return p; const ax = Math.abs(p[0]), below = 1.6228 + .0012 * (ax / .028) ** 2 - p[1] + .0012 * n[1], r = .0004 + .034 * ss(.026, .055, ax), k = h * ss(-r, r, below) * ss(H[1] - .01, H[1] + .035, p[2]), a = jaw * k, c = Math.cos(a), s = Math.sin(a), dy = p[1] - H[0], dz = p[2] - H[1]; return [p[0], H[0] + dy * c - dz * s, H[1] + dz * c + dy * s]; });
  body.normals();
  const maw = new Mesh3(body.v, body.t.filter(t => mawT.has(t))).clone().compact(); body.t = body.t.filter(t => !mawT.has(t));
  const keep = body.clip(x => x.p[1] - 1.0); // legs are fully covered
  // Blindfold: two crossing strips around the skull.
  const head = keep.clone().clip(x => (x.w.Head ?? 0) - .5), strip = (y, tilt, roll, h, off, seed) => { const f = x => h * (1 + .22 * noise(x.p[0] * 40, x.p[2] * 40, seed)) - Math.abs(x.p[1] - (y + tilt * x.p[2] + roll * x.p[0])); const m = head.clone().subdivide().clip(x => f(x) + .012); drape(m, .003, 40); return m.clip(f).shell(p => off + .0022 * (1 - Math.abs(Math.sin(p[1] * 260 + p[0] * 30 + noise(p[0] * 30, p[2] * 30, seed) * 2))) ** 1.5, .004); };
  const wrap = Mesh3.merge(strip(1.694, .05, .1, .017, .006, 1), strip(1.706, .02, -.2, .014, .0095, 7));
  // Loose ends of the knot.
  for (const [dx, len, k] of [[.012, .15, 0], [-.014, .105, 1]]) { const o = [dx, 1.7, -.112]; wrap.t.push(); const fr = Array.from({ length: 9 }, (_, i) => { const t = i / 8; return { o: [o[0] + dx * 2 * t + .006 * Math.sin(t * 7 + k), o[1] - len * t, o[2] - .02 * Math.sin(t * 2.4) - .004], x: V.norm([1, .1, .5 * Math.sin(t * 5 + k)]), y: [0, 0, 1] }; }); const m = sweep(fr, [[-.011, -.0012], [.011, -.0012], [.011, .0012], [-.011, .0012]], { Head: 1 }); const c = Mesh3.merge(wrap, m); wrap.v = c.v; wrap.t = c.t; }
  // Irons: a riveted collar with a broken chain, and shackles on both wrists.
  const neck = V.add(j('neck_01'), [0, .012, .022]), nk = { neck_01: .6, spine_03: .4 }, iron = [band(neck, [0, 1, .28], .082, .088, .036, .008, nk, 36)];
  for (const a of [.35, 1.2, 1.94, 2.8, 3.9, 5.5]) { const [x, y] = basis([0, 1, .28]), r = V.add(V.add([0, 0, 0], x, Math.cos(a) * .092), y, Math.sin(a) * .098); iron.push(box(V.add(neck, r), [V.norm(r), V.cross([0, 1, 0], V.norm(r)), [0, 1, 0]], [.004, .005, .005], nk)); }
  const lug = nearest(iron[0], V.add(neck, [0, 0, .2]), [0, 0, 1]).p; iron.push(chain(V.add(lug, [0, -.006, .006]), V.add(lug, [.012, -.125, .022]), nk));
  for (const [s, side] of [['l', 1], ['r', -1]]) { const h = j('hand_' + s), e = j('lowerarm_' + s), a = V.norm(V.sub(h, e)), o = V.add(h, a, -.03), w = { ['lowerarm_' + s]: .5, ['hand_' + s]: .5 }; iron.push(band(o, a, .035, .031, .034, .007, w)); iron.push(box(V.add(o, [0, -.044, 0]), [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [.009, .008, .004], w)); if (side > 0) iron.push(chain(V.add(o, [0, -.05, 0]), V.add(o, [.01, -.15, .004]), w)); }
  const back = nearest(O.get(/Male_Peasant_Body/), [0, 1.24, -.4], [0, 0, -1]).p, front = nearest(O.get(/Male_Peasant_Body/), [-.03, 1.3, .4], [0, 0, 1]).p; console.log('wound', back.map(x => +x.toFixed(3)), 'chest', front.map(x => +x.toFixed(3)));
  await write(Q + 'outfits/Male_Peasant.gltf', 'public/assets/thrall.glb', { Outfit: outfit, Skin: keep, Maw: maw, Wrap: wrap, Iron: Mesh3.merge(...iron) });
}

// ---------- Tace ----------
/** A finer face: narrower jaw and nose, fuller lips, larger eyes. How far each place of her head moves, in rest pose. */
function finer([x, y, z]) {
  const e = (a, w, n) => Math.exp(-(Math.abs(a / w) ** n)), front = ss(-.075, -.02, z); let dx = -x * front * (.1 * ss(1.605, 1.555, y) + .1 * ss(1.565, 1.535, y)), dy = .0025 * front * ss(1.552, 1.535, y), dz = 0;
  dx -= x * .2 * e(x, .02, 4) * ss(.028, .038, z) * e(y - 1.602, .018, 4);
  const lips = e(x, .026, 4) * ss(.018, .03, z) * e(y - 1.5705, .0115, 2); dy += (y - 1.5705) * .42 * lips; dz += .003 * lips * e(x, .016, 2); dx -= x * .08 * lips;
  for (const s of [1, -1]) { const eye = e(x - s * .031, .021, 4) * e(y - 1.6385, .017, 4) * ss(-.03, -.01, z); dx += (x - s * .031) * .07 * eye; dy += (y - 1.6385) * .16 * eye + .0016 * Math.max(-1, Math.min(1, (s * x - .031) / .012)) * eye; }
  return [dx, dy, dz];
}
/** The upper half of the ear narrows into one long point, up, back and out. Also how far along it a place is. */
function elven([x, y, z]) {
  const s = Math.sign(x) || 1, ax = Math.abs(x), up = V.norm([0, .84, -.55]), side = V.norm([0, -.55, -.84]), o = V.sub([0, y, z], [0, 1.626, -.072]);
  const a = V.dot(o, up), b = V.dot(o, side) + .002, on = ss(.0695, .0745, ax) * ss(-.052, -.062, z) * ss(-.104, -.097, z) * ss(1.668, 1.662, y), k = Math.max(0, Math.min(1.12, a / .028)) * on;
  const d = V.add(V.add([0, 0, 0], up, .058 * k ** 1.5), side, -b * Math.min(1, k * 1.08) ** 1.2 * .86); d[2] -= .018 * k ** 2.2; d[0] += s * (.02 * k ** 1.3 + .004 * on); return { d, k };
}
/** The outermost point of a head seen from its middle, in every direction: what hair lies on. A table, because everything asks for it. */
function round(m, c, T = 120, A = 60) {
  const tri = m.t.map(t => t.map(i => V.sub(m.v[i].p, c))), R = new Float32Array(T * (A + 1));
  for (let j = 0; j <= A; j++) for (let i = 0; i < T; i++) { const t = i / T * TAU, a = Math.max(.001, j / A * 2.5), d = [Math.sin(t) * Math.sin(a), Math.cos(a), Math.cos(t) * Math.sin(a)]; let l = 0; for (const [p, q, r] of tri) { const e1x = q[0] - p[0], e1y = q[1] - p[1], e1z = q[2] - p[2], e2x = r[0] - p[0], e2y = r[1] - p[1], e2z = r[2] - p[2], hx = d[1] * e2z - d[2] * e2y, hy = d[2] * e2x - d[0] * e2z, hz = d[0] * e2y - d[1] * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-12) continue; const u = -(p[0] * hx + p[1] * hy + p[2] * hz) / det; if (u < 0 || u > 1) continue; const gx = -(p[1] * e1z - p[2] * e1y), gy = -(p[2] * e1x - p[0] * e1z), gz = -(p[0] * e1y - p[1] * e1x), v = (d[0] * gx + d[1] * gy + d[2] * gz) / det; if (v < 0 || u + v > 1) continue; const k = (e2x * gx + e2y * gy + e2z * gz) / det; if (k > l && k < .3) l = k; } R[j * T + i] = l; }
  return d => { const a = Math.min(2.4999, Math.acos(Math.max(-1, Math.min(1, d[1])))) / 2.5 * A, t = ((Math.atan2(d[0], d[2]) / TAU + 1) % 1) * T, j = Math.floor(a), i = Math.floor(t) % T, u = a - j, v = t - Math.floor(t), at = (y, x) => R[Math.min(A, y) * T + x % T]; return (at(j, i) * (1 - v) + at(j, i + 1) * v) * (1 - u) + (at(j + 1, i) * (1 - v) + at(j + 1, i + 1) * v) * u; };
}
const slerp = (a, b, k) => { const o = Math.acos(Math.max(-1, Math.min(1, V.dot(a, b)))); return o < 1e-4 ? [...a] : V.norm(V.add(V.add([0, 0, 0], a, Math.sin((1 - k) * o)), b, Math.sin(k * o))); };
const curve = (P, n) => Array.from({ length: n }, (_, i) => { const f = i / (n - 1) * (P.length - 1), k = Math.min(P.length - 2, Math.floor(f)), t = f - k, q = j => P[Math.max(0, Math.min(P.length - 1, j))]; return [0, 1, 2].map(c => .5 * (2 * q(k)[c] + (q(k + 1)[c] - q(k - 1)[c]) * t + (2 * q(k - 1)[c] - 5 * q(k)[c] + 4 * q(k + 1)[c] - q(k + 2)[c]) * t * t + (3 * q(k)[c] - q(k - 1)[c] - 3 * q(k + 1)[c] + q(k + 2)[c]) * t ** 3)); });
/** Close-fitting black leather, cut from her own body: a jerkin, trousers, gloves to over the elbow and boots to over the knee, two belts and a strap of knives.
 *  Colours on the points: how far they stand out and are rubbed, how deep they lie, and which part it is: 0 jerkin, .5 trousers, 1 gloves and boots. */
function leathers(R, B, D) {
  const rest = R.rest, j = b => org(rest, b), body = B.get(/Superhero_Female/).repose(B.rest, rest), arm = x => x.p[1] < 1.2 ? -1 : Math.abs(x.p[0]) - (.158 + .1 * (x.p[1] - 1.4));
  const mark = (m, part, rub = () => 0) => m.each(x => { x.c = [rub(x), 0, part, 0]; });
  // The hands are the heroic kind and get smaller
  for (const s of [1, -1]) { const h = j(s > 0 ? 'hand_l' : 'hand_r'); body.move(p => { const a = p[0] * s - h[0] * s; if (p[0] * s < .3) return p; const k = 1 - .14 * ss(-.03, .03, a); return [0, 1, 2].map(i => h[i] + (p[i] - h[i]) * (i ? k : a > 0 ? k : 1)); }); }
  const torso = body.clone().clip(x => .02 - arm(x)).clip(x => x.p[1] - .965).clip(x => 1.5 - x.p[1]).subdivide();
  // Jerkin: stiff leather, laced flat over the chest, and it bridges what is hollow
  torso.move(p => { const f = ss(1.13, 1.2, p[1]) * ss(1.44, 1.36, p[1]); return p[2] > .035 ? [p[0], p[1], p[2] - (p[2] - .035) * .42 * f] : p; });
  { const cols = new Map(), high = (x, y) => { let z = -1; for (const [k, q] of cols.get(Math.round(y / .012)) ?? []) if (Math.abs(k - Math.abs(x)) < .012) z = Math.max(z, q); return z; };
    for (const x of torso.v) if (x.n[2] > .1) { const k = Math.round(x.p[1] / .012); (cols.get(k) ?? cols.set(k, []).get(k)).push([Math.abs(x.p[0]), x.p[2]]); }
    // between the two sides of the chest it is as far out as they are
    torso.move((p, n) => { if (n[2] < .1 || p[1] < 1.14 || p[1] > 1.42) return p; const w = ss(.085, .055, Math.abs(p[0])) * ss(1.14, 1.2, p[1]) * ss(1.42, 1.36, p[1]), z = high(.066, p[1]); return z > p[2] ? [p[0], p[1], p[2] + (z - p[2]) * .8 * w] : p; }); }
  const jerkin = drape(torso.normals().clone(), .0065, 40).clip(x => -arm(x)).clip(x => 1.472 - x.p[1]).clip(x => x.p[1] - 1.05), cut = jerkin.clone(); mark(jerkin, 0, x => arm(x) > -.006 && x.p[1] > 1.2 ? .8 : 0); jerkin.shell(.0022, .004);
  // What hangs from her hips goes along with a thigh only half as far as her skin does
  const hipped = (m, k = () => .5) => m.each(x => { const w = { ...x.w }, q = k(x); for (const b of ['thigh_l', 'thigh_r']) if (w[b]) { w.pelvis = (w.pelvis ?? 0) + w[b] * (1 - q); w[b] *= q; } x.w = w; });
  // Below the waist it goes on as a short coat tail, open in front, longest behind
  const lower = body.clone().clip(x => 1.12 - x.p[1]).clip(x => x.p[1] - .8).clip(x => .3 - Math.abs(x.p[0])), T0 = .2, tail = (() => {
    const C = 60, Rw = 9, L = [], hem = t => { const c = Math.cos(t); return .905 + .045 * ss(-.2, 1, c) + .075 * ss(.8, 1, c); }, y = (i, j) => 1.075 - (1.075 - hem(T0 + (TAU - 2 * T0) * i / (C - 1))) * j / (Rw - 1), dir = i => { const t = T0 + (TAU - 2 * T0) * i / (C - 1); return [Math.sin(t), 0, Math.cos(t)]; };
    const hit = Array.from({ length: Rw }, (_, j) => Array.from({ length: C }, (_, i) => cast(lower, [0, y(i, j), -.035], dir(i)))); let D = hit.map(q => q.map(h => h.l));
    for (let q = 0; q < 14; q++) D = D.map((R, j) => R.map((l, i) => Math.max(l, (R[Math.max(0, i - 1)] + R[Math.min(C - 1, i + 1)]) / 2, j ? D[j - 1][i] : 0)));
    return grid(C, Rw, (i, j) => { const w = {}; for (const k of [-2, -1, 0, 1, 2]) { const h = hit[j][Math.max(0, Math.min(C - 1, i + k))]; for (const b in h.w) w[b] = (w[b] ?? 0) + h.w[b] / 5; } return { p: V.add([0, y(i, j), -.035], dir(i), D[j][i] + .009 + .005 * ss(2, 0, j) + .014 * (j / (Rw - 1)) ** 1.5), w }; });
  })(); hipped(tail, x => .5 + .4 * ss(.99, .91, x.p[1])); mark(tail, 0); tail.v.forEach((x, i) => { const c = i % 60, r = Math.floor(i / 60); if (r === 8 || c === 0 || c === 59) x.c = [.9, 0, 0, 0]; }); tail.shell(.002, .003); const hips0 = tail.clone(); tail.v.forEach(x => { x.uv = [Math.atan2(x.p[0], x.p[2] + .035) * .16, x.p[1]]; });
  // Dark cloth between the jerkin and the gloves
  const sleeves = body.clone().clip(x => arm(x) + .012).clip(x => .36 - Math.abs(x.p[0])).clip(x => x.p[1] - 1.2).subdivide(); sleeves.move((p, n) => { const a = Math.abs(p[0]); return V.add(p, n, .0045 + .003 * Math.sin(a * 190 + 3 * noise(p[1] * 25, p[2] * 25)) * ss(.2, .3, a) + .003 * noise(p[0] * 30, p[1] * 30, p[2] * 30)); }).normals(); const under = sleeves.clone(); woven(sleeves, 1);
  // Two plates on each shoulder
  const plates = []; for (const s of [1, -1]) for (const [a, b, up] of [[.142, .2, .013], [.182, .243, .009]]) { const m = body.clone().clip(x => x.p[1] - 1.36).clip(x => x.p[0] * s - .1).clip(x => .3 - x.p[0] * s).subdivide().subdivide().clip(x => x.p[0] * s - a).clip(x => b - .022 * ((x.p[2] + .075) / .055) ** 2 - x.p[0] * s).clip(x => x.p[1] - 1.392 - .012 * ss(a, b, x.p[0] * s)); m.smooth(.5, 4).normals(); m.move((p, n) => V.add(p, n, up + .004 * ss(b - .02, b, p[0] * s))).normals(); mark(m, 0, x => ss(b - .02, b - .002, x.p[0] * s)); plates.push(m.shell(.0015, .004)); }
  // Gloves, with a cuff that stands off a little
  const gloves = body.clone().clip(x => Math.abs(x.p[0]) - .338); gloves.move((p, n) => V.add(p, n, .0022 + .0055 * ss(.39, .345, Math.abs(p[0])))).normals(); mark(gloves, 1, x => ss(.36, .342, Math.abs(x.p[0]))); gloves.shell(.0012, .004);
  // Trousers
  const legs = body.clone().clip(x => 1.03 - x.p[1]).clip(x => x.p[1] - .5).clip(x => .3 - Math.abs(x.p[0])), trousers = drape(legs, .004, 8); mark(trousers, .5);
  // Boots: a shaft over the knee, on the ranger's feet without their buckles
  const foot = whole(R.get(/Female_Ranger_Feet_Boots/), .1).clip(x => .1 - x.p[1]); foot.move(p => { const s = Math.sign(p[0]), k = 1 - .1 * ss(.08, .2, p[1]); return [s * .084 + (p[0] - s * .084) * k, p[1], -.05 + (p[2] + .05) * k]; }).normals(); mark(foot, 1, x => ss(.03, .012, x.p[1]) * .5);
  const top = p => .66 - .055 * ss(.02, -.1, p[2]), shaft = drape(body.clone().clip(x => .3 - Math.abs(x.p[0])).clip(x => .72 - x.p[1]).clip(x => x.p[1] - .06).subdivide(), .008, 10).clip(x => top(x.p) - x.p[1]).clip(x => x.p[1] - .078); shaft.move((p, n) => V.add(p, n, .006 * ss(.05, 0, top(p) - p[1]) + .006 * ss(.13, .09, p[1]) + .0025 * Math.sin(p[1] * 150 + 2 * noise(p[0] * 30, p[2] * 30)) * ss(.3, .2, p[1]))).normals(); mark(shaft, 1, x => ss(.02, .003, top(x.p) - x.p[1])); shaft.shell(.0015, .004);
  // Belts
  const straps = [], steel = [], grip = [], hips = Mesh3.merge(cut.clone(), hips0), blade = D.get(/Steel/), handle = D.get(/Grip/);
  const buckle = (h, up, w, a = .017, b = .021) => { const z = h.n, y = V.norm(V.add(up, z, -V.dot(up, z))), x = V.cross(y, z), o = V.add(h.p, z, .003); steel.push(sweep([[-a, -b], [a, -b], [a, b], [-a, b]].map(([p, q]) => ({ o: V.add(V.add(o, x, p), y, q), x: V.norm(V.add(V.add([0, 0, 0], x, Math.sign(p)), y, Math.sign(q))), y: z })), [[-.0032, -.0022], [.0032, -.0022], [.0032, .0022], [-.0032, .0022]], w, true), box(V.add(o, x, .004), [y, z, x], [.0016, .0016, a * .8], w)); };
  const waist = belt(cut, [0, 1.085, -.03], [1, 0, 0], [0, 0, 1], .021, .0065, [-1.5 * Math.PI, .5 * Math.PI], 72); straps.push(waist.mesh); buckle(waist.at(-1.5 * Math.PI + .02), [0, 1, 0], { spine_01: .8, pelvis: .2 });
  const lx = V.norm([1, -.2, 0]), low = belt(hips, [0, 1.012, -.035], lx, [0, 0, 1], .0145, .008, [-1.5 * Math.PI, .5 * Math.PI], 72); hipped(low.mesh); straps.push(low.mesh); buckle(low.at(.42 * Math.PI), [0, 1, 0], low.at(.42 * Math.PI).w, .014, .017);
  // A strap of five knives across her chest, three more behind her right hip
  const sx = V.norm([.66, -.75, 0]), chest = belt(cut, [.012, 1.3, -.03], sx, [0, 0, 1], .0165, .006, null, 96, .5, 8), knife = (h, up, k) => { const out = V.norm([h.n[0], h.n[1] * .3, h.n[2]]), o = V.add(h.p, out, .0045), side = V.norm(V.cross(up, out)); steel.push(place(blade, V.add(o, up, -.004 * k), up, out, .34 * k, h.w)); grip.push(place(handle, V.add(o, up, -.012 * k), up, out, .55 * k, h.w)); straps.push(box(V.add(o, up, .014 * k), [side, up, V.cross(side, up)], [.0125 * k, .012 * k, .0055], h.w)); };
  straps.push(chest.mesh); for (let i = 0; i < 5; i++) knife(chest.at(.98 + i * .27), V.norm([-.42, -1, 0]), 1);
  for (let i = 0; i < 3; i++) knife(low.at(-Math.PI * .98 + i * .2), V.norm([-.16, -1, .06]), 1.15);
  // The jerkin closes left of the middle, with six small straps
  for (let i = 0; i < 6; i++) { const y = 1.135 + i * .056, at = cast(cut, [.026, y, -.05], [0, 0, 1]), h = { p: [.026, y, -.05 + at.l], n: [0, 0, 1], w: at.w }; const l = cast(cut, [.004, y, -.05], [0, 0, 1]).l, q = cast(cut, [.05, y, -.05], [0, 0, 1]).l, x = V.norm([.046, 0, q - l]), n = V.norm(V.cross(x, [0, 1, 0])); straps.push(box(V.add(h.p, n, .0045), [x, [0, 1, 0], n], [.024, .0065, .002], at.w)); steel.push(box(V.add(V.add(h.p, n, .0068), x, .008), [x, [0, 1, 0], n], [.0035, .0085, .0016], at.w)); }
  // One sheath on her right thigh
  { const s = -1, w = { thigh_r: 1 }, at = nearest(trousers, [s * .3, .8, -.05], [s, 0, 0]), o = V.add(at.p, [s, 0, 0], .015), up = V.norm([s * .1, 1, .12]), out = [s, 0, 0], z = V.norm(V.add(out, up, -V.dot(out, up))), x = V.cross(up, z);
    straps.push(sweep([[.1, 1.12], [.088, 1.05], [.08, 1], [0, .98], [-.1, .85], [-.17, .6], [-.19, .3]].map(([d, k]) => ({ o: V.add(o, up, d), x: x.map(q => q * k), y: z.map(q => q * k) })), Array.from({ length: 10 }, (_, i) => [Math.cos(i / 10 * TAU) * .026, Math.sin(i / 10 * TAU) * .012]), w));
    for (const h of [.86, .765]) straps.push(belt(trousers.clone().clip(x => x.p[0] * s - .001), [s * .082, h, -.045], [1, 0, 0], V.norm([0, .12, 1]), .011, .005, null, 48, .15).mesh.each(x => { x.w = w; })); }
  return { jerkin: cut, sleeves: under, all: Mesh3.merge(jerkin, sleeves, ...plates, tail, trousers, ...straps).clone(), leather: Mesh3.merge(jerkin, tail, ...plates, gloves, trousers, shaft, foot), cloth: sleeves, straps, steel, grip };
}
/** The raven mantle. What lies on her shoulders and stands around her neck is stiff: every feather goes along with the place it grows from. What hangs down her back swings, and is made in src/fx/Mantle.ts from the points that are left here.
 *  all: everything she wears, neck: the standing collar. */
function plumage(all, neck) {
  const over = Mesh3.merge(all.clone(), neck.clone()).clip(x => x.p[1] - .7).clip(x => .42 - Math.abs(x.p[0])), tops = over.clone().clip(x => x.p[1] - 1.2), body = tops.v;
  let seed = 23; const rnd = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 48271) % 2147483647) / 2147483647);
  /** Which way is out around a place, and what it goes along with: what the places near it agree on */ const about = (p, was, r = .05) => { let n = V.add([0, 0, 0], was, .001); const w = {}; let sum = 0; for (const x of body) { const d = V.len(V.sub(x.p, p)); if (d > r || V.dot(x.n, was) < -.1) continue; const k = (1 - d / r) ** 2; n = V.add(n, x.n, k); sum += k; for (const b in x.w) w[b] = (w[b] ?? 0) + x.w[b] * k; } for (const b in w) w[b] /= sum; return { n: V.norm(n), w: sum ? w : null }; };
  /** A path over her from her neck outwards, a step every cm */
  const H = .01, walk = (t, far) => {
    const d = [Math.sin(t), 0, Math.cos(t)], o = [0, 1.462, -.075], h = cast(tops, o, d, .2); let p = V.add(o, d, h.l), n = V.norm([d[0], .8, d[2]]), T = d, path = [];
    for (let i = 0; i * H <= far; i++) { const q = about(p, n); n = q.n; const c = cast(tops, V.add(p, n, -.05), n, .1); if (c.w) p = V.add(p, n, (c.l - .05) * .7); path.push({ p, n, w: q.w ?? path.at(-1).w });
      // on her shoulder it goes on down the arm, in front and behind down her body
      const arm = ss(.1, .15, Math.abs(p[0])); T = V.add(V.add(T, [Math.sign(d[0]), 0, 0], arm * .5), [0, -1, 0], .12); T = V.norm(V.add(T, n, -V.dot(T, n))); path.at(-1).T = T; p = V.add(p, T, H); }
    return path;
  };
  const feathers = [], SH = [.62, 1, 1, .92, .42], K = SH.length;
  /** One feather along f(0..1) => {p, n, w} */ const feather = (f, wide, tile, cup = .16, turn = 0) => { const q = Array.from({ length: K }, (_, j) => f(j / (K - 1))), m = grid(3, K, (i, j) => { const { p, n, w } = q[j], T = V.sub(q[Math.min(K - 1, j + 1)].p, q[Math.max(0, j - 1)].p), X = V.norm(V.cross(n, T)), N = V.norm(V.cross(T, X)), e = (i - 1) * SH[j]; return { p: V.add(V.add(p, X, e * wide / 2 + turn * (j / (K - 1)) ** 2), N, (i === 1 ? .5 : -.5) * cup * wide), w }; }); m.v.forEach((x, k) => { const i = k % 3, j = Math.floor(k / 3); x.uv = [(tile + .5 + .485 * (i - 1) * SH[j]) / 4, .02 + .96 * j / (K - 1)]; }); feathers.push(m); return m; };
  const mix = (a, b, k) => { const w = {}; for (const q in a) w[q] = (w[q] ?? 0) + a[q] * (1 - k); for (const q in b) w[q] = (w[q] ?? 0) + b[q] * k; return w; };
  // Paths all around, open over her breastbone
  const OPEN = .5, paths = [], N = 120;
  const reach = t => { const q = Math.abs(Math.atan2(Math.sin(t), Math.cos(t))); return q < 1 ? .045 + .06 * ss(OPEN, 1, q) : q < 2.2 ? .105 + .075 * ss(.95, 1.45, q) : .18 - .06 * ss(2.2, 2.6, q); };
  for (let i = 0; i < N; i++) { const t = OPEN + (TAU - 2 * OPEN) * i / (N - 1); paths.push(walk(t, reach(t) + .13)); }
  // Rows from the outside in, so that each lies on the one before
  const rows = [.18, .147, .115, .083, .052, .022]; let count = 0;
  rows.forEach((s0, r) => { let since = 9; const at = i => paths[i][Math.round(s0 / H)];
    for (let i = 0; i < N; i++) { const t = OPEN + (TAU - 2 * OPEN) * i / (N - 1); if (s0 > reach(t)) { since = 9; continue; } since += i ? V.len(V.sub(at(i).p, at(i - 1).p)) : 0; const gap = .03 - .006 * ss(.08, .02, s0); if (since < gap) continue; since = since > 1 ? rnd(0, gap * .5) : since - gap;
      const P = paths[i], j = Math.max(0, Math.round((s0 + rnd(-.006, .006)) / H)), len = (.088 + .27 * s0) * rnd(.9, 1.14), root = P[Math.min(P.length - 1, j)], up = rnd(.8, 1.25), tile = s0 < .06 ? [0, 3, 1, 3][Math.floor(rnd(0, 3.99))] : [0, 1, 1, 0, 3][Math.floor(rnd(0, 4.99))];
      feather(k => { const q = Math.min(P.length - 1.001, j + k * len / H), a = P[Math.floor(q)], b = P[Math.ceil(q)], f = q - Math.floor(q), c = Mesh3.lerp({ ...a, uv: [0, 0] }, { ...b, uv: [0, 0] }, f); return { p: V.add(c.p, c.n, .005 + (.009 + .02 * k) * up), n: c.n, w: mix(root.w, c.w, .6 * k) }; }, (.04 + .06 * s0) * rnd(.9, 1.12), tile, .16, rnd(-.008, .008)); count++; } });
  // Around her upper arms, behind too, where they hang down when she lowers them
  for (const s of [1, -1]) for (const [x0, len] of [[.262, .115], [.232, .115], [.2, .11], [.17, .1]]) for (let a = -.9 + (x0 * 100 % 2) * .15; a < 2.5; a += .4) { const f = a + rnd(-.08, .08), d = [0, Math.cos(f), -Math.sin(f)], L = len * rnd(.88, 1.14), up = rnd(.8, 1.25), q = [0, .25, .5, .75, 1].map(k => { const o = [s * (x0 + k * L), 1.4, -.068], c = cast(all, o, d, .14); return { p: V.add(o, d, (c.w ? c.l : .05) + .004 + (.004 + .022 * k) * up), n: d, w: c.w }; }); for (let k = 1; k < 5; k++) q[k].p = V.add(q[k].p, d, Math.max(0, V.dot(V.sub(q[k - 1].p, q[k].p), d) - .006));
    const root = q.find(h => h.w)?.w; if (!root) continue; feather(k => { const h = q[Math.round(k * 4)]; return { ...h, w: mix(root, h.w ?? root, .6 * k) }; }, .054 * rnd(.9, 1.1), [0, 1, 0, 1, 3][Math.floor(rnd(0, 4.99))], .16, rnd(-.008, .008)); count++; }
  // The collar: feathers that stand up behind and beside her head and bend outwards. In the middle, where her hair falls, there are none
  const nk = { spine_03: .6, neck_01: .4 }; let standing = 0;
  for (const [n, out, tall] of [[11, .016, .72], [13, .006, 1]]) for (const s of [1, -1]) for (let i = 0; i < n; i++) { const q = (i + rnd(.2, .8)) / n, t = s * (1.12 + 1.13 * q), d = [Math.sin(t), 0, Math.cos(t)], o = [0, 1.46, -.075], l = cast(tops, o, d, .2).l + out, len = (.065 + .1 * ss(0, .75, q)) * tall * rnd(.88, 1.12), lean = .62 - .16 * q + rnd(-.08, .08), bend = .62;
    const pts = [{ p: V.add(o, d, l), a: lean }]; for (let j = 1; j <= 12; j++) { const a = lean + bend * (j / 12) ** 1.6, b = pts.at(-1); pts.push({ p: V.add(V.add(b.p, d, Math.sin(a) * len / 12), [0, 1, 0], Math.cos(a) * len / 12), a }); }
    // seen from outside its back is hollow, as a collar's
    feather(k => { const b = pts[Math.round(k * 12)]; return { p: b.p, n: V.add(V.add([0, 0, 0], d, -Math.cos(b.a)), [0, 1, 0], Math.sin(b.a)), w: nk }; }, .036 * rnd(.9, 1.1), [1, 3, 1, 2][Math.floor(rnd(0, 3.99))], .14, rnd(-.006, .006)); standing++; }
  // A chain across her breastbone holds it
  const a = paths[2][4], b = paths[N - 3][4], hang = Array.from({ length: 9 }, (_, i) => { const u = i / 8, x = a.p[0] + (b.p[0] - a.p[0]) * u, y = a.p[1] + (b.p[1] - a.p[1]) * u - .022 * Math.sin(u * Math.PI), c = cast(tops, [x, y, -.05], [0, 0, 1], .3); return [x, y, -.05 + c.l + .009]; }), clasp = [a, b].map(q => { const n = V.norm(V.add(q.n, [0, 0, 1])); return sweep([0, .004, .007].map((h, i) => ({ o: V.add(q.p, n, .016 + h), x: basis(n)[0].map(z => z * [1, .92, .5][i]), y: basis(n)[1].map(z => z * [1, .92, .5][i]) })), Array.from({ length: 14 }, (_, i) => [Math.cos(i / 14 * TAU) * .013, Math.sin(i / 14 * TAU) * .013]), q.w); }), links = []; for (let i = 0; i < 8; i++) links.push(chain(hang[i], hang[i + 1], a.w, .0085, .0017));
  // What swings: a net of points down her back. For each where it lies, which way is out, how far her clothes are below it, and what it goes along with
  const C = 9, D = 10, TOP = 1.375, END = .77, hits = Array.from({ length: D }, (_, j) => Array.from({ length: C }, (_, i) => { const k = j / (D - 1), y = TOP - (TOP - END) * k, t = Math.PI - (1 - i / (C - 1) * 2) * (1.12 + .3 * k), d = [Math.sin(t), 0, Math.cos(t)]; return { y, d, ...cast(over, [0, y, -.035], d, .3) }; })); let F = hits.map(q => q.map(h => h.l));
  for (let q = 0; q < 6; q++) F = F.map((q, j) => q.map((l, i) => { const g = (a, b) => F[Math.max(0, Math.min(D - 1, a))][Math.max(0, Math.min(C - 1, b))]; return Math.max(l, (g(j - 1, i) + g(j + 1, i)) / 2, (g(j, i - 1) + g(j, i + 1)) / 2); }));
  const cm = x => Math.round(x * 1e4) / 1e4, net = { cols: C, rows: D, at: hits.flatMap((q, j) => q.map((h, i) => { const k = j / (D - 1), up = .014 + .05 * Math.min(1, k * 1.3) ** 1.2; let w = {}; for (const [a, b] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]]) w = mix(w, hits[Math.max(0, Math.min(D - 1, j + a))][Math.max(0, Math.min(C - 1, i + b))].w ?? h.w ?? {}, w.x ? .5 : .34); for (const b of ['thigh_l', 'thigh_r']) if (w[b]) { w.pelvis = (w.pelvis ?? 0) + w[b] * .75; w[b] *= .25; } const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 3), sum = top.reduce((a, e) => a + e[1], 0); return { p: V.add([0, h.y, -.035], h.d, F[j][i] + up).map(cm), n: V.norm(V.add(h.d, [0, .15, 0])).map(cm), up: cm(up), w: top.map(([b, e]) => [b, cm(e / sum)]) }; })) };
  console.log(count, 'feathers lie,', standing, 'stand');
  return { feathers: Mesh3.merge(...feathers), steel: [...links, ...clasp], net, paths: paths.flatMap((P, i) => P.filter((_, j) => j * H <= reach(OPEN + (TAU - 2 * OPEN) * i / (N - 1)) + .05)) };
}
async function tace() {
  const R = load(Q + 'outfits/Female_Ranger.gltf'), B = load(Q + 'base/Superhero_Female_FullBody.gltf'), D = load('public/assets/props.glb'), rest = R.rest, HEAD = { Head: 1 };
  const fit = m => scaleAbout(m.repose(B.rest, rest), [0, 1.55, -.07], .97), base = fit(B.get(/Superhero_Female/)), part = w => (w.Head ?? 0) + (w.neck_01 ?? 0);
  const bare = base.clone().clip(x => part(x.w) - .3).clip(x => x.p[1] - 1.43), head = bare.clone().subdivide(), eyes = fit(B.get(/^Eyes/)), brows = fit(B.get(/^Eyebrows/));
  // What is painted on her face: lips, the shadow around her eyes, lashes, and the warmer tips of her ears
  const lid = eyes.clone().subdivide().subdivide().v.map(x => x.p);
  head.each(x => { const [a, b, c] = x.p, q = Math.abs(a), front = c > .02 ? 1 : 0; let near = 1; if (Math.abs(b - 1.638) < .03 && c > -.03) for (const p of lid) near = Math.min(near, V.len(V.sub(p, x.p)));
    x.c = [Math.exp(-((a / .0205) ** 4)) * Math.exp(-(((b - 1.5705 - .0008 * Math.cos(a / .02 * 3)) / Math.max(.002, .0078 - .0045 * (a / .021) ** 2)) ** 4)) * front, c > -.02 ? Math.exp(-(((q - .031) / .022) ** 4)) * Math.exp(-(((b - 1.6385) / .0135) ** 4)) : 0, ss(.0052, .0014, near), elven(x.p).k]; });
  for (const m of [head, eyes, brows]) m.move(p => V.add(p, finer(p)));
  head.move(p => V.add(p, elven(p).d)).normals();
  for (const s of [1, -1]) { const q = brows.v.filter(x => x.p[0] * s > 0), c = [0, 1, 2].map(i => q.reduce((a, x) => a + x.p[i], 0) / q.length); for (const x of q) x.p = x.p.map((p, i) => c[i] + (p - c[i]) * [.94, .5, .95][i]); }
  // Hair lies on her head without the ears, so that they stand out of it
  const c0 = [0, 1.655, -.055], skull = bare.clone(); for (const x of skull.v) if (Math.abs(x.p[0]) > .0675 && x.p[2] < -.02) x.p[0] = Math.sign(x.p[0]) * .0675; const far = round(skull, c0);
  const dirOf = (t, a) => [Math.sin(t) * Math.sin(a), Math.cos(a), Math.cos(t) * Math.sin(a)], on = (d, up) => V.add(c0, d, far(d) + up);
  /** How far down from the crown her hair grows */ const line = t => { const c = Math.cos(t), q = Math.abs(Math.atan2(Math.sin(t), c)); return (c > 0 ? 1.52 - .3 * c ** 3 : 1.95 + .1 * c * c) - .36 * Math.exp(-(((q - 1.72) / .24) ** 2)); };
  /** Where it is combed to: the back of her head, a little to its own side */ const goal = s => V.norm(V.sub([s * .034, 1.672, -.15], c0));
  const vol = a => .0045 + .0075 * Math.sin(Math.min(1, a / 1.1) * Math.PI * .5 + .5);
  const scalp = grid(96, 22, (i, j) => { const t = i / 96 * TAU, k = j / 21, a = Math.max(.004, line(t) * k), d = dirOf(t, a), rim = ss(1, .86, k), part = Math.exp(-((d[0] / .05) ** 2)) * ss(-.2, .3, d[2]); return { p: on(d, .001 + vol(a) * rim * (1 - .55 * part) + .0006 * noise(t * 22, k * 2)), w: HEAD }; }, true);
  scalp.each(x => { const d = V.norm(V.sub(x.p, c0)), g = goal(1), q = [Math.abs(d[0]), d[1], d[2]], s = V.norm(V.cross([0, 1, 0], g)), u = V.cross(g, s); x.uv = [Math.atan2(V.dot(q, s), V.dot(q, u)) * .55, .05 + .28 * Math.acos(Math.max(-1, Math.min(1, V.dot(q, g))))]; });
  scalp.each(x => { x.c = [1, 0, 0, 0]; });
  // Locks on top of it, from the hairline and from the parting back over the ears
  let seed = 11; const rnd = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 48271) % 2147483647) / 2147483647), locks = [];
  const lock = (P, N, wide, tile, v0, v1, w, arch = .22) => { const n = P.length, m = grid(3, n, (i, j) => { const k = j / (n - 1), T = V.sub(P[Math.min(n - 1, j + 1)], P[Math.max(0, j - 1)]), X = V.norm(V.cross(N[j], T)), b = wide(k), e = i - 1; return { p: V.add(V.add(P[j], X, e * b / 2), N[j], e ? -b * arch * .5 : b * arch * .5), w }; }); m.v.forEach((x, q) => { x.uv = [(tile + .04 + .92 * (q % 3) / 2) / 4, v0 + (v1 - v0) * Math.floor(q / 3) / (n - 1)]; }); return m; };
  for (const [k, step, lift, tiles] of [[.985, .115, .0035, [1, 2]], [.8, .15, .006, [0, 1]], [.55, .22, .008, [0, 1]], [.28, .42, .009, [0, 1]]]) for (const s of [1, -1]) for (let t = .05; t < 2.15; t += step) {
    const tt = s * (t + rnd(-.03, .03)), a = line(tt) * k * rnd(.97, 1), d0 = dirOf(tt, a), g = goal(s); g[0] += s * rnd(-.12, .2); const G = V.norm(g), n = 11, P = [], N = [], h = lift + rnd(-.001, .002), ang = Math.acos(V.dot(d0, G)); if (ang < .35) continue;
    for (let i = 0; i < n; i++) { const q = i / (n - 1), over = Math.max(0, q - .8) / .2, d = slerp(d0, G, Math.min(1, q / .84)); d[1] -= .30 * over * over; d[0] += s * .05 * Math.sin(q * Math.PI) * rnd(.6, 1.2); const u = V.norm(d); P.push(on(u, .0012 + (h + .004 * Math.sin(q * Math.PI)) * ss(0, .16, q) + .006 * over)); N.push(u); }
    locks.push(lock(P, N, q => .030 * rnd(.92, 1.08) * (.55 + .45 * ss(0, .18, q)) * (1 - .35 * ss(.6, 1, q)), tiles[Math.floor(rnd(0, 1.999))], .02, .62 + rnd(0, .1), HEAD));
  }
  // One thin braid on each side, from the temple to the back of her head, where a ring holds both
  const knot = on(goal(0), .016), braids = [], ring = [];
  for (const s of [1, -1]) {
    const path = curve([[s * .054, 1.697, .006], [s * .073, 1.697, -.034], [s * .076, 1.692, -.076], [s * .058, 1.684, -.128], [s * .024, 1.676, -.158], [s * .004, 1.672, -.166]].map((p, i) => { const d = V.norm(V.sub(p, c0)); return on(d, i ? .0135 : .004); }), 40), n = path.length, L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + V.len(V.sub(path[i], path[i - 1])));
    for (let b = 0; b < 3; b++) { const C = path.map((p, i) => { const N = V.norm(V.sub(p, c0)), T = V.sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]), X = V.norm(V.cross(N, T)), f = L[i] / .0165 * Math.PI + b * TAU / 3, w = .0062 * ss(0, .04, L[i] + .012); return V.add(V.add(p, X, Math.sin(f) * w), N, Math.sin(2 * f) * w * .42); });
      const m = grid(6, n, (i, j) => { const T = V.norm(V.sub(C[Math.min(n - 1, j + 1)], C[Math.max(0, j - 1)])), N = V.norm(V.sub(C[j], c0)), X = V.norm(V.cross(N, T)), Y = V.cross(T, X), q = i / 6 * TAU, r = .0042 * ss(-.01, .02, L[j]); return { p: V.add(V.add(C[j], X, Math.cos(q) * r), Y, Math.sin(q) * r), w: HEAD }; }, true); m.v.forEach((x, q) => { x.uv = [(q % 6) / 6 * .2 + b * .07, .05 + L[Math.floor(q / 6)] * 3]; x.c = [1, 0, 0, 0]; }); braids.push(m); }
  }
  { const N = V.norm(V.sub(knot, c0)), X = [1, 0, 0], Y = V.cross(N, X), o = V.add(knot, N, .0065);
    ring.push(grid(28, 9, (i, j) => { const t = i / 28 * TAU, q = j / 8 * TAU, d = V.add(V.add([0, 0, 0], X, Math.cos(t)), Y, Math.sin(t)); return { p: V.add(V.add(o, d, .0165 + .0027 * Math.cos(q)), N, .0027 * Math.sin(q)), w: HEAD }; }, true)); }
  // A collar that stands, where the hood was. Its rim bends with her neck, its foot stays with her coat, and there is no neck where it hides it.
  const no = [0, 1.478, -.075], out = [], collar = grid(48, 8, (i, r) => { const t = i / 48 * TAU, h = r / 5, k = Math.min(1, h), c = Math.cos(t), d = [Math.sin(t), 0, c], o = V.add(no, [0, 1, 0], .046 - .066 * h), up = out[r * 48 - 48 + i], at = cast(base, o, d, up ? up.l + .006 : .16), l = up ? Math.min(at.l || 1, up.l + (r > 5 ? -.004 : .004)) : at.l; out[r * 48 + i] = { l, w: up?.w ?? at.w }; const w = { ...out[i].w }; for (const b in w) w[b] *= 1 - k; w.spine_03 = (w.spine_03 ?? 0) + k; return { p: V.add(V.add(o, d, l + .008 + .016 * k * k + .003 * (1 - k) ** 2), [0, 1, 0], -.012 * Math.max(0, c) * (1 - k)), w }; }, true), neckline = collar.clone(); collar.shell(.0018, .0022); woven(collar);
  head.clip(x => x.p[1] - 1.482);
  const { jerkin, sleeves, all, ...worn } = leathers(R, B, D), plumes = plumage(all, neckline);
  // For the hair that moves (src/fx/Hair.ts): how far out her head reaches in every direction with the hair that lies on it, and places all over her shoulders, back and chest that know which way is out
  const crown = round(Mesh3.merge(skull.clone().clip(x => x.p[1] - 1.55), scalp.clone()), c0), HT = 24, HA = 12, cm = x => Math.round(x * 1e4) / 1e4, solid = { mid: c0, turns: HT, downs: HA, far: Array.from({ length: HT * (HA + 1) }, (_, q) => cm(crown(dirOf((q % HT) / HT * TAU, Math.max(.001, Math.floor(q / HT) / HA * 2.5))))), spots: [] };
  const over = Mesh3.merge(jerkin, sleeves, neckline, bare.clone().clip(x => (x.p[2] < -.07 && Math.abs(x.p[0]) < .06 ? 1.605 : 1.535) - x.p[1])).clip(x => x.p[1] - 1.04).clip(x => .31 - Math.abs(x.p[0])).normals(), spots = [];
  // which way is out is what the places around it agree on: hems and seams have edges that look aside
  const mean = over.v.map(x => { let n = [0, 0, 0]; for (const y of over.v) { const d = V.len(V.sub(x.p, y.p)); if (d < .05) n = V.add(n, y.n, 1 - d / .05); } return V.norm(n); }), agree = over.v.filter((x, i) => V.dot(x.n, mean[i]) > .6); over.v.forEach((x, i) => { x.n = mean[i]; });
  // outermost first, so that what lies under something else is left out
  for (const x of agree.slice().sort((a, b) => V.dot(V.sub(b.p, [0, 1.3, -.04]), b.n) - V.dot(V.sub(a.p, [0, 1.3, -.04]), a.n))) if (x.n[1] < .985 && !spots.some(q => V.len(V.sub(q.p, x.p)) < .034)) spots.push(x);
  for (const x of spots) {
    const w = Object.entries(x.w).filter(([b]) => b !== 'root').sort((a, b) => b[1] - a[1]).slice(0, 3), sum = w.reduce((a, q) => a + q[1], 0); // under the mantle: where it lies on her shoulders they are that much further out, and down her back it is the mantle itself that hair lies on
    let near = 1; for (const q of plumes.paths) near = Math.min(near, V.len(V.sub(q.p, x.p))); const back = x.p[2] < -.06 && x.p[1] < 1.39 && Math.abs(x.p[0]) < .17, m = back ? -1 : cm(.024 * ss(.05, .02, near));
    solid.spots.push({ ...(m ? { m } : {}), p: x.p.map(cm), n: x.n.map(cm), w: w.map(([b, q]) => [b, cm(q / sum)]) }); }
  await write(Q + 'outfits/Female_Ranger.gltf', 'public/assets/tace.glb', { Outfit: worn.leather, Cloth: worn.cloth, Skin: head, Eyes: eyes, Brows: brows, Hair: Mesh3.merge(scalp, ...locks, ...braids), Steel: Mesh3.merge(...ring, ...worn.steel), Grip: Mesh3.merge(...worn.grip), Strap: Mesh3.merge(collar, ...worn.straps), Feather: plumes.feathers, Clasp: Mesh3.merge(...plumes.steel) }, { solid, net: plumes.net });
  console.log(spots.length, 'spots');
}
// ---------- the living ----------
/** Everybody else who breathes: the peasant's clothes on the man's body, and what makes somebody of him. */
async function man(name, o) {
  const she = o.she, file = Q + `outfits/${she ? 'Female_Ranger' : 'Male_Peasant'}.gltf`, O = load(file), B = load(Q + `base/Superhero_${she ? 'Female' : 'Male'}_FullBody.gltf`), rest = O.rest, j = b => org(rest, b), HEAD = { Head: 1 }, SIDES = [['l', 1], ['r', -1]];
  const axes = she ? {} : { neck_01: [j('neck_01'), j('Head'), .9] }; if (!she) for (const [s] of SIDES) { axes['upperarm_' + s] = [j('upperarm_' + s), j('lowerarm_' + s), .7]; axes['lowerarm_' + s] = [j('lowerarm_' + s), j('hand_' + s), .74]; axes['clavicle_' + s] = [j('clavicle_' + s), j('upperarm_' + s), .8]; }
  const fit = m => she ? scaleAbout(m.repose(B.rest, rest), [0, 1.55, -.07], .97) : m.repose(B.rest, rest), body = fit(B.get(she ? /Superhero_Female/ : /MI_Superhero_Male/));
  body.move((p, n, w) => { let q = [...p]; for (const b in w) { const a = axes[b]; if (a) { const d = V.norm(V.sub(a[1], a[0])), r = V.sub(p, a[0]), perp = V.add(r, d, -V.dot(r, d)); q = V.add(q, perp, w[b] * (a[2] - 1)); } else if (!she && /spine|pelvis/.test(b)) { q[0] += p[0] * -.17 * w[b]; q[2] += (p[2] + .02) * -.24 * w[b]; } }
    const h = w.Head ?? 0; if (h > .3 && o.gaunt) { const g = (c, r) => Math.exp(-(((Math.abs(p[0]) - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2) / (r * r))); q = V.add(q, n, -h * o.gaunt * (.013 * g([.062, 1.642, .045], .024) + .006 * g([.034, 1.699, .085], .02))); } return q; }).normals();
  // hers is a plain gown over all of her, down to the wrists. Under it is a whole body, or there would be nothing to cut: a little slimmer where the gown lies on it, legs in the same cloth, boots
  const wrist = Math.abs(j('hand_l')[0]) - .03, gown = she && body.clone().clip(x => 1.462 + .03 * ss(.0, -.09, x.p[2]) - x.p[1]).clip(x => wrist - Math.abs(x.p[0])).clip(x => x.p[1] - .95), outfit = she ? gown.smooth(.5, 6).normals().move((p, n) => V.add(p, n, .011 + .006 * ss(.2, .5, Math.abs(p[0])) + .003 * noise(p[0] * 26, p[1] * 26, p[2] * 26))).normals() : O.get(/MI_Peasant/);
  const skin = body.clone().clip(x => x.p[1] - 1.0), skull = body.clone().clip(x => (x.w.Head ?? 0) + (x.w.neck_01 ?? 0) - .5), parts = { ...(she ? { Gown: Mesh3.merge(outfit.clone(), body.clone().clip(x => 1.0 - x.p[1]).clip(x => x.p[1] - .32)), Strap: body.clone().clip(x => .34 - x.p[1]).normals().move((p, n) => V.add(p, n, .01)).normals() } : { Outfit: outfit }), Skin: she ? skin.move((p, n) => V.add(p, n, -.012 * ss(1.43, 1.38, p[1]) * ss(wrist - .03, wrist - .06, Math.abs(p[0])))).normals() : skin, Eyes: fit(B.get(/^Eyes/)), Brows: fit(B.get(/^Eyebrows/)) }, over = (...m) => Mesh3.merge(...m.map(x => x.clone()));
  const worn = she ? { Gown: parts.Gown, Strap: parts.Strap } : {}, put = (k, ...m) => { worn[k] = Mesh3.merge(...(worn[k] ? [worn[k]] : []), ...m); };
  /** Closed solid of revolution about the head: rows of [how far out, how high]; the first and the last lie on the axis. */
  const turned = (c, rx, rz, rows, tilt = 0, n = 32, wave = () => 0) => { const m = grid(n, rows.length, (i, r) => { const t = i / n * TAU, [k, add, y] = rows[r], p = [Math.sin(t) * (rx * k + add), y + wave(t, r), Math.cos(t) * (rz * k + add)]; return { p: V.add(c, [p[0], p[1] - tilt * p[2], p[2]]), w: HEAD }; }, true); m.t = m.t.filter(T => { const [a, b, d] = T.map(i => m.v[i].p); return V.len(V.cross(V.sub(b, a), V.sub(d, a))) > 1e-10; }); let vol = 0; for (const [a, b, d] of m.t) vol += V.dot(V.sub(m.v[a].p, c), V.cross(V.sub(m.v[b].p, c), V.sub(m.v[d].p, c))); if (vol < 0) m.t = m.t.map(([a, b, d]) => [a, d, b]); return m.normals(); };
  /** Something that hangs around the shoulders, from the neck down. */
  const cape = (top, low, lift, flare, under, rows = 7, n = 44) => { const far = [], onto = under.clone().clip(x => .35 - (x.w.Head ?? 0)); return grid(n, rows, (i, r) => { const t = i / n * TAU, h = r / (rows - 1), y = top + (low - top) * h, d = [Math.sin(t), 0, Math.cos(t)], c = cast(onto, [0, y, -.035], d, .24), was = far[(r - 1) * n + i], l = Math.max(c.l, was?.l ?? 0); far[r * n + i] = { l, w: c.w ?? was?.w ?? { spine_03: 1 } }; return { p: [d[0] * (l + lift + flare * h), y + .008 * noise(t * 2, h * 3) * h, -.035 + d[2] * (l + lift + flare * h)], w: far[r * n + i].w }; }, true).shell(.003, .002); };
  /** Cloth that follows the body to the waist and hangs from there, or lies on the robe. */
  const panel = (side, half, top, low, onto, lift, cols = 13, robe) => { const rows = 26, last = []; return grid(cols, rows, (i, r) => { const x = (i / (cols - 1) * 2 - 1) * half * side, y = top + (low - top) * r / (rows - 1), hang = ss(1.0, .9, y); let c = cast(onto, [x * (1 - .25 * ss(1.3, 1.5, y)), y, -.03], [0, 0, side], .3); const was = last[i]; if (robe) { const q = y < 1.02 && cast(robe, [x * 1.12, y, -.03], [0, 0, side], .6); if (q.w) return { p: [x * 1.12, y + (r === rows - 1 ? .006 * noise(x * 30, side) : 0), -.03 + side * (q.l + .009)], w: q.w }; } if (!c.w || y < .98) c = { l: (was?.l ?? .1) + (y < .98 ? .0035 : 0), w: was?.w ?? { spine_02: 1 } }; const l = was ? Math.max(c.l, was.l - .012) : c.l; last[i] = { l, w: c.w }; const k = ss(1.02, .74, y), L = ss(-.07, .07, x), w = {}; for (const b in c.w) w[b] = c.w[b] * (1 - k); w.pelvis = (w.pelvis ?? 0) + k * .42; w.thigh_l = (w.thigh_l ?? 0) + k * .58 * L; w.thigh_r = (w.thigh_r ?? 0) + k * .58 * (1 - L); return { p: [x * (1 + .12 * hang), y + (r === rows - 1 ? .006 * noise(x * 30, side) : 0), -.03 + side * (l + lift + (robe ? .014 * ss(1.14, 1.03, y) : 0) + .006 * hang * Math.sin(x * 34 + side))], w }; }).shell(.003, .002); };
  /** The skirts of a coat, from the belt down, open in front. */
  const skirts = (top, low, gap, flare, onto) => { const n = 46, rows = 14, far = []; return grid(n, rows, (i, r) => { const t = gap + (TAU - 2 * gap) * i / (n - 1), h = r / (rows - 1), y = top + (low - top) * h, d = [Math.sin(t), 0, Math.cos(t)]; if (!r) { const c = cast(onto, [0, top, -.03], d, .35); far[i] = c.l || .17; } const l = far[i] + (o.robe ? .021 : .012) + flare * h + .01 * h * Math.sin(t * 9), x = d[0] * l, k = ss(0, .55, h), L = ss(-.08, .08, x); return { p: [x, y + .01 * noise(t * 5, 1) * h, -.03 + d[2] * l], w: { pelvis: 1 - .62 * k, thigh_l: .62 * k * L, thigh_r: .62 * k * (1 - L) } }; }).shell(.004, .002); };
  const face = p => (p[0] / .058) ** 2 + ((p[1] - (o.face ?? 1.682)) / .078) ** 2 - 1;
  let dressed = over(outfit, skin);
  if (o.coif) { const hood = skull.clone().clip(x => x.p[2] > .0 ? face(x.p) : 1).clip(x => x.p[1] - 1.5); hood.smooth(.5, 2).normals().shell(.007, .003); put('Mail', hood, cape(1.555, 1.39, .012, .012, dressed)); }
  if (o.kettle) put('Iron', turned([0, 1.738, -.004], .1, .124, [[0, 0, .118], [.38, 0, .112], [.7, 0, .09], [.93, 0, .055], [1.02, 0, .01], [1.06, .012, 0], [1.1, .05, -.016], [1.1, .072, -.024], [1.1, .072, -.028], [1.06, .012, -.006], [.98, 0, .006], [.88, 0, .05], [.66, 0, .083], [.36, 0, .105], [0, 0, .111]], .1));
  if (o.hat) put('Felt', turned([0, 1.745, -.008], .099, .122, [[0, 0, o.hat], [.55, 0, o.hat - .004], [.8, 0, o.hat - .022], [.95, 0, .05], [1.03, 0, .004], [1.08, .03, -.004], [1.1, .085, -.016], [1.1, .115, -.03], [1.1, .115, -.036], [1.08, .03, -.012], [.98, 0, -.004], [.88, 0, .045], [.7, 0, o.hat - .03], [0, 0, o.hat - .014]], .12, 36, (t, r) => r > 5 && r < 10 ? .016 * Math.sin(t * 2 + .6) : 0));
  if (o.cap) put('Felt', turned([0, 1.752, -.012], .096, .118, [[0, 0, .083], [.5, .01, .082], [.95, .014, .055], [1.06, .012, .02], [1.05, .009, -.012], [1.0, .002, -.012], [.98, 0, .02], [.86, 0, .05], [.5, 0, .072], [0, 0, .074]], .16, 28, t => .01 * Math.sin(t + .8)));
  if (o.hood) { const h = skull.clone().clip(x => x.p[2] > .01 ? face(x.p) - .1 : 1).clip(x => x.p[1] - 1.5); h.smooth(.6, 5).normals().shell(p => .014 + .008 * ss(1.72, 1.6, p[1]) + .004 * noise(p[0] * 20, p[1] * 20, p[2] * 20), .004); put('Felt', h, cape(1.555, 1.35, .016, .03, dressed)); }
  if (o.beard) { const m = skull.clone().subdivide().clip(x => 1.652 - .35 * Math.max(0, .07 - x.p[2]) * -1 - x.p[1] - (Math.abs(x.p[0]) < .026 && x.p[1] > 1.628 ? .03 : 0)).clip(x => x.p[2] - .008).clip(x => x.p[1] - 1.566); m.shell(p => (.006 + o.beard * ss(1.65, 1.59, p[1])) * (1 + .35 * noise(p[0] * 90, p[1] * 25, p[2] * 60)), .002); put('Beard', m); }
  if (o.mantlet) put('Coat', cape(1.56, 1.27, .014, .05, dressed, 9));
  if (o.scarf) { const c = V.add(j('neck_01'), [0, .02, .016]); put('Tabard', ...[0, 1].map(k => { const [x, y] = basis([0, 1, .3 - k * .2]); return sweep(Array.from({ length: 26 }, (_, i) => { const t = i / 26 * TAU, d = V.add(V.add([0, 0, 0], x, Math.cos(t) * (.082 + k * .008)), y, Math.sin(t) * (.09 + k * .006)), r = V.norm(d); return { o: V.add(V.add(c, [0, k * .03 - .012, 0]), d), x: r, y: [0, 1, 0] }; }), Array.from({ length: 8 }, (_, i) => [Math.cos(i / 8 * TAU) * .015, Math.sin(i / 8 * TAU) * .021]), { neck_01: .5, spine_03: .5 }, true); })); }
  if (o.coat) { put('Coat', skirts(1.0, o.coat, .16, o.flare ?? .1, outfit)); }
  if (o.tabard) put('Tabard', panel(1, .155, 1.46, o.tabard, dressed, .017), panel(-1, .165, 1.47, o.tabard, dressed, .015));
  const robe = o.robe && skirts(1.02, .1, 0, o.flare ?? .13, outfit); if (robe) put('Coat', robe.clone());
  if (o.apron) put('Tabard', panel(1, .16, o.bib ?? 1.36, o.apron, dressed, .012, 13, robe));
  dressed = over(outfit, ...(worn.Tabard ? [worn.Tabard] : []));
  if (o.belt) { const b = belt(dressed.clip(x => x.p[1] - .9).clip(x => 1.2 - x.p[1]).clip(x => .24 - Math.abs(x.p[0])), [0, 1.03, -.02], [1, 0, 0], [0, 0, 1], .019, .006); put('Strap', b.mesh); put('Iron', box([0, 1.03, .03 + cast(dressed, [0, 1.03, 0], [0, 0, 1], .4).l - .018], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [.021, .026, .004], { pelvis: .5, spine_01: .5 })); }
  if (o.sheath) { const w = { pelvis: .55, thigh_l: .45 }, up = V.norm([-.1, 1, .42]), a = [.196, 1.0, -.02], z = V.norm(V.add([1, 0, 0], up, -up[0])), x = V.cross(up, z); put('Strap', sweep([[.03, 1.15], [.02, 1.1], [0, 1], [-.3, .9], [-.62, .7], [-.68, .35]].map(([d, k]) => ({ o: V.add(a, up, d), x: x.map(q => q * k), y: z.map(q => q * k) })), Array.from({ length: 10 }, (_, i) => [Math.cos(i / 10 * TAU) * .029, Math.sin(i / 10 * TAU) * .012]), w)); }
  if (o.bracers) for (const [s, side] of SIDES) { const m = body.clone().clip(x => x.p[0] * side - (Math.abs(j('lowerarm_' + s)[0]) + .06)).clip(x => Math.abs(j('hand_' + s)[0]) - .012 - x.p[0] * side); put('Strap', m.shell(.012, .003)); }
  await write(file, `public/assets/${name}.glb`, { ...parts, ...worn });
}
// ---------- The beast ----------
/** What is left of a Noonwalker who has been bled empty: a man's body, far too strong, with a muzzle, ears, claws and fur, in what remains of his trousers. */
async function beast() {
  const file = Q + 'outfits/Male_Peasant.gltf', O = load(file), B = load(Q + 'base/Superhero_Male_FullBody.gltf'), rest = O.rest, j = b => org(rest, b), HEAD = { Head: 1 }, SIDES = [['l', 1], ['r', -1]];
  const body = B.get(/MI_Superhero_Male/).repose(B.rest, rest), axes = {};
  for (const [s] of SIDES) { axes['lowerarm_' + s] = [j('lowerarm_' + s), j('hand_' + s), 1.22]; axes['upperarm_' + s] = [j('upperarm_' + s), j('lowerarm_' + s), 1.08]; axes['calf_' + s] = [j('calf_' + s), j('foot_' + s), .86]; }
  body.move((p, n, w) => {
    let q = [...p]; for (const b in w) { const a = axes[b]; if (a) { const d = V.norm(V.sub(a[1], a[0])), r = V.sub(p, a[0]), perp = V.add(r, d, -V.dot(r, d)); q = V.add(q, perp, w[b] * (a[2] - 1)); } }
    q = V.add(q, n, .035 * Math.exp(-((p[1] - 1.47) ** 2 / .012 + Math.max(0, p[2] + .02) ** 2 / .004)) * (1 - (w.Head ?? 0))); // a hump between the shoulders
    const x = p[1] - 1.05; if (x > 0 && x < .22) { const k = Math.sin(x / .22 * Math.PI) * .13; q[0] -= p[0] * k; q[2] -= p[2] * k; } // starved around the waist
    const h = (w.Head ?? 0) * ss(.012, .075, p[2]); if (h > 0) { const m = Math.exp(-((p[1] - 1.638) ** 2 / .0017)) * Math.exp(-(p[0] ** 2 / .0016)); q[2] += .075 * h * m; q[1] -= .012 * h * m; q[2] -= .02 * h * ss(1.7, 1.76, p[1]); q[1] += .006 * h * Math.exp(-((p[1] - 1.705) ** 2 / .0002)); } // the muzzle, and a flat brow
    return V.add(q, n, .003 * noise(p[0] * 34, p[1] * 34, p[2] * 34)); }).normals();
  const legs = body.clone().clip(x => 1.0 + .012 * noise(x.p[0] * 30, 1, x.p[2] * 30) - x.p[1]).clip(x => x.p[1] - .52 - .05 * noise(x.p[0] * 22, 3, x.p[2] * 22) - .03 * noise(x.p[0] * 60, 5, x.p[2] * 60)).clip(x => .45 - Math.abs(x.p[0])).smooth(.5, 5).normals().move((p, n) => V.add(p, n, .016 + .012 * ss(.75, .5, p[1]) + .005 * noise(p[0] * 40, p[1] * 18, p[2] * 40))), bare = Mesh3.merge(body.clone().clip(x => x.p[1] - .965), body.clone().clip(x => .61 - x.p[1])); // torn off at the knees
  const seed = (() => { let a = 77; return () => (a = a * 48271 % 2147483647) / 2147483647; })(), bits = [], fur = [], claws = [];
  /** One tuft: three flat sides that run to a point. */
  const tuft = (p, d, out, l, wd, w) => { const x = V.norm(V.cross(d, out)), fr = [0, 1].map(t => ({ o: V.add(V.add(p, d, l * t), out, .012 * Math.sin(t * 2.4) * l / .1 - .004), x: x.map(q => q * (1 - t * .92)), y: out.map(q => q * (1 - t * .9)) })); return sweep(fr, [[-wd, 0], [0, wd * .6], [wd, 0]], w); };
  for (const v of body.v) {
    const [a, b, c] = v.p, h = v.w.Head ?? 0, arm = Math.abs(a) > .24, back = c < .02, thick = h > .5 ? (c < .035 && b > 1.6 ? .5 : b < 1.62 && c < .06 ? .4 : 0) : arm ? (Math.abs(a) < Math.abs(j('hand_l')[0]) - .02 ? .3 : .06) * (b > 1.4 || back ? 1 : .4) : b > 1.24 ? (back ? .62 : b > 1.42 ? .42 : .1) : b > 1.0 ? (back && Math.abs(a) < .1 ? .55 : .06) : b < .5 && b > .1 ? .2 : 0;
    if (seed() > thick * 1.45) continue; const n = v.n, down = arm ? [Math.sign(a) * .8, -.35, -.4] : h > .5 ? [0, -.35, -1] : [a * .8, -1, -.35], d = V.norm(V.add(V.add(down, n, -V.dot(down, n) * .8), n, .32));
    fur.push(tuft(v.p, V.norm(V.add(d, [seed() - .5, seed() - .5, seed() - .5], .4)), n, (h > .5 ? .06 : arm ? .055 : back && b > 1.3 ? .12 : .075) * (.7 + .7 * seed()), .013 + .011 * seed(), v.w)); }
  // ears, swept back
  for (const [, side] of SIDES) { const o = [side * .072, 1.715, -.005], d = V.norm([side * .55, .75, -.6]); bits.push(sweep([0, .5, 1].map(t => ({ o: V.add(o, d, .1 * t), x: V.norm([0, .3, 1]).map(q => q * (1 - t * .93)), y: [side * (1 - t * .8), 0, 0] })), [[-.022, 0], [0, .008], [.022, 0], [0, -.004]], HEAD)); }
  // claws on every finger, and teeth
  for (const [s, side] of SIDES) for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb']) { const a = j(`${f}_03_${s}`), b = j(`${f}_02_${s}`), d = V.norm(V.add(V.sub(a, b), [0, -.004, 0])), k = f === 'thumb' ? .8 : 1; claws.push(sweep([0, .3, .65, 1].map(t => ({ o: V.add(V.add(a, d, .012 + .075 * k * t), [0, -.03 * t * t, 0]), x: [0, 0, 1 - t * .93], y: [0, 1 - t * .9, 0] })), Array.from({ length: 6 }, (_, i) => [Math.cos(i / 6 * TAU) * .0065, Math.sin(i / 6 * TAU) * .0085]), { [`${f}_03_${s}`]: 1 })); }
  for (const [, side] of SIDES) for (const [x, y, l] of [[.017, 1.63, -.02], [.021, 1.612, .017]]) claws.push(sweep([0, .5, 1].map(t => ({ o: [side * x, y + l * t, .148 - x * .6], x: [1 - t * .9, 0, 0], y: [0, 0, 1 - t * .9] })), [[-.003, 0], [0, .003], [.003, 0], [0, -.003]], HEAD));
  // the band the Chalice put on him
  const a = V.norm(V.sub(j('hand_l'), j('lowerarm_l'))), iron = band(V.add(j('hand_l'), a, -.035), a, .043, .038, .036, .006, { lowerarm_l: .5, hand_l: .5 });
  await write(file, 'public/assets/beast.glb', { Outfit: legs, Skin: bare, Beard: Mesh3.merge(...bits, ...fur), Horn: Mesh3.merge(...claws), Iron: iron, Eyes: B.get(/^Eyes/).repose(B.rest, rest) });
}

const guard = () => man('guard', { coif: 1, kettle: 1, tabard: .66, belt: 1, sheath: 1, bracers: 1 });
const keeper = () => man('keeper', { hat: .1, beard: .055, gaunt: .5, coat: .42, flare: .04, scarf: 1, belt: 1 }), hangman = () => man('hangman', { hood: 1, apron: .5, bib: 1.38, belt: 1, bracers: 1 }), inquisitor = () => man('inquisitor', { hat: .14, gaunt: .8, coat: .34, flare: .02, mantlet: 1, belt: 1, sheath: 1, bracers: 1 });
const clerk = () => man('clerk', { cap: 1, gaunt: 1, robe: 1, belt: 1 }), lookout = () => man('lookout', { cap: 1, scarf: 1 }), oldwoman = () => man('oldwoman', { she: 1, flare: .145, hood: 1, robe: 1, apron: .3, gaunt: 1.3, face: 1.632 }), locksmith = () => man('locksmith', { she: 1, flare: .145, robe: 1, apron: .5, bib: 1.36, belt: 1, hood: 1, face: 1.632 });
const farmer = () => man('farmer', { hat: .08, coat: .55, beard: .03 }), pilgrim = () => man('pilgrim', { hood: 1, robe: 1, flare: .16, belt: 1 }), widow = () => man('widow', { she: 1, hood: 1, robe: 1, mantlet: 1, face: 1.632 });
const all = { beast, assassin, maid, tace, thrall, guard, keeper, hangman, inquisitor, clerk, lookout, oldwoman, locksmith, farmer, pilgrim, widow }; await Promise.all(Object.keys(all).filter(n => !only || n === only).map(n => all[n]()));
