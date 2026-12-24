import { BufferAttribute, BufferGeometry, Group, Material, Matrix4, Mesh, Object3D, Vector3 } from 'three/webgpu';
import { Rig } from '../anim/Rig';
import type { Cloth } from './Skirt';

/** The net of points down her back, from tools/build-characters.mjs. For each: where it lies in rest pose, which way is out there, how far
 *  her clothes are below it, and the bones it follows. From her left to her right, from the shoulder blades down. */
export interface Net {
  cols: number;
  rows: number;
  at: { p: number[]; n: number[]; up: number; w: [string, number][] }[];
}

/** 1/s, how quickly it takes up what she does */
const TAKE = 7,
  /** m per step it moves at most, next to what she does herself */ FAST = 0.03,
  /** How much of its distance from her clothes it always keeps */ GAP = 0.75,
  /** Points along a feather, and how wide it is at each of them */ SHAPE = [0.62, 1, 1, 0.92, 0.42],
  K = SHAPE.length,
  /** How far apart feathers grow, in rows, and how many next to each other */ APART = 0.8,
  BESIDE = 10,
  /** m, how much further out than the net hair has to stay */ THICK = 0.012,
  /** Her arms and thighs: from, to, how much of the way, m around it */
  LIMBS: [string, string, number, number][] = [
    ['upperarm_l', 'lowerarm_l', 1, 0.062],
    ['upperarm_r', 'lowerarm_r', 1, 0.062],
    ['lowerarm_l', 'hand_l', 0.7, 0.054],
    ['lowerarm_r', 'hand_r', 0.7, 0.054],
    ['thigh_l', 'calf_l', 1, 0.108],
    ['thigh_r', 'calf_r', 1, 0.108],
  ],
  ease = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  v = new Vector3();

/** The part of her feather mantle that swings: a small net of points from her shoulder blades to her hips, and the feathers that grow on it.
 *  What lies on her shoulders and stands around her neck is stiff and part of the model. */
