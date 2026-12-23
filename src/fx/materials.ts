import { Color, DoubleSide, MeshBasicNodeMaterial, MeshStandardNodeMaterial, AdditiveBlending, Vector3 } from 'three/webgpu';
import { abs, attribute, clamp, float, mix, mx_fractal_noise_float, mx_noise_float, normalView, positionGeometry, positionViewDirection, positionWorld, smoothstep, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { bloody } from '../gore/Stains';

export interface BodyUniforms { dissolve: { value: number }; wound: { value: number }; flash: { value: number } }
export function bodyUniforms() { return { dissolve: uniform(0), wound: uniform(0), flash: uniform(0), /** 0 fresh .. 1 dried: cut surfaces */ dry: uniform(0), woundPos: uniform(new Vector3(0, 1.24, -.13)) }; }
export type BodyU = ReturnType<typeof bodyUniforms>;
type U = BodyU; const NOWHERE = new Vector3(0, -9, 0);
/** Uniforms for materials shared by many bodies: each mesh brings its own values in userData.body. One set of materials means shaders are built once, not once per thrall. */
export function sharedUniforms(): BodyU { const of = (k: 'dissolve' | 'wound' | 'flash' | 'dry') => uniform(0).onObjectUpdate(({ object }: any) => object?.userData.body?.[k].value ?? 0) as BodyU['dissolve']; return { dissolve: of('dissolve'), wound: of('wound'), flash: of('flash'), dry: of('dry'), woundPos: uniform(new Vector3()).onObjectUpdate(({ object }: any) => object?.userData.body?.woundPos.value ?? NOWHERE) as unknown as BodyU['woundPos'] }; }

export function bodyMaterial(u: U, o: { color: number; rough: number; metal?: number; grain?: number; cloth?: boolean }) {
  const m = new MeshStandardNodeMaterial({ roughness: o.rough, metalness: o.metal ?? 0, ...(o.cloth ? { side: DoubleSide } : {}) });
  const p = positionGeometry, grain = mx_fractal_noise_float(p.mul(o.grain ?? 16), 3).mul(.5).add(.5);
  const c = uniform(new Color(o.color));
  m.colorNode = c.mul(mix(float(.55), float(1.25), grain));
  m.roughnessNode = clamp(float(o.rough).add(grain.sub(.5).mul(.35)), .08, 1);
  return effects(m, u);
}

/** Everything a skill can do to a body: dissolve with a burning edge, glowing wound, hit flash. */
export function effects<M extends MeshStandardNodeMaterial>(m: M, u: U, solid?: any) {
  const p = positionGeometry, n = mx_fractal_noise_float(p.mul(7), 3).mul(.55).add(.5).clamp(.01, .99), alive = n.greaterThan(u.dissolve);
  m.maskNode = solid ? alive.and(solid) : alive;
  const edge = smoothstep(u.dissolve.add(.085), u.dissolve, n).mul(smoothstep(0, .06, u.dissolve));
  const d = p.distance(u.woundPos), crack = float(1).sub(abs(mx_noise_float(p.mul(26)))).pow(9);
  const pulse = time.mul(5).sin().mul(.2).add(.8);
  const wound = smoothstep(.045, .0, d).mul(1.5).add(smoothstep(.17, .02, d).mul(crack)).mul(u.wound).mul(pulse);
  m.emissiveNode = vec3(.32, .62, 1).mul(edge.mul(3.2)).add(vec3(1, .035, .012).mul(wound.mul(3.4))).add(vec3(1, .4, .26).mul(u.flash).mul(float(1).sub(abs(normalView.dot(positionViewDirection))).pow(2.6).mul(.36).add(.004)));
  return m;
}

export function cloakMaterial(u: U) {
  const m = new MeshStandardNodeMaterial({ roughness: .92, side: DoubleSide });
  const t = uv(), weave = mx_fractal_noise_float(vec2(t.x.mul(26), t.y.mul(7)), 3).mul(.5).add(.5);
  m.colorNode = mix(vec3(.01, .011, .016), vec3(.042, .039, .048), weave).mul(mix(float(1), float(.6), t.y));
  const n = mx_fractal_noise_float(vec3(t.mul(vec2(5, 6)), 3), 3).mul(.55).add(.5).clamp(.01, .99);
  const tatter = mx_noise_float(vec2(t.x.mul(13), t.y.mul(2.2))).mul(.13).add(mx_noise_float(t.x.mul(47)).mul(.035)); // torn hem
  m.maskNode = n.greaterThan(u.dissolve).and(t.y.lessThan(float(.9).add(tatter)));
  m.emissiveNode = vec3(.32, .62, 1).mul(smoothstep(u.dissolve.add(.16), u.dissolve, n).mul(smoothstep(0, .06, u.dissolve)).mul(4));
  return m;
}

export function ghostMaterial() {
  const fade = uniform(0), m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
  const f = float(1).sub(abs(normalView.dot(positionViewDirection))).pow(1.6);
  const n = mx_fractal_noise_float(positionGeometry.mul(9).sub(vec3(0, time.mul(1.5), 0)), 2).mul(.5).add(.5);
  m.colorNode = vec3(.16, .34, .75).mul(f.mul(1.7).add(.08)).mul(smoothstep(float(1).sub(fade), float(1.25).sub(fade), n.add(.15))).mul(fade);
  return { m, fade };
}

export function ribbonMaterial(color: [number, number, number]) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
  const a = attribute('fade', 'float') as any, t = uv(), streak = mx_noise_float(vec2(t.x.mul(17), t.y.mul(1.4))).mul(.5).add(.6);
  m.colorNode = vec3(...color).mul(a.mul(a)).mul(smoothstep(0, .95, t.x).pow(4).mul(1.2).add(.02)).mul(streak);
  return m;
}

export function floorMaterial() {
  const m = new MeshStandardNodeMaterial(), p = positionWorld.xz;
  const big = mx_fractal_noise_float(p.mul(.45), 4).mul(.5).add(.5), fine = mx_fractal_noise_float(p.mul(5), 4).mul(.5).add(.5);
  const cell = abs(p.fract().sub(.5)), line = smoothstep(.485, .499, cell.x.max(cell.y));
  const B = bloody(mix(vec3(.03, .032, .037), vec3(.082, .082, .083), fine.mul(.6).add(big.mul(.4))).mul(mix(float(1), float(.45), line)), mix(float(.36), float(.88), smoothstep(.3, .72, big.add(fine.sub(.5).mul(.3)))) /* damp patches */, fine); m.colorNode = B.c; m.roughnessNode = B.r;
  return m;
}
