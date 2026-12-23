// Checks the slicer on the real thrall in real poses. Needs no browser, graphics card or dev server.
//   node tools/check-slice.mjs [cuts] [--shots]   -> with --shots also draws .shots/slice.png
// Times the slicer first, on its own, then shares the checks out over a few processes.
import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const COUNT = +(process.argv.slice(2).find(a => /^\d+$/.test(a)) ?? 500), SHOTS = process.argv.includes('--shots'), PART = process.argv.find(a => a.startsWith('--part='))?.slice(7).split('/');
let bad = 0; const ok = (n, c, d = '') => { console.log(c ? 'PASS' : 'FAIL', n, d); if (!c) bad++; };
if (!PART) {
  const run = part => new Promise(done => { const p = spawn(process.execPath, [fileURLToPath(import.meta.url), String(COUNT), '--part=' + part, ...SHOTS ? ['--shots'] : []], { stdio: ['ignore', 'pipe', 'inherit'] }); let out = ''; p.stdout.on('data', x => out += x); p.on('close', code => { const [text, json] = out.split('@@'); process.stdout.write(text); if (code) bad++; done(json && JSON.parse(json)); }); });
  await run('speed'); const n = Math.max(1, Math.min(4, os.availableParallelism() - 1)), [, ...R] = await Promise.all([run('named'), ...Array.from({ length: n }, (_, i) => run(`random/${i}/${n}`))]);
  if (R.some(r => !r)) ok('all parts finished', false); else {
    const sum = k => R.reduce((s, r) => s + r[k], 0), max = k => Math.max(...R.map(r => r[k])), worst = k => R.reduce((a, b) => b[k] > a[k] ? b : a);
    ok(`${sum('done')} random cuts: no invalid numbers`, sum('done') === COUNT && !sum('nan'), `${sum('nan')}; ${sum('pieces')} pieces, ${sum('none')} cuts separated nothing`); ok('no open wounds', !sum('open'), `${sum('open')} open edges`); ok('weights total 1', max('weight') < 1e-5, max('weight').toExponential(1)); ok('normals have length 1', max('norm') < 1e-3, max('norm').toExponential(1));
    ok('the same cut gives the same result', !sum('again') && sum('repeats') > 0, `${sum('again')} of ${sum('repeats')} differ`); ok('surface area is kept', max('area') < 1e-3, `${(max('area') * 100).toFixed(4)}% at worst (${worst('area').areaAt})`); ok('volume is kept', max('vol') < 1e-3, `${(max('vol') * 100).toFixed(4)}%`); ok('nothing sticks out past the cut', max('side') < 1e-3, `${(max('side') * 1000).toFixed(2)} mm`);
    ok('wounds rarely fold over themselves', sum('over') <= COUNT * .02, `${sum('over')} by more than 2%${R.map(r => r.overAt).join('')}`);
  }
  process.exit(bad ? 1 : 0);
}
const vite = await createServer({ server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const [{ prepare, slice, fill, FLESH, SEAL }, { ClipBank, Pose }, { Rig }, { GLTFLoader }] = await Promise.all(['/src/gore/slice.ts', '/src/anim/pose.ts', '/src/anim/Rig.ts', 'three/addons/loaders/GLTFLoader.js'].map(f => vite.ssrLoadModule(f)));

// ---------- the thrall ----------
globalThis.self ??= globalThis; const read = f => { const b = fs.readFileSync(new URL('../public/assets/' + f, import.meta.url)); return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); };
const [clips, thrall] = await Promise.all([read('enemy_and_clips.glb'), read('thrall.glb')]), bank = new ClipBank(clips.scene, clips.animations), rig = new Rig(thrall.scene, bank);
const names = rig.meshes[0].skeleton.bones.map(b => b.name), pelvis = names.indexOf('pelvis'), legs = new Set(names.flatMap((n, i) => /^(thigh|calf|foot|ball)/.test(n) ? [i] : []));
const parts = rig.meshes.map(m => { const g = m.geometry, a = n => { const A = g.attributes[n], z = A.itemSize, o = new Float32Array(A.count * z); for (let i = 0; i < A.count; i++) for (let k = 0; k < z; k++) o[i * z + k] = A.getComponent(i, k); return o; }; /* the glb interleaves them */ return { mat: m.material.name, pos: a('position'), nor: a('normal'), uv: a('uv'), joint: a('skinIndex'), weight: a('skinWeight'), index: g.index.array }; });
const t0 = performance.now(), whole = prepare(parts, ['Skin', 'Maw'], legs), t1 = performance.now(); if (PART[0] === 'speed') console.log(`INFO prepare ${(t1 - t0).toFixed(0)} ms once per character, ${whole.mat.length} triangles, ${whole.rep.length} places, ${whole.mat.filter(m => whole.mats[m] === SEAL).length} hidden`);
const poseAt = (clip, t) => { const p = new Pose(bank.bones.length); bank.sample(clip, t, false, p); rig.apply(p); const S = rig.meshes[0], out = new Float32Array(names.length * 16), M = S.matrixWorld.clone(); S.skeleton.bones.forEach((b, i) => M.multiplyMatrices(b.matrixWorld, S.skeleton.boneInverses[i]).multiply(S.bindMatrix).toArray(out, i * 16)); return out; };
const poses = [['Zombie_Idle_Loop', 0], ['Zombie_Idle_Loop', 1.3], ['Zombie_Walk_Fwd_Loop', .3], ['Zombie_Walk_Fwd_Loop', .9], ['Zombie_Scratch', .7], ['Hit_Chest', .1], ['Hit_Knockback', .3], ['Death01', .5], ['Death01', 1.1], ['Death01', 2]].map(([c, t]) => ({ name: c + ' ' + t, m: poseAt(c, t) }));

// ---------- measuring ----------
const place = (b, m) => { const n = b.weld.length, o = new Float64Array(n * 3); for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) { const s = b.weight[v * 4 + k]; if (!s) continue; const j = b.joint[v * 4 + k] * 16, x = b.pos[v * 3], y = b.pos[v * 3 + 1], z = b.pos[v * 3 + 2]; for (let e = 0; e < 3; e++) o[v * 3 + e] += s * (m[j + e] * x + m[j + 4 + e] * y + m[j + 8 + e] * z + m[j + 12 + e]); } return o; };
const cross = (P, a, b, c) => { const u = [0, 1, 2].map(k => P[b * 3 + k] - P[a * 3 + k]), v = [0, 1, 2].map(k => P[c * 3 + k] - P[a * 3 + k]); return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };
/** Surface area by material, without belts and irons: those are filled in their own material when cut. */
const areas = (b, P) => { const o = {}; for (let t = 0; t < b.mat.length; t++) { if (b.shells[b.shell[t]].solid > 0) continue; const n = b.mats[b.mat[t]]; o[n] = (o[n] ?? 0) + Math.hypot(...cross(P, b.tri[t * 3], b.tri[t * 3 + 1], b.tri[t * 3 + 2])) / 2; } return o; };
const volume = (b, P) => { let s = 0; for (let t = 0; t < b.mat.length; t++) if (b.shells[b.shell[t]].solid === 0) { const [i, j, k] = [b.tri[t * 3], b.tri[t * 3 + 1], b.tri[t * 3 + 2]], c = cross(P, i, j, k); s += (P[i * 3] * c[0] + P[i * 3 + 1] * c[1] + P[i * 3 + 2] * c[2]) / 6; } return s; };
/** Edges of the solids that are not matched by the same edge in the other direction: 0 means closed, with nothing hollow showing. */
const gaps = b => { const E = new Map(), W = b.rep.length; for (let t = 0; t < b.mat.length; t++) if (b.shells[b.shell[t]].solid >= 0) for (let k = 0; k < 3; k++) { const p = b.weld[b.tri[t * 3 + k]], q = b.weld[b.tri[t * 3 + (k + 1) % 3]], key = Math.min(p, q) * W + Math.max(p, q); E.set(key, (E.get(key) ?? 0) + (p < q ? 1 : -1)); } let n = 0; for (const v of E.values()) if (v) n++; return n; };
const bytes = r => r && r.map(p => ['pos', 'nor', 'uv', 'joint', 'weight', 'weld', 'tri', 'mat', 'anchor'].map(k => Buffer.from(p.body[k].buffer).toString('latin1')).join('|')).join('#');
let seed = 7; const rnd = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const through = (p, n) => { const l = Math.hypot(...n); n = n.map(x => x / l); return { n, d: n[0] * p[0] + n[1] * p[1] + n[2] * p[2] }; };

