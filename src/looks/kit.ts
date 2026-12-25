import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DataTexture, DataUtils, DoubleSide, ExtrudeGeometry, Group, HalfFloatType, InstancedMesh, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardMaterial, MeshStandardNodeMaterial, Object3D, Path, PlaneGeometry, PointLight, Quaternion, RepeatWrapping, RGFormat, Shape, Sprite, SpriteNodeMaterial, Texture, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three/webgpu';
import { abs, bool, cameraPosition, clamp, float, hash, instanceIndex, interleavedGradientNoise, materialColor, materialRoughness, max, mix, mx_fractal_noise_float, mx_noise_float, normalMap, normalWorldGeometry, positionLocal, positionWorld, reflector, screenCoordinate, smoothstep, texture, time, transformNormalToView, uniform, uv, vec2, vec3 } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Q } from '../quality';
import { bloody } from '../gore/Stains';
import { image } from '../fx/image';
import { num, rgb } from '../fx/numbers';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Building blocks shared by every look: scanned surfaces, stonework, plants, fire, water and mist. */
export type Surf = { c: Texture; n: Texture; a: Texture };
export type RGB = [number, number, number];
export interface Layer { s: Surf; scale: number; tint: RGB; sat?: number; rough?: number }
export interface Ground { base: Layer; over?: Layer; /** share of the ground the second layer covers, 0..1 */ cover?: number; patch?: number; /** 0..1, how much stands under water */ water?: number; waterTint?: RGB; mirror?: boolean; flow?: number; height?: (x: number, z: number) => number; /** area covered: x0, x1, z0, z1 */ area?: [number, number, number, number]; /** rock that shows wherever the ground is steep */ cliff?: Layer; /** adds to or removes from the second layer, -1..1 */ paint?: (p: any) => any }
/** What things are to falling body parts, kept in userData.solids: a stone block, a lump (the shape stretched around its points), a surface, or a grid of ground heights. A lump given as an object is measured where it stands; up: only its lowest metres. */
export type Solid = { box: RGB; p: Vector3; q: Quaternion } | { lump: BufferGeometry | Object3D; up?: number } | { faces: BufferGeometry } | { ground: PlaneGeometry };
export interface Cap { tint: RGB; amount: number; s?: Surf; scale?: number; rough?: number }

const BASE = 'assets/env/', GL = new GLTFLoader(), surfs = new Map<string, Promise<Surf>>(), models = new Map<string, Promise<Group>>();
/** Fetched once, however many places are built of it */
const once = <T>(all: Map<string, Promise<T>>, n: string, get: () => Promise<T>) => { let p = all.get(n); if (!p) all.set(n, p = get()); return p; };
export const surf = (n: string) => once(surfs, n, async () => { const [c, nn, a] = await Promise.all([image(BASE + n + '_c.webp', true, 12), image(BASE + n + '_n.jpg', false, 12), image(BASE + n + '_a.webp', false, 12)]); return { c, n: nn, a }; });
/** A copy of its own for every place: each tints it differently */
export const model = async (n: string) => (await once(models, n, async () => (await GL.loadAsync(BASE + n + '.glb')).scene)).clone();
/** A place that has been built: what moves in it, its fires, and what the hour changes */
export interface Built { tick(t: number, focus: Vector3): void; fire: Fire; day?(on: boolean): void }

/** Seeded, so every visit to a look is identical. */
export function rng(seed: number) { let s = seed; const r = () => (s = (s * 48271) % 2147483647) / 2147483647; return Object.assign(r, { s: (a = 1) => (r() * 2 - 1) * a, in: (a: number, b: number) => a + r() * (b - a) }); }
export type Rng = ReturnType<typeof rng>;
const h3 = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export function noise(x: number, y: number, z: number) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), l = (a: number, b: number, t: number) => a + (b - a) * t, r = (k: number) => l(l(h3(X, Y, Z + k), h3(X + 1, Y, Z + k), u), l(h3(X, Y + 1, Z + k), h3(X + 1, Y + 1, Z + k), u), v); return l(r(0), r(1), w) * 2 - 1; }

const lumOf = (c: any) => c.dot(vec3(.3, .6, .1)), tone = (c: any, t: RGB, sat = 1): any => (mix as any)(vec3(lumOf(c)), c, num(sat)).mul(rgb(t)), fbm = (p: any, o = 3): any => mx_fractal_noise_float(p, o).mul(.5).add(.5);

