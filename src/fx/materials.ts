import { Color, DoubleSide, MeshBasicNodeMaterial, MeshStandardNodeMaterial, AdditiveBlending, Vector3 } from 'three/webgpu';
import {
  abs,
  attribute,
  clamp,
  float,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalView,
  positionGeometry,
  positionViewDirection,
  positionWorld,
  smoothstep,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { bloody } from '../gore/Stains';
import { num, rgb } from './numbers';

export interface BodyUniforms {
  dissolve: { value: number };
  wound: { value: number };
  flash: { value: number };
}
export function bodyUniforms() {
  return {
    dissolve: uniform(0),
    wound: uniform(0),
    flash: uniform(0),
    /** 0 fresh .. 1 dried: cut surfaces */ dry: uniform(0),
    woundPos: uniform(new Vector3(0, 1.24, -0.13)),
  };
}
export type BodyU = ReturnType<typeof bodyUniforms>;
type U = BodyU;
const NOWHERE = new Vector3(0, -9, 0);
/** Uniforms for materials shared by many bodies: each mesh brings its own values in userData.body. One set of materials means shaders are built once, not once per thrall. */
export function sharedUniforms(): BodyU {
  const of = (k: 'dissolve' | 'wound' | 'flash' | 'dry') =>
    uniform(0).onObjectUpdate(({ object }: any) => object?.userData.body?.[k].value ?? 0) as BodyU['dissolve'];
  return {
    dissolve: of('dissolve'),
    wound: of('wound'),
    flash: of('flash'),
    dry: of('dry'),
    woundPos: uniform(new Vector3()).onObjectUpdate(
      ({ object }: any) => object?.userData.body?.woundPos.value ?? NOWHERE,
    ) as unknown as BodyU['woundPos'],
  };
}

export function bodyMaterial(u: U, o: { color: number; rough: number; metal?: number; grain?: number; cloth?: boolean }) {
  const m = new MeshStandardNodeMaterial({ roughness: o.rough, metalness: o.metal ?? 0, ...(o.cloth ? { side: DoubleSide } : {}) });
  const p = positionGeometry,
    grain = mx_fractal_noise_float(p.mul(num(o.grain ?? 16)), 3)
      .mul(0.5)
      .add(0.5);
  const c = uniform(new Color(o.color));
  m.colorNode = c.mul(mix(float(0.55), float(1.25), grain));
  m.roughnessNode = clamp(num(o.rough).add(grain.sub(0.5).mul(0.35)), 0.08, 1);
  return effects(m, u);
}

/** Everything a skill can do to a body: dissolve with a burning edge, glowing wound, hit flash. p: where on her it is, for cloth that moves by itself */
export function effects<M extends MeshStandardNodeMaterial>(m: M, u: U, solid?: any, p: any = positionGeometry) {
  const n = mx_fractal_noise_float(p.mul(7), 3).mul(0.55).add(0.5).clamp(0.01, 0.99),
    alive = n.greaterThan(u.dissolve);
  m.maskNode = solid ? alive.and(solid) : alive;
  const edge = smoothstep(u.dissolve.add(0.085), u.dissolve, n).mul(smoothstep(0, 0.06, u.dissolve));
  const d = p.distance(u.woundPos),
    crack = float(1)
      .sub(abs(mx_noise_float(p.mul(26))))
      .pow(9);
  const pulse = time.mul(5).sin().mul(0.2).add(0.8);
  const wound = smoothstep(0.045, 0.0, d)
    .mul(1.5)
    .add(smoothstep(0.17, 0.02, d).mul(crack))
    .mul(u.wound)
    .mul(pulse);
  m.emissiveNode = vec3(0.32, 0.62, 1)
    .mul(edge.mul(3.2))
    .add(vec3(1, 0.035, 0.012).mul(wound.mul(3.4)))
    .add(
      vec3(1, 0.4, 0.26)
        .mul(u.flash)
        .mul(
          float(1)
            .sub(abs(normalView.dot(positionViewDirection)))
            .pow(2.6)
            .mul(0.36)
            .add(0.004),
        ),
    );
  return m;
}

export function ghostMaterial() {
  const fade = uniform(0),
    m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
  const f = float(1)
    .sub(abs(normalView.dot(positionViewDirection)))
    .pow(1.6);
  const n = mx_fractal_noise_float(positionGeometry.mul(9).sub(vec3(0, time.mul(1.5), 0)), 2)
    .mul(0.5)
    .add(0.5);
  m.colorNode = vec3(0.16, 0.34, 0.75)
    .mul(f.mul(1.7).add(0.08))
    .mul(smoothstep(float(1).sub(fade), float(1.25).sub(fade), n.add(0.15)))
    .mul(fade);
  return { m, fade };
}

export function ribbonMaterial(color: [number, number, number]) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
  const a = attribute('fade', 'float') as any,
    t = uv(),
    streak = mx_noise_float(vec2(t.x.mul(17), t.y.mul(1.4)))
      .mul(0.5)
      .add(0.6);
  m.colorNode = rgb(color)
    .mul(a.mul(a))
    .mul(smoothstep(0, 0.95, t.x).pow(4).mul(1.2).add(0.02))
    .mul(streak);
  return m;
}

export function floorMaterial() {
  const m = new MeshStandardNodeMaterial(),
    p = positionWorld.xz;
  const big = mx_fractal_noise_float(p.mul(0.45), 4).mul(0.5).add(0.5),
    fine = mx_fractal_noise_float(p.mul(5), 4).mul(0.5).add(0.5);
  const cell = abs(p.fract().sub(0.5)),
    line = smoothstep(0.485, 0.499, cell.x.max(cell.y));
  const B = bloody(
    mix(vec3(0.03, 0.032, 0.037), vec3(0.082, 0.082, 0.083), fine.mul(0.6).add(big.mul(0.4))).mul(mix(float(1), float(0.45), line)),
    mix(float(0.36), float(0.88), smoothstep(0.3, 0.72, big.add(fine.sub(0.5).mul(0.3)))) /* damp patches */,
    fine,
  );
  m.colorNode = B.c;
  m.roughnessNode = B.r;
  return m;
}
