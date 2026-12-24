import { BufferAttribute, BufferGeometry, Group, Material, Matrix4, Mesh, Object3D, Vector3 } from 'three/webgpu';
import { Rig } from '../anim/Rig';

/** What hangs on a heroine and moves by itself: a cloak or a skirt. */
export interface Cloth {
  mesh: Group | Mesh;
  /** Where its points are, m. */ x: Float32Array;
  wind: Vector3;
  reset(): void;
  transform(m: Matrix4): void;
  kick(k: Vector3): void;
  step(dt: number, yaw?: number): void;
  sync(): void;
  /** What an echo of her wears: the same shape, standing still. Called again it takes over the shape of this moment, around o. */
  echo?(mat: Material): Group;
  freeze?(e: Object3D, o: Object3D): void;
}

/** What is simulated: C columns around her, front first and then to her left, and R rows from the waist down. */
const C = 36,
  R = 13,
  N = C * R,
  /** What is drawn: so many times finer */ FC = 3,
  FR = 2,
  DC = C * FC,
  DR = (R - 1) * FR + 1,
  /** Where it hangs from, and how long it is, m */ WAIST = 1.1,
  LONG = 0.8,
  /** m per step it moves at most, next to what she does herself */ FAST = 0.075,
  /** m it keeps away from her legs */ GAP = 0.016,
  /** How far around her the apron goes to each side, in drawn columns, and how far down, in drawn rows */ APRON = 17,
  APRON_ROWS = Math.round((DR - 1) * 0.84) + 1,
  /** The ends of the bow */ TAIL = 5,
  TAIL_ROWS = 14,
  ease = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  /** Reads a table of [height, front, back] of one leg as it is modelled, stockings and boots included. */
  LEG = [
    [1.1, 0.06, -0.142],
    [1, 0.04, -0.12],
    [0.9, 0.032, -0.108],
    [0.8, 0.028, -0.1],
    [0.7, 0.022, -0.108],
    [0.6, 0.014, -0.122],
    [0.5, 0.012, -0.155],
    [0.4, 0.026, -0.17],
    [0.2, 0.024, -0.17],
    [0.1, 0.06, -0.14],
    [0.02, 0.145, -0.14],
  ],
  /** Heights at which the legs are known, for a skirt that has slipped along them: more than the skirt has rows */
  LEVELS = [...Array.from({ length: R }, (_, j) => WAIST - (j / (R - 1)) * LONG), 0.23, 0.16, 0.1, 0.03],
  Q = LEVELS.length,
  leg = (y: number) => {
    let i = 0;
    while (i < LEG.length - 2 && LEG[i + 1][0] > y) i++;
    const [a, b] = [LEG[i], LEG[i + 1]],
      k = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
    return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  },
  v = new Vector3();

/** A long working skirt with an apron over it. It swings, lags and folds by itself, but is never closer to her than her legs are:
 *  all around either leg, from the hip to the toes, are spots that know which way is out. Every point stays outside of the spots it lies next to on both legs. */