/** Cloudy noise worked out once and stored: 16 x 16 units, repeats seamlessly, two independent channels. Far cheaper per pixel than computing it live. */
const cloud = (() => {
  const N = 512, D = new Uint16Array(N * N * 2), G = [0, 1].map(k => [16, 32, 64, 128].map((n, o) => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = h3(i % n, (i / n) | 0, 100 * k + o) * 2 - 1; return g; }));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let k = 0; k < 2; k++) { let v = 0, a = .62; for (let o = 0; o < 4; o++, a *= .5) { const n = 16 << o, g = G[k][o], X = x / N * n, Y = y / N * n, i = X | 0, j = Y | 0, f = X - i, e = Y - j, u = f * f * (3 - 2 * f), w = e * e * (3 - 2 * e), I = (i + 1) % n, J = (j + 1) % n; v += a * ((g[j * n + i] * (1 - u) + g[j * n + I] * u) * (1 - w) + (g[J * n + i] * (1 - u) + g[J * n + I] * u) * w); } D[(y * N + x) * 2 + k] = DataUtils.toHalfFloat(.5 + v * .36); }
  const t = new DataTexture(D, N, N, RGFormat, HalfFloatType); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
})();
export const cloud2 = (p: any): any => texture(cloud, p.div(16)).rg, cloud1 = (p: any): any => cloud2(p).x;

/** Ground: two scanned surfaces blended by their own height (mud fills the gaps between stones first), with standing water in the low spots. */
export function groundMaterial(g: Ground) {
  const m = new MeshStandardNodeMaterial(), p = positionWorld.xz, wob = cloud1(p.mul(.21).add(7));
  const read = (l: Layer) => { // two offset copies cross-faded by slow noise: hides the repeat
    const z = num(l.scale), a = p.mul(z), b = p.mul(z).mul(.83).add(vec2(.37, .61)), k = smoothstep(.42, .58, wob), s = (t: Texture) => mix(texture(t, a), texture(t, b), k);
    return { c: tone(s(l.s.c).rgb, l.tint, l.sat), n: s(l.s.n), a: s(l.s.a), r: num(l.rough ?? 1) };
  };
  const A = read(g.base); let c: any = A.c, n: any = A.n.rg, h: any = A.n.b, ao: any = A.a.r, r: any = A.a.g.mul(A.r);
  if (g.over) { const B = read(g.over), where = cloud1(p.mul(num(g.patch ?? .33)).add(3)), w = smoothstep(-.12, .12, where.add(g.paint ? g.paint(p) : float(0)).sub(num(1 - (g.cover ?? .5))).mul(2.4).add(B.n.b.sub(A.n.b).mul(.55))); c = mix(c, B.c, w); n = mix(n, B.n.rg, w); h = mix(h, B.n.b, w); ao = mix(ao, B.a.r, w); r = mix(r, B.a.g.mul(B.r), w); }
  c = c.mul(mix(float(.55), float(1.18), cloud1(p.mul(.6)))).mul(mix(float(.62), float(1), smoothstep(0, .3, h))); // broad stains, dark joints
  let nx: any = n.mul(2).sub(1), shine: any;
  if (g.water) {
    const wet = num(g.water), dip = cloud1(p.mul(.36).add(5)), low = smoothstep(.02, .1, wet.sub(dip).mul(1.6).add(float(.45).sub(h).mul(.3))), damp = smoothstep(-.22, .05, wet.sub(dip).mul(1.6).add(float(.45).sub(h).mul(.3)));
    const t = time.mul(num(g.flow ?? .25)), rip = cloud2(p.mul(2.1).add(vec2(t, t.mul(.7)))).add(cloud2(p.mul(3.3).sub(vec2(t.mul(.8), t.mul(1.1))))).sub(1).mul(.11);
    c = mix(c.mul(mix(float(1), float(.5), damp)), mix(c.mul(.22), rgb(g.waterTint ?? [.01, .012, .014]), .6), low); r = mix(mix(r, r.mul(.55), damp), float(.07), low); nx = mix(nx, rip, low); ao = mix(ao, float(1), low);
    if (g.mirror && Q.mirror) { const R = reflector({ resolutionScale: .4, bounces: false }); R.target.rotateX(-Math.PI / 2); (m as any).mirror = R.target; R.uvNode = (R.uvNode as any).add(rip.mul(.35)); const view = cameraPosition.sub(positionWorld).normalize(), fres = float(1).sub(abs(view.y)).pow(3).mul(.85).add(.09); shine = R.rgb.mul(low).mul(fres); }
  }
  const N = normalWorldGeometry; if (g.cliff) { const L = g.cliff, q = vec2(p.x.add(p.y), positionWorld.y).mul(num(L.scale)), w = smoothstep(.86, .66, N.y); c = mix(c, tone(texture(L.s.c, q).rgb, L.tint, L.sat).mul(smoothstep(-9, .5, positionWorld.y)), w); r = mix(r, float(.85), w); nx = mix(nx, texture(L.s.n, q).rg.mul(2).sub(1), w); } const B = bloody(c, r, h); c = B.c; r = B.r; ao = B.ao.mul(ao); nx = mix(nx, vec2(0), B.wet.mul(.8)); if (shine) m.emissiveNode = shine.mul(float(1).sub(B.wet.mul(.7)));
  m.colorNode = c; m.roughnessNode = clamp(r, .04, 1); m.aoNode = ao;
  m.normalNode = transformNormalToView(vec3(N.x.add(nx.x), N.y.mul(max(float(1).sub(nx.dot(nx)), .1).sqrt()), N.z.sub(nx.y)).normalize());
  return m;
}
export function groundMesh(g: Ground) {
  const [x0, x1, z0, z1] = g.area ?? [-35, 35, -35, 35], geo = new PlaneGeometry(x1 - x0, z1 - z0, Math.round((x1 - x0) / .3), Math.round((z1 - z0) / .3)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2), P = geo.attributes.position; if (g.height) { for (let i = 0; i < P.count; i++) P.setY(i, g.height(P.getX(i), P.getZ(i))); geo.computeVertexNormals(); }
  const m = groundMaterial(g), mesh = new Mesh(geo, m); mesh.receiveShadow = true; mesh.userData.solids = [{ ground: geo }]; if ((m as any).mirror) mesh.add((m as any).mirror); return mesh;
}