// ---------- checks ----------
const S = { done: 0, repeats: 0, nan: 0, open: 0, weight: 0, area: 0, areaAt: '', again: 0, side: 0, norm: 0, vol: 0, over: 0, overAt: '', none: 0, pieces: 0 };
function inspect(src, m, cut, r, tag) {
  const P0 = place(src, m), A0 = areas(src, P0), sum = {}; let vol = 0;
  for (const { body: b, side } of r) {
    for (const k of ['pos', 'nor', 'uv', 'weight']) for (const x of b[k]) if (!Number.isFinite(x)) S.nan++;
    for (let v = 0; v < b.weld.length; v++) { S.weight = Math.max(S.weight, Math.abs(1 - b.weight[v * 4] - b.weight[v * 4 + 1] - b.weight[v * 4 + 2] - b.weight[v * 4 + 3])); S.norm = Math.max(S.norm, Math.abs(1 - Math.hypot(b.nor[v * 3], b.nor[v * 3 + 1], b.nor[v * 3 + 2]))); }
    S.open += gaps(b); const P = place(b, m), A = areas(b, P); for (const k in A) sum[k] = (sum[k] ?? 0) + A[k]; vol += volume(b, P);
    if (side) { const seen = new Uint8Array(b.weld.length); for (let t = 0; t < b.mat.length; t++) if (!b.shells[b.shell[t]].whole) for (let k = 0; k < 3; k++) seen[b.tri[t * 3 + k]] = 1; for (let v = 0; v < seen.length; v++) if (seen[v]) { const h = -side * (P[v * 3] * cut.n[0] + P[v * 3 + 1] * cut.n[1] + P[v * 3 + 2] * cut.n[2] - cut.d); S.side = Math.max(S.side, h); } }
  }
  const a = Object.keys(A0).filter(k => k === 'Skin' || k === 'Outfit' || k === 'Maw').reduce((s, k) => [s[0] + A0[k], s[1] + (sum[k] ?? 0)], [0, 0]), e = Math.abs(a[1] / a[0] - 1); if (e > S.area) { S.area = e; S.areaAt = tag; } S.vol = Math.max(S.vol, Math.abs(vol / volume(src, P0) - 1));
  // the filled wound, triangle by triangle, against the outline's own area: more means it folds over itself
  const f = (sum[FLESH] ?? 0) - (A0[FLESH] ?? 0), w = r.flatMap(p => p.wounds).reduce((s, x) => s + x.area, 0); if (w > 1e-3) { S.over += Math.abs(f / w - 1) > .02 ? 1 : 0; if (Math.abs(f / w - 1) > .02) S.overAt += `\n     ${tag}: ${(f * 1e4).toFixed(1)} of ${(w * 1e4).toFixed(1)} cm2`; }
}
/** Random cut number i, through a random spot in or on the body. Always the same for the same i. */
const random = i => { seed = 7 + i * 7919; const p = poses[i % poses.length], P = p.P ??= place(whole, p.m), v = Math.floor(rnd() * whole.weld.length) * 3, q = Math.floor(rnd() * whole.weld.length) * 3, s = rnd() * .5, z = 2 * rnd() - 1, a = rnd() * 6.2832, r = Math.sqrt(1 - z * z); return [p, through([0, 1, 2].map(k => P[v + k] + (P[q + k] - P[v + k]) * s), [r * Math.cos(a), z, r * Math.sin(a)])]; };
if (PART[0] === 'speed') {
  const cuts = Array.from({ length: 100 }, (_, i) => random(i)), ms = []; for (let k = 0; k < 3; k++) for (const [p, cut] of cuts) { const t = performance.now(); slice(whole, p.m, cut, pelvis); ms.push(performance.now() - t); }
  const base = []; { const n = whole.rep.length, o = new Float64Array(n * 3), B = poses[0].m, { pos: P, joint: J, weight: W } = whole, bare = () => { for (let v = 0; v < n; v++) { const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; let X = 0, Y = 0, Z = 0; for (let k = v * 4; k < v * 4 + 4; k++) { const s = W[k], b = J[k] * 16; X += s * (B[b] * x + B[b + 4] * y + B[b + 8] * z); Y += s * (B[b + 1] * x + B[b + 5] * y + B[b + 9] * z); Z += s * (B[b + 2] * x + B[b + 6] * y + B[b + 10] * z); } o[v * 3] = X; o[v * 3 + 1] = Y; o[v * 3 + 2] = Z; } }; for (let i = 0; i < 200; i++) { const t = performance.now(); bare(); base.push(performance.now() - t); } }
  const at = (a, f) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * f)].toFixed(1), warm = ms.slice(100); console.log(`INFO cut takes median ${at(warm, .5)} ms, p95 ${at(warm, .95)}, slowest ${at(warm, 1)}; very first ${ms[0].toFixed(0)}. Budget 4 ms on the laptop. For scale, only posing the body takes ${at(base.slice(50), .5)} ms on this machine`); await vite.close(); process.exit(0);
}
if (PART[0] === 'random') {
  for (let i = +PART[1]; i < COUNT; i += +PART[2]) { const [p, cut] = random(i), R = slice(whole, p.m, cut, pelvis); S.done++; if (!R) { S.none++; continue; } S.pieces += R.length; if ((i / PART[2] | 0) % 5 === 0) { S.repeats++; if (bytes(R) !== bytes(slice(whole, p.m, cut, pelvis))) S.again++; } inspect(whole, p.m, cut, R, `cut ${i}, ${p.name}`); }
  await new Promise(r => process.stdout.write('@@' + JSON.stringify(S), r)); await vite.close(); process.exit(0);
}
ok('the prepared body is one closed solid', gaps(whole) === 0, `${gaps(whole)} open edges, ${(volume(whole, place(whole, poses[0].m)) * 1000).toFixed(1)} litres`);

