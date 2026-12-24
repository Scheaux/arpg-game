import { BufferAttribute, BufferGeometry, Group, Material, Matrix3, Matrix4, Mesh, Object3D, Vector3 } from 'three/webgpu';
import { Rig } from '../anim/Rig';
import type { Mantle } from './Mantle';
import type { Cloth } from './Skirt';

/** What hair must stay out of, from tools/build-characters.mjs. mid: the middle of her head; far: how far out it reaches, turns around by
 *  downs from the crown; spots: places on her neck, shoulders, back and chest, the way out, and the bones they follow. In rest pose, m. */
export interface Solid {
  mid: number[];
  turns: number;
  downs: number;
  far: number[];
  spots: {
    /** How much further out it is under her mantle, m. -1: there hair lies on the mantle that swings */ m?: number;
    p: number[];
    n: number[];
    w: [string, number][];
  }[];
}

/** What is simulated: C strands across the back of her head, from ear to ear, R points long, */
const C = 11,
  R = 13,
  /** and one lock in front of each ear, */ LR = 9,
  /** Numbers in each of `rows` */ W = 12,
  /** The back of her neck in rest pose, m */ NAPE = [1.47, -0.076],
  N = C * R + 2 * LR,
  /** m */ LONG = 0.54,
  LOCK = 0.25,
  /** Points of each strand that lie on her head and go where it goes */ PIN = 2,
  /** What is drawn between two points */ FINE = 2,
  DR = (R - 1) * FINE + 1,
  /** m per step it moves at most, next to what she does herself */ FAST = 0.05,
  /** and whatever pushes it */ LEAP = 0.09,
  /** How far it may swing from how it is combed, at its ends, m. Straight back it streams as far as it likes. */ SWING = 0.27,
  /** How quickly it takes up what she does, per s */ TAKE = 6,
  /** How much of its length a strand keeps between its ends when it folds */ OPEN = 0.72,
  /** m it stays away from her */ GAP = 0.02,
  /** m around a spot in which it counts */ NEAR = 0.075,
  /** How much of a lock hangs straight down, whatever way she looks */ PLUMB = 0.8,
  /** How far around her neck hair may swing, from straight behind her, rad */ ROUND = 1.75,
  /** m to each side of the middle, between the feathers of the collar */ BETWEEN = 0.066,
  /** How far down from the crown the table of her head goes, rad */ DEEP = 2.5,
  ease = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  v = new Vector3();
/** A strip of drawn hair: which strands it lies on, how far above them, how wide, which picture, and how much of the length it has */
interface Strip {
  at: number;
  lift: number;
  wide: number;
  tile: number;
  long: number;
  lean: number;
  lock: number;
}