/** Stone and bark for built geometry (uv in metres), with moss, sand or dust settling on whatever faces up. */
/** Where the hero is. Tall stonework between her and the camera opens a soft round gap. */
export const heroAt = uniform(new Vector3());
export function solid(l: Layer, cap?: Cap, see = false) {
  const m = new MeshStandardNodeMaterial(), t = uv().mul(num(l.scale)), a = texture(l.s.a, t), nr = texture(l.s.n, t), xy = nr.rg.mul(2).sub(1), st = fbm(positionWorld.mul(1.3), 3);
  let c: any = tone(texture(l.s.c, t).rgb, l.tint, l.sat).mul(mix(float(.6), float(1.2), st)).mul(smoothstep(-.35, .7, positionWorld.y).mul(.5).add(.5)), r: any = a.g.mul(num(l.rough ?? 1));
  if (cap) [c, r] = settle(c, r, cap, nr.b);
  if (see) { const h = heroAt.add(vec3(0, 1, 0)), ray = h.sub(cameraPosition), L = ray.length(), dir = ray.div(L), v = positionWorld.sub(cameraPosition), along = v.dot(dir), off = v.sub(dir.mul(along)).length(), gap = smoothstep(.95, 1.55, off).add(smoothstep(L.sub(1), L.sub(.5), along)); m.maskNode = gap.greaterThan(interleavedGradientNoise(screenCoordinate.xy).mul(.96).add(.02)); (m as any).maskShadowNode = bool(true); }
  const B = bloody(c, r, st.mul(.5).add(nr.b.mul(.5))); m.colorNode = B.c; m.roughnessNode = clamp(B.r, .05, 1); m.aoNode = B.ao.mul(a.r); m.normalNode = normalMap(vec3(xy.mul(.5).add(.5), max(float(1).sub(xy.dot(xy)), .05).sqrt().mul(.5).add(.5)), vec2(1.1, -1.1)); return m;
}
function settle(c: any, r: any, cap: Cap, h: any = float(.5)): [any, any] { const w = smoothstep(.45, .7, normalWorldGeometry.y.mul(.55).add(fbm(positionWorld.mul(2.1), 4).mul(.7)).add(h.mul(.18)).sub(num(1 - cap.amount))), k = cap.s ? tone(texture(cap.s.c, positionWorld.xz.mul(num(cap.scale ?? .6))).rgb, cap.tint) : rgb(cap.tint).mul(fbm(positionWorld.mul(9), 2).mul(.6).add(.7)); return [mix(c, k, w), mix(r, num(cap.rough ?? .95), w)]; }