// Named cuts
const idle = poses[0], bone = (n, m = idle.m) => { const j = names.indexOf(n) * 16, r = rig.rest.get(n).elements; return [0, 1, 2].map(k => m[j + k] * r[12] + m[j + 4 + k] * r[13] + m[j + 8 + k] * r[14] + m[j + 12 + k]); }, lerp = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t), sub = (a, b) => a.map((x, k) => x - b[k]);
const along = (a, b, t) => through(lerp(bone(a), bone(b), t), sub(bone(b), bone(a))), square = (cut, c, r) => { const [x, y, z] = cut.n, u = Math.abs(y) < .9 ? [z, 0, -x] : [0, -z, y], l = Math.hypot(...u), U = u.map(q => q / l), V = [y * U[2] - z * U[1], z * U[0] - x * U[2], x * U[1] - y * U[0]]; return { ...cut, reach: [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([p, q]) => c.map((o, k) => o + r * (p * U[k] + q * V[k]))) }; };
const share = (b, re) => { let s = 0; for (const v of b.rep) for (let k = 0; k < 4; k++) if (re.test(names[b.joint[v * 4 + k]])) s += b.weight[v * 4 + k]; return s; }, waist = through(bone('spine_01'), [.12, 1, .1]);
const named = { neck: along('neck_01', 'Head', .4), chest: through(bone('spine_03'), [.5, 1, .1]), waist, belt: through([0, bone('pelvis')[1] + .04, 0], [.05, 1, 0]), 'upper arm': along('upperarm_l', 'lowerarm_l', .5), forearm: along('lowerarm_r', 'hand_r', .5), thigh: along('thigh_l', 'calf_l', .5), shin: along('calf_r', 'foot_r', .5), ankle: along('calf_l', 'foot_l', .95), 'head to toe': through(bone('spine_02'), [1, .03, .1]), diagonal: through(bone('spine_02'), [.8, 1, .2]) }, one = {};
const spot = { neck: ['neck_01', 'Head', .4], 'upper arm': ['upperarm_l', 'lowerarm_l', .5], forearm: ['lowerarm_r', 'hand_r', .5], thigh: ['thigh_l', 'calf_l', .5], shin: ['calf_r', 'foot_r', .5], ankle: ['calf_l', 'foot_l', .95] }, off = { neck: /^Head$/, 'upper arm': /^hand_l$/, forearm: /^hand_r$/, thigh: /^foot_l$/, shin: /^foot_r$/, ankle: /^ball_l$/ };
Object.assign(S, { open: 0, area: 0, side: 0, over: 0, overAt: '' });
for (const n in named) { const s = spot[n], cut = s ? square(named[n], lerp(bone(s[0]), bone(s[1]), s[2]), .11) : named[n], R = one[n] = slice(whole, idle.m, cut, pelvis); if (!R) { ok('cut: ' + n, false, 'nothing came apart'); continue; } inspect(whole, idle.m, cut, R, n); if (s) ok(`cut: ${n} takes off one piece`, R.length === 2 && share(R[0].body, /pelvis/) > 1 && share(R[1].body, off[n]) > .99 * share(whole, off[n]) && R[1].wounds.length === 1, `${R.length} pieces, wound ${R[1].wounds.map(w => (w.area * 1e4).toFixed(0)).join('+')} cm2`); }
{ const c = square(waist, bone('spine_01'), .2), all = slice(whole, idle.m, waist, pelvis), R = slice(whole, idle.m, c, pelvis); inspect(whole, idle.m, c, R, 'waist, limited'); ok('a waist cut within reach leaves the hands on', R.length === 2 && share(R[1].body, /^hand_/) > .999 * share(whole, /^hand_/), `${all.length} pieces without a limit, ${R.length} with`); one.waist = R; }
ok('a cut that misses does nothing', slice(whole, idle.m, square(waist, [2, 1, 0], .2), pelvis) === null && slice(whole, idle.m, through([0, 5, 0], [0, 1, 0]), pelvis) === null);
ok('named cuts are closed, keep their area and stay on their side', !S.open && S.area < 1e-3 && S.side < 1e-3 && !S.over, `${S.open} open edges, ${(S.area * 100).toFixed(4)}%, ${(S.side * 1000).toFixed(2)} mm, ${S.over} folded${S.overAt}`);
// Cutting what was cut, in a different pose each time
Object.assign(S, { open: 0, area: 0, nan: 0, over: 0, overAt: '', side: 0 }); { let deep = 0, most = 0; for (let run = 0; run < 20; run++) { let list = [whole]; for (let k = 0; k < 5; k++) { const p = poses[(run + k) % poses.length], b = list.sort((a, b) => b.mat.length - a.mat.length).shift(), P = place(b, p.m), v = Math.floor(rnd() * b.weld.length) * 3, cut = through([P[v], P[v + 1], P[v + 2]], [rnd() - .5, rnd() - .5, rnd() - .5]), R = slice(b, p.m, cut, pelvis); if (R) { deep++; inspect(b, p.m, cut, R, `run ${run} cut ${k}`); list.push(...R.map(r => r.body)); } else list.push(b); } most = Math.max(most, list.length); } ok('pieces can be cut again', deep > 60 && !S.open && !S.nan && S.area < 1e-3, `${deep} repeat cuts, up to ${most} pieces, ${S.open} open edges, ${(S.area * 100).toFixed(4)}% area`); }
// Outlines that cannot be filled cleanly must still be closed
{ const x = [0, 2, 0, 2, 1], y = [0, 0, 2, 2, 3], f = fill([0, 1, 2, 3, 4], [], x, y), E = new Map(); for (let i = 0; i < f.length; i += 3) for (let k = 0; k < 3; k++) { const a = f[i + k], b = f[i + (k + 1) % 3], q = Math.min(a, b) + '_' + Math.max(a, b); E.set(q, (E.get(q) ?? 0) + (a < b ? 1 : -1)); } ok('an outline that crosses itself is still filled', f.length === 9 && [[0, 1], [1, 2], [2, 3], [3, 4]].every(([a, b]) => E.get(a + '_' + b) === 1) && E.get('0_4') === -1); }