export class Mantle implements Cloth {
  mesh = new Group();
  x: Float32Array;
  wind = new Vector3();
  /** Which way is out at every point now */ out: Float32Array;
  /** Points of the net */ readonly size: number;
  private o: Float32Array;
  private aim: Float32Array;
  private way: Float32Array;
  private from: Float32Array;
  private bones: { name: string; bind: Matrix4; now: Matrix4 }[] = [];
  private at: { p: Vector3; n: Vector3; up: number; w: [number, number][] }[];
  /** Threads: from, to; and length, how much of it each end takes */ private ends: number[] = [];
  private pull: number[] = [];
  private limbs = new Float32Array(LIMBS.length * 7);
  private t = 0;
  /** How much its feathers stand up, 0 to 1: it is stirred by what moves it */ private stir = 0;
  private g = new BufferGeometry();
  /** For every point along every feather: four points of the net and how much each counts */ private grow: Int32Array;
  private much: Float32Array;
  private kinds: { wide: number; lift: number; turn: number; long: number; free: number }[] = [];
  constructor(
    private rig: Rig,
    private net: Net,
    mat: Material,
  ) {
    const { cols: C, rows: R } = net,
      N = (this.size = C * R),
      known = new Map<string, number>();
    this.x = new Float32Array(N * 3);
    this.o = new Float32Array(N * 3);
    this.aim = new Float32Array(N * 3);
    this.way = new Float32Array(N * 3);
    this.out = new Float32Array(N * 3);
    this.from = new Float32Array(N * 3);
    this.at = net.at.map(({ p, n, up, w }) => ({
      p: new Vector3(...(p as [number, number, number])),
      n: new Vector3(...(n as [number, number, number])),
      up,
      w: w.map(([name, k]) => {
        if (!known.has(name)) {
          known.set(name, this.bones.length);
          this.bones.push({ name, bind: rig.rest.get(name)!.clone().invert(), now: new Matrix4() });
        }
        return [known.get(name)!, k];
      }),
    }));
    const link = (p: number, q: number, k: number) => {
      const a = p < C ? 0 : 1,
        b = q < C ? 0 : 1;
      if (a + b === 0) return;
      this.ends.push(p * 3, q * 3);
      this.pull.push(this.at[p].p.distanceTo(this.at[q].p), (k * a) / (a + b), (k * b) / (a + b));
    };
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        const p = j * C + i;
        if (i + 1 < C) link(p, p + 1, 0.7);
        if (j + 1 < R) link(p, p + C, 1);
        if (i + 1 < C && j + 1 < R) {
          link(p, p + C + 1, 0.3);
          link(p + 1, p + C, 0.3);
        }
        if (j + 2 < R) link(p, p + 2 * C, 0.25);
      }
    // Feathers from the hem up, so that each row lies on the one below it. The longest hang from the hem, longest of all in the middle and at the corners
    let seed = 41;
    const r = (a: number, b: number) => a + (b - a) * ((seed = (seed * 48271) % 2147483647) / 2147483647),
      grow: number[] = [],
      much: number[] = [],
      uv: number[] = [],
      rest: number[] = [],
      idx: number[] = [],
      last = R - 1,
      step = (net.at[0].p[1] - net.at[N - 1].p[1]) / last,
      lines = Math.floor((last - 2) / APART);
    for (let l = lines; l >= 0; l--)
      for (let i = 0; i < BESIDE; i++) {
        const k = l * APART,
          low = ease(0.55, 1, l / lines),
          u = Math.max(0.01, Math.min(0.99, (i + (l % 2 ? 0.25 : 0.75) + r(-0.2, 0.2)) / BESIDE)),
          aside = Math.abs(u * 2 - 1),
          long = (0.13 + low * (0.05 + 0.05 * Math.cos(aside * Math.PI) ** 2)) * r(0.9, 1.12),
          tile = low > 0.6 ? 2 : [0, 1, 0, 1, 3][Math.floor(r(0, 4.99))],
          first = this.kinds.length * K * 3;
        this.kinds.push({
          wide: (tile === 2 ? 0.078 : 0.07) * r(0.9, 1.12),
          lift: r(0.8, 1.3),
          turn: r(-0.012, 0.012) + (u - 0.5) * 0.03 * low,
          long,
          // her hair lies on those above her waist and holds them down
          free: ease(0.4, 0.8, l / lines),
        });
        for (let j = 0; j < K; j++) {
          const q = k + r(-0.05, 0.05) * (j ? 0 : 1) + ((j / (K - 1)) * long) / step,
            // past the hem it goes on as straight as it came
            b = Math.max(0, Math.min(last - 1, Math.floor(q))),
            f = q - b,
            c = u * (C - 1),
            a = Math.min(C - 2, Math.floor(c)),
            e = c - a;
          grow.push(b * C + a, b * C + a + 1, (b + 1) * C + a, (b + 1) * C + a + 1);
          much.push((1 - e) * (1 - f), e * (1 - f), (1 - e) * f, e * f);
          for (const s of [-1, 0, 1]) {
            uv.push((tile + 0.5 + 0.485 * s * SHAPE[j]) / 4, 0.02 + (0.96 * j) / (K - 1));
            rest.push((0.5 - u) * 0.4 - s * 0.02, net.at[0].p[1] - q * step, -0.2);
          }
          if (j + 1 < K)
            for (const s of [0, 1]) {
              const p = first + j * 3 + s;
              idx.push(p, p + 3, p + 1, p + 1, p + 3, p + 4);
            }
        }
      }
    this.grow = new Int32Array(grow);
    this.much = new Float32Array(much);
    const n = rest.length;
    this.g.setAttribute('position', new BufferAttribute(new Float32Array(n), 3));
    this.g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
    this.g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    this.g.setAttribute('rest', new BufferAttribute(new Float32Array(rest), 3));
    this.g.setIndex(idx);
    const m = new Mesh(this.g, mat);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    this.mesh.add(m);
  }
  /** Where every point lies when nothing moves it, and her arms and thighs. */
  private pose() {
    const { aim, way, limbs } = this;
    for (const b of this.bones) b.now.multiplyMatrices(this.rig.map[b.name].matrixWorld, b.bind);
    this.at.forEach(({ p, n, w }, i) => {
      let X = 0,
        Y = 0,
        Z = 0,
        a = 0,
        b = 0,
        c = 0;
      for (const [k, h] of w) {
        const e = this.bones[k].now.elements;
        X += h * (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]);
        Y += h * (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]);
        Z += h * (e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]);
        a += h * (e[0] * n.x + e[4] * n.y + e[8] * n.z);
        b += h * (e[1] * n.x + e[5] * n.y + e[9] * n.z);
        c += h * (e[2] * n.x + e[6] * n.y + e[10] * n.z);
      }
      const l = 1 / (Math.sqrt(a * a + b * b + c * c) || 1),
        k = i * 3;
      aim[k] = X;
      aim[k + 1] = Y;
      aim[k + 2] = Z;
      way[k] = a * l;
      way[k + 1] = b * l;
      way[k + 2] = c * l;
    });
    LIMBS.forEach(([a, b, far, wide], i) => {
      const A = this.rig.map[a].matrixWorld.elements,
        B = this.rig.map[b].matrixWorld.elements;
      for (let c = 0; c < 3; c++) {
        limbs[i * 7 + c] = A[12 + c];
        limbs[i * 7 + 3 + c] = (B[12 + c] - A[12 + c]) * far;
      }
      limbs[i * 7 + 6] = wide;
    });
  }
  reset() {
    this.t = this.stir = 0;
    this.wind.set(0, 0, 0);
    this.pose();
    this.x.set(this.aim);
    for (let i = 1; i < this.x.length; i += 3) this.x[i] = Math.max(0.03, this.x[i]);
    this.o.set(this.x);
    // it has hung there for a while
    for (let k = 0; k < 40; k++) this.step(1 / 120);
    this.t = this.stir = 0;
  }
  transform(m: Matrix4) {
    for (const s of [this.x, this.o, this.aim]) for (let i = 0; i < s.length; i += 3) v.fromArray(s, i).applyMatrix4(m).toArray(s, i);
  }
  kick(k: Vector3) {
    const { cols: C, rows: R } = this.net;
    for (let i = C; i < this.size; i++) {
      const w = Math.floor(i / C) / R;
      this.o[i * 3] -= k.x * w;
      this.o[i * 3 + 1] -= k.y * w;
      this.o[i * 3 + 2] -= k.z * w;
    }
  }
  /** Out of her back, her arms and her thighs, and off the floor. */
  private fit(drag: number) {
    const { x, o, aim, way, limbs, at } = this,
      { cols: C, rows: R } = this.net;
    for (let i = C; i < this.size; i++) {
      const k = i * 3,
        r = Math.floor(i / C),
        c = i % C;
      for (let l = 0; l < limbs.length; l += 7) {
        if (l >= 28 && r < R - 6) continue;
        const ax = x[k] - limbs[l],
          ay = x[k + 1] - limbs[l + 1],
          az = x[k + 2] - limbs[l + 2],
          bx = limbs[l + 3],
          by = limbs[l + 4],
          bz = limbs[l + 5],
          t = Math.max(0, Math.min(1, (ax * bx + ay * by + az * bz) / (bx * bx + by * by + bz * bz))),
          dx = ax - bx * t,
          dy = ay - by * t,
          dz = az - bz * t,
          d = Math.sqrt(dx * dx + dy * dy + dz * dz),
          far = limbs[l + 6] - d;
        if (far <= 0) continue;
        // off the limb, and always to the outside of it
        const q = 1 / (d + 1e-6),
          u = dx * q + way[k] * 0.9,
          w = dy * q + way[k + 1] * 0.9,
          s = dz * q + way[k + 2] * 0.9,
          e = far / (Math.sqrt(u * u + w * w + s * s) + 1e-6);
        x[k] += u * e;
        x[k + 1] += w * e;
        x[k + 2] += s * e;
      }
      // the place on her back next to it, its own or one beside
      let least = 1e9,
        p = i;
      for (let b = Math.max(0, r - 1); b <= Math.min(R - 1, r + 1); b++)
        for (let a = Math.max(0, c - 1); a <= Math.min(C - 1, c + 1); a++) {
          const n = (b * C + a) * 3,
            X = x[k] - aim[n],
            Y = x[k + 1] - aim[n + 1],
            Z = x[k + 2] - aim[n + 2],
            d = X * X + Y * Y + Z * Z;
          if (d < least) ((least = d), (p = b * C + a));
        }
      const n = p * 3,
        far = (x[k] - aim[n]) * way[n] + (x[k + 1] - aim[n + 1]) * way[n + 1] + (x[k + 2] - aim[n + 2]) * way[n + 2] + at[p].up * (1 - GAP);
      if (far < 0) {
        x[k] -= way[n] * far;
        x[k + 1] -= way[n + 1] * far;
        x[k + 2] -= way[n + 2] * far;
      }
      if (x[k + 1] < 0.025) {
        x[k + 1] = 0.025;
        o[k] += (x[k] - o[k]) * drag;
        o[k + 2] += (x[k + 2] - o[k + 2]) * drag;
      }
    }
  }
  step(dt: number, _yaw = 0) {
    if (dt <= 0) return;
    this.t += dt;
    const { x, o, aim, from, ends, pull } = this,
      { cols: C, rows: R } = this.net,
      hold = Math.exp(-TAKE * dt);
    from.set(aim);
    this.pose();
    const mid = Math.floor(this.size / 2) * 3,
      // in another pose from one step to the next, as in Thousand Cuts: it comes along as it lies
      far = Math.hypot(aim[mid] - from[mid], aim[mid + 1] - from[mid + 1], aim[mid + 2] - from[mid + 2]) > 0.25;
    let fast = 0;
    for (let i = 0; i < this.size; i++) {
      const k = i * 3,
        r = Math.floor(i / C),
        l = r / (R - 1),
        flut = Math.sin(this.t * 3.7 + (i % C) * 0.8 + r * 0.6) * 0.5 * l,
        g = 1 - Math.exp(-(26 - 21 * l) * dt);
      for (let c = 0; c < 3; c++) {
        const own = aim[k + c] - from[k + c];
        if (far) ((x[k + c] += own), (o[k + c] += own));
        if (r === 0) {
          x[k + c] = aim[k + c];
          continue;
        }
        const f = c === 1 ? -7 : (c ? this.wind.z : this.wind.x) * l + flut,
          s = far ? x[k + c] - o[k + c] : own + Math.max(-FAST, Math.min(FAST, x[k + c] - o[k + c] - own)) * hold;
        fast += Math.abs(s - (far ? 0 : own));
        o[k + c] = x[k + c];
        x[k + c] += s + f * dt * dt;
        const d = (aim[k + c] - x[k + c]) * g;
        x[k + c] += d;
        o[k + c] += d * 0.7;
      }
      if (r === 0) x[k + 1] = Math.max(0.025, x[k + 1]);
    }
    const to = Math.min(1, Math.max(0, (fast / (this.size * dt) - 0.35) / 2.2));
    this.stir += (to - this.stir) * (1 - Math.exp(-(to > this.stir ? 14 : 3) * dt));
    for (let it = 0; it < 4; it++) {
      for (let n = 0, q = 0; n < ends.length; n += 2, q += 3) {
        const A = ends[n],
          B = ends[n + 1],
          a = pull[q + 1],
          b = pull[q + 2],
          dx = x[B] - x[A],
          dy = x[B + 1] - x[A + 1],
          dz = x[B + 2] - x[A + 2],
          e = 1 - pull[q] / (Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9);
        x[A] += dx * e * a;
        x[A + 1] += dy * e * a;
        x[A + 2] += dz * e * a;
        x[B] -= dx * e * b;
        x[B + 1] -= dy * e * b;
        x[B + 2] -= dz * e * b;
      }
      if (it % 2) this.fit(0.4);
    }
    this.normals();
  }
  /** Which way the net looks at every point. */
  private normals() {
    const { x, out } = this,
      { cols: C, rows: R } = this.net;
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        const a = (j * C + Math.max(0, i - 1)) * 3,
          b = (j * C + Math.min(C - 1, i + 1)) * 3,
          u = (Math.max(0, j - 1) * C + i) * 3,
          w = (Math.min(R - 1, j + 1) * C + i) * 3,
          ax = x[b] - x[a],
          ay = x[b + 1] - x[a + 1],
          az = x[b + 2] - x[a + 2],
          bx = x[w] - x[u],
          by = x[w + 1] - x[u + 1],
          bz = x[w + 2] - x[u + 2],
          nx = by * az - bz * ay,
          ny = bz * ax - bx * az,
          nz = bx * ay - by * ax,
          l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1),
          k = (j * C + i) * 3;
        out[k] = nx * l;
        out[k + 1] = ny * l;
        out[k + 2] = nz * l;
      }
  }
  /** Something else that lies on her has to stay outside of this: fills in a place and the way out for each point, six numbers each. */
  spots(to: Float32Array, from: number) {
    const { x, out } = this;
    for (let k = 0, q = from; k < x.length; k += 3, q += 6)
      for (let c = 0; c < 3; c++) {
        to[q + c] = x[k + c] + out[k + c] * THICK;
        to[q + 3 + c] = out[k + c];
      }
  }
  private line = new Float32Array(K * 6);
  /** Lays the feathers along the net. */
  sync() {
    if (!this.mesh.visible) return;
    const { x, out, grow, much, line: L, stir } = this,
      P = this.g.attributes.position as BufferAttribute,
      M = this.g.attributes.normal as BufferAttribute,
      to = P.array as Float32Array,
      nor = M.array as Float32Array;
    this.kinds.forEach(({ wide, lift, turn, long, free }, f) => {
      for (let j = 0; j < K; j++) {
        const q = (f * K + j) * 4,
          [a, b, c, d] = [grow[q] * 3, grow[q + 1] * 3, grow[q + 2] * 3, grow[q + 3] * 3],
          [r, s, t, u] = [much[q], much[q + 1], much[q + 2], much[q + 3]],
          k = j / (K - 1),
          h = 0.004 + (0.008 + (0.08 + 0.12 * free + 0.3 * stir * free) * long * k * (0.4 + 0.6 * k)) * lift;
        for (let e = 0; e < 3; e++) {
          const n = (L[j * 6 + 3 + e] = out[a + e] * r + out[b + e] * s + out[c + e] * t + out[d + e] * u);
          L[j * 6 + e] = x[a + e] * r + x[b + e] * s + x[c + e] * t + x[d + e] * u + n * h;
        }
        L[j * 6 + 1] = Math.max(0.012, L[j * 6 + 1]);
      }
      for (let j = 0; j < K; j++) {
        const a = Math.max(0, j - 1) * 6,
          b = Math.min(K - 1, j + 1) * 6,
          h = j * 6,
          tx = L[b] - L[a],
          ty = L[b + 1] - L[a + 1],
          tz = L[b + 2] - L[a + 2];
        // across the feather, from her left to her right, and out of it
        let ax = L[h + 5] * ty - L[h + 4] * tz,
          ay = L[h + 3] * tz - L[h + 5] * tx,
          az = L[h + 4] * tx - L[h + 3] * ty,
          l = 1 / (Math.sqrt(ax * ax + ay * ay + az * az) || 1);
        ax *= l;
        ay *= l;
        az *= l;
        let nx = ay * tz - az * ty,
          ny = az * tx - ax * tz,
          nz = ax * ty - ay * tx;
        l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nx *= l;
        ny *= l;
        nz *= l;
        const k = j / (K - 1);
        for (let i = 0; i < 3; i++) {
          const p = ((f * K + j) * 3 + i) * 3,
            w = (i - 1) * wide * 0.5 * SHAPE[j] + turn * k * k,
            up = (i === 1 ? 0.08 : -0.08) * wide,
            tilt = (i - 1) * 0.35;
          to[p] = L[h] + ax * w + nx * up;
          to[p + 1] = L[h + 1] + ay * w + ny * up;
          to[p + 2] = L[h + 2] + az * w + nz * up;
          nor[p] = nx + ax * tilt;
          nor[p + 1] = ny + ay * tilt;
          nor[p + 2] = nz + az * tilt;
        }
      }
    });
    P.needsUpdate = M.needsUpdate = true;
  }
  echo(mat: Material) {
    const g = new Group(),
      m = new Mesh(this.g.clone(), mat);
    m.frustumCulled = false;
    m.renderOrder = 1;
    return g.add(m);
  }
  freeze(e: Object3D, o: Object3D) {
    e.visible = this.mesh.visible;
    if (!e.visible) return;
    this.sync();
    const m = o.matrixWorld.clone().invert(),
      g = (e.children[0] as Mesh).geometry;
    for (const k of ['position', 'normal'])
      (g.attributes[k] as BufferAttribute).copy(this.g.attributes[k] as BufferAttribute).needsUpdate = true;
    g.attributes.position.applyMatrix4(m);
    g.attributes.normal.transformDirection(m);
  }
}
/** The build tool leaves it in the model. */
export function netOf(model: Object3D): Net {
  let s: Net | undefined;
  model.traverse(o => (s ??= o.userData.net));
  if (!s) throw new Error('The model does not say where her mantle hangs');
  return s;
}