export class Skirt implements Cloth {
  mesh = new Group();
  x = new Float32Array(N * 3);
  wind = new Vector3();
  private o = new Float32Array(N * 3);
  /** As it hangs when she stands, in rest pose */ private rest: Vector3[] = [];
  /** Spots around both legs and the way out, in rest pose, and how much closer cloth may come to a leg on the other side of her, m */
  private spots: { at: Vector3[]; d: Vector3; slack: number[] }[] = [];
  /** The same where she is now, for each spot first on the left leg, then on the right: x y z and the way out */ private out =
    new Float32Array(C * Q * 12);
  /** The level every point lies at along each leg */ private level = new Float32Array(N * 2);
  /** Threads between points: from, to; and length, strength, how much of it the first end takes */
  private ends: Uint16Array;
  private pull: Float32Array;
  private bind: Record<string, Matrix4> = {};
  private now: Record<string, Matrix4> = {};
  /** Where her hips were */ private hips = new Vector3();
  private t = 0;
  /** 1/s, pull towards how it hangs */ shape = 3.2;
  private fine = new Float32Array(DC * DR * 3);
  private side = new Float32Array(DC * DR * 3);
  private folds = new Float32Array(DC * DR);
  private parts: { g: BufferGeometry; from: Int32Array; lift: number; fold: number }[] = [];
  constructor(
    private rig: Rig,
    cloth: Material,
    linen: Material,
  ) {
    for (const b of ['pelvis', 'spine_01', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r']) {
      this.bind[b] = rig.rest.get(b)!.clone().invert();
      this.now[b] = new Matrix4();
    }
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        const l = (j / (R - 1)) * LONG,
          a = (i / C) * Math.PI * 2,
          s = Math.sin(a),
          c = Math.cos(a),
          y = WAIST - l,
          hip = ease(0, 0.17, l);
        this.rest.push(
          new Vector3(s * (0.117 + 0.075 * hip + 0.2 * l * hip), y, -0.0295 - 0.03 * hip + c * (0.112 + 0.05 * hip + 0.21 * l * hip)),
        );
      }
    for (const y of LEVELS)
      for (let i = 0; i < C; i++) {
        const a = (i / C) * Math.PI * 2,
          s = Math.sin(a),
          c = Math.cos(a),
          [front, back] = leg(y),
          z = (front + back) / 2 + c * ((front - back) / 2 + GAP);
        this.spots.push({
          at: [1, -1].map(
            h =>
              new Vector3(
                h * (0.09 + 0.008 * ease(0.6, 0.4, y)) + s * (0.057 + 0.013 * ease(0.6, 0.4, y) + 0.01 * ease(0.9, 1.05, y) + GAP),
                y,
                z,
              ),
          ),
          d: new Vector3(s, 0, c),
          slack: [1, -1].map(h => 0.6 * Math.max(0, -h * s - 0.3)),
        });
      }
    const ends: number[] = [],
      pull: number[] = [],
      link = (p: number, q: number, s: number) => {
        ends.push(p * 3, q * 3);
        pull.push(this.rest[p].distanceTo(this.rest[q]), p < C ? s : s / 2, p < C ? 0 : 1);
      };
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        const p = j * C + i,
          n = j * C + ((i + 1) % C);
        if (j) link(p, n, 0.5);
        if (j + 1 < R) {
          link(p, p + C, 1);
          link(p, n + C, 0.2);
          link(n, p + C, 0.2);
        }
        if (j + 2 < R) link(p, p + 2 * C, 0.1);
      }
    this.ends = new Uint16Array(ends);
    this.pull = new Float32Array(pull);
    // Folds, always outwards: gathered at the waist, deeper further down, no two alike. The apron lies flat over them.
    for (let j = 0; j < DR; j++)
      for (let i = 0; i < DC; i++) {
        const a = (i / DC) * Math.PI * 2,
          l = j / (DR - 1);
        this.folds[j * DC + i] =
          (0.004 + 0.013 * ease(0.05, 0.9, l)) *
          (1 + Math.sin(a * 18 + 1.3 * Math.sin(a * 5 + 1) + l * 0.8)) *
          (0.75 + 0.25 * Math.sin(a * 7 + 2));
      }
    const all = (
      cols: number,
      rows: number,
      at: (i: number, j: number) => number,
      closed: boolean,
      mat: Material,
      lift: number,
      fold: number,
    ) => {
      const from = new Int32Array(cols * rows),
        uv = new Float32Array(cols * rows * 2),
        rest = new Float32Array(cols * rows * 3),
        idx: number[] = [];
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const p = j * cols + i,
            f = (from[p] = at(i, j)),
            a = ((f % DC) / DC) * Math.PI * 2;
          uv.set([i / (cols - 1), j / (rows - 1)], p * 2);
          rest.set([Math.sin(a) * 0.3, WAIST - (Math.floor(f / DC) / (DR - 1)) * LONG, Math.cos(a) * 0.3], p * 3);
          if (i + 1 < cols && j + 1 < rows) idx.push(p, p + cols, p + 1, p + 1, p + cols, p + cols + 1);
        }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(cols * rows * 3), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(cols * rows * 3), 3));
      g.setAttribute('uv', new BufferAttribute(uv, 2));
      g.setAttribute('rest', new BufferAttribute(rest, 3));
      g.setIndex(idx);
      const mesh = new Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      this.mesh.add(mesh);
      this.parts.push({ g, from, lift, fold });
      return closed;
    };
    const col = (i: number) => (i + DC) % DC;
    all(DC + 1, DR, (i, j) => j * DC + col(i), true, cloth, 0, 1);
    all(APRON * 2 + 1, APRON_ROWS, (i, j) => j * DC + col(i - APRON), false, linen, 0.0105, 0.45);
    for (const s of [-1, 1])
      all(3, TAIL_ROWS, (i, j) => j * DC + col(DC / 2 + s * TAIL + i - 1 + Math.round(s * j * 0.12)), false, linen, 0.02, 0.5);
  }
  private bent = new Float64Array(16);
  /** Where the waist and the legs are now. */
  private pose() {
    for (const b in this.bind) this.now[b].multiplyMatrices(this.rig.map[b].matrixWorld, this.bind[b]);
    const { pelvis, thigh_l, thigh_r, calf_l, calf_r, foot_l, foot_r } = this.now,
      legs = [
        [calf_l, thigh_l, foot_l],
        [calf_r, thigh_r, foot_r],
      ],
      { out, spots } = this;
    for (let j = 0; j < Q; j++) {
      // the leg bends softly at the knee and the hip, all around the same
      const y = LEVELS[j],
        low = ease(0.63, 0.5, y),
        high = ease(0.98, 1.1, y),
        foot = ease(0.13, 0.08, y);
      for (let g = 0; g < 2; g++) {
        const M = this.bent;
        M.fill(0);
        for (const [m, h] of [
          [legs[g][0], low - foot],
          [legs[g][2], foot],
          [pelvis, high],
          [legs[g][1], 1 - low - high],
        ] as const)
          if (h > 0) for (let c = 0; c < 16; c++) M[c] += m.elements[c] * h;
        for (let i = 0; i < C; i++) {
          const s = spots[j * C + i],
            { x, y, z } = s.at[g],
            { x: a, z: b } = s.d, // straight out from the leg, so there is no y
            u = M[0] * a + M[8] * b,
            v = M[1] * a + M[9] * b,
            w = M[2] * a + M[10] * b,
            l = 1 / Math.sqrt(u * u + v * v + w * w),
            slack = s.slack[g] * l,
            k = (j * C + i) * 12 + g * 6;
          out[k] = M[0] * x + M[4] * y + M[8] * z + M[12] - u * slack;
          out[k + 1] = M[1] * x + M[5] * y + M[9] * z + M[13] - v * slack;
          out[k + 2] = M[2] * x + M[6] * y + M[10] * z + M[14] - w * slack;
          out[k + 3] = u * l;
          out[k + 4] = v * l;
          out[k + 5] = w * l;
        }
      }
    }
  }
  /** A point at the waist, which bends with her. */
  private pinned(i: number, to: Vector3) {
    const r = this.rest[i];
    to.copy(r).applyMatrix4(this.now.spine_01).multiplyScalar(0.7);
    to.addScaledVector(v.copy(r).applyMatrix4(this.now.pelvis), 0.3);
    to.y = Math.max(0.01, to.y); // rolling, she lies on it
    return to;
  }
  reset() {
    this.t = 0;
    this.pose();
    this.rig.pos('pelvis', this.hips);
    const p = new Vector3();
    for (let i = 0; i < N; i++) {
      this.pinned(i, p);
      p.y = Math.max(0.03, p.y);
      p.toArray(this.x, i * 3);
    }
    this.slide(true);
    this.fit(0);
    this.o.set(this.x);
  }
  transform(m: Matrix4) {
    for (const s of [this.x, this.o]) for (let i = 0; i < s.length; i += 3) v.fromArray(s, i).applyMatrix4(m).toArray(s, i);
    this.hips.applyMatrix4(m);
  }
  kick(k: Vector3) {
    for (let i = C; i < N; i++) {
      const w = Math.floor(i / C) / R;
      this.o[i * 3] -= k.x * w;
      this.o[i * 3 + 1] -= k.y * w;
      this.o[i * 3 + 2] -= k.z * w;
    }
  }
  /** Finds where along each leg every point lies: between which two spots of its column, never far from where it was. */
  private slide(all = false) {
    const { x, out, level } = this,
      row = C * 12;
    for (let i = C; i < N; i++) {
      const X = x[i * 3],
        Y = x[i * 3 + 1],
        Z = x[i * 3 + 2];
      for (let g = 0; g < 2; g++) {
        const c = (i % C) * 12 + g * 6,
          was = all ? Math.floor(i / C) : Math.round(level[i * 2 + g]),
          first = Math.max(1, was - 5),
          last = Math.min(Q - 1, was + 5);
        // the nearest, and how far its neighbours are
        let n = first,
          least = 1e9,
          before = 1e9,
          after = 1e9,
          prev = 1e9;
        for (let j = first, s = c + first * row; j <= last; j++, s += row) {
          const dx = X - out[s],
            dy = Y - out[s + 1],
            dz = Z - out[s + 2],
            d = dx * dx + dy * dy + dz * dz;
          if (d < least) {
            least = d;
            n = j;
            before = prev;
            after = 1e9;
          } else if (j === n + 1) after = d;
          prev = d;
        }
        const k = 0.5 * Math.max(0, 1 - (Math.sqrt(Math.min(before, after)) - Math.sqrt(least)) / (LONG / (R - 1)));
        level[i * 2 + g] = before < after ? n - k : n + k;
      }
    }
  }
  /** Out of her legs, and off the floor. */
  private fit(drag: number) {
    const { x, o, out, level } = this;
    for (let i = C; i < N; i++) {
      const k = i * 3;
      for (let g = 0; g < 2; g++) {
        const l = level[i * 2 + g],
          j = Math.min(Q - 2, Math.floor(l)),
          f = l - j,
          s = (j * C + (i % C)) * 12 + g * 6,
          t = s + C * 12;
        // the two spots' ways out, each as far as it counts
        const u = (x[k] - out[s]) * out[s + 3] + (x[k + 1] - out[s + 1]) * out[s + 4] + (x[k + 2] - out[s + 2]) * out[s + 5],
          w = (x[k] - out[t]) * out[t + 3] + (x[k + 1] - out[t + 1]) * out[t + 4] + (x[k + 2] - out[t + 2]) * out[t + 5],
          far = Math.max(-0.05, u * (1 - f) + w * f);
        if (far >= 0) continue;
        x[k] -= (out[s + 3] * (1 - f) + out[t + 3] * f) * far;
        x[k + 1] -= (out[s + 4] * (1 - f) + out[t + 4] * f) * far;
        x[k + 2] -= (out[s + 5] * (1 - f) + out[t + 5] * f) * far;
      }
      if (x[k + 1] < 0.02) {
        x[k + 1] = 0.02;
        o[k] += (x[k] - o[k]) * drag;
        o[k + 2] += (x[k + 2] - o[k + 2]) * drag;
      }
    }
  }
  step(dt: number, yaw = 0) {
    if (dt <= 0) return;
    this.t += dt;
    const { x, o, ends, pull: threads } = this,
      damp = Math.exp(-3.4 * dt),
      pull = 1 - Math.exp(-this.shape * dt),
      c0 = Math.cos(yaw),
      s0 = Math.sin(yaw),
      p = new Vector3();
    this.pose();
    this.rig.pos('pelvis', p);
    const own = [p.x - this.hips.x, p.y - this.hips.y, p.z - this.hips.z];
    this.hips.copy(p);
    const [px, py, pz] = p.toArray(),
      base = v.setFromMatrixPosition(this.rig.rest.get('pelvis')!).toArray(),
      // Upright it hangs down from her hips whichever way she leans. Lying down it goes the way her hips point.
      hips = this.now.pelvis,
      up = ease(0.25, 0.75, hips.elements[5]),
      target = new Vector3(),
      top = py + 0.1 + (1 - up) * 0.4;
    for (let i = 0; i < C; i++) this.pinned(i, p).toArray(x, i * 3);
    for (let i = C; i < N; i++) {
      const k = i * 3,
        j = Math.floor(i / C),
        flut = Math.sin(this.t * 4.6 + (i % C) * 0.52 + j * 0.4) * 0.5;
      const f = [this.wind.x + flut, -12, this.wind.z + flut];
      for (let c = 0; c < 3; c++) {
        const d = own[c] + Math.max(-FAST, Math.min(FAST, (x[k + c] - o[k + c]) * damp - own[c]));
        o[k + c] = x[k + c];
        x[k + c] += d + f[c] * dt * dt;
      }
      const r = this.rest[i],
        rx = r.x - base[0],
        rz = r.z - base[2],
        to = [px + rx * c0 + rz * s0, py + r.y - base[1], pz - rx * s0 + rz * c0];
      if (up < 1) target.copy(r).applyMatrix4(hips).lerp(p.fromArray(to), up).toArray(to);
      to[1] = Math.max(0.03, to[1]);
      // Heavy cloth: the further it has swung out, the harder it wants back
      const off = Math.hypot(to[0] - x[k], to[1] - x[k + 1], to[2] - x[k + 2]),
        g = Math.min(0.5, pull * (1 - (0.6 * j) / R) * (1 + 14 * off * off));
      for (let c = 0; c < 3; c++) {
        const d = (to[c] - x[k + c]) * g;
        x[k + c] += d;
        o[k + c] += d * 0.8;
      }
    }
    this.slide();
    for (let it = 0; it < 7; it++) {
      for (let n = 0, q = 0; n < ends.length; n += 2, q += 3) {
        const A = ends[n],
          B = ends[n + 1],
          dx = x[B] - x[A],
          dy = x[B + 1] - x[A + 1],
          dz = x[B + 2] - x[A + 2],
          e = (1 - threads[q] / (Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9)) * threads[q + 1],
          w = e * threads[q + 2];
        x[A] += dx * w;
        x[A + 1] += dy * w;
        x[A + 2] += dz * w;
        x[B] -= dx * e;
        x[B + 1] -= dy * e;
        x[B + 2] -= dz * e;
      }
      for (let i = C; i < N; i++) {
        const k = i * 3,
          a = (i % C) * 3,
          dx = x[k] - x[a],
          dy = x[k + 1] - x[a + 1],
          dz = x[k + 2] - x[a + 2],
          l = (Math.floor(i / C) / (R - 1)) * LONG * 1.06,
          d = Math.sqrt(dx * dx + dy * dy + dz * dz),
          e = d > l ? 1 - l / d : 0;
        // no further from the waist than it is long, and heavy enough not to fly above it
        x[k] -= dx * e;
        x[k + 1] -= dy * e + Math.max(0, x[k + 1] - top) * 0.5;
        x[k + 2] -= dz * e;
      }
      if (it % 2 === 0) this.fit(0.4);
    }
    for (let it = 0; it < 3; it++) {
      this.slide();
      this.fit(0);
    }
  }
  /** Makes what is drawn from what is simulated: a finer, smooth surface with folds, the apron and the ends of the bow lying on it. */
  sync() {
    const { x, fine: F, side: S, folds } = this,
      soft = (a: number, b: number, c: number, d: number, t: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++)
        for (let f = 0; f < FC; f++)
          for (let c = 0; c < 3; c++) {
            const q = (n: number) => x[(j * C + ((i + n + C) % C)) * 3 + c];
            F[(j * FR * DC + i * FC + f) * 3 + c] = f ? soft(q(-1), q(0), q(1), q(2), f / FC) : q(0);
          }
    for (let j = 0; j + 1 < R; j++)
      for (let i = 0; i < DC * 3; i++) {
        const q = (n: number) => F[Math.max(0, Math.min(R - 1, j + n)) * FR * DC * 3 + i];
        F[(j * FR + 1) * DC * 3 + i] = soft(q(-1), q(0), q(1), q(2), 0.5);
      }
    /** Which way is out: across the columns times down the rows */
    const normals = (P: Float32Array, cols: number, rows: number, closed: boolean, to: Float32Array) => {
      const wrap = closed ? cols : 0;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const a = (j * cols + (i ? i - 1 : wrap ? wrap - 1 : 0)) * 3,
            b = (j * cols + (i + 1 < cols ? i + 1 : wrap ? 0 : i)) * 3,
            u = (Math.max(0, j - 1) * cols + i) * 3,
            w = (Math.min(rows - 1, j + 1) * cols + i) * 3,
            ax = P[b] - P[a],
            ay = P[b + 1] - P[a + 1],
            az = P[b + 2] - P[a + 2],
            bx = P[w] - P[u],
            by = P[w + 1] - P[u + 1],
            bz = P[w + 2] - P[u + 2],
            nx = by * az - bz * ay,
            ny = bz * ax - bx * az,
            nz = bx * ay - by * ax,
            l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1),
            k = (j * cols + i) * 3;
          to[k] = nx * l;
          to[k + 1] = ny * l;
          to[k + 2] = nz * l;
        }
    };
    normals(F, DC, DR, true, S);
    this.parts.forEach(({ g, from, lift, fold }, n) => {
      const P = g.attributes.position as BufferAttribute,
        M = g.attributes.normal as BufferAttribute,
        to = P.array as Float32Array,
        cols = n === 0 ? DC + 1 : n === 1 ? APRON * 2 + 1 : 3;
      for (let i = 0; i < from.length; i++) {
        const f = from[i],
          mid = ((f % DC) + APRON + 2) % DC < APRON * 2 + 5 ? 0.45 : 1, // under the apron the folds are pressed flat
          h = folds[f] * Math.min(fold, mid) + lift;
        for (let c = 0; c < 3; c++) to[i * 3 + c] = F[f * 3 + c] + S[f * 3 + c] * h;
      }
      normals(to, cols, from.length / cols, false, M.array as Float32Array);
      if (n === 0)
        for (let j = 0; j < DR; j++) {
          // the seam behind the first column
          const N0 = M.array as Float32Array,
            a = j * cols * 3,
            b = a + DC * 3;
          for (let c = 0; c < 3; c++) N0[a + c] = N0[b + c] = (N0[a + c] + N0[b + c]) / 2;
        }
      P.needsUpdate = M.needsUpdate = true;
    });
  }
  echo(mat: Material) {
    const g = new Group();
    for (const p of this.parts) {
      const m = new Mesh(p.g.clone(), mat);
      m.frustumCulled = false;
      m.renderOrder = 1;
      g.add(m);
    }
    return g;
  }
  freeze(e: Object3D, o: Object3D) {
    this.sync();
    const m = o.matrixWorld.clone().invert();
    this.parts.forEach((p, i) => {
      const g = (e.children[i] as Mesh).geometry;
      for (const k of ['position', 'normal'])
        (g.attributes[k] as BufferAttribute).copy(p.g.attributes[k] as BufferAttribute).needsUpdate = true;
      g.attributes.position.applyMatrix4(m);
      g.attributes.normal.transformDirection(m);
    });
  }
}
