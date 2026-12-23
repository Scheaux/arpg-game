import { DataTexture, LinearFilter, MeshStandardNodeMaterial, NoColorSpace, RGBAFormat, UnsignedByteType, Vector2, WebGPURenderer } from 'three/webgpu';
import { abs, clamp, faceDirection, float, fwidth, max, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, mx_worley_noise_vec2, normalView, positionView, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import { BodyU, effects } from '../fx/materials';
import { ORGANS } from './anatomy';
import type { Face } from './slice';

/**
 * Wounds are painted once, at the moment of the cut, onto one picture all wounds share. Each point stores how far it is from the skin, from bone and from
 * the chest or belly; the material turns those distances into skin, fat, muscle, bone and organs. Painted on the cut itself, it cannot slide when the body moves.
 */
const SIZE = 1024, TEXEL = .004, PAD = 3, DEEP = .032, SHELL = .008, BONE = .016, SOFT = .032; // metres, except SIZE and PAD
const picture = new DataTexture(new Uint8Array(SIZE * SIZE * 4), SIZE, SIZE, RGBAFormat, UnsignedByteType); picture.minFilter = picture.magFilter = LinearFilter; picture.colorSpace = NoColorSpace; picture.needsUpdate = true;
const waiting: { tile: DataTexture; x: number; y: number }[] = []; let px = 0, py = 0, row = 0;

/** Room for w by h points. Starts over at the top when full, painting over the oldest wounds. */
function room(w: number, h: number) { if (px + w > SIZE) { px = 0; py += row; row = 0; } if (py + h > SIZE) { px = py = row = 0; } const at = [px, py]; px += w; row = Math.max(row, h); return at; }

/** bones: rest pose to world, 16 numbers per joint, as the slicer takes them. */
export function painter(bones: Float32Array, joint: ReadonlyMap<string, number>, n: readonly number[], d: number) {
  // Everything inside the body that comes near the cut, moved to where it is now. Heights are measured from the cut.
  const near = ORGANS.flatMap(o => {
    const m = joint.get(o.bone)! * 16, to = (p: readonly number[]) => [0, 1, 2].map(k => bones[m + k] * p[0] + bones[m + 4 + k] * p[1] + bones[m + 8 + k] * p[2] + bones[m + 12 + k]), a = to(o.a), h = (p: number[]) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - d;
    if (o.kind === 2) return Math.abs(h(a)) < .13 ? [{ o, a, b: a, ha: h(a), hb: h(a), m }] : [];
    const b = to(o.b), ha = h(a), hb = h(b), R = Math.max(o.r, o.r2) + (o.kind ? SOFT : BONE); return ha * hb < 0 || Math.min(Math.abs(ha), Math.abs(hb)) < R ? [{ o, a, b, ha, hb, m }] : [];
  });
  return (f: Face) => {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const r of f.rings) for (const i of r) { x0 = Math.min(x0, f.x[i]); x1 = Math.max(x1, f.x[i]); y0 = Math.min(y0, f.y[i]); y1 = Math.max(y1, f.y[i]); }
    const s = Math.max(TEXEL, (x1 - x0) / 600, (y1 - y0) / 600), w = Math.ceil((x1 - x0) / s) + PAD * 2 + 1, h = Math.ceil((y1 - y0) / s) + PAD * 2 + 1, N = w * h, edge = new Float32Array(N).fill(DEEP), bone = new Float32Array(N).fill(BONE), soft = new Float32Array(N).fill(SOFT), inside = new Uint8Array(N), brain = new Uint8Array(N), ox = x0 - PAD * s, oy = y0 - PAD * s;
    // Inside or outside, row by row
    const cross: number[][] = Array.from({ length: h }, () => []), segs = f.rings.flatMap(r => r.map((i, k): [number, number, number, number] => { const j = r[(k + 1) % r.length]; return [(f.x[i] - ox) / s, (f.y[i] - oy) / s, (f.x[j] - ox) / s, (f.y[j] - oy) / s]; }));
    for (const [ax, ay, bx, by] of segs) for (let y = Math.max(0, Math.ceil(Math.min(ay, by))); y < Math.max(ay, by) && y < h; y++) cross[y].push(ax + (bx - ax) * (y - ay) / (by - ay));
    cross.forEach((c, y) => { c.sort((a, b) => a - b); for (let k = 0; k + 1 < c.length; k += 2) for (let x = Math.max(0, Math.ceil(c[k])); x <= c[k + 1] && x < w; x++) inside[y * w + x] = 1; });
    // Distance to the skin: every bit of outline only looks at the points around it
    const R = DEEP / s; for (const [ax, ay, bx, by] of segs) {
      const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1, xa = Math.max(0, Math.floor(Math.min(ax, bx) - R)), xb = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + R)), ya = Math.max(0, Math.floor(Math.min(ay, by) - R)), yb = Math.min(h - 1, Math.ceil(Math.max(ay, by) + R));
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) { const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / l)), ex = x - ax - dx * t, ey = y - ay - dy * t, q = (ex * ex + ey * ey) * s * s, i = y * w + x; if (q < edge[i] * edge[i]) edge[i] = Math.sqrt(q); }
    }
    // Bones and organs
    for (const { o, a, b, ha, hb, m } of near) {
      const flat = (p: number[], hp: number) => { const q = p.map((v, k) => v - n[k] * hp); return [(q[0] * f.U[0] + q[1] * f.U[1] + q[2] * f.U[2] - ox) / s, (q[0] * f.V[0] + q[1] * f.V[1] + q[2] * f.V[2] - oy) / s]; };
      const [ax, ay] = flat(a, ha), [bx, by] = flat(b, hb), pad = (o.kind === 2 ? .13 : Math.max(o.r, o.r2) + (o.kind ? SOFT : BONE)) / s, xa = Math.max(0, Math.floor(Math.min(ax, bx) - pad)), xb = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + pad)), ya = Math.max(0, Math.floor(Math.min(ay, by) - pad)), yb = Math.min(h - 1, Math.ceil(Math.max(ay, by) + pad));
      const H = ha / s, dx = bx - ax, dy = by - ay, dz = (hb - ha) / s, l = dx * dx + dy * dy + dz * dz || 1;
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
        const i = y * w + x; if (!inside[i] && edge[i] > s * 2) continue; let q: number;
        if (o.kind === 2) { // skull: back to its own axes, which only turn with the head
          const e = [0, 1, 2].map(k => (f.U[k] * (x - ax) + f.V[k] * (y - ay)) * s - n[k] * ha), v = [0, 1, 2].map(k => bones[m + k * 4] * e[0] + bones[m + k * 4 + 1] * e[1] + bones[m + k * 4 + 2] * e[2]), k0 = Math.hypot(v[0] / o.b[0], v[1] / o.b[1], v[2] / o.b[2]), k1 = Math.hypot(v[0] / o.b[0] ** 2, v[1] / o.b[1] ** 2, v[2] / o.b[2] ** 2) || 1e-6, g = k0 * (k0 - 1) / k1;
          bone[i] = Math.min(bone[i], Math.abs(g) - o.r); if (g + o.r < soft[i]) { soft[i] = g + o.r; if (g + o.r < SOFT) brain[i] = 255; } continue;
        }
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy - H * dz) / l)), ex = x - ax - dx * t, ey = y - ay - dy * t, ez = H + dz * t; q = Math.sqrt(ex * ex + ey * ey + ez * ez) * s - o.r - (o.r2 - o.r) * t;
        if (o.kind) { const k = .02, g = Math.max(0, k - Math.abs(q - soft[i])) / k; soft[i] = Math.min(q, soft[i]) - g * g * k / 4; } else if (q < bone[i]) bone[i] = q;
      }
    }
    const data = new Uint8Array(N * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255))); for (let i = 0; i < N; i++) { data[i * 4] = byte(((inside[i] ? edge[i] : -edge[i]) + SHELL) / (DEEP + SHELL)); data[i * 4 + 1] = byte(.5 - bone[i] / (BONE * 2)); data[i * 4 + 2] = byte(.5 - soft[i] / (SOFT * 2)); data[i * 4 + 3] = brain[i]; }
    const [tx, ty] = room(w, h), tile = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType); tile.needsUpdate = true; waiting.push({ tile, x: tx, y: ty });
    const k = 1 / s / SIZE; return { scale: k, u: (tx + .5) / SIZE - ox * k, v: (ty + .5) / SIZE - oy * k };
  };
}
const where = new Vector2();
/** Sends new wounds to the graphics chip. Call before drawing. */
export function sendWounds(renderer: WebGPURenderer) { for (const { tile, x, y } of waiting.splice(0)) { renderer.initTexture(picture); renderer.initTexture(tile); renderer.copyTextureToTexture(tile, picture, null, where.set(x, y)); tile.dispose(); } }

