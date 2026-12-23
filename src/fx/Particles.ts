import {
  AdditiveBlending,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  NormalBlending,
  PlaneGeometry,
  Vector3,
} from 'three/webgpu';
import {
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  float,
  length,
  mx_fractal_noise_float,
  positionGeometry,
  smoothstep,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';

export type Kind = 'smoke' | 'blood' | 'spark';
interface P {
  x: Vector3;
  v: Vector3;
  life: number;
  age: number;
  s0: number;
  s1: number;
  rot: number;
  spin: number;
  seed: number;
  drag: number;
  g: number;
  alpha: number;
  col: [number, number, number];
}

/** Camera-facing instanced quads. Blood and sparks stretch along their velocity. */
export class Particles {
  /** A drop reached the floor. True if it is gone, false if there is no floor here. */ land?: (p: P) => boolean;
  mesh: Mesh;
  list: P[] = [];
  private A: InstancedBufferAttribute;
  private B: InstancedBufferAttribute;
  private D: InstancedBufferAttribute;
  constructor(
    public kind: Kind,
    private max: number,
  ) {
    const g = new InstancedBufferGeometry(),
      q = new PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    g.setAttribute('uv', q.attributes.uv);
    g.setAttribute('normal', q.attributes.normal);
    const mk = (n: string) => {
      const a = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(n, a);
      return a;
    };
    this.A = mk('iA');
    this.B = mk('iB');
    this.D = mk('iD');
    g.instanceCount = 0;
    const m = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: kind === 'spark' ? AdditiveBlending : NormalBlending,
    });
    const A = attribute('iA', 'vec4') as any,
      B = attribute('iB', 'vec4') as any,
      D = attribute('iD', 'vec4') as any; // pos+size | vel+rot | rgb+alpha
    const c = cameraViewMatrix.mul(vec4(A.xyz, 1)) as any,
      pl = (positionGeometry as any).xy;
    if (kind === 'smoke') {
      const s = B.w.sin(),
        k = B.w.cos(),
        r: any = vec2(pl.x.mul(k).sub(pl.y.mul(s)), pl.x.mul(s).add(pl.y.mul(k)));
      m.vertexNode = cameraProjectionMatrix.mul(c.add(vec4((r as any).mul(A.w), 0, 0)));
      const n = mx_fractal_noise_float(vec3(uv().mul(2.6), B.w.mul(0.35).add(A.w)), 4)
        .mul(0.5)
        .add(0.5);
      m.colorNode = D.xyz.mul(n.mul(0.9).add(0.35));
      m.opacityNode = smoothstep(0.5, 0.05, length(uv().sub(0.5)))
        .mul(smoothstep(0.18, 0.66, n))
        .mul(D.w);
    } else {
      const vv = (cameraViewMatrix.mul(vec4(B.xyz, 0)) as any).xy,
        l = length(vv).max(0.001),
        d = vv.div(l),
        len = A.w.mul(float(1).add(l.mul(kind === 'spark' ? 0.9 : 0.42)));
      m.vertexNode = cameraProjectionMatrix.mul(c.add(vec4(d.mul(pl.y.mul(len)).add(vec2(d.y, d.x.negate()).mul(pl.x.mul(A.w))), 0, 0)));
      m.colorNode = D.xyz;
      m.opacityNode = smoothstep(0.5, kind === 'spark' ? 0 : 0.32, length(uv().sub(0.5))).mul(D.w);
    }
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = kind === 'smoke' ? 2 : 3;
  }
  emit(p: Partial<P> & { x: Vector3; v: Vector3; life: number }) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({
      age: 0,
      s0: 0.1,
      s1: 0.1,
      rot: 0,
      spin: 0,
      seed: 0,
      drag: 0,
      g: 0,
      alpha: 1,
      col: [1, 1, 1],
      ...p,
      x: p.x.clone(),
      v: p.v.clone(),
    });
  }
  step(dt: number) {
    for (const p of this.list) {
      p.age += dt;
      p.v.multiplyScalar(Math.exp(-p.drag * dt));
      p.v.y -= p.g * dt;
      p.x.addScaledVector(p.v, dt);
      p.rot += p.spin * dt;
      if (p.g && p.x.y < 0.012 && this.land) {
        if (p.x.y > -0.2 && this.land(p)) p.life = 0;
      } else if (p.g && p.x.y < 0.012) {
        p.x.y = 0.012;
        p.v.set(0, 0, 0);
        p.g = 0;
        p.s1 = p.s0 *= 0.8;
        p.life = p.age + 2.2;
      }
    }
    this.list = this.list.filter(p => p.age < p.life);
  }
  sync() {
    const { A, B, D } = this;
    this.list.forEach((p, i) => {
      const k = p.age / p.life,
        s = p.s0 + (p.s1 - p.s0) * (1 - (1 - k) ** 2.2),
        al = p.alpha * (this.kind === 'smoke' ? Math.min(1, k * 9) * (1 - k) ** 1.5 : 1 - k ** 3);
      A.setXYZW(i, p.x.x, p.x.y, p.x.z, s);
      B.setXYZW(i, p.v.x, p.v.y, p.v.z, p.rot);
      D.setXYZW(i, ...p.col, al);
    });
    (this.mesh.geometry as InstancedBufferGeometry).instanceCount = this.list.length;
    this.mesh.visible = this.list.length > 0;
    A.needsUpdate = B.needsUpdate = D.needsUpdate = true;
  }
}
