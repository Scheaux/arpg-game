// Builds the assassin and the crypt thrall from CC0 Quaternius parts (see assets-src/quaternius/*/License.txt).
//   node tools/build-characters.mjs [assassin|thrall]   -> public/assets/{assassin,thrall}.glb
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
function belt(m, o, x, y, half, th, arc, n = 72, reach = .5) {
  const N = V.norm(V.cross(x, y)), rows = [-1, 0, 1], closed = !arc, [a0, a1] = arc ?? [0, TAU], hits = [];
  for (let i = 0; i < n; i++) { const t = a0 + (a1 - a0) * i / (closed ? n : n - 1), d = V.norm(V.add(V.add([0, 0, 0], x, Math.cos(t)), y, Math.sin(t))); hits.push(rows.map(k => { const O = V.add(o, N, k * half); let best = 0, w = null; for (const [A, B, C] of m.t) { const a = m.v[A], b = m.v[B], c = m.v[C], e1 = V.sub(b.p, a.p), e2 = V.sub(c.p, a.p), h = V.cross(d, e2), q = V.dot(e1, h); if (Math.abs(q) < 1e-12) continue; const s = V.sub(O, a.p), u = V.dot(s, h) / q; if (u < 0 || u > 1) continue; const g = V.cross(s, e1), v = V.dot(d, g) / q; if (v < 0 || u + v > 1) continue; const l = V.dot(e2, g) / q; if (l > best && l < reach) { best = l; w = Mesh3.lerp(Mesh3.lerp(a, b, u + v > 1e-6 ? u / (u + v + (1 - u - v)) : 0), c, v).w; } } return { l: best, w }; })); hits[i].d = d; }
  const at = i => closed ? hits[(i + n) % n] : hits[Math.max(0, Math.min(n - 1, i))]; for (const h of hits) for (const q of h) if (!q.w) { const g = hits.flat().find(z => z.w); q.w = g.w; q.l = g.l; }
  let R = hits.map(h => Math.max(...h.map(q => q.l))); const pick = (A, i) => closed ? A[(i + n) % n] : A[Math.max(0, Math.min(n - 1, i))];
  for (let s = 0; s < 30; s++) R = R.map((q, i) => Math.max(q, (pick(R, i - 1) + pick(R, i + 1)) / 2)); for (let s = 0; s < 3; s++) R = R.map((q, i) => (q * 2 + pick(R, i - 1) + pick(R, i + 1)) / 4);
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
async function write(template, file, parts) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), d = await io.read(template), root = d.getRoot(), skin = root.listSkins()[0], names = skin.listJoints().map(j => j.getName()), buf = root.listBuffers()[0];
  root.listNodes().filter(n => n.getMesh()).forEach(n => n.dispose()); root.listMeshes().forEach(m => m.dispose()); root.listMaterials().forEach(m => m.dispose()); root.listTextures().forEach(t => t.dispose());
  const mesh = d.createMesh('Body'), acc = (type, arr) => d.createAccessor().setType(type).setArray(arr).setBuffer(buf); let tris = 0; const bb = [[9, 9, 9], [-9, -9, -9]];
  for (const [name, m] of Object.entries(parts)) {
    m.compact(); const n = m.v.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), J = new Uint8Array(n * 4), W = new Float32Array(n * 4);
    m.v.forEach((x, i) => { if (x.p.some(q => !Number.isFinite(q))) throw new Error('bad position in ' + name); P.set(x.p, i * 3); N.set(V.norm(x.n), i * 3); U.set(x.uv, i * 2); const w = Object.entries(x.w).sort((a, b) => b[1] - a[1]).slice(0, 4), s = w.reduce((a, q) => a + q[1], 0); w.forEach(([b, q], k) => { J[i * 4 + k] = names.indexOf(b); W[i * 4 + k] = q / s; }); x.p.forEach((q, c) => { bb[0][c] = Math.min(bb[0][c], q); bb[1][c] = Math.max(bb[1][c], q); }); });
    mesh.addPrimitive(d.createPrimitive().setMaterial(d.createMaterial(name)).setIndices(acc('SCALAR', n > 65535 ? new Uint32Array(m.t.flat()) : new Uint16Array(m.t.flat()))).setAttribute('POSITION', acc('VEC3', P)).setAttribute('NORMAL', acc('VEC3', N)).setAttribute('TEXCOORD_0', acc('VEC2', U)).setAttribute('JOINTS_0', acc('VEC4', J)).setAttribute('WEIGHTS_0', acc('VEC4', W))); tris += m.t.length;
  }
  const node = d.createNode('Body').setMesh(mesh).setSkin(skin), sk = skin.getSkeleton(); (sk?.getParentNode()?.getParentNode?.() ? sk.getParentNode() : root.listScenes()[0]).addChild(node);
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
await Promise.all([only !== 'thrall' && assassin(), only !== 'assassin' && thrall()]);