/** The inside of a cut body. */
export function fleshMaterial(u: BodyU) {
  const m = new MeshStandardNodeMaterial(), t = uv(), s = texture(picture, t), p = t.mul(SIZE * TEXEL), px = fwidth(p).length(), sharp = smoothstep(.0075, .002, px); // fine detail fades out before it can shimmer
  const n2 = (f: number): any => mx_noise_float(vec3(p.mul(f), 3.7)), fbm = (f: number, o = 3): any => mx_fractal_noise_float(vec3(p.mul(f), 1.3), o).mul(.5).add(.5);
  const wob = n2(34).mul(.0022).add(n2(110).mul(.0009)), depth = s.r.mul(DEEP + SHELL).sub(SHELL), bone = max(float(.5).sub(s.g).mul(BONE * 2).add(n2(70).mul(.0011)), float(.0034).sub(depth)), soft = float(.5).sub(s.b).mul(SOFT * 2).add(n2(18).mul(.007)), brain = s.a;
  const step = (a: any, at: any, w: number): any => { const k = max(float(w), fwidth(a).mul(.7)); return smoothstep(float(at).sub(k), float(at).add(k), a); }; // 0 before, 1 after
  // Muscle: bundles, a few pale sheaths, torn and bruised rather than cleanly sliced
  const q = p.add(vec2(n2(13), n2(13.7).add(.2)).mul(.02)), cell = mx_worley_noise_vec2(q.mul(24)), sheath = smoothstep(.09, .0, cell.y.sub(cell.x)).mul(smoothstep(.42, .66, fbm(19, 2))), strand = mx_worley_noise_float(q.mul(150)), clot = fbm(26, 4), big = fbm(8, 3);
  let col: any = mix(vec3(.034, .0028, .0026), vec3(.17, .0125, .0085), clot.mul(1.25).sub(.22).add(strand.sub(.4).mul(sharp).mul(.4)).clamp(0, 1)); col = mix(col, vec3(.045, .008, .014), smoothstep(.52, .72, big).mul(.65)); col = mix(col, vec3(.2, .075, .05), sheath.mul(.42));
  let rough: any = mix(float(.3), float(.5), clot), high: any = strand.mul(-.0009).mul(sharp).add(clot.mul(.0045)).add(big.mul(.004));
  // Fat, thin and uneven, then skin
  const fat = float(1).sub(step(depth.add(wob.mul(1.8)), mix(float(.0012), float(.0068), big), .0009)); col = mix(col, mix(vec3(.21, .125, .05), vec3(.15, .03, .014), clot), fat.mul(.85)); rough = mix(rough, float(.42), fat);
  const skin = float(1).sub(step(depth.add(wob.mul(.4)), .0019, .0004)); col = mix(col, vec3(.095, .075, .055), skin.mul(.85));
  // Chest and belly: dark hollows between slick, folded coils
  const guts = float(1).sub(step(soft, 0, .0016)), coil = n2(11).mul(9).add(n2(23).mul(2.4)).sin(), round = coil.mul(.5).add(.5).pow(.7), pit = smoothstep(.34, .62, fbm(15, 3)), organ = mix(vec3(.012, .0016, .002), mix(vec3(.115, .014, .012), vec3(.1, .034, .032), smoothstep(.42, .62, big)), round.mul(mix(float(.3), float(1), pit)));
  const ridge = abs(mx_noise_float(vec3(p.mul(64).add(vec2(n2(30), n2(31.3)).mul(1.1)), 5.1)).add(n2(130).mul(.25))), mind = mix(vec3(.05, .012, .011), vec3(.2, .115, .09), smoothstep(.02, .2, ridge)).mul(clot.mul(.9).add(.35));
  col = mix(col, mix(organ, mind, brain), guts); rough = mix(rough, mix(float(.2), float(.36), brain), guts); high = mix(high, mix(round.mul(.0075).mul(pit.mul(.7).add(.3)), smoothstep(0, .3, ridge).mul(.0024), brain), guts);
  const lining = smoothstep(.0024, .0004, abs(soft)).mul(float(1).sub(fat)); col = mix(col, vec3(.16, .055, .042), lining.mul(.6));
  // Bone: hard rim, spongy red middle
  const hard = float(1).sub(step(bone, 0, .0005)), core = float(1).sub(step(bone, mix(float(-.0022), float(-.0042), clot), .001)), pores = mx_worley_noise_float(p.mul(300)), marrow = mix(vec3(.05, .006, .004), vec3(.19, .07, .038), smoothstep(.2, .6, pores).mul(sharp).mul(.6).add(clot.mul(.4))), halo = smoothstep(.006, .0004, bone).mul(float(1).sub(hard));
  col = col.mul(mix(float(1), float(.35), halo)); col = mix(col, mix(vec3(.41, .325, .205).mul(clot.mul(.75).add(.5)), marrow, core), hard); rough = mix(rough, mix(float(.46), float(.55), core), hard); high = mix(high, float(.007).sub(core.mul(pores.mul(.0012).add(.0014))), hard);
  // A film of blood over all of it, thicker in places
  const film = smoothstep(.44, .7, fbm(15, 4).add(n2(60).mul(.06))).mul(mix(float(1), float(.55), hard)); col = mix(col, vec3(.062, .0022, .0018), film.mul(.8)); rough = mix(rough, float(.15), film.mul(.85)); high = mix(high, high.mul(.4).add(.002), film.mul(.7));
  // Drying: darker, browner, dull
  col = mix(col, col.mul(vec3(.4, .27, .2)).add(vec3(.006, .002, .001)), u.dry); m.colorNode = col; m.roughnessNode = clamp(rough.add(u.dry.mul(.34)), .1, 1);
  // Bumps from the height above, by comparing neighbouring points on screen
  const N = normalView, h = high.mul(smoothstep(.009, .003, px)), dx = positionView.dFdx(), dy = positionView.dFdy(), r1 = dy.cross(N), r2 = N.cross(dx), det = dx.dot(r1).mul(faceDirection); m.normalNode = abs(det).mul(N).sub(r1.mul(h.dFdx()).add(r2.mul(h.dFdy())).mul(det.sign()).mul(.8)).normalize();
  return effects(m, u);
}