// ---------- pictures ----------
if (SHOTS) {
  const sharp = (await import('sharp')).default, W = 460, H = 620, COL = { Skin: [176, 160, 128], Maw: [60, 20, 20], Outfit: [96, 84, 74], Wrap: [150, 136, 110], Iron: [120, 92, 80], [FLESH]: [190, 24, 20] }, tiles = [];
  for (const n in one) {
    const px = Buffer.alloc(W * H * 3, 26), zb = new Float32Array(W * H).fill(-1e9), R = one[n]; if (!R) continue; const cut = named[n], c = R.at(-1).wounds[0]?.center ?? [0, 1, 0], close = n in spot, size = close ? .62 : 1.95, look = close ? c : [0, .95, 0], ya = .5, pt = .32, cy = Math.cos(ya), sy = Math.sin(ya), cp = Math.cos(pt), sp = Math.sin(pt);
    R.forEach((r, i) => { const P = place(r.body, idle.m), s = r.side || (i ? 1 : -1), gap = close ? .05 : .09, push = i || R[0].side ? s * gap : 0, tilt = [0, 0, 0].map((_, k) => cut.n[k] * push);
      const Q = new Float64Array(P.length); for (let v = 0; v < P.length; v += 3) { const x = P[v] + tilt[0] - look[0], y = P[v + 1] + tilt[1] - look[1], z = P[v + 2] + tilt[2] - look[2], X = x * cy - z * sy, Z = x * sy + z * cy; Q[v] = W / 2 + X * H / size; Q[v + 1] = H / 2 - (y * cp - Z * sp) * H / size; Q[v + 2] = y * sp + Z * cp; }
      for (let t = 0; t < r.body.mat.length; t++) { const m = r.body.mats[r.body.mat[t]]; if (m === SEAL) continue; const [a, b, d] = [0, 1, 2].map(k => r.body.tri[t * 3 + k]), N = cross(P, a, b, d), l = Math.hypot(...N) || 1, sh = .35 + .65 * Math.abs((N[0] * .35 + N[1] * .7 + N[2] * .62) / l), C = COL[m] ?? [255, 0, 255], ax = Q[a * 3], ay = Q[a * 3 + 1], bx = Q[b * 3], by = Q[b * 3 + 1], dx = Q[d * 3], dy = Q[d * 3 + 1], D = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax); if (Math.abs(D) < 1e-9) continue;
        for (let y = Math.max(0, Math.floor(Math.min(ay, by, dy))); y <= Math.min(H - 1, Math.max(ay, by, dy)); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, dx))); x <= Math.min(W - 1, Math.max(ax, bx, dx)); x++) { const u = ((x - ax) * (dy - ay) - (y - ay) * (dx - ax)) / D, v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / D; if (u < 0 || v < 0 || u + v > 1) continue; const z = Q[a * 3 + 2] * (1 - u - v) + Q[b * 3 + 2] * u + Q[d * 3 + 2] * v, o = y * W + x; if (z > zb[o]) { zb[o] = z; for (let k = 0; k < 3; k++) px[o * 3 + k] = C[k] * sh; } } } });
    tiles.push({ input: await sharp(px, { raw: { width: W, height: H, channels: 3 } }).composite([{ input: Buffer.from(`<svg width="${W}" height="${H}"><text x="14" y="32" fill="#ddd" font-family="sans-serif" font-size="22">${n}</text></svg>`) }]).png().toBuffer(), left: tiles.length % 4 * (W + 6), top: Math.floor(tiles.length / 4) * (H + 6) });
  }
  fs.mkdirSync('.shots', { recursive: true }); await sharp({ create: { width: 4 * (W + 6) - 6, height: Math.ceil(tiles.length / 4) * (H + 6) - 6, channels: 3, background: '#000' } }).composite(tiles).png().toFile('.shots/slice.png'); console.log('INFO wrote .shots/slice.png');
}
await vite.close(); process.exit(bad ? 1 : 0);
