import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Mesh, Vector3 } from 'three/webgpu';
import { ribbonMaterial } from './materials';

const N = 96;
/** Weapon trail between a blade's base and tip, smoothed so 40 m/s swings still read as an arc. */
export class Ribbon {
  mesh: Mesh;
  private pts: { a: Vector3; b: Vector3; age: number }[] = [];
  private fade: Float32Array;
  constructor(
    color: [number, number, number],
    private life: number,
  ) {
    const g = new BufferGeometry(),
      idx: number[] = [],
      uv = new Float32Array(N * 4);
    this.fade = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      uv.set([0, i / N, 1, i / N], i * 4);
      if (i + 1 < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(N * 6), 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setAttribute('fade', new BufferAttribute(this.fade, 1));
    g.setIndex(idx);
    this.mesh = new Mesh(g, ribbonMaterial(color));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }
  clear() {
    this.pts = [];
  }
  push(a: Vector3, b: Vector3) {
    this.pts.push({ a: a.clone(), b: b.clone(), age: 0 });
  }
  step(dt: number) {
    for (const p of this.pts) p.age += dt;
    this.pts = this.pts.filter(p => p.age < this.life);
  }
  sync() {
    this.mesh.visible = this.pts.length > 2;
    if (!this.mesh.visible) return;
    const A = new CatmullRomCurve3(this.pts.map(p => p.a)),
      B = new CatmullRomCurve3(this.pts.map(p => p.b)),
      pos = this.mesh.geometry.attributes.position,
      v = new Vector3(),
      n = this.pts.length;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1),
        f = t * (n - 1),
        k = Math.min(n - 2, Math.floor(f)),
        age = this.pts[k].age + (this.pts[k + 1].age - this.pts[k].age) * (f - k),
        al = (1 - age / this.life) * Math.min(1, t * 4);
      A.getPoint(t, v);
      pos.setXYZ(i * 2, v.x, v.y, v.z);
      B.getPoint(t, v);
      pos.setXYZ(i * 2 + 1, v.x, v.y, v.z);
      this.fade[i * 2] = this.fade[i * 2 + 1] = al;
    }
    pos.needsUpdate = true;
    this.mesh.geometry.attributes.fade.needsUpdate = true;
  }
}
