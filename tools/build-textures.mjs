// Packs the source textures for the web and derives what the dark materials need.
//   <name>_color.webp  painted colour (used mostly for its brushwork, the palette comes from the shader)
//   <name>_nrw.webp    normal.xy + wear: convex edges are bright, creases are dark (from the curvature of the normal map)
//   <name>_orm.webp    ambient occlusion, roughness, metal
//   detail_leather / detail_cloth: tiling normal.xy + height
//   hair.webp          four locks of hair, see hair(). Only this one: node tools/build-textures.mjs hair
//   feather.webp       four black feathers, see feather(). Only this one: node tools/build-textures.mjs feather
import sharp from 'sharp';
import fs from 'node:fs';
const Q = 'assets-src/quaternius/', OUT = 'public/assets/tex/'; fs.mkdirSync(OUT, { recursive: true });
const raw = async (f, n, ch = 3) => new Uint8Array(await sharp(f).toColourspace(ch === 1 ? 'b-w' : 'srgb').removeAlpha().resize(n, n, { kernel: 'lanczos3' }).raw().toBuffer());
const save = (d, n, name, q = 90) => sharp(Buffer.from(d.buffer, d.byteOffset, d.byteLength), { raw: { width: n, height: n, channels: 3 } }).webp({ quality: q, smartSubsample: true, effort: 4 }).toFile(OUT + name + '.webp');
const saveNormal = (d, n, name) => sharp(Buffer.from(d.buffer, d.byteOffset, d.byteLength), { raw: { width: n, height: n, channels: 3 } }).jpeg({ quality: 93, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(OUT + name + '.jpg');
function blur(a, n, r) { const t = new Float32Array(n * n), o = new Float32Array(n * n), k = 2 * r + 1; for (let y = 0; y < n; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * n + Math.min(n - 1, Math.max(0, x))]; for (let x = 0; x < n; x++) { t[y * n + x] = s / k; s += a[y * n + Math.min(n - 1, x + r + 1)] - a[y * n + Math.max(0, x - r)]; } } for (let x = 0; x < n; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[Math.min(n - 1, Math.max(0, y)) * n + x]; for (let y = 0; y < n; y++) { o[y * n + x] = s / k; s += t[Math.min(n - 1, y + r + 1) * n + x] - t[Math.max(0, y - r) * n + x]; } } return o; }
function wear(nrm, n) { // divergence of the normal field, at a fine and a broad scale
  const X = new Float32Array(n * n), Y = new Float32Array(n * n); for (let i = 0; i < n * n; i++) { X[i] = nrm[i * 3] / 127.5 - 1; Y[i] = nrm[i * 3 + 1] / 127.5 - 1; }
  const out = new Float32Array(n * n); for (const [r, w] of [[1, .9], [4, 2.4]]) { const bx = blur(X, n, r), by = blur(Y, n, r), s = r + 1; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = y * n; out[a + x] += w * ((bx[a + Math.min(n - 1, x + s)] - bx[a + Math.max(0, x - s)]) - (by[Math.min(n - 1, y + s) * n + x] - by[Math.max(0, y - s) * n + x])) * .5; } }
  return blur(out, n, 1);
}
async function set(name, n, color, normal, orm, rough) {
  const [c, nr, o] = await Promise.all([raw(color, n), raw(normal, n), orm ? raw(orm, n) : raw(rough, n)]), W = wear(nr, n), pack = new Uint8Array(n * n * 3);
  for (let i = 0; i < n * n; i++) { pack[i * 3] = nr[i * 3]; pack[i * 3 + 1] = nr[i * 3 + 1]; pack[i * 3 + 2] = Math.max(0, Math.min(255, 128 + W[i] * 190)); if (!orm) { o[i * 3] = Math.max(120, Math.min(255, 235 + Math.min(0, W[i]) * 260)); o[i * 3 + 2] = 0; } }
  await Promise.all([save(c, n, name + '_color', 88), saveNormal(pack, n, name + '_nrw'), save(o, n, name + '_orm', 86)]);
}
/** Tiling detail from a height function h(x,y) with x,y in 0..1. */
async function detail(name, n, h, strength) {
  const H = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) H[y * n + x] = h(x / n, y / n); const o = new Uint8Array(n * n * 3), at = (x, y) => H[((y + n) % n) * n + (x + n) % n]; let lo = 9, hi = -9; for (const q of H) { lo = Math.min(lo, q); hi = Math.max(hi, q); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * n + x) * 3; o[i] = 127.5 + dx / l * 127; o[i + 1] = 127.5 + dy / l * 127; o[i + 2] = (at(x, y) - lo) / (hi - lo) * 255; }
  await saveNormal(o, n, name);
}
const rnd = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }, md = (a, n) => ((a % n) + n) % n;
const vnoise = (x, y, n, s) => { x *= n; y *= n; const X = Math.floor(x), Y = Math.floor(y), f = t => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), c = (i, j) => rnd(md(X + i, n), md(Y + j, n), s); return (c(0, 0) * (1 - u) + c(1, 0) * u) * (1 - v) + (c(0, 1) * (1 - u) + c(1, 1) * u) * v; };
const cells = (x, y, n, s) => { x *= n; y *= n; const X = Math.floor(x), Y = Math.floor(y); let a = 9, b = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const d = Math.hypot(X + i + rnd(md(X + i, n), md(Y + j, n), s) - x, Y + j + rnd(md(X + i, n), md(Y + j, n), s + 1) - y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; };
const leather = (x, y) => { const wx = x + (vnoise(x, y, 6, 1) - .5) * .05, wy = y + (vnoise(x, y, 6, 2) - .5) * .05; return Math.min(.45, cells(wx, wy, 34, 5)) * 1 + Math.min(.12, cells(wx, wy, 7, 9)) * 4.5 + vnoise(x, y, 64, 3) * .18; };
const cloth = (x, y) => { const n = 44, jx = (vnoise(x, y, 11, 4) - .5) * .012, jy = (vnoise(x, y, 11, 5) - .5) * .012, u = (x + jx) * n, v = (y + jy) * n, over = (Math.floor(u) + Math.floor(v)) % 2 === 0, cu = Math.sin(Math.PI * (u - Math.floor(u))), cv = Math.sin(Math.PI * (v - Math.floor(v))), row = .8 + .2 * rnd(md(Math.floor(v), n), 3, 8), col = .8 + .2 * rnd(md(Math.floor(u), n), 4, 8); return Math.max(over ? cv * row : cv * .45, over ? cu * .45 : cu * col) + vnoise(x, y, 90, 6) * .22 + vnoise(x, y, 8, 7) * .5; };
/** Locks of hair, four side by side from thick to thin, the root at the top: which way each hair is round (normal.x), how high it lies, which hair it is, and where there is any. Between the locks lies hair too, only not covering, so that small versions stay clean. */
async function hair(name, W, H) {
  const o = new Uint8Array(W * H * 4), Z = new Float32Array(W * H).fill(-1), T = W / 4; let q = 7; const r = () => (q = (q * 48271) % 2147483647) / 2147483647, smooth = t => t * t * (3 - 2 * t);
  const strand = (x0, tile, z, wide, long, cover) => {
    const id = r(), a = (r() - .5) * 5, p = r() * 6.28, f = 1 + r() * 2.2, lean = (r() - .5) * 9, mid = (tile + .5) * T;
    for (let y = 0; y < H; y++) { const v = y / H; if (cover && v > long) break;
      const k = cover ? Math.max(0, (v - .45) / .55) : 0, w = wide * (cover ? Math.min(1, (long - v) * 9) : 1), x = x0 + a * Math.sin(v * f * 6.28 + p) * smooth(Math.min(1, v * 3)) + lean * v * v + (mid - x0) * k * k * .55;
      for (let X = Math.floor(x - w); X <= x + w; X++) { const d = (X + .5 - x) / w; if (Math.abs(d) >= 1 || (cover && Math.floor(X / T) !== tile)) continue; const h = Math.sqrt(1 - d * d), i = y * W + (X + W) % W, up = z + h * .06; if (up > Z[i]) { Z[i] = up; o[i * 4] = 127.5 + d * 105; o[i * 4 + 1] = 255 * Math.min(1, (.25 + .75 * z) * (.55 + .45 * h)); o[i * 4 + 2] = id * 255; } if (cover) o[i * 4 + 3] = Math.max(o[i * 4 + 3], 255 * Math.min(1, h * 1.6)); } } };
  for (let i = 0; i < 520; i++) strand(r() * W, 0, r() * .35, 1.6 + r() * 1.6, 2, false);
  [130, 90, 46, 20].forEach((n, tile) => { for (let i = 0; i < n; i++) { const e = r() * 2 - 1, u = tile < 2 ? e * (1 - .12 * Math.abs(e)) : Math.sign(e) * Math.abs(e) ** 1.4; strand((tile + .5 + u * .43) * T, tile, .35 + .65 * r(), 1.1 + r() * 1.5, .72 + .27 * r() ** .6, true); } });
  await sharp(Buffer.from(o.buffer), { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 88, alphaQuality: 90, effort: 5, exact: true }).toFile(OUT + name + '.webp');
}
/** Four feathers side by side, the quill at the top: a broad round one, a pointed one, a long one from a wing, a ragged one from a throat. Which way each barb is round (normal.x), how high it lies, which barb it is (above .9: the shaft), and where there is any. */
async function feather(name, W, H) {
  const o = new Uint8Array(W * H * 4), T = W / 4, smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, h1 = (i, s) => rnd(i, 17, s);
  // half as wide as the picture at most: [how wide, where it is widest, how pointed, how steep the barbs lie, how many, how ragged, which way the shaft bends, narrower side]
  const kinds = [[.92, .6, .62, .13, 74, .16, .03, 1], [.8, .5, 1.05, .17, 80, .2, .05, .94], [.62, .5, .8, .2, 96, .12, .09, .62], [.7, .42, 1.5, .3, 46, .5, .06, .9]];
  kinds.forEach(([wide, at, point, steep, n, rag, bend, narrow], k) => { for (let y = 0; y < H; y++) for (let x = 0; x < T; x++) {
    const v = (y + .5) / H, e = ((x + .5) / T * 2 - 1) - bend * Math.sin(v * 3) + bend * .8, side = e < 0 ? -1 : 1, a = Math.abs(e), i = (y * W + k * T + x) * 4;
    // barbs run from the shaft out and towards the tip, in bunches that come apart
    const s = v - a * steep * (1 + .5 * a), b = s * n + 40, id = Math.floor(b) + (side > 0 ? 500 : 0), f = b - Math.floor(b), bunch = vnoise((s + 1) / 3, .37 + side * .2 + k * .11, 40, 21 + k), split = smooth(.62, .82, bunch) * rag * 2.2;
    const up = Math.min(1, v / at), dn = Math.max(0, (v - at) / (.985 - at)), full = wide * (side < 0 ? narrow : 1) * (dn > 0 ? Math.max(0, 1 - dn ** (2.6 / point)) ** (.62 * point) : .3 + .7 * smooth(0, 1, up)), reach = full * (1 - split * smooth(0, .5, v) - rag * .35 * h1(id, k)) + .015;
    const shaft = .045 * (1 - v * .8), on = v < .975 && a < shaft, there = on || (v > .02 && v < .985 && a < reach), round = Math.cos((f - .5) * Math.PI);
    o[i] = 127.5 + (on ? e / shaft : (f - .5) * 1.7) * 105; o[i + 1] = 255 * (on ? .95 : (.35 + .4 * round) * (.7 + .3 * h1(id, 5)) * (1 - .3 * smooth(.3, 0, v)) + .22 * smooth(.72, 1, a / Math.max(.02, reach))); o[i + 2] = on ? 255 : 220 * h1(id, 9);
    o[i + 3] = there ? 255 * (on ? 1 : Math.min(1, (reach - a) * T * .5 * .7 + .25) * (a > reach * .72 ? .45 + .55 * round : 1)) : 0;
  } });
  await sharp(Buffer.from(o.buffer), { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 88, alphaQuality: 90, effort: 5, exact: true }).toFile(OUT + name + '.webp');
}
if (process.argv[2] === 'feather') { await feather('feather', 512, 512); console.log('feather', fs.statSync(OUT + 'feather.webp').size); process.exit(); }
if (process.argv[2] === 'hair') { await hair('hair', 512, 512); console.log('hair', fs.statSync(OUT + 'hair.webp').size); process.exit(); }
await Promise.all([
  hair('hair', 512, 512), feather('feather', 512, 512),
  set('ranger', 2048, Q + 'outfits/T_Ranger_BaseColor.png', Q + 'outfits/T_Ranger_Normal.png', Q + 'outfits/T_Ranger_ORM.png'), set('peasant', 2048, Q + 'outfits/T_Peasant_BaseColor.png', Q + 'outfits/T_Peasant_Normal.png', Q + 'outfits/T_Peasant_ORM.png'),
  set('skin_f', 1024, Q + 'base/T_Superhero_Female_Light_BaseColor.png', Q + 'base/T_Superhero_Female_Normal.png', null, Q + 'base/T_Superhero_Female_Roughness.png'), set('skin_m', 2048, Q + 'base/T_Superhero_Male_Ligh.png', Q + 'base/T_Superhero_Male_Normal.png', null, Q + 'base/T_Superhero_Male_Roughness.png'),
  detail('detail_leather', 512, leather, 1.6), detail('detail_cloth', 512, cloth, 1.1), sharp(Q + 'base/T_Eye_Brown.png').removeAlpha().webp({ quality: 90 }).toFile(OUT + 'eye.webp'),
]);
let total = 0; for (const f of fs.readdirSync(OUT)) { const s = fs.statSync(OUT + f).size; total += s; console.log(f, (s / 1024).toFixed(0) + ' KB'); } console.log('total', (total / 1048576).toFixed(1) + ' MB');