/** Long hair that hangs from the back of her head, and a lock in front of each ear. It lags, streams out and falls back by itself. */
export class Hair implements Cloth {
  mesh = new Group();
  x = new Float32Array(N * 3);
  wind = new Vector3();
  private o = new Float32Array(N * 3);
  /** What is drawn of x */ private soft = new Float32Array(N * 3);
  private work = new Float32Array(N * 3);
  private rest: Vector3[] = [];
  /** For each point: how far along its strand, m */ private along = new Float32Array(N);
  /** The pin its strand hangs from */ private root = new Int32Array(N);
  private fixed = new Uint8Array(N);
  /** Threads between points: from, to; and length, and how much of it each end takes */ private ends: number[] = [];
  private pull: number[] = [];
  private head = new Matrix4();
  private bind = new Matrix4();
  private spine = new Matrix4();
  private unspine = new Matrix4();
  private bones: { m: Matrix4; name: string; now: Matrix4 }[] = [];
  private spots: { p: Vector3; n: Vector3; w: [number, number][] }[] = [];
  /** All she has, with the mantle and without */ private every: { p: Vector3; n: Vector3; w: [number, number][]; m: number }[] = [];
  /** What it lies on down her back, when she wears it */ private under: Mantle | null = null;
  /** How many numbers of `out` count */ private full = 0;
  /** The spots where she is now: x y z and the way out */ private out: Float32Array;
  /** For each point the spot next to it, -1: none near */ private near = new Int32Array(N).fill(-1);
  /** Which points lie on her and do not slide so easily */ private lies = new Uint8Array(N);
  /** What each row goes by, her head at the top and her chest further down: the back of her neck, and what is ahead, to her left and up */
  private rows = new Float32Array(R * W);
  private before = new Float32Array(R * W);
  /** Where each point would lie if nothing moved it */ private aim = new Float32Array(N * 3);
  /** Where it would be now if it only went along with her */ private from = new Float32Array(N * 3);
  private t = 0;
  private strips: Strip[] = [];
  private g = new BufferGeometry();
  private line = new Float32Array(DR * 9);
  /** Pull towards how it was combed */ shape = 2.6;
  constructor(
    private rig: Rig,
    mat: Material,
    private solid: Solid,
    mantle: Mantle | null = null,
  ) {
    const mid = new Vector3(...(solid.mid as [number, number, number])),
      dir = (t: number, a: number) => new Vector3(Math.sin(t) * Math.sin(a), Math.cos(a), Math.cos(t) * Math.sin(a)),
      on = (t: number, a: number, up: number) => {
        const d = dir(t, a);
        return d.multiplyScalar(this.reach(d.x, d.y, d.z) + up).add(mid);
      };
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        const u = (i / (C - 1)) * 2 - 1,
          l = (j / (R - 1)) * LONG,
          t = Math.PI - u * 1.02,
          // over the back of her head down to the nape, then straight down
          a0 = 1.32 + 0.42 * u * u,
          a = Math.min(2.02, a0 + l / 0.115),
          left = Math.max(0, l - (2.02 - a0) * 0.115),
          p = on(t, a, -0.007 + 0.019 * ease(0, 0.09, l));
        p.y -= left;
        p.x *= 1 + 0.2 * ease(0, 0.25, left);
        p.z -= 0.045 * ease(0, 0.2, left);
        this.rest.push(p);
        this.along[j * C + i] = l;
        this.root[j * C + i] = i;
        this.fixed[j * C + i] = j < PIN ? 1 : 0;
      }
    for (const s of [1, -1])
      for (let j = 0; j < LR; j++) {
        const k = j / (LR - 1),
          l = k * LOCK,
          p = on(s * 1.18, 1.17, 0.006);
        p.y -= l;
        p.x += s * (0.012 * ease(0, 0.12, l) - 0.004 * k);
        p.z += 0.012 * ease(0, 0.1, l) + 0.05 * ease(0.12, 0.3, l);
        const n = this.rest.length;
        this.rest.push(p);
        this.along[n] = l;
        this.root[n] = n - j;
        this.fixed[n] = j < 1 ? 1 : 0;
      }
    const link = (p: number, q: number, k: number) => {
      const l = this.rest[p].distanceTo(this.rest[q]),
        a = this.fixed[p] ? 0 : 1,
        b = this.fixed[q] ? 0 : 1;
      if (!a && !b) return;
      this.ends.push(p * 3, q * 3);
      this.pull.push(l, (k * a) / (a + b), (k * b) / (a + b));
    };
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        const p = j * C + i;
        if (i + 1 < C && j) link(p, p + 1, 0.22);
        if (j + 1 < R) link(p, p + C, 1);
        if (j + 2 < R) link(p, p + 2 * C, 0.2);
      }
    for (let s = 0; s < 2; s++)
      for (let j = 0; j + 1 < LR; j++) {
        const p = C * R + s * LR + j;
        link(p, p + 1, 1);
        if (j + 2 < LR) link(p, p + 2, 0.25);
      }
    this.bind.copy(rig.rest.get('Head')!).invert();
    this.unspine.copy(rig.rest.get('spine_03')!).invert();
    const known = new Map<string, number>();
    for (const s of solid.spots)
      this.every.push({
        m: s.m ?? 0,
        p: new Vector3(...(s.p as [number, number, number])),
        n: new Vector3(...(s.n as [number, number, number])),
        w: s.w.map(([name, w]) => {
          if (!known.has(name)) {
            known.set(name, this.bones.length);
            this.bones.push({ name, m: rig.rest.get(name)!.clone().invert(), now: new Matrix4() });
          }
          return [known.get(name)!, w];
        }),
      });
    this.out = new Float32Array((this.every.length + (mantle?.size ?? 0)) * 6);
    this.lieOn(mantle);
    // combed it lies on her back, not in it
    for (const p of this.rest) {
      let least = NEAR * NEAR,
        at = -1;
      this.spots.forEach((s, i) => {
        const d = s.p.distanceToSquared(p);
        if (d < least) ((least = d), (at = i));
      });
      if (at < 0) continue;
      const { p: q, n } = this.spots[at],
        far = v.copy(p).sub(q).dot(n) - GAP;
      if (far < 0) p.addScaledVector(n, -far);
    }
    this.draw(mat);
  }
  /** With her mantle or without it. */
  lieOn(mantle: Mantle | null) {
    this.under = mantle;
    this.spots = this.every
      .filter(s => !mantle || s.m >= 0)
      .map(s => ({ p: s.p.clone().addScaledVector(s.n, mantle ? s.m : 0), n: s.n, w: s.w }));
    this.full = (this.spots.length + (mantle?.size ?? 0)) * 6;
    this.near.fill(-1);
  }
  /** How far out her head reaches that way, m */
  private reach(x: number, y: number, z: number) {
    const { turns: T, downs: A, far } = this.solid,
      a = (Math.min(DEEP - 1e-4, Math.acos(Math.max(-1, Math.min(1, y)))) / DEEP) * A,
      t = (Math.atan2(x, z) / (Math.PI * 2) + 1) * T,
      j = Math.floor(a),
      i = Math.floor(t),
      f = a - j,
      g = t - i,
      p = j * T + (i % T),
      q = j * T + ((i + 1) % T);
    return (far[p] * (1 - g) + far[q] * g) * (1 - f) + (far[p + T] * (1 - g) + far[q + T] * g) * f;
  }
  /** The strips that are drawn, in layers: a thick one below, finer ones on top. */
  private draw(mat: Material) {
    let seed = 5;
    const r = (a: number, b: number) => a + (b - a) * ((seed = (seed * 48271) % 2147483647) / 2147483647),
      layer = (n: number, lift: number, wide: number, tiles: number[], short: number) => {
        for (let i = 0; i < n; i++)
          this.strips.push({
            at: ((i + 0.5 + r(-0.25, 0.25)) / n) * (C - 1),
            lift: lift + r(-0.002, 0.002),
            wide: wide * r(0.88, 1.12),
            tile: tiles[Math.floor(r(0, tiles.length - 0.001))],
            long: r(short, 1),
            lean: r(-1, 1),
            lock: -1,
          });
      };
    layer(13, 0, 0.046, [0], 0.9);
    layer(13, 0.007, 0.036, [0, 1], 0.84);
    layer(11, 0.013, 0.034, [1, 2], 0.72);
    layer(6, 0.018, 0.034, [3], 0.8);
    for (const lock of [0, 1])
      for (const [lift, wide, tile, long] of [
        [0, 0.024, 0, 0.94],
        [0.004, 0.021, 1, 1],
        [0.007, 0.024, 2, 0.88],
      ])
        this.strips.push({ at: 0, lift, wide, tile, long, lean: r(-1, 1), lock });
    const n = this.strips.length * DR * 3,
      uv = new Float32Array(n * 2),
      rest = new Float32Array(n * 3),
      idx: number[] = [];
    this.strips.forEach((s, k) => {
      for (let j = 0; j < DR; j++)
        for (let i = 0; i < 3; i++) {
          const p = (k * DR + j) * 3 + i;
          uv.set([(s.tile + 0.03 + 0.47 * i) / 4, 0.03 + 0.96 * (j / (DR - 1))], p * 2);
          rest.set([s.at * 0.02 + i * 0.012 + s.lock, 1.7 - (j / (DR - 1)) * LONG, s.lift], p * 3);
          if (i < 2 && j + 1 < DR) idx.push(p, p + 1, p + 3, p + 1, p + 4, p + 3);
        }
    });
    this.g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    this.g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3));
    this.g.setAttribute('uv', new BufferAttribute(uv, 2));
    this.g.setAttribute('rest', new BufferAttribute(rest, 3));
    this.g.setIndex(idx);
    const m = new Mesh(this.g, mat);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    this.mesh.add(m);
  }
  /** Where her head and shoulders are now. */
  private pose() {
    this.head.multiplyMatrices(this.rig.map.Head.matrixWorld, this.bind);
    for (const b of this.bones) b.now.multiplyMatrices(this.rig.map[b.name].matrixWorld, b.m);
    {
      const e = this.head.elements,
        b = this.spine.multiplyMatrices(this.rig.map.spine_03.matrixWorld, this.unspine).elements,
        at = (m: number[], c: number) => m[4 + c] * NAPE[0] + m[8 + c] * NAPE[1] + m[12 + c];
      for (let j = 0; j < R; j++) {
        const k = ease(0.07, 0.27, (j / (R - 1)) * LONG);
        for (let c = 0; c < 3; c++) {
          this.rows[j * W + c] = at(e, c) * (1 - k) + at(b, c) * k;
          for (const [q, n] of [
            [3, 8],
            [6, 0],
            [9, 4],
          ])
            this.rows[j * W + q + c] = e[n + c] * (1 - k) + b[n + c] * k;
        }
      }
    }
    const { out, bones } = this;
    this.spots.forEach((s, i) => {
      const { x, y, z } = s.p,
        { x: a, y: b, z: c } = s.n;
      let X = 0,
        Y = 0,
        Z = 0,
        u = 0,
        w = 0,
        q = 0;
      for (const [k, h] of s.w) {
        const e = bones[k].now.elements;
        X += h * (e[0] * x + e[4] * y + e[8] * z + e[12]);
        Y += h * (e[1] * x + e[5] * y + e[9] * z + e[13]);
        Z += h * (e[2] * x + e[6] * y + e[10] * z + e[14]);
        u += h * (e[0] * a + e[4] * b + e[8] * c);
        w += h * (e[1] * a + e[5] * b + e[9] * c);
        q += h * (e[2] * a + e[6] * b + e[10] * c);
      }
      const l = 1 / (Math.sqrt(u * u + w * w + q * q) || 1);
      out.set([X, Y, Z, u * l, w * l, q * l], i * 6);
    });
    this.under?.spots(out, this.spots.length * 6);
  }
  /** Where a point lies when nothing moves it: near her head it goes with that, further down it lies on her back. */
  private combed(i: number, to: Vector3) {
    const p = this.rest[i];
    if (i >= C * R) {
      // a lock hangs down from her temple however she holds her head
      const n = i - ((i - C * R) % LR),
        q = this.rest[n],
        y = p.y - q.y,
        e = this.head.elements,
        x = p.x - q.x,
        z = p.z - q.z,
        at = (c: number) => e[c] * x + e[4 + c] * y * (1 - PLUMB) + e[8 + c] * z;
      to.copy(q).applyMatrix4(this.head);
      return to.set(to.x + at(0), to.y + at(1) + y * PLUMB, to.z + at(2));
    }
    const m = this.rows,
      r = Math.floor(i / C) * W,
      y = p.y - NAPE[0],
      z = p.z - NAPE[1],
      at = (c: number) => m[r + c] + m[r + 3 + c] * z + m[r + 6 + c] * p.x + m[r + 9 + c] * y;
    return to.set(at(0), at(1), at(2));
  }
  reset() {
    this.t = 0;
    this.pose();
    for (let i = 0; i < N; i++) {
      this.combed(i, v);
      v.toArray(this.aim, i * 3);
      v.y = Math.max(0.03, v.y);
      v.toArray(this.x, i * 3);
    }
    for (let k = 0; k < 4; k++) {
      this.find();
      this.fit(0);
    }
    this.o.set(this.x);
    this.lies.fill(0);
    this.wind.set(0, 0, 0);
    // it has hung there for a while
    for (let k = 0; k < 90; k++) this.step(1 / 120);
    this.t = 0;
  }
  transform(m: Matrix4) {
    for (const s of [this.x, this.o, this.aim]) for (let i = 0; i < s.length; i += 3) v.fromArray(s, i).applyMatrix4(m).toArray(s, i);
    const turn = new Matrix3().setFromMatrix4(m);
    for (let i = 0; i < this.rows.length; i += 3) if (i % W) v.fromArray(this.rows, i).applyMatrix3(turn).toArray(this.rows, i);
  }
  kick(k: Vector3) {
    for (let i = 0; i < N; i++) {
      if (this.fixed[i]) continue;
      const w = this.along[i] / LONG;
      this.o[i * 3] -= k.x * w;
      this.o[i * 3 + 1] -= k.y * w;
      this.o[i * 3 + 2] -= k.z * w;
    }
  }
  /** Finds the spot every point lies next to. */
  private find() {
    const { x, out, near } = this,
      n = this.full;
    for (let i = 0; i < N; i++) {
      if (this.fixed[i]) continue;
      const X = x[i * 3],
        Y = x[i * 3 + 1],
        Z = x[i * 3 + 2];
      let least = NEAR * NEAR,
        at = -1;
      for (let s = 0; s < n; s += 6) {
        const a = X - out[s],
          b = Y - out[s + 1],
          c = Z - out[s + 2],
          d = a * a + b * b + c * c;
        if (d < least) {
          least = d;
          at = s;
        }
      }
      near[i] = at;
    }
  }
  /** Out of her head, her shoulders and her back, and off the floor. */
  private fit(drag: number) {
    const { x, o, out, near, head, rows, along } = this,
      e = head.elements,
      [cx, cy, cz] = this.solid.mid,
      mx = e[0] * cx + e[4] * cy + e[8] * cz + e[12],
      my = e[1] * cx + e[5] * cy + e[9] * cz + e[13],
      mz = e[2] * cx + e[6] * cy + e[10] * cz + e[14];
    for (let i = 0; i < N; i++) {
      if (this.fixed[i]) continue;
      const k = i * 3,
        s = near[i];
      if (s >= 0) {
        const a = x[k] - out[s],
          b = x[k + 1] - out[s + 1],
          c = x[k + 2] - out[s + 2],
          up = a * out[s + 3] + b * out[s + 4] + c * out[s + 5],
          // a spot says nothing about what lies beside it
          far = (up - GAP) * ease(NEAR, NEAR * 0.6, Math.sqrt(Math.max(0, a * a + b * b + c * c - up * up)));
        if (far < 0) {
          this.lies[i] = 1;
          x[k] -= out[s + 3] * far;
          x[k + 1] -= out[s + 4] * far;
          x[k + 2] -= out[s + 5] * far;
        }
      }
      const a = x[k] - mx,
        b = x[k + 1] - my,
        c = x[k + 2] - mz,
        d = Math.sqrt(a * a + b * b + c * c);
      if (d < 0.17 && d > 1e-5) {
        const q = 1 / d,
          l =
            this.reach((e[0] * a + e[1] * b + e[2] * c) * q, (e[4] * a + e[5] * b + e[6] * c) * q, (e[8] * a + e[9] * b + e[10] * c) * q) +
            0.004;
        if (d < l) {
          x[k] = mx + a * q * l;
          x[k + 1] = my + b * q * l;
          x[k + 2] = mz + c * q * l;
        }
      }
      if (i < C * R) {
        // It belongs on her back, and every strand to its own side: the further down, the more it may stray
        const own = ((i % C) / (C - 1)) * 0.15 - 0.075,
          r = Math.floor(i / C) * W,
          a = x[k] - rows[r],
          b = x[k + 1] - rows[r + 1],
          c = x[k + 2] - rows[r + 2],
          ahead = a * rows[r + 3] + b * rows[r + 4] + c * rows[r + 5],
          left = a * rows[r + 6] + b * rows[r + 7] + c * rows[r + 8],
          slack = 0.02 + (0.16 * along[i]) / LONG,
          off = left - own;
        let back = 0,
          aside = (off > slack ? off - slack : off < -slack ? off + slack : 0) * 0.35;
        if (ahead > 0) {
          // what has swung past her ear goes back the way it came, around her neck and not through it
          const far = Math.sqrt(ahead * ahead + left * left),
            turn = Math.atan2(left, -ahead),
            to = turn - Math.sign(turn) * Math.max(0, Math.abs(turn) - ROUND) * 0.5;
          back = ahead + far * Math.cos(to);
          aside = left - far * Math.sin(to);
        }
        for (let q = 0; q < 3; q++) x[k + q] -= rows[r + 3 + q] * back + rows[r + 6 + q] * aside;
        if (this.under) {
          // the collar of her mantle stands to both sides of it: there it falls between, unless she dives forward and it streams
          const m = this.spine.elements,
            a = x[k] - (m[4] * NAPE[0] + m[8] * NAPE[1] + m[12]),
            b = x[k + 1] - (m[5] * NAPE[0] + m[9] * NAPE[1] + m[13]),
            c = x[k + 2] - (m[6] * NAPE[0] + m[10] * NAPE[1] + m[14]),
            up = a * m[4] + b * m[5] + c * m[6],
            side = a * m[0] + b * m[1] + c * m[2],
            behind = -(a * m[8] + b * m[9] + c * m[10]),
            far = Math.abs(side) - BETWEEN;
          if (far > 0 && behind > 0.04 && up > -0.03 && up < 0.17)
            for (let q = 0; q < 3; q++) x[k + q] -= m[q] * Math.sign(side) * far * 0.6 * ease(0.5, 0.9, m[5]);
        }
      } else {
        // and a lock stays on its own side of her face
        const own = i < C * R + LR ? 1 : -1,
          f = 0.045 - ((x[k] - mx) * e[0] + (x[k + 1] - my) * e[1] + (x[k + 2] - mz) * e[2]) * own;
        if (f > 0) for (let c = 0; c < 3; c++) x[k + c] += e[c] * own * f * 0.5;
      }
      if (x[k + 1] < 0.02) {
        x[k + 1] = 0.02;
        o[k] += (x[k] - o[k]) * drag;
        o[k + 2] += (x[k + 2] - o[k + 2]) * drag;
      }
    }
  }
  step(dt: number, _yaw = 0) {
    if (dt <= 0) return;
    this.t += dt;
    const { x, o, fixed, along, ends, pull, aim, rows, out, from } = this,
      damp = Math.exp(-1.6 * dt),
      take = Math.exp(-TAKE * dt),
      p = new Vector3(),
      old = this.before;
    old.set(rows);
    this.pose();
    // In another pose from one step to the next, as in Thousand Cuts: hair comes along as it lies
    this.combed(C >> 1, p);
    const m = (C >> 1) * 3;
    if (Math.hypot(p.x - aim[m], p.y - aim[m + 1], p.z - aim[m + 2]) > 0.25)
      for (let i = 0; i < N; i++) {
        const k = i * 3,
          r = i < C * R ? Math.floor(i / C) * W : 0;
        this.combed(i, p);
        for (const s of [x, o]) {
          const a = s[k] - aim[k],
            b = s[k + 1] - aim[k + 1],
            c = s[k + 2] - aim[k + 2],
            along = (q: number) => a * old[r + q] + b * old[r + q + 1] + c * old[r + q + 2],
            [z, l, y] = [along(3), along(6), along(9)];
          for (let q = 0; q < 3; q++) s[k + q] = p.getComponent(q) + z * rows[r + 3 + q] + l * rows[r + 6 + q] + y * rows[r + 9 + q];
        }
        p.toArray(aim, k);
      }
    const top = this.rig.pos('Head', p).y + 0.22;
    // Upside down or lying she is not combed any more
    const up = ease(0.1, 0.8, this.head.elements[5]),
      comb = 1 - Math.exp(-this.shape * up * dt);
    for (let i = 0; i < N; i++) {
      const k = i * 3;
      this.combed(i, p);
      const own = [p.x - aim[k], p.y - aim[k + 1], p.z - aim[k + 2]];
      p.toArray(aim, k);
      if (fixed[i]) {
        p.y = Math.max(0.015, p.y);
        p.toArray(x, k);
        continue;
      }
      const l = along[i] / LONG,
        hold = this.lies[i] ? 0.72 : take,
        flut = Math.sin(this.t * 4.1 + (i % C) * 0.6 + along[i] * 7) * 0.45 * l,
        f = [this.wind.x * (0.4 + l) + flut, -11, this.wind.z * (0.4 + l) + flut];
      for (let c = 0; c < 3; c++) {
        const d = own[c] + Math.max(-FAST, Math.min(FAST, (x[k + c] - o[k + c]) * damp - own[c])) * hold;
        o[k + c] = x[k + c];
        x[k + c] += d + f[c] * dt * dt;
        from[k + c] = o[k + c] + own[c];
      }
      // Far from how it is combed it is brought back: to the front least of all, to the back not at all
      const r = i < C * R ? Math.floor(i / C) * W : 0,
        a = x[k] - p.x,
        b = x[k + 1] - p.y,
        c = x[k + 2] - p.z,
        ahead = Math.max(0, a * rows[r + 3] + b * rows[r + 4] + c * rows[r + 5]) * 1.6,
        left = (a * rows[r + 6] + b * rows[r + 7] + c * rows[r + 8]) * 1.4,
        over = a * rows[r + 9] + b * rows[r + 10] + c * rows[r + 11],
        far = Math.sqrt(ahead * ahead + left * left + over * over),
        lim = 0.04 + SWING * l;
      if (far > lim) {
        const e = (1 - lim / far) * 0.3 * up;
        for (let c = 0; c < 3; c++) {
          const d = (p.getComponent(c) - x[k + c]) * e;
          x[k + c] += d;
          o[k + c] += d;
        }
      }
      const g = comb * (1.6 - 1.3 * l);
      for (let c = 0; c < 3; c++) {
        const d = (p.getComponent(c) - x[k + c]) * g;
        x[k + c] += d;
        o[k + c] += d * 0.8;
      }
    }
    this.lies.fill(0);
    // Her back can come up so fast that hair would end up inside or on the wrong side of it: what lay next to a spot stays outside of that first
    for (let i = 0; i < N; i++) {
      const s = this.near[i],
        k = i * 3;
      if (s < 0 || fixed[i]) continue;
      const a = x[k] - out[s],
        b = x[k + 1] - out[s + 1],
        c = x[k + 2] - out[s + 2],
        far = a * out[s + 3] + b * out[s + 4] + c * out[s + 5];
      if (far > GAP || a * a + b * b + c * c - far * far > NEAR * NEAR) continue;
      for (let q = 0; q < 3; q++) x[k + q] -= out[s + 3 + q] * (far - GAP);
    }
    this.find();
    for (let it = 0; it < 6; it++) {
      for (let n = 0, q = 0; n < ends.length; n += 2, q += 3) {
        const A = ends[n],
          B = ends[n + 1],
          wa = pull[q + 1],
          wb = pull[q + 2],
          dx = x[B] - x[A],
          dy = x[B + 1] - x[A + 1],
          dz = x[B + 2] - x[A + 2],
          e = 1 - pull[q] / (Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9);
        x[A] += dx * e * wa;
        x[A + 1] += dy * e * wa;
        x[A + 2] += dz * e * wa;
        x[B] -= dx * e * wb;
        x[B + 1] -= dy * e * wb;
        x[B + 2] -= dz * e * wb;
      }
      // never longer than it is, not folded up on itself, and never far above her head
      for (let i = 0; i < N; i++) {
        if (fixed[i]) continue;
        const k = i * 3,
          a = this.root[i] * 3,
          dx = x[k] - x[a],
          dy = x[k + 1] - x[a + 1],
          dz = x[k + 2] - x[a + 2],
          d = Math.sqrt(dx * dx + dy * dy + dz * dz),
          l = along[i] * 1.03,
          s = along[i] * OPEN,
          e = d > l ? 1 - l / d : d < s && d > 1e-4 ? (1 - s / d) * 0.25 : 0;
        x[k] -= dx * e;
        x[k + 1] -= dy * e + Math.max(0, x[k + 1] - top) * 0.5;
        x[k + 2] -= dz * e;
      }
      if (it % 2) this.fit(0.4);
    }
    // whatever pushed it, it does not leap
    for (let i = 0; i < N; i++) {
      if (fixed[i]) continue;
      const k = i * 3,
        a = x[k] - from[k],
        b = x[k + 1] - from[k + 1],
        c = x[k + 2] - from[k + 2],
        d = Math.sqrt(a * a + b * b + c * c);
      if (d < LEAP) continue;
      const e = 1 - LEAP / d;
      x[k] -= a * e;
      x[k + 1] -= b * e;
      x[k + 2] -= c * e;
    }
    // what is still too long gives way from the root down
    for (let n = 0; n < N; n++) {
      if (fixed[n]) continue;
      const a = n * 3,
        b = (n < C * R ? n - C : n - 1) * 3,
        dx = x[a] - x[b],
        dy = x[a + 1] - x[b + 1],
        dz = x[a + 2] - x[b + 2],
        d = Math.sqrt(dx * dx + dy * dy + dz * dz),
        l = (n < C * R ? LONG / (R - 1) : LOCK / (LR - 1)) * 1.04;
      if (d < l) continue;
      const e = 1 - l / d;
      x[a] -= dx * e;
      x[a + 1] -= dy * e;
      x[a + 2] -= dz * e;
    }
    this.find();
    this.fit(0);
  }
  /** The strands without the corners they get where they lie on a collar or a shoulder. */
  private smooth() {
    const { x, soft: s, fixed } = this,
      w = this.work;
    s.set(x);
    for (let pass = 0; pass < 3; pass++) {
      w.set(s);
      for (let i = 0; i < N; i++) {
        if (fixed[i]) continue;
        const lock = i >= C * R,
          d = lock ? 1 : C,
          col = lock ? 0 : i % C,
          last = lock ? (i - C * R) % LR === LR - 1 : i >= C * (R - 1),
          side = !lock && col > 0 && col < C - 1;
        for (let c = 0; c < 3; c++) {
          const k = i * 3 + c;
          let v = last ? w[k] : w[k] * 0.5 + (w[k - d * 3] + w[k + d * 3]) * 0.25;
          if (side) v = v * 0.7 + (w[k - 3] + w[k + 3]) * 0.15;
          s[k] = v;
        }
      }
    }
    return s;
  }
  /** Lays the strips that are drawn along the strands. */
  sync() {
    const { line: L, head } = this,
      x = this.smooth(),
      P = this.g.attributes.position as BufferAttribute,
      M = this.g.attributes.normal as BufferAttribute,
      to = P.array as Float32Array,
      nor = M.array as Float32Array,
      e = head.elements,
      soft = (a: number, b: number, c: number, d: number, t: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    // straight ahead for her, for locks: their flat side looks out to the side of her face
    const side = [e[0], e[1], e[2]];
    this.strips.forEach((s, k) => {
      const rows = s.lock < 0 ? R : LR,
        first = s.lock < 0 ? 0 : C * R + s.lock * LR,
        i = s.lock < 0 ? Math.min(C - 2, Math.floor(s.at)) : 0,
        f = s.at - i;
      // its middle line, and which way the hair beside it lies
      const point = (j: number, c: number) => {
          const q = Math.max(0, Math.min(rows - 1, j));
          if (s.lock >= 0) return x[(first + q) * 3 + c];
          const at = (n: number) => x[(q * C + Math.max(0, Math.min(C - 1, i + n))) * 3 + c];
          return soft(at(-1), at(0), at(1), at(2), f);
        },
        across = (j: number, c: number) => {
          if (s.lock >= 0) return 0;
          const q = Math.max(0, Math.min(rows - 1, j)) * C + i;
          return x[(q + 1) * 3 + c] - x[q * 3 + c];
        };
      for (let d = 0; d < DR; d++) {
        const q = (d / (DR - 1)) * s.long * (rows - 1),
          j = Math.min(rows - 2, Math.floor(q)),
          t = q - j;
        for (let c = 0; c < 3; c++) {
          L[d * 9 + c] = soft(point(j - 1, c), point(j, c), point(j + 1, c), point(j + 2, c), t);
          L[d * 9 + 3 + c] = across(j, c) * (1 - t) + across(j + 1, c) * t;
        }
      }
      for (let d = 0; d < DR; d++) {
        const a = Math.max(0, d - 1) * 9,
          b = Math.min(DR - 1, d + 1) * 9,
          h = d * 9,
          u = d / (DR - 1);
        let tx = L[b] - L[a],
          ty = L[b + 1] - L[a + 1],
          tz = L[b + 2] - L[a + 2],
          l = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) || 1);
        tx *= l;
        ty *= l;
        tz *= l;
        let nx: number, ny: number, nz: number;
        if (s.lock < 0) {
          // strands run from her left to her right as seen from behind: out is across times along
          nx = L[h + 4] * tz - L[h + 5] * ty;
          ny = L[h + 5] * tx - L[h + 3] * tz;
          nz = L[h + 3] * ty - L[h + 4] * tx;
        } else {
          const g = s.lock ? -1 : 1;
          nx = side[0] * g;
          ny = side[1] * g;
          nz = side[2] * g;
          const o = nx * tx + ny * ty + nz * tz;
          nx -= tx * o;
          ny -= ty * o;
          nz -= tz * o;
        }
        l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nx *= l;
        ny *= l;
        nz *= l;
        const X = ty * nz - tz * ny,
          Y = tz * nx - tx * nz,
          Z = tx * ny - ty * nx,
          open = ease(0, 0.12, u),
          wide = s.wide * (0.6 + 0.4 * open) * (1 - 0.3 * ease(0.55, 1, u)) * 0.5,
          lift = s.lift * (0.25 + 0.75 * open),
          sway = s.lean * 0.012 * ease(0.2, 1, u);
        for (let i = 0; i < 3; i++) {
          const p = ((k * DR + d) * 3 + i) * 3,
            w = (i - 1) * wide + sway,
            r = lift + (i === 1 ? wide * 0.22 : -wide * 0.1),
            tilt = (i - 1) * 0.42;
          to[p] = L[h] + X * w + nx * r;
          to[p + 1] = L[h + 1] + Y * w + ny * r;
          to[p + 2] = L[h + 2] + Z * w + nz * r;
          nor[p] = nx + X * tilt;
          nor[p + 1] = ny + Y * tilt;
          nor[p + 2] = nz + Z * tilt;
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
    g.add(m);
    return g;
  }
  freeze(e: Object3D, o: Object3D) {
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
export function solidOf(model: Object3D): Solid {
  let s: Solid | undefined;
  model.traverse(o => (s ??= o.userData.solid));
  if (!s) throw new Error('The model does not say what hair has to stay out of');
  return s;
}