/** Copies of a scanned model, tinted to sit in the look. */
export class Props {
  constructor(readonly root: Group) {}
  private mats = new Map<string, MeshStandardNodeMaterial>();
  dress(src: Object3D, tint: RGB, sat = 1, cap?: Cap) {
    src.traverse(o => { const x = o as Mesh; if (!x.isMesh) return; const s = x.material as MeshStandardMaterial, key = s.uuid; let m = this.mats.get(key); if (!m) { m = new MeshStandardNodeMaterial(); m.copy(s as any); m.metalness = s.metalness; let c: any = tone(materialColor.rgb, tint, sat), r: any = materialRoughness; if (cap) [c, r] = settle(c, r, cap); m.colorNode = c; m.roughnessNode = r; if (s.alphaTest || s.transparent) { m.transparent = false; m.alphaTest = .4; m.side = DoubleSide; } this.mats.set(key, m); } x.material = m; x.castShadow = x.receiveShadow = true; });
    return src;
  }
  height(src: Object3D, part: string) { const g = new Group(); g.add(src.getObjectByName(part)!.clone()); g.updateMatrixWorld(true); const b = bounds(g); return b.b.y - b.a.y; }
  /** Puts one named part (or the whole model) on the ground, centred on its own footprint. */
  put(src: Object3D, part: string | null, x: number, z: number, o: { s?: number; ry?: number; rx?: number; rz?: number; y?: number; /** falling parts pass through it */ soft?: boolean } = {}) {
    let n = part ? src.getObjectByName(part) : src; if (!n) throw new Error('no part ' + part); n = n.clone(); n.position.set(0, 0, 0); const g = new Group(); g.add(n); g.updateMatrixWorld(true); const b = bounds(g); n.position.set(-(b.a.x + b.b.x) / 2, -b.a.y, -(b.a.z + b.b.z) / 2);
    g.scale.setScalar(o.s ?? 1); g.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ'); g.position.set(x, o.y ?? 0, z); this.root.add(g); if (!o.soft && !/branch|fern|candle/.test(part ?? '')) g.userData.solids = [{ lump: g }]; return g;
  }
}
function bounds(g: Object3D) { const a = new Vector3(1e9, 1e9, 1e9), b = a.clone().negate(), v = new Vector3(); g.traverse(o => { const m = o as Mesh; if (!m.isMesh) return; m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox!; for (let i = 0; i < 8; i++) { v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(m.matrixWorld); a.min(v); b.max(v); } }); return { a, b }; }

