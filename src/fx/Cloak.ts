import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Vector3, Material } from 'three/webgpu';
import { Rig } from '../anim/Rig';
import type { Cloth } from './Skirt';

const C = 17,
  R = 18,
  PIN = C * 2,
  step01 = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  v = new Vector3(),
  a = new Vector3(),
  b = new Vector3();
/** Position-based cloth pinned across the shoulders. It reacts live, so dashes, stabs and teleports all move it. */
export class Cloak implements Cloth {
  mesh: Mesh;
  x = new Float32Array(C * R * 3);
  o = new Float32Array(C * R * 3);
  private rest: Vector3[] = [];
  private cons: [number, number, number, number][] = [];
  private toBone: Matrix4;
  wind = new Vector3();
  private t = 0;
  /** Pull towards the tailored shape, so big lunges never leave the cloak bunched up. */ shape = 5;
  constructor(
    private rig: Rig,
    mat: Material,
  ) {
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        // Tailored to her: starts under the hood's cowl, lies over the shoulders, then falls.
        const u = (i / (C - 1)) * 2 - 1,
          k = j / (R - 1),
          an = u * (1.72 - 0.68 * step01(0, 0.35, k)),
          side = Math.sin(an) ** 2,
          l = k * 1.22,
          r = 0.114 + 0.022 * step01(0, 0.1, l) + side * 0.085 * step01(0, 0.17, l) + 0.19 * k;
        this.rest.push(
          new Vector3(Math.sin(an) * r, 1.472 - l + side * 0.05 * step01(0, 0.17, l), -0.06 - Math.cos(an) * r * (1 - 0.12 * k)),
        );
      }
    const link = (p: number, q: number, s: number) => this.cons.push([p, q, this.rest[p].distanceTo(this.rest[q]), s]);
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        const p = j * C + i;
        if (j + 1 < R) link(p, p + C, 1);
        if (i + 1 < C) link(p, p + 1, 0.9);
        if (i + 1 < C && j + 1 < R) {
          link(p, p + C + 1, 0.35);
          link(p + 1, p + C, 0.35);
        }
        if (j + 2 < R) link(p, p + 2 * C, 0.12);
        if (i + 2 < C) link(p, p + 2, 0.12);
      }
    this.toBone = rig.rest.get('spine_03')!.clone().invert();
    const g = new BufferGeometry(),
      uv = new Float32Array(C * R * 2),
      idx: number[] = [];
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        uv[(j * C + i) * 2] = i / (C - 1);
        uv[(j * C + i) * 2 + 1] = j / (R - 1);
        if (i + 1 < C && j + 1 < R) {
          const p = j * C + i;
          idx.push(p, p + C, p + 1, p + 1, p + C, p + C + 1);
        }
      }
    g.setAttribute('position', new BufferAttribute(this.x, 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(C * R * 3), 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }
  /** Drops the cloth into its rest shape around the current pose. */
  reset() {
    const m = this.rig.map.spine_03.matrixWorld.clone().multiply(this.toBone);
    this.t = 0;
    this.rest.forEach((r, i) => {
      v.copy(r).applyMatrix4(m);
      v.y = Math.max(0.03, v.y);
      v.toArray(this.x, i * 3);
      v.toArray(this.o, i * 3);
    });
  }
  /** Carries the cloth through a teleport without it stretching across the room. */
  transform(m: Matrix4) {
    for (const s of [this.x, this.o]) for (let i = 0; i < s.length; i += 3) v.fromArray(s, i).applyMatrix4(m).toArray(s, i);
  }
  kick(k: Vector3) {
    for (let i = PIN; i < C * R; i++) {
      const w = Math.floor(i / C) / R;
      this.o[i * 3] -= k.x * w;
      this.o[i * 3 + 1] -= k.y * w;
      this.o[i * 3 + 2] -= k.z * w;
    }
  }
  step(dt: number, yaw = 0) {
    if (dt <= 0) return;
    this.t += dt;
    const { x, o } = this,
      n = C * R,
      m = this.rig.map.spine_03.matrixWorld.clone().multiply(this.toBone),
      damp = Math.exp(-4.2 * dt);
    const chest = this.rig.pos('spine_03', new Vector3()),
      c0 = Math.cos(yaw),
      s0 = Math.sin(yaw),
      base = v.setFromMatrixPosition(this.rig.rest.get('spine_03')!).y,
      pull = 1 - Math.exp(-this.shape * dt),
      hips = this.rig.pos('pelvis', new Vector3()),
      hipBack = Math.min(0, (hips.x - chest.x) * s0 + (hips.z - chest.z) * c0);
    for (let i = 0; i < PIN; i++)
      v.copy(this.rest[i])
        .applyMatrix4(m)
        .toArray(x, i * 3);
    for (let i = PIN; i < n; i++) {
      const k = i * 3,
        flut = Math.sin(this.t * 5.3 + (i % C) * 0.7 + Math.floor(i / C) * 0.45) * 0.9;
      const f = [this.wind.x + flut * 0.5, -13, this.wind.z + flut * 0.5];
      for (let c = 0; c < 3; c++) {
        const d = Math.max(-0.16, Math.min(0.16, (x[k + c] - o[k + c]) * damp));
        o[k + c] = x[k + c];
        x[k + c] += d + f[c] * dt * dt;
      }
      const r = this.rest[i],
        g = pull * (1 - (0.55 * Math.floor(i / C)) / R),
        rz = r.z - 0.06 + hipBack * Math.min(1, (Math.floor(i / C) / R) * 2),
        tx = chest.x + r.x * c0 + rz * s0,
        ty = Math.max(0.04, chest.y + r.y - base),
        tz = chest.z - r.x * s0 + rz * c0;
      const mx = (tx - x[k]) * g,
        my = (ty - x[k + 1]) * g,
        mz = (tz - x[k + 2]) * g;
      x[k] += mx;
      x[k + 1] += my;
      x[k + 2] += mz;
      o[k] += mx * 0.8;
      o[k + 1] += my * 0.8;
      o[k + 2] += mz * 0.8;
    }
    const w = (s: string) => this.rig.pos(s, new Vector3());
    const pel = w('pelvis'),
      sp = w('spine_02'),
      ch = w('spine_03'),
      ul = w('upperarm_l'),
      ur = w('upperarm_r'),
      caps: [Vector3, Vector3, number][] = [
        [ul, ur, 0.068],
        [ul, w('lowerarm_l').lerp(ul, 0.55), 0.064],
        [ur, w('lowerarm_r').lerp(ur, 0.55), 0.064],
        [pel, sp, 0.155],
        [sp, ch, 0.15],
        [ch, w('neck_01'), 0.1],
        [w('thigh_l'), w('calf_l'), 0.105],
        [w('thigh_r'), w('calf_r'), 0.105],
        [w('calf_l'), w('foot_l'), 0.075],
        [w('calf_r'), w('foot_r'), 0.075],
      ];
    for (let it = 0; it < 9; it++) {
      for (const [p, q, l, s] of this.cons) {
        const P = p * 3,
          Q = q * 3,
          dx = x[Q] - x[P],
          dy = x[Q + 1] - x[P + 1],
          dz = x[Q + 2] - x[P + 2],
          d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9;
        const wp = p < PIN ? 0 : 1,
          wq = q < PIN ? 0 : 1;
        if (!(wp + wq)) continue;
        const e = (((d - l) / d) * s) / (wp + wq);
        x[P] += dx * e * wp;
        x[P + 1] += dy * e * wp;
        x[P + 2] += dz * e * wp;
        x[Q] -= dx * e * wq;
        x[Q + 1] -= dy * e * wq;
        x[Q + 2] -= dz * e * wq;
      }
      if (it % 3 === 2)
        for (let i = PIN; i < n; i++) {
          v.fromArray(x, i * 3);
          for (const [A, B, r] of caps) {
            b.subVectors(B, A);
            const t = Math.max(0, Math.min(1, a.subVectors(v, A).dot(b) / b.lengthSq()));
            a.copy(A).addScaledVector(b, t);
            const d = v.distanceTo(a);
            if (d < r)
              v.sub(a)
                .multiplyScalar(r / Math.max(d, 1e-5))
                .add(a);
          }
          // The cloak belongs on her back: never let it pass through the torso or hang in front of the hips.
          {
            const u = Math.abs(((i % C) / (C - 1)) * 2 - 1),
              slack = 0.02 + 0.16 * u * u;
            b.subVectors(pel, ch);
            const len = b.length();
            b.divideScalar(len);
            const s = a.subVectors(v, ch).dot(b);
            if (s >= 0) {
              const q = Math.min(1, s / len),
                f = (v.x - (ch.x + (pel.x - ch.x) * q)) * s0 + (v.z - (ch.z + (pel.z - ch.z) * q)) * c0;
              if (f > slack) {
                v.x -= s0 * (f - slack) * 0.5;
                v.z -= c0 * (f - slack) * 0.5;
              }
            }
          }
          if (v.y < 0.025) {
            v.y = 0.025;
            o[i * 3] += (v.x - o[i * 3]) * 0.4;
            o[i * 3 + 2] += (v.z - o[i * 3 + 2]) * 0.4;
          }
          v.toArray(x, i * 3);
        }
    }
  }
  sync() {
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
    g.attributes.normal.needsUpdate = true;
  }
}
