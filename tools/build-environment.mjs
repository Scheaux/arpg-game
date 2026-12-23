// Fetches CC0 scans from polyhaven.com into assets-src/polyhaven (once, checksum-verified) and packs them for the web.
//   env/<name>_c.webp  colour      env/<name>_n.jpg  normal.xy + height      env/<name>_a.webp  ambient occlusion, roughness, metal
//   env/<name>.glb     props, reduced to a sensible triangle count
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const SRC = 'assets-src/polyhaven/', OUT = 'public/assets/env/', N = 1024;
const TEX = ['monastery_stone_floor', 'medieval_blocks_03', 'brown_mud_03', 'brown_mud_leaves_01', 'forest_ground_04', 'lichen_rock', 'mossy_cobblestone', 'mossy_rock', 'large_sandstone_blocks_01', 'gravelly_sand', 'aerial_beach_01', 'bark_willow'];
const MODELS = { gothic_statue: 16000, brass_candleholders: 14000, rock_moss_set_01: 14000, rock_moss_set_02: 14000, namaqualand_boulder_02: 12000, dead_tree_trunk_02: 9000, root_cluster_01: 14000, dry_branches_medium_01: 6000, fern_02: 6300, wooden_lantern_01: 6000, tree_stump_01: 7000, dead_quiver_trunk: 5000, stone_fire_pit: 3900 };
fs.mkdirSync(SRC, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
const get = async u => { const r = await fetch(u, { headers: { 'User-Agent': 'asset-fetch/1.0' } }); if (!r.ok) throw new Error(r.status + ' ' + u); return Buffer.from(await r.arrayBuffer()); };
async function grab(f, to) {
  const root = path.resolve(SRC), full = path.resolve(to); if (!full.startsWith(root + path.sep)) throw new Error('path escapes the source folder: ' + to);
  if (fs.existsSync(full)) return; const d = await get(f.url); if (createHash('md5').update(d).digest('hex') !== f.md5) throw new Error('checksum mismatch: ' + f.url);
  fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, d);
}
const files = async n => JSON.parse(await get('https://api.polyhaven.com/files/' + n));
async function texture(n) {
  const out = ['_c.webp', '_n.jpg', '_a.webp'].map(x => OUT + n + x); if (out.every(f => fs.existsSync(f))) return;
  const dir = SRC + n + '/', want = { diff: 'Diffuse', nor: 'nor_gl', arm: 'arm', disp: 'Displacement' };
  if (!Object.keys(want).every(k => fs.existsSync(dir + k + '.jpg'))) { const F = await files(n); await Promise.all(Object.entries(want).map(([k, q]) => grab(F[q]['1k'].jpg, dir + k + '.jpg'))); }
  const raw = (f, bw) => (bw ? sharp(f).greyscale() : sharp(f)).removeAlpha().resize(N, N).toColourspace(bw ? 'b-w' : 'srgb').raw().toBuffer(), [nor, h] = await Promise.all([raw(dir + 'nor.jpg'), raw(dir + 'disp.jpg', true)]);
  const s = [...h].sort((a, b) => a - b), lo = s[Math.floor(s.length * .01)], hi = Math.max(lo + 1, s[Math.floor(s.length * .99)]); for (let i = 0; i < N * N; i++) nor[i * 3 + 2] = Math.max(0, Math.min(255, (h[i] - lo) / (hi - lo) * 255));
  await Promise.all([sharp(dir + 'diff.jpg').resize(N, N).webp({ quality: 84 }).toFile(out[0]), sharp(nor, { raw: { width: N, height: N, channels: 3 } }).jpeg({ quality: 90, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(out[1]), sharp(dir + 'arm.jpg').resize(N, N).webp({ quality: 82 }).toFile(out[2])]);
}
await MeshoptSimplifier.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
async function model(n, tris) {
  const out = OUT + n + '.glb'; if (fs.existsSync(out)) return; const dir = SRC + n + '/', main = dir + n + '.gltf';
  if (!fs.existsSync(main)) { const g = (await files(n)).gltf['1k'].gltf; await Promise.all(Object.entries(g.include).map(([p, f]) => grab(f, dir + p))); await grab(g, main); }
  const d = await io.read(main); let have = 0; for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) have += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  await d.transform(weld(), ...(have > tris * 1.1 ? [simplify({ simplifier: MeshoptSimplifier, ratio: tris / have, error: .02 })] : []), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 84 }), dedup(), prune(), quantize());
  await io.write(out, d); let now = 0; for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) now += p.getIndices().getCount() / 3; console.log(n, `${Math.round(have)} -> ${Math.round(now)} triangles`, d.getRoot().listNodes().map(x => x.getName()).join(' '));
}
const jobs = [...TEX.map(n => () => texture(n)), ...Object.entries(MODELS).map(([n, t]) => () => model(n, t))]; // a few at a time, to be polite to the server
await Promise.all(Array.from({ length: 5 }, async () => { while (jobs.length) await jobs.shift()(); }));
let total = 0; for (const f of fs.readdirSync(OUT)) total += fs.statSync(OUT + f).size; console.log('env total', (total / 1048576).toFixed(1), 'MB');