/** Worn cut stone: rounded edges, uneven faces, chipped corners. */
export function block(w: number, h: number, d: number, r: Rng, wear = 1) {
  const g = new BoxGeometry(w, h, d, 6, 6, 6), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, H = [w / 2, h / 2, d / 2], e = Math.min(.035 * wear + .01, Math.min(w, h, d) * .3), o = [r() * 9, r() * 9, r() * 9], p = [0, 0, 0], q = [0, 0, 0], ou = r() * 5, ov = r() * 5;
  for (let i = 0; i < P.count; i++) {
    const n = [N.getX(i), N.getY(i), N.getZ(i)]; p[0] = P.getX(i); p[1] = P.getY(i); p[2] = P.getZ(i);
    for (let k = 0; k < 3; k++) { const s = Math.round((p[k] / H[k] + 1) * 3); p[k] = [-H[k], -H[k] + e, -H[k] * .35, 0, H[k] * .35, H[k] - e, H[k]][s]; }
    const chip = Math.max(0, noise(p[0] * 3.1 + o[0], p[1] * 3.1 + o[1], p[2] * 3.1 + o[2]) - .15) * .09 * wear, R = e + chip; let l = 0; for (let k = 0; k < 3; k++) { q[k] = Math.max(-H[k] + R, Math.min(H[k] - R, p[k])); l += (p[k] - q[k]) ** 2; } l = Math.sqrt(l) || 1;
    const f = Math.min(1, R / l), j = noise(p[0] * 2.3 + o[0], p[1] * 2.3, p[2] * 2.3) * .018 * wear, a = [0, 1, 2].map(k => q[k] + (p[k] - q[k]) * f), nn = [0, 1, 2].map(k => (p[k] - q[k]) / l); P.setXYZ(i, a[0] + nn[0] * j, a[1] + nn[1] * j, a[2] + nn[2] * j); N.setXYZ(i, nn[0], nn[1], nn[2]);
    if (Math.abs(n[1]) > .5) U.setXY(i, p[0] + ou, p[2] + ov); else if (Math.abs(n[0]) > .5) U.setXY(i, p[2] + ou, -p[1] + ov); else U.setXY(i, p[0] + ou, -p[1] + ov);
  }
  return g;
}
/** Outline of a pointed gothic opening. */
export function lancet(cx: number, y0: number, w: number, h: number) { const a = w / 2, s = y0 + h - w * .82, p = new Path(); p.moveTo(cx - a, y0); p.lineTo(cx + a, y0); p.lineTo(cx + a, s); p.quadraticCurveTo(cx + a, s + w * .5, cx, y0 + h); p.quadraticCurveTo(cx - a, s + w * .5, cx - a, s); p.lineTo(cx - a, y0); return p; }
/** Torn cloth hanging from its top edge. */
export function banner(w: number, h: number, color: RGB, seed: number) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: .95 }), t = uv(), sd = num(seed), down = float(1).sub(t.y), n = cloud1(vec2(t.x.mul(5).add(sd), down.mul(2.2))), sway = time.mul(1.1).add(t.x.mul(3)).add(sd).sin().mul(.09).add(time.mul(2.3).add(down.mul(5)).sin().mul(.03)).mul(down);
  m.maskNode = n.mul(.55).add(cloud1(vec2(t.x.mul(11).add(sd), 1)).mul(.5)).add(float(1).sub(down).mul(.95)).greaterThan(.56); m.colorNode = rgb(color).mul(cloud1(t.mul(vec2(4, 9)).add(sd)).mul(.9).add(.4)).mul(mix(float(1), float(.45), smoothstep(.36, .3, abs(t.x.sub(.5))).mul(smoothstep(.27, .3, abs(t.x.sub(.5)))))); m.positionNode = positionLocal.add(vec3(0, 0, sway));
  const x = new Mesh(new PlaneGeometry(w, h, 8, 20).translate(0, -h / 2, 0), m); x.castShadow = x.receiveShadow = true; return x;
}
const turned = (ry: number, rx: number, rz: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), ry).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), rx)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rz));
export class Masonry {
  private parts: BufferGeometry[] = []; private solids: Solid[] = []; constructor(readonly r: Rng) {}
  add(g: BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, faces = false) {
    const p = new Vector3(x, y, z), q = turned(ry, rx, rz), box = (g as BoxGeometry).parameters; this.parts.push(g.applyMatrix4(new Matrix4().compose(p, q, new Vector3(1, 1, 1))));
    if (g.type === 'BoxGeometry') this.solids.push({ box: [box.width, box.height, box.depth], p, q }); else if (faces) this.solids.push({ faces: g }); else if (g.type !== 'TorusGeometry' && g.type !== 'TubeGeometry') this.solids.push({ lump: g }); /* window frames and rings would be filled in */ return this;
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) { return this.add(block(w, h, d, this.r), x, y, z, ry, rx, rz); }
  /** A run of coursed stone from a to b. top(t) gives the height along it, so walls can crumble. */
  wall(ax: number, az: number, bx: number, bz: number, top: (t: number) => number, th = .55, ch = .36) {
    const L = Math.hypot(bx - ax, bz - az), ry = -Math.atan2(bz - az, bx - ax), r = this.r; for (let y = 0, row = 0; y < 6; y += ch, row++) for (let s = row % 2 ? -.3 : 0; s < L;) { const w = r.in(.5, .95), t = Math.min(1, Math.max(0, (s + w / 2) / L)); if (y + ch * .5 < top(t) + r.s(.16)) this.box(w - .012, ch - .012, th + r.s(.05), ax + (bx - ax) * t, y + ch / 2, az + (bz - az) * t, ry + r.s(.012)); s += w; } return this;
  }
  drum(rad: number, h: number, flute = 0) {
    const e = .03, pr = [[.001, 0], [rad - e, 0], [rad, e], [rad, h * .33], [rad, h * .66], [rad, h - e], [rad - e, h], [.001, h]].map(([x, y]) => new Vector2(x, y)), g = new LatheGeometry(pr, 40), P = g.attributes.position, U = g.attributes.uv, o = this.r() * 20;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.atan2(z, x), q = Math.hypot(x, z), k = q < .01 ? 1 : 1 + noise(x * 3 + o, y * 3, z * 3) * .035 - Math.max(0, noise(x * 2.2, y * 2.6 + o, z * 2.2) - .3) * .16 - (flute && q > rad - .01 ? flute * (.5 + .5 * Math.cos(a * 16)) : 0); P.setXYZ(i, x * k, y, z * k); q < rad * .6 ? U.setXY(i, x + o, z) : U.setXY(i, a * rad + o, -y); } g.computeVertexNormals(); return g;
  }
  column(x: number, z: number, rad: number, H: number, o: { whole?: boolean; flute?: number; lean?: number } = {}) {
    this.box(rad * 2.9, .22, rad * 2.9, x, .11, z, this.r.s(.04)).add(this.drum(rad * 1.25, .16), x, .22, z); let y = .38; while (y < H - .2) { const h = this.r.in(.5, .75); this.add(this.drum(rad, h, o.flute), x + this.r.s(.012), y, z + this.r.s(.012), this.r() * 6, y > H - .9 && !o.whole ? this.r.s(.09) : 0); y += h; }
    if (o.whole) this.add(this.drum(rad * 1.25, .16), x, y, z).box(rad * 3, .26, rad * 3, x, y + .28, z); return this;
  }
  slab(shape: 'round' | 'gothic' | 'square', w: number, h: number, th: number) { // gravestones
    const s = new Shape(), a = w / 2; s.moveTo(-a, 0); s.lineTo(a, 0); if (shape === 'round') { s.lineTo(a, h - a); s.absarc(0, h - a, a, 0, Math.PI, false); } else if (shape === 'gothic') { s.lineTo(a, h * .62); s.quadraticCurveTo(a, h * .86, 0, h); s.quadraticCurveTo(-a, h * .86, -a, h * .62); } else { s.lineTo(a, h); s.lineTo(-a, h); } s.closePath();
    const g = new ExtrudeGeometry(s, { depth: th, bevelSize: .018, bevelThickness: .02, bevelSegments: 2, curveSegments: 14, steps: 2 }).translate(0, 0, -th / 2), P = g.attributes.position, o = this.r() * 30; for (let i = 0; i < P.count; i++) { const k = noise(P.getX(i) * 4 + o, P.getY(i) * 4, P.getZ(i) * 4) * .012; P.setXYZ(i, P.getX(i) + k, P.getY(i) + k, P.getZ(i) + k * .6); } g.computeVertexNormals(); const ng = g.index ? g.toNonIndexed() : g, n = ng.attributes.position.count; ng.setIndex([...Array(n).keys()]); return ng;
  }
  /** A tall wall with a broken top and pointed openings. Drawn in x/y, then stood up at (x, z) and turned by ry. Openings: centre, sill, width, height. */
  panel(w: number, top: (x: number) => number, holes: [number, number, number, number][], th: number, x: number, z: number, ry = 0) {
    const s = new Shape(), step = .42; s.moveTo(-w / 2, -.3); s.lineTo(w / 2, -.3); let y = top(w / 2); s.lineTo(w / 2, y); for (let i = w / 2; i > -w / 2 + .01; i -= step) { const n = Math.round(top(Math.max(-w / 2, i - step)) / .3) * .3 + this.r.s(.04); s.lineTo(i + this.r.s(.03), n); y = n; s.lineTo(Math.max(-w / 2, i - step), y); } s.closePath();
    for (const h of holes) s.holes.push(lancet(...h)); const g = new ExtrudeGeometry(s, { depth: th - .08, bevelSize: .04, bevelThickness: .04, bevelSegments: 1, curveSegments: 12 }).translate(0, 0, -th / 2 + .04), n = g.attributes.position.count; g.setIndex([...Array(n).keys()]); return this.add(g, x, 0, z, ry, 0, 0, true);
  }
  /** Raised frame around an opening, plus bars and a ring that throw a patterned shadow. */
  tracery([cx, y0, w, h]: [number, number, number, number], x: number, z: number, bars: number, ry = 0) {
    const pts = lancet(cx, y0, w, h).getPoints(14), at3 = (u: number, v: number) => new Vector3(u, v, 0), frame = new TubeGeometry(new CatmullRomCurve3(pts.map(p => at3(p.x, p.y)), false, 'catmullrom', .01), 90, .13, 6); this.add(frame, x, 0, z, ry);
    const spring = y0 + h - w * .82; for (let i = 1; i <= bars; i++) { const u = cx - w / 2 + w * i / (bars + 1); this.add(new BoxGeometry(.11, spring - y0 + (bars > 1 ? .1 : w * .55), .13), x + u * Math.cos(ry), y0 + (spring - y0 + (bars > 1 ? .1 : w * .55)) / 2, z - u * Math.sin(ry), ry); }
    if (bars > 1) { const n = bars + 1, r = w / n / 2; for (let i = 0; i < n; i++) { const u = cx - w / 2 + r * (2 * i + 1), a = new TorusGeometry(r, .055, 6, 18, Math.PI); this.add(a, x + u * Math.cos(ry), spring, z - u * Math.sin(ry), ry); } const R = w * .24, ry0 = spring + w * .36; this.add(new TorusGeometry(R, .07, 6, 28), x + cx * Math.cos(ry), ry0, z - cx * Math.sin(ry), ry); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, g = new TorusGeometry(R * .34, .035, 5, 14).translate(Math.cos(a) * R * .6, Math.sin(a) * R * .6, 0); this.add(g, x + cx * Math.cos(ry), ry0, z - cx * Math.sin(ry), ry); } }
    return this;
  }
  build(m: MeshStandardNodeMaterial) { const x = new Mesh(mergeGeometries(this.parts)!, m); x.castShadow = x.receiveShadow = true; x.userData.solids = this.solids; return x; }
}

/** A leafless tree: every branch forks into thinner, more crooked ones. */
export function deadTree(r: Rng, H = 5, spread = .75) {
  const parts: BufferGeometry[] = [], grow = (p: Vector3, d: Vector3, len: number, rad: number, lv: number) => {
    const pts = [p.clone()], q = p.clone(), dir = d.clone(); for (let i = 0; i < 4; i++) { dir.add(new Vector3(r.s(.3), r.s(.16) + .03, r.s(.3)).multiplyScalar(lv ? 1.1 : .5)).normalize(); q.addScaledVector(dir, len / 4); pts.push(q.clone()); }
    const c = new CatmullRomCurve3(pts), n = lv > 2 ? 5 : 9, sides = lv > 2 ? 4 : lv > 1 ? 5 : 9, g = new TubeGeometry(c, n, rad, sides), P = g.attributes.position, U = g.attributes.uv, o = new Vector3(), v = new Vector3(), end = lv > 3 ? .15 : .6; for (let i = 0; i <= n; i++) { c.getPointAt(i / n, o); const k = (1 + (end - 1) * i / n) * (lv ? 1 : 1 + .8 * Math.max(0, .3 - i / n) / .3); for (let j = 0; j <= sides; j++) { const a = i * (sides + 1) + j, kk = k * (1 + noise(i, j * 1.7, lv + rad * 40) * .22); v.fromBufferAttribute(P, a).sub(o).multiplyScalar(kk).add(o); P.setXYZ(a, v.x, v.y, v.z); U.setXY(a, j / sides * rad * 6.3, i / n * len); } } g.computeVertexNormals(); parts.push(g);
    if (lv < 4) for (let i = 0, k = lv ? 3 : 5; i < k; i++) { const t = .42 + .58 * (i + .6) / k, at = c.getPointAt(Math.min(1, t)), a = i * 2.4 + r() * 1.2, nd = dir.clone().multiplyScalar(.55).add(new Vector3(Math.cos(a) * spread, r.in(.05, .5), Math.sin(a) * spread)).normalize(); grow(at, nd, len * r.in(.5, .74), rad * (1 + (end - 1) * t) * .6, lv + 1); }
  }; grow(new Vector3(0, -.1, 0), new Vector3(r.s(.15), 1, r.s(.15)).normalize(), H * .5, H * .045, 0); return mergeGeometries(parts)!;
}

/** Tufts of grass, each a handful of bent blades that lean in the wind. */
export function grass(r: Rng, count: number, at: (r: Rng) => [number, number, number] | null, root: RGB, tip: RGB, H = .32, wind = .05) {
  const pos: number[] = [], uvs: number[] = [], idx: number[] = []; for (let b = 0; b < 11; b++) { const a = b * 2.4 + r() * .8, ln = r.in(.25, .85), h = r.in(.55, 1), w = r.in(.012, .024), x = r.s(.1), z = r.s(.1), n = pos.length / 3; for (let i = 0; i < 5; i++) { const t = i / 4, o = ln * t * t * .8, ww = w * (1 - t * .92); pos.push(x + Math.cos(a) * o - Math.sin(a) * ww, h * t * (1 - .22 * t), z + Math.sin(a) * o + Math.cos(a) * ww, x + Math.cos(a) * o + Math.sin(a) * ww, h * t * (1 - .22 * t), z + Math.sin(a) * o - Math.cos(a) * ww); uvs.push(0, t, 1, t); if (i) { const k = n + i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); } } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)); g.setIndex(idx); g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  const m = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: .85 }), t = uv().y; m.normalNode = transformNormalToView(vec3(0, 1, 0)); /* lit like the ground it grows from */ m.colorNode = mix(rgb(root), rgb(tip), t.mul(t.mul(.4).add(.6))).mul(hash(instanceIndex).mul(.7).add(.6)); m.positionNode = positionLocal.add(vec3(mx_noise_float(vec3(positionLocal.xz.mul(.5), time.mul(.8))), 0, mx_noise_float(vec3(positionLocal.zx.mul(.5), time.mul(.7)))).mul(num(wind)).mul(t));
  count = Math.round(count * Q.grass); const x = new InstancedMesh(g, m, count), M = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0); let n = 0; for (let i = 0; i < count * 6 && n < count; i++) { const p = at(r); if (!p) continue; const s = r.in(.6, 1.25); M.compose(new Vector3(...p), q.setFromAxisAngle(up, r() * 6.3), new Vector3(s * H * 1.3, s * H, s * H * 1.3)); x.setMatrixAt(n++, M); } x.count = n; x.receiveShadow = true; x.frustumCulled = false; return x;
}

/** All flames are one material; what tells them apart comes with each: where in the noise it burns, and its colour */
let burning: SpriteNodeMaterial | undefined;
function fireMaterial() {
  const own = (of: (o: any) => any, x: any): any => uniform(x).onObjectUpdate(({ object }: any) => of(object?.userData) ?? x), k = own(d => d?.k, 0), col = own(d => d?.col, new Vector3(1, .36, .07));
  const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }), u = uv(), n = mx_fractal_noise_float(vec3(u.x.mul(2.6).add(k), u.y.mul(1.7).sub(time.mul(1.9)), time.mul(.5).add(k)), 3), d = abs(u.x.sub(.5).add(n.mul(.16).mul(u.y))).mul(2), body = float(1).sub(smoothstep(0, max(float(1).sub(u.y), .001).pow(.7).mul(.62), d)) /* never to nothing at the tip: a graphics card may make anything of 0 / 0 */.mul(smoothstep(0, .14, u.y)).mul(smoothstep(1, .45, u.y.add(n.mul(.35))));
  m.colorNode = mix(col.mul(.8), vec3(1, .82, .5), body.pow(3)).mul(body.pow(1.4)).mul(5.5); return m;
}
/** One flame, s m wide. k: any number, so that no two burn alike */
export function flame(s: number, col: RGB = [1, .36, .07], k = 0) { const f = new Sprite((burning ??= fireMaterial()) as any); f.userData.k = k; f.userData.col = new Vector3(...col); f.scale.set(s * .8, s * 1.35, 1); return f; }
/** m */
const FADE = 3, ease = (x: number) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
export class Fire {
  /** Every fire in the level is an emitter; a handful of real lights follow the camera and serve the nearest ones, so cost stays flat. */
  private spots: { p: Vector3; c: Color; i: number; range: number; k: number; d: number }[] = []; private own?: Fire['spots'];
  /** The lights themselves. The same ones in every place, or every surface would need a new shader */ static readonly pool = Array.from({ length: Q.lights }, () => new PointLight(0xffffff, 0, 8, 1.9));
  /** The one of the level that is shown, for whoever carries a light through it */ static here?: Fire;
  constructor(readonly root: Group) {}
  /** Only what belongs to the place still burns: whoever carried a light has left. */
  clear() { this.own ??= [...this.spots]; this.spots = [...this.own]; }
  flame(x: number, y: number, z: number, s: number, col: RGB = [1, .36, .07]) { const f = flame(s, col, x * 3.7 + z * 1.9); f.position.set(x, y + s * .6, z); this.root.add(f); return f; }
  light(x: number, y: number, z: number, color: number, i: number, range: number) { const s = { p: new Vector3(x, y, z), c: new Color(color), i, range, k: this.spots.length * 17.3, d: 0 }; this.spots.push(s); return s; }
  update(t: number, f: Vector3) {
    for (const s of this.spots) s.d = Math.hypot(s.p.x - f.x, s.p.z - f.z) - Math.min(3, s.i * .1); this.spots.sort((a, b) => a.d - b.d);
    const next = this.spots[Fire.pool.length]?.d ?? 1e9; // whoever is about to lose his light to the next one has none left by then, so nothing jumps
    Fire.pool.forEach((l, n) => { const s = this.spots[n]; if (!s) { l.intensity = 0; return; } l.position.copy(s.p); l.color.copy(s.c); l.distance = s.range; l.intensity = s.i * Math.min(1, Math.max(0, (17 - s.d) / 4)) * ease((next - s.d) / FADE) * (1 + noise(t * 7 + s.k, s.k, 0) * .13 + noise(t * 2.3 + s.k, 5, s.k) * .1); });
  }
}

/** Dust, embers or spores drifting through the light. */
export function motes(count: number, col: RGB, o: { size?: number; rise?: number; drift?: number; box?: RGB; glow?: number } = {}) {
  const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }), B = rgb(o.box ?? [16, 5, 14]), c = uniform(new Vector3()), tint = rgb(col), i = instanceIndex, h = (k: number) => hash(i.add(k * 7919));
  const p = vec3(h(1), h(2), h(3)).mul(B).add(vec3(time.mul(num(o.drift ?? .12)).mul(h(4).add(.4)), time.mul(num(o.rise ?? .06)).mul(h(5).add(.4)), mx_noise_float(vec3(h(6).mul(40), time.mul(.2), 0)).mul(.6))).sub(c); m.positionNode = p.mod(B).sub(vec3(B.x.mul(.5), 0, B.z.mul(.5))).add(c.mul(vec3(1, 0, 1)));
  m.scaleNode = h(7).mul(.8).add(.5).mul(num(o.size ?? .022)); m.colorNode = tint.mul(smoothstep(.5, 0, uv().sub(.5).length())).mul(num(o.glow ?? .5)).mul(time.mul(h(8).mul(2).add(.5)).add(h(9).mul(6)).sin().mul(.4).add(.6)); const s = new Sprite(m as any); (s as any).count = count; s.frustumCulled = false; return { mesh: s, follow: (v: Vector3) => { (c.value as Vector3).set(v.x, 0, v.z); }, tint: (x: RGB) => { tint.value.set(...x); } };
}

/** Low mist lying over the ground in thin sheets. */
export function mist(col: RGB | any, dens: number, heights = [.12, .36, .7], speed = .05, at = [0, 0, 60, 60], solidity = .36) {
  const g = new Group(); heights.slice(0, Q.mist).forEach((y, k) => { const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), p = positionWorld.xz, v = num(speed), n = num(k), w = cloud1(p.mul(.26).add(vec2(time.mul(v), n.mul(5.3)))), f = cloud1(p.mul(.85).sub(vec2(time.mul(v).mul(1.6), n.mul(2)))); m.colorNode = Array.isArray(col) ? rgb(col) : col; m.opacityNode = smoothstep(0, .5, w.mul(.7).add(f.mul(.3)).sub(num(solidity))).mul(num(dens)); const x = new Mesh(new PlaneGeometry(at[2], at[3]).rotateX(-Math.PI / 2), m); x.position.set(at[0], y, at[1]); x.renderOrder = 2 + k; g.add(x); }); return g;
}
