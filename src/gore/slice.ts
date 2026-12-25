/**
 * Cuts a posed, skinned body along a plane. Plain arrays in and out: no scene, no three.js, so it can be checked alone and moved to a worker.
 *
 * `prepare` runs once per character. It welds texture seams and stitches the open rims of the body (skin to trousers at the belt, trousers to boots,
 * boots to feet) with hidden triangles, which turns it into one closed solid. After that every plane crosses it in closed outlines, and every outline
 * that is cut really separates it. `slice` returns pieces in the same form it takes, so a piece can be cut again.
 *
 * Positions and normals stay in the rest pose throughout, because the dissolve, wound and character shaders read them there.
 */

/** One material's share of a character, as the glb stores it. */
export interface Part {
  mat: string;
  pos: ArrayLike<number>;
  nor: ArrayLike<number>;
  uv: ArrayLike<number>;
  joint: ArrayLike<number>;
  weight: ArrayLike<number>;
  index: ArrayLike<number>;
}

/** solid: 0 is the body, 1.. are closed shells (belt, irons) that get filled in their own material, -1 is open cloth. whole: too small to be worth cutting (rivets, chain links). */
export interface Shell {
  solid: number;
  whole: boolean;
}

export interface Carcass {
  mats: string[];
  /** Per vertex. weld: vertices that share a place on the body share a number. */
  pos: Float32Array;
  nor: Float32Array;
  uv: Float32Array;
  joint: Uint16Array;
  weight: Float32Array;
  weld: Uint32Array;
  /** Per triangle. */
  tri: Uint32Array;
  mat: Uint8Array;
  shell: Uint16Array;
  shells: Shell[];
  /** Per weld: one of its vertices, for clothing the nearest part of the body underneath (-1: none), and whether it is the body. */
  rep: Uint32Array;
  anchor: Int32Array;
  body: Uint8Array;
}

/** Points with n·x = d are on the plane. reach: convex outline on the plane that the blade passed through; without it the plane is endless. */
export interface Cut {
  n: [number, number, number];
  d: number;
  reach?: [number, number, number][];
  /** Called for every filled wound; says where on a picture it goes: (x * scale + u, y * scale + v). */ paint?: (f: Face) => {
    scale: number;
    u: number;
    v: number;
  };
}
/** A wound as drawn on the plane, in metres. The world position of (x, y) is n * d + U * x + V * y. */
export interface Face {
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  rings: number[][];
  U: number[];
  V: number[];
}
/** World space, at the moment of the cut. The normal points out of the piece. */
export interface Wound {
  center: [number, number, number];
  normal: [number, number, number];
  area: number;
}
/** side: 1 in front of the plane, -1 behind it, 0 if outlines out of reach were left joined and it has both. */
export interface Piece {
  body: Carcass;
  wounds: Wound[];
  side: number;
}

/** Material of filled wounds, and of the hidden triangles that close the body. SEAL lies under the clothes: it only needs drawing, in something dark, once the body is cut. */
export const FLESH = 'Flesh',
  SEAL = 'Seal';
/** What grows out of a body or hangs over it. It is never taken for the body itself, whatever it moves with. */
const OVER = new Set(['Beard', 'Horn', 'Coat', 'Tabard']);
/** Cloth further than this from what it lay on (m) hangs. */
const HANGS = 0.1,
  /** and rather goes with what is on its own side of the cut, unless that is this much further away */ ACROSS = 0.05;
/** Shells smaller than this (m, corner to corner) go to one side whole; outlines smaller than this (m²) are not cut. */
const SMALL_SHELL = 0.08,
  SMALL_CUT = 3e-5;

class Sets {
  p: Int32Array;
  constructor(n: number) {
    this.p = new Int32Array(n);
    for (let i = 0; i < n; i++) this.p[i] = i;
  }
  find(x: number) {
    const p = this.p;
    while (p[x] !== x) x = p[x] = p[p[x]];
    return x;
  }
  /** The lower number wins, so results do not depend on the order of joining. */
  join(a: number, b: number) {
    a = this.find(a);
    b = this.find(b);
    if (a < b) this.p[b] = a;
    else this.p[a] = b;
  }
}

// ---------- once per character ----------

/** skin: materials that are the body itself. legs: bones whose clothing stands in for the body, because there is no skin under it. */
export function prepare(parts: Part[], skin: string[], legs: ReadonlySet<number>): Carcass {
  const mats = [...parts.map(p => p.mat), FLESH, SEAL],
    sealMat = mats.length - 1,
    rep: number[] = [],
    tri: number[] = [],
    mat: number[] = [],
    seen = new Map<string, number>(),
    isSkin: boolean[] = [],
    weldOf: number[] = [],
    src: [Part, number][] = [];
  parts.forEach((p, m) => {
    // only corners of real triangles are kept
    const body = skin.includes(p.mat),
      key = (i: number) =>
        `${body ? 'b' : m},${Math.round(p.pos[i * 3] * 1e5)},${Math.round(p.pos[i * 3 + 1] * 1e5)},${Math.round(p.pos[i * 3 + 2] * 1e5)}`,
      keys = Array.from({ length: p.pos.length / 3 }, (_, i) => key(i)),
      mine = new Map<number, number>();
    const corner = (i: number) => {
      let v = mine.get(i);
      if (v === undefined) {
        mine.set(i, (v = src.length));
        src.push([p, i]);
        let w = seen.get(keys[i]);
        if (w === undefined) {
          seen.set(keys[i], (w = rep.length));
          rep.push(v);
          isSkin.push(body);
        }
        weldOf.push(w);
      }
      return v;
    };
    for (let t = 0; t < p.index.length; t += 3) {
      const a = p.index[t],
        b = p.index[t + 1],
        c = p.index[t + 2];
      if (keys[a] !== keys[b] && keys[b] !== keys[c] && keys[a] !== keys[c]) {
        tri.push(corner(a), corner(b), corner(c));
        mat.push(m);
      }
    }
  });
  const take = <A extends Float32Array | Uint16Array>(out: A, z: number, get: (p: Part) => ArrayLike<number>) => {
    src.forEach(([p, i], v) => {
      const f = get(p);
      for (let k = 0; k < z; k++) out[v * z + k] = f[i * z + k];
    });
    return out;
  };
  const nv = src.length,
    weld = Uint32Array.from(weldOf),
    pos = take(new Float32Array(nv * 3), 3, p => p.pos),
    nor = take(new Float32Array(nv * 3), 3, p => p.nor),
    uv = take(new Float32Array(nv * 2), 2, p => p.uv),
    joint = take(new Uint16Array(nv * 4), 4, p => p.joint),
    weight = take(new Float32Array(nv * 4), 4, p => p.weight);
  const nw = rep.length,
    at = (w: number, k: number) => pos[rep[w] * 3 + k],
    sets = new Sets(nw);
  for (let i = 0; i < tri.length; i += 3) {
    sets.join(weld[tri[i]], weld[tri[i + 1]]);
    sets.join(weld[tri[i]], weld[tri[i + 2]]);
  }

  // Shells, their size, and how much of each hangs on the legs.
  const num = new Map<number, number>(),
    box: number[][] = [],
    legShare: number[] = [],
    count: number[] = [],
    shellOf = new Int32Array(nw).fill(-1),
    skinShell: boolean[] = [],
    over: boolean[] = []; // fur, claws and aprons on a leg are not the leg
  const shell = mat.map((_, t) => {
    const r = sets.find(weld[tri[t * 3]]);
    let s = num.get(r);
    if (s === undefined) {
      num.set(r, (s = num.size));
      box.push([9, 9, 9, -9, -9, -9]);
      legShare.push(0);
      count.push(0);
      skinShell.push(isSkin[r]);
      over.push(OVER.has(mats[mat[t]]));
    }
    return s;
  });
  shell.forEach((s, t) => {
    for (let k = 0; k < 3; k++) shellOf[weld[tri[t * 3 + k]]] = s;
  });
  for (let w = 0; w < nw; w++) {
    const s = shellOf[w];
    if (s < 0) continue;
    count[s]++;
    for (let k = 0; k < 3; k++) {
      box[s][k] = Math.min(box[s][k], at(w, k));
      box[s][k + 3] = Math.max(box[s][k + 3], at(w, k));
    }
    for (let k = 0; k < 4; k++) if (legs.has(joint[rep[w] * 4 + k])) legShare[s] += weight[rep[w] * 4 + k];
  }
  const body = box.map((_, s) => skinShell[s] || (!over[s] && legShare[s] / count[s] > 0.5));

  // Open rims: edges used in one direction only, chained into loops.
  const edges = new Set<number>(),
    next = new Map<number, number>();
  for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) edges.add(weld[tri[i + k]] * nw + weld[tri[i + ((k + 1) % 3)]]);
  const open = new Set<number>();
  for (const e of edges) {
    const a = Math.floor(e / nw),
      b = e % nw;
    if (!edges.has(b * nw + a)) {
      open.add(shellOf[a]);
      if (body[shellOf[a]]) next.set(a, b);
    }
  }
  const rims: number[][] = [];
  for (const start of [...next.keys()]) {
    if (!next.has(start)) continue;
    const L: number[] = [];
    let c: number | undefined = start;
    while (c !== undefined && next.has(c)) {
      L.push(c);
      const n: number = next.get(c)!;
      next.delete(c);
      c = n;
    }
    rims.push(L);
  }

  // Stitch each rim to the nearest rim of another shell; small holes and leftovers are closed with a fan.
  const mid = (L: number[]) => [0, 1, 2].map(k => L.reduce((s, w) => s + at(w, k), 0) / L.length),
    dist = (a: number, b: number) => Math.hypot(at(a, 0) - at(b, 0), at(a, 1) - at(b, 1), at(a, 2) - at(b, 2));
  const mids = rims.map(mid),
    pairs: [number, number, number][] = [],
    done = new Set<number>(),
    bodyShell = body.indexOf(true);
  const seal = (a: number, b: number, c: number) => {
    tri.push(rep[a], rep[b], rep[c]);
    mat.push(sealMat);
    shell.push(bodyShell);
  };
  rims.forEach((A, i) =>
    rims.forEach((B, j) => {
      if (i < j && A.length > 6 && B.length > 6 && shellOf[A[0]] !== shellOf[B[0]])
        pairs.push([Math.hypot(mids[i][0] - mids[j][0], mids[i][1] - mids[j][1], mids[i][2] - mids[j][2]), i, j]);
    }),
  );
  for (const [d, i, j] of pairs.sort((a, b) => a[0] - b[0])) {
    if (d > 0.12 || done.has(i) || done.has(j)) continue;
    done.add(i);
    done.add(j);
    const X = [...rims[i]].reverse(),
      Y = rims[j],
      n = X.length,
      m = Y.length;
    let o = 0;
    for (let k = 1; k < m; k++) if (dist(X[0], Y[k]) < dist(X[0], Y[o])) o = k;
    for (let a = 0, b = 0; a < n || b < m; ) {
      const x = X[a % n],
        y = Y[(b + o) % m],
        x2 = X[(a + 1) % n],
        y2 = Y[(b + 1 + o) % m];
      if (b >= m || (a < n && dist(x2, y) <= dist(x, y2))) {
        seal(x, x2, y);
        a++;
      } else {
        seal(x, y2, y);
        b++;
      }
    }
  }
  rims.forEach((L, i) => {
    if (!done.has(i)) for (let k = 2; k < L.length; k++) seal(L[0], L[k], L[k - 1]);
  });

  let solids = 0;
  const shells = box.map(
    (b, s): Shell => ({
      solid: body[s] ? 0 : open.has(s) ? -1 : ++solids,
      whole: !body[s] && Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) < SMALL_SHELL,
    }),
  );

  // What each bit of clothing lies on, looked up in a 3 cm grid.
  const anchor = new Int32Array(nw).fill(-1),
    G = 0.03,
    cell = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512,
    grid = new Map<number, number[]>(),
    ix = (w: number, k: number) => Math.floor(at(w, k) / G);
  for (let w = 0; w < nw; w++)
    if (shellOf[w] >= 0 && body[shellOf[w]]) {
      const k = cell(ix(w, 0), ix(w, 1), ix(w, 2));
      (grid.get(k) ?? grid.set(k, []).get(k)!).push(w);
    }
  for (let w = 0; w < nw; w++) {
    if (shellOf[w] < 0 || body[shellOf[w]]) continue;
    const X = ix(w, 0),
      Y = ix(w, 1),
      Z = ix(w, 2);
    let best = 1e9;
    for (let r = 0; r < 12 && best > (r - 1) * G; r++)
      for (let x = -r; x <= r; x++)
        for (let y = -r; y <= r; y++)
          for (let z = -r; z <= r; z++)
            if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) === r)
              for (const b of grid.get(cell(X + x, Y + y, Z + z)) ?? []) {
                const d = dist(w, b);
                if (d < best) {
                  best = d;
                  anchor[w] = b;
                }
              }
  }
  return {
    mats,
    pos,
    nor,
    uv,
    joint,
    weight,
    weld,
    tri: Uint32Array.from(tri),
    mat: Uint8Array.from(mat),
    shell: Uint16Array.from(shell),
    shells,
    rep: Uint32Array.from(rep),
    anchor,
    body: Uint8Array.from(rep, (_, w) => (shellOf[w] >= 0 && body[shellOf[w]] ? 1 : 0)),
  };
}

// ---------- filling an outline ----------

const side = (x: ArrayLike<number>, y: ArrayLike<number>, a: number, b: number, c: number) =>
  (x[b] - x[a]) * (y[c] - y[a]) - (y[b] - y[a]) * (x[c] - x[a]);
const crosses = (x: ArrayLike<number>, y: ArrayLike<number>, a: number, b: number, c: number, d: number) =>
  side(x, y, a, b, c) * side(x, y, a, b, d) < 0 && side(x, y, c, d, a) * side(x, y, c, d, b) < 0;

/** Splits outlines wherever they cross themselves or each other, so that none do afterwards. add makes a new point s of the way from a to b.
 *  Bent bodies pass through themselves at the armpits and groin, so this is common. flat: triangles without area that tie the new points to the old edges. */
export function uncross(rings: number[][], x: number[], y: number[], add: (a: number, b: number, s: number) => number) {
  const p: number[] = [],
    q: number[] = [],
    follow: number[] = [];
  for (const r of rings) {
    const o = p.length;
    r.forEach((n, i) => {
      p.push(n);
      q.push(r[(i + 1) % r.length]);
      follow.push(o + ((i + 1) % r.length));
    });
  }
  const m = p.length,
    lo = new Float64Array(m),
    hi = new Float64Array(m),
    hits = new Map<number, [number, number][]>(),
    flat: number[] = [];
  for (let i = 0; i < m; i++) {
    lo[i] = Math.min(x[p[i]], x[q[i]]);
    hi[i] = Math.max(x[p[i]], x[q[i]]);
  }
  const order = Array.from(lo, (_, i) => i).sort((a, b) => lo[a] - lo[b] || a - b);
  for (let i = 0; i < m; i++)
    for (let j = i + 1, e = order[i]; j < m && lo[order[j]] <= hi[e]; j++) {
      const f = order[j],
        a = p[e],
        b = q[e],
        c = p[f],
        d = q[f];
      if (
        Math.max(y[a], y[b]) < Math.min(y[c], y[d]) ||
        Math.max(y[c], y[d]) < Math.min(y[a], y[b]) ||
        a === c ||
        a === d ||
        b === c ||
        b === d ||
        !crosses(x, y, a, b, c, d)
      )
        continue;
      const s = side(x, y, c, d, a),
        t = side(x, y, c, d, b),
        u = side(x, y, a, b, c),
        v = side(x, y, a, b, d),
        n = add(a, b, s / (s - t));
      (hits.get(e) ?? hits.set(e, []).get(e)!).push([s / (s - t), n]);
      (hits.get(f) ?? hits.set(f, []).get(f)!).push([u / (u - v), n]);
    }
  if (!hits.size) return { rings, flat };
  // Follow the outlines, changing over to the other one at every crossing.
  const at: number[] = [],
    next: number[] = [],
    first = new Int32Array(m),
    leave = new Map<number, number[]>(),
    ends: [number, number][] = [];
  for (let e = 0; e < m; e++) {
    const h = (hits.get(e) ?? []).sort((a, b) => a[0] - b[0]);
    first[e] = at.length;
    at.push(p[e]);
    next.push(-1);
    for (const [, n] of h) {
      ends.push([at.length - 1, n]);
      (leave.get(n) ?? leave.set(n, []).get(n)!).push(at.length);
      at.push(n);
      next.push(-1);
    }
    let far = q[e];
    for (let k = h.length - 1; k >= 0; k--) {
      flat.push(p[e], far, h[k][1]);
      far = h[k][1];
    }
  }
  for (let e = 0; e < m; e++) next[(e + 1 < m ? first[e + 1] : at.length) - 1] = first[follow[e]];
  for (const [i, n] of ends) {
    const [a, b] = leave.get(n)!;
    next[i] = i + 1 === a ? b : a;
  }
  const out: number[][] = [],
    used = new Uint8Array(at.length);
  for (let i = 0; i < at.length; i++) {
    if (used[i]) continue;
    const r: number[] = [];
    for (let k = i; !used[k]; k = next[k]) {
      used[k] = 1;
      r.push(at[k]);
    }
    if (r.length > 2) out.push(r);
  }
  return { rings: out, flat };
}

/** Fills outlines on the plane: outer ones run counter-clockwise, holes clockwise. Every edge of every outline ends up on exactly one triangle even when an outline still crosses itself, so the result is always closed. */
export function fill(outer: number[], holes: number[][], x: ArrayLike<number>, y: ArrayLike<number>): number[] {
  let ring = outer;
  for (const h of holes) {
    // join each hole to the ring across the shortest gap with nothing in the way
    const gap: [number, number, number][] = [];
    for (let i = 0; i < ring.length; i++)
      for (let j = 0; j < h.length; j++) gap.push([(x[ring[i]] - x[h[j]]) ** 2 + (y[ring[i]] - y[h[j]]) ** 2, i, j]);
    const blocked = (a: number, b: number) =>
      [ring, ...holes].some(L =>
        L.some((p, i) => {
          const q = L[(i + 1) % L.length];
          return p !== a && q !== a && p !== b && q !== b && crosses(x, y, a, b, p, q);
        }),
      );
    let [, r, s] = gap.reduce((a, b) => (b[0] < a[0] ? b : a));
    if (blocked(ring[r], h[s])) {
      const g = gap
        .sort((a, b) => a[0] - b[0])
        .slice(0, 400)
        .find(([, i, j]) => !blocked(ring[i], h[j]));
      if (g) [, r, s] = g;
    }
    ring = [...ring.slice(0, r + 1), ...h.slice(s), ...h.slice(0, s + 1), ...ring.slice(r)];
  }
  const n = ring.length,
    out: number[] = [],
    nx = new Int32Array(n),
    pv = new Int32Array(n),
    X = new Float64Array(n),
    Y = new Float64Array(n),
    dent = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    nx[i] = (i + 1) % n;
    pv[i] = (i + n - 1) % n;
    X[i] = x[ring[i]];
    Y[i] = y[ring[i]];
  }
  const turn = (a: number, b: number, c: number) => (X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a]),
    bend = (i: number) => turn(pv[i], i, nx[i]);
  for (let i = 0; i < n; i++) dent[i] = bend(i) <= 0 ? 1 : 0;
  const same = (p: number, q: number) => X[p] === X[q] && Y[p] === Y[q];
  const ear = (i: number) => {
    if (dent[i]) return false;
    const a = pv[i],
      c = nx[i],
      x0 = Math.min(X[a], X[i], X[c]),
      x1 = Math.max(X[a], X[i], X[c]),
      y0 = Math.min(Y[a], Y[i], Y[c]),
      y1 = Math.max(Y[a], Y[i], Y[c]);
    for (let p = nx[c]; p !== a; p = nx[p])
      if (
        dent[p] &&
        X[p] >= x0 &&
        X[p] <= x1 &&
        Y[p] >= y0 &&
        Y[p] <= y1 &&
        turn(a, i, p) >= 0 &&
        turn(i, c, p) >= 0 &&
        turn(c, a, p) >= 0 &&
        !same(p, a) &&
        !same(p, i) &&
        !same(p, c)
      )
        return false;
    return true;
  };
  for (let left = n, i = 0, idle = 0; left > 2; ) {
    if (!ear(i) && idle++ < left) {
      i = nx[i];
      continue;
    }
    if (idle > left) {
      let best = Infinity,
        p = i;
      for (let k = 0; k < left; k++, p = nx[p]) {
        const s = Math.abs(bend(p)) + (dent[p] ? 1 : 0);
        if (s < best) {
          best = s;
          i = p;
        }
      }
    } // crosses itself: give up the least area
    const a = pv[i],
      c = nx[i];
    out.push(ring[a], ring[i], ring[c]);
    nx[a] = c;
    pv[c] = a;
    left--;
    idle = 0;
    dent[a] = bend(a) <= 0 ? 1 : 0;
    dent[c] = bend(c) <= 0 ? 1 : 0;
    i = nx[c];
  }
  return out;
}

// ---------- the cut ----------

// The loops over the whole body are small functions of their own, so each can be optimised and shows up by name in a profile.

/** World position of every weld, and its height above the plane. Never exactly on it. */
function pose(c: Carcass, bones: Float32Array, cut: Cut, wp: Float64Array, d: Float64Array) {
  const { rep, pos, joint, weight } = c,
    n = rep.length,
    [nx, ny, nz] = cut.n,
    D = cut.d;
  for (let w = 0; w < n; w++) {
    const v = rep[w],
      px = pos[v * 3],
      py = pos[v * 3 + 1],
      pz = pos[v * 3 + 2];
    let X = 0,
      Y = 0,
      Z = 0;
    for (let k = v * 4; k < v * 4 + 4; k++) {
      const s = weight[k];
      if (s === 0) continue;
      const o = joint[k] * 16;
      X += s * (bones[o] * px + bones[o + 4] * py + bones[o + 8] * pz + bones[o + 12]);
      Y += s * (bones[o + 1] * px + bones[o + 5] * py + bones[o + 9] * pz + bones[o + 13]);
      Z += s * (bones[o + 2] * px + bones[o + 6] * py + bones[o + 10] * pz + bones[o + 14]);
    }
    wp[w * 3] = X;
    wp[w * 3 + 1] = Y;
    wp[w * 3 + 2] = Z;
    const h = nx * X + ny * Y + nz * Z - D;
    d[w] = h >= 0 ? (h < 1e-5 ? 1e-5 : h) : h > -1e-5 ? -1e-5 : h;
  }
}
/** Triangles with corners on both sides. */
function crossing(c: Carcass, d: Float64Array) {
  const { tri, weld, shell, shells } = c,
    whole = Uint8Array.from(shells, s => (s.whole ? 1 : 0)),
    out: number[] = [];
  for (let t = 0, n = shell.length; t < n; t++) {
    const a = d[weld[tri[t * 3]]] > 0;
    if ((a !== d[weld[tri[t * 3 + 1]]] > 0 || a !== d[weld[tri[t * 3 + 2]]] > 0) && !whole[shell[t]]) out.push(t);
  }
  return out;
}
/** Joins what each triangle holds together; a split one holds only the two corners on the same side. */
function unite(c: Carcass, split: Uint8Array, d: Float64Array, sets: Sets) {
  const { tri, weld } = c,
    q = sets.p;
  for (let t = 0, n = split.length; t < n; t++) {
    const A = weld[tri[t * 3]],
      B = weld[tri[t * 3 + 1]],
      C = weld[tri[t * 3 + 2]];
    if (split[t]) {
      if (d[A] > 0 === d[B] > 0) sets.join(A, B);
      else if (d[B] > 0 === d[C] > 0) sets.join(B, C);
      else sets.join(A, C);
    } else {
      if (q[A] !== q[B]) sets.join(A, B);
      if (q[B] !== q[C]) sets.join(B, C);
    }
  }
}
function settleRoots(sets: Sets) {
  const p = sets.p;
  for (let w = 0, n = p.length; w < n; w++) p[w] = sets.find(w);
}
/** Numbers the pieces of body and adds up how much of the pelvis each holds. */
function count(c: Carcass, root: Int32Array, pieceOf: Int32Array, hold: number[], pelvis: number) {
  const { body, rep, joint, weight } = c;
  for (let w = 0, n = root.length; w < n; w++) {
    if (!body[w]) continue;
    const r = root[w];
    let p = pieceOf[r];
    if (p < 0) {
      p = pieceOf[r] = hold.length;
      hold.push(0);
    }
    const o = rep[w] * 4;
    for (let k = o; k < o + 4; k++) if (joint[k] === pelvis) hold[p] += weight[k];
  }
}
function slots(body: Uint8Array, root: Int32Array, slot: Int32Array, loose: number[]) {
  for (let w = 0, n = root.length; w < n; w++) {
    const r = root[w];
    if (!body[w] && slot[r] < 0) {
      slot[r] = loose.length;
      loose.push(r);
    }
  }
}
/** For each bit of clothing, which pieces it lies on: votes from its own side of the plane, across for baggy cloth cut off on the far side. */
function ballot(
  c: Carcass,
  d: Float64Array,
  root: Int32Array,
  slot: Int32Array,
  pieceOf: Int32Array,
  n: number,
  votes: Int32Array,
  across: Int32Array,
) {
  const { anchor, body } = c;
  for (let w = 0, m = root.length; w < m; w++) {
    const a = anchor[w];
    if (a < 0 || body[w]) continue;
    const i = slot[root[w]] * n + pieceOf[root[a]];
    if (d[a] > 0 === d[w] > 0) votes[i]++;
    else if (Math.abs(d[a] - d[w]) > 0.015) across[i]++;
  }
}
/** Copies z numbers for each vertex in runs (pairs of start and end). Short runs one by one, since a view costs more than the copy. */
function gather(A: Float32Array | Uint16Array, z: number, O: Float32Array | Uint16Array, runs: Uint32Array, o: number) {
  for (let i = 0; i < runs.length; i += 2) {
    const a = runs[i] * z,
      b = runs[i + 1] * z;
    if (b - a > 256) {
      O.set(A.subarray(a, b), o);
      o += b - a;
    } else for (let k = a; k < b; k++) O[o++] = A[k];
  }
}
/** Stretches of neighbouring vertices that belong to the same piece. */
function stretches(vOf: Uint8Array, n: number) {
  const r: number[][] = Array.from({ length: n }, () => []);
  for (let v = 0, m = vOf.length; v < m; ) {
    const p = vOf[v],
      a = v;
    while (v < m && vOf[v] === p) v++;
    r[p].push(a, v);
  }
  return r.map(x => Uint32Array.from(x));
}
function triangles(b: Carcass, p: number, c: Carcass, split: Uint8Array, extra: Uint32Array, vOf: Uint8Array, vAt: Uint32Array) {
  const { tri: T, mat: M, shell: S } = b,
    { tri, mat, shell } = c;
  let i = 0;
  for (let t = 0, n = mat.length; t < n; t++) {
    const a = tri[t * 3];
    if (split[t] || vOf[a] !== p) continue;
    T[i * 3] = vAt[a];
    T[i * 3 + 1] = vAt[tri[t * 3 + 1]];
    T[i * 3 + 2] = vAt[tri[t * 3 + 2]];
    M[i] = mat[t];
    S[i++] = shell[t];
  }
  for (let k = 0; k < extra.length; k += 5) {
    const a = extra[k];
    if (vOf[a] !== p) continue;
    T[i * 3] = vAt[a];
    T[i * 3 + 1] = vAt[extra[k + 1]];
    T[i * 3 + 2] = vAt[extra[k + 2]];
    M[i] = extra[k + 3];
    S[i++] = extra[k + 4];
  }
}
function flags(b: Carcass) {
  const { rep, weld, tri, shell, body, shells } = b,
    solid = Uint8Array.from(shells, s => (s.solid === 0 ? 1 : 0));
  for (let v = 0, n = weld.length; v < n; v++) rep[weld[v]] = v;
  for (let i = 0, n = tri.length; i < n; i++) if (solid[shell[(i / 3) | 0]]) body[weld[tri[i]]] = 1;
}

/** bones: 16 numbers per joint, taking the rest pose straight to the world. Returns null if nothing comes apart. The piece holding most of the pelvis comes first. */
export function slice(c: Carcass, bones: Float32Array, cut: Cut, pelvis: number): Piece[] | null {
  const { pos, nor, uv, joint, weight, weld, tri, mat, shell, shells, rep, anchor, body: isBody } = c,
    nv = weld.length,
    nw = rep.length,
    nt = mat.length,
    [nx, ny, nz] = cut.n;

  // Where everything is right now, and on which side.
  const wp = new Float64Array(nw * 3),
    d = new Float64Array(nw);
  pose(c, bones, cut, wp, d);

  // Crossed triangles. Each edge that crosses becomes a node; a = its end in front, b = its end behind. from -> to runs along the wound of the front half.
  const nodes = new Map<number, number>(),
    na: number[] = [],
    nb: number[] = [],
    crossed = crossing(c, d),
    from: number[] = [],
    to: number[] = [];
  const node = (p: number, q: number) => {
    if (d[p] < 0) {
      const s = p;
      p = q;
      q = s;
    }
    const k = p * nw + q;
    let i = nodes.get(k);
    if (i === undefined) {
      nodes.set(k, (i = na.length));
      na.push(p);
      nb.push(q);
    }
    return i;
  };
  for (const t of crossed) {
    const A = weld[tri[t * 3]],
      B = weld[tri[t * 3 + 1]],
      C = weld[tri[t * 3 + 2]],
      a = d[A] > 0,
      b = d[B] > 0,
      e = d[C] > 0,
      [p, q, r] = b === e ? [A, B, C] : a === e ? [B, C, A] : [C, A, B],
      i = node(p, q),
      j = node(p, r);
    if (d[p] > 0) {
      from.push(j);
      to.push(i);
    } else {
      from.push(i);
      to.push(j);
    } // p is alone on its side
  }
  const nn = na.length;
  if (!nn) return null;

  // Coordinates on the plane, seen from behind it, so the front half's wounds run counter-clockwise.
  const l = Math.abs(ny) < 0.9 ? Math.hypot(nz, nx) : Math.hypot(ny, nz),
    U = Math.abs(ny) < 0.9 ? [nz / l, 0, -nx / l] : [0, -nz / l, ny / l],
    V = [-(ny * U[2] - nz * U[1]), -(nz * U[0] - nx * U[2]), -(nx * U[1] - ny * U[0])];
  const np = new Array<number>(nn * 3).fill(0),
    x2 = new Array<number>(nn).fill(0),
    y2 = new Array<number>(nn).fill(0),
    nt2 = new Float64Array(nn);
  for (let i = 0; i < nn; i++) {
    const a = na[i],
      b = nb[i],
      s = (nt2[i] = d[a] / (d[a] - d[b]));
    for (let k = 0; k < 3; k++) {
      const q = (np[i * 3 + k] = wp[a * 3 + k] + (wp[b * 3 + k] - wp[a * 3 + k]) * s);
      x2[i] += q * U[k];
      y2[i] += q * V[k];
    }
  }

  // Outlines of the solids, and which outline lies inside which.
  const next = new Int32Array(nn).fill(-1),
    solidAt = new Int32Array(nn).fill(-1),
    chain = new Sets(nn),
    forks = new Map<number, number[]>(); // where a wound lies folded on itself, four triangles can share an edge: then there is more than one way on
  crossed.forEach((t, i) => {
    chain.join(from[i], to[i]);
    const s = shells[shell[t]].solid;
    if (s >= 0) {
      if (next[from[i]] >= 0) (forks.get(from[i]) ?? forks.set(from[i], []).get(from[i])!).push(to[i]);
      else next[from[i]] = to[i];
      solidAt[from[i]] = s;
    }
  });
  type Loop = { n: number[]; solid: number; mat: number; area: number; seam: boolean; cut: boolean };
  const loops: Loop[] = [],
    used = new Uint8Array(nn),
    matAt = new Uint8Array(nn),
    seal = c.mats.indexOf(SEAL),
    FL = c.mats.indexOf(FLESH);
  crossed.forEach((t, i) => {
    matAt[from[i]] = mat[t];
  });
  const area = (L: number[]) => {
    let s = 0;
    for (let k = 0, p = L[L.length - 1]; k < L.length; p = L[k++]) s += (x2[p] * y2[L[k]] - x2[L[k]] * y2[p]) / 2;
    return s;
  };
  for (let i = 0; i < nn; i++) {
    if (solidAt[i] < 0 || (used[i] && !forks.get(i)?.length)) continue;
    const L: number[] = [];
    for (let k = i; k >= 0 && !(used[k] && !forks.get(k)?.length); ) {
      const on = used[k] ? forks.get(k)!.pop()! : next[k];
      used[k] = 1;
      L.push(k);
      if ((k = on) === i) break;
    }
    if (L.length > 2)
      loops.push({
        n: L,
        solid: solidAt[i],
        mat: solidAt[i] ? matAt[i] : FL,
        area: area(L),
        seam: L.some(k => matAt[k] === seal),
        cut: true,
      });
    if (forks.get(i)?.length) i--;
  }
  const inside = (L: number[], X: number, Y: number) => {
    let r = false;
    for (let i = 0, p = L[L.length - 1]; i < L.length; p = L[i++]) {
      const q = L[i];
      if (y2[p] > Y !== y2[q] > Y && X < ((x2[q] - x2[p]) * (Y - y2[p])) / (y2[q] - y2[p]) + x2[p]) r = !r;
    }
    return r;
  };
  const share = (a: number[], b: number[]) => {
    const st = Math.max(1, a.length >> 3);
    let y = 0,
      n = 0;
    for (let i = 0; i < a.length; i += st, n++) if (inside(b, x2[a[i]], y2[a[i]])) y++;
    return y / n;
  };
  const group = new Sets(loops.length); // cut together: outlines inside one another, and layers that overlap where the body was stitched
  const box = loops.map(o => {
      const b = [9, 9, 9, -9, -9, -9];
      for (const i of o.n)
        for (let k = 0; k < 3; k++) {
          const q = pos[rep[na[i]] * 3 + k];
          if (q < b[k]) b[k] = q;
          if (q > b[k + 3]) b[k + 3] = q;
        }
      return b;
    }),
    near = (a: number[], b: number[]) =>
      a[0] < b[3] + 0.02 && b[0] < a[3] + 0.02 && a[1] < b[4] + 0.02 && b[1] < a[4] + 0.02 && a[2] < b[5] + 0.02 && b[2] < a[5] + 0.02; // in the rest pose, so a forearm hanging in front of the belt is not taken for part of the waist
  loops.forEach((a, i) =>
    loops.forEach((b, j) => {
      if (i !== j && a.solid === b.solid && group.find(i) !== group.find(j) && near(box[i], box[j])) {
        const s = share(a.n, b.n);
        if ((s > 0.5 && (a.seam || b.seam || a.area * b.area < 0)) || ((a.seam || b.seam) && s > 0.15)) group.join(i, j);
      }
    }),
  );
  for (const k of forks.keys()) loops.reduce((a, o, i) => (o.n.includes(k) ? (a >= 0 && group.join(a, i), i) : a), -1); // outlines that share a place are cut together
  const teams = new Map<number, Loop[]>();
  loops.forEach((o, i) => {
    const r = group.find(i);
    (teams.get(r) ?? teams.set(r, []).get(r)!).push(o);
  });

  // Which outlines the blade went through.
  const flesh = loops.filter(o => o.solid === 0),
    reach = cut.reach?.map(p => [p[0] * U[0] + p[1] * U[1] + p[2] * U[2], p[0] * V[0] + p[1] * V[1] + p[2] * V[2]]);
  const hit = (X: number, Y: number) => {
    let l = false,
      r = false;
    reach!.forEach((p, i) => {
      const q = reach![(i + 1) % reach!.length],
        s = (q[0] - p[0]) * (Y - p[1]) - (q[1] - p[1]) * (X - p[0]);
      if (s > 0) l = true;
      if (s < 0) r = true;
    });
    return !(l && r);
  };
  for (const T of teams.values()) {
    if (T[0].solid) continue;
    let yes = T.some(o => Math.abs(o.area) > SMALL_CUT);
    if (yes && reach) {
      let all = 0,
        got = 0;
      for (const o of T)
        o.n.forEach((q, k) => {
          const p = o.n[(k + 1) % o.n.length],
            s = Math.hypot(x2[p] - x2[q], y2[p] - y2[q]);
          all += s;
          if (hit((x2[p] + x2[q]) / 2, (y2[p] + y2[q]) / 2)) got += s;
        });
      yes = got * 2 > all;
    }
    for (const o of T) o.cut = yes;
  }
  if (!flesh.some(o => o.cut)) return null;
  const nodeCut = new Uint8Array(nn).fill(1);
  for (const o of flesh) if (!o.cut) for (const i of o.n) nodeCut[i] = 0;
  if (flesh.some(o => !o.cut)) {
    // Clothing is cut all along the line if any of it lies on a wound. Where the body stays whole both sides of the line stay together, so nothing shows.
    const groups = new Map<number, number[]>();
    for (let i = 0; i < nn; i++)
      if (solidAt[i] !== 0) {
        const r = chain.find(i);
        (groups.get(r) ?? groups.set(r, []).get(r)!).push(i);
      }
    for (const g of groups.values()) {
      let yes = false;
      for (let i = 0, st = Math.max(1, g.length >> 5); i < g.length && !yes; i += st) {
        let best = Infinity;
        for (const o of flesh)
          for (const q of o.n) {
            const e = (x2[q] - x2[g[i]]) ** 2 + (y2[q] - y2[g[i]]) ** 2;
            if (e < best) {
              best = e;
              yes = o.cut;
            }
          }
      }
      if (!yes) for (const i of g) nodeCut[i] = 0;
    }
    for (const T of teams.values())
      if (T[0].solid) {
        const yes = T.some(o => nodeCut[o.n[0]]) ? 1 : 0;
        for (const o of T) {
          o.cut = !!yes;
          for (const i of o.n) nodeCut[i] = yes;
        }
      } // both rims of a belt or collar together
  }

  // What still hangs together. A second round if clothing left whole turns out to lie on two different pieces.
  const pieceOf = new Int32Array(nw),
    split = new Uint8Array(nt);
  let root!: Int32Array,
    hold: number[] = []; // pieceOf: by root of the set
  for (let round = 0; round < 2; round++) {
    const sets = new Sets(nw);
    crossed.forEach((t, i) => {
      if (nodeCut[from[i]]) split[t] = 1;
    });
    unite(c, split, d, sets);
    for (const T of teams.values())
      if (T[0].cut)
        for (const o of T) {
          sets.join(na[o.n[0]], na[T[0].n[0]]);
          sets.join(nb[o.n[0]], nb[T[0].n[0]]);
        } // a rim of trousers around the waist belongs to what it surrounds
    root = sets.p;
    hold = [];
    pieceOf.fill(-1);
    settleRoots(sets);
    count(c, root, pieceOf, hold, pelvis);
    if (hold.length < 2) return null;
    if (round || !flesh.some(o => !o.cut)) break;
    const under = (w: number) => {
        const a = anchor[w];
        return a >= 0 && d[a] > 0 === d[w] > 0 ? pieceOf[root[a]] : -1;
      },
      late = new Set<number>();
    for (let i = 0; i < nn; i++)
      if (!nodeCut[i] && solidAt[i] !== 0) {
        const f = under(na[i]),
          b = under(nb[i]);
        if (f >= 0 && b >= 0 && f !== b) late.add(chain.find(i));
      }
    if (!late.size) break;
    for (let i = 0; i < nn; i++) if (late.has(chain.find(i))) nodeCut[i] = 1;
    for (const T of teams.values())
      if (T[0].solid && T.some(o => nodeCut[o.n[0]]))
        for (const o of T) {
          o.cut = true;
          for (const i of o.n) nodeCut[i] = 1;
        }
  }
  const n = hold.length,
    main = hold.indexOf(Math.max(...hold));
  if (main)
    for (let w = 0; w < nw; w++)
      if (pieceOf[w] === 0) pieceOf[w] = main;
      else if (pieceOf[w] === main) pieceOf[w] = 0;

  // Clothing goes with the body it lies on, counting only places where both are on the same side.
  const slot = new Int32Array(nw).fill(-1),
    loose: number[] = [];
  slots(isBody, root, slot, loose);
  const votes = new Int32Array(loose.length * n),
    across = new Int32Array(loose.length * n);
  ballot(c, d, root, slot, pieceOf, n, votes, across);
  const torn: number[] = [];
  loose.forEach((r, i) => {
    let p = 0;
    for (let k = 1; k < n; k++) if (votes[i * n + k] > votes[i * n + p]) p = k;
    if (!votes[i * n + p]) for (let k = 0; k < n; k++) if (across[i * n + k] > across[i * n + p]) p = k;
    if (!votes[i * n + p] && !across[i * n + p]) {
      let best = Infinity;
      for (let b = 0; b < nw; b++)
        if (isBody[b]) {
          const e =
            Math.hypot(wp[b * 3] - wp[r * 3], wp[b * 3 + 1] - wp[r * 3 + 1], wp[b * 3 + 2] - wp[r * 3 + 2]) +
            (d[b] > 0 === d[r] > 0 ? 0 : ACROSS);
          if (e < best) {
            best = e;
            p = pieceOf[root[b]];
          }
        }
    } // nothing under it any more: take the nearest
    pieceOf[r] = p;
    for (let k = 0; k < n; k++)
      if (k !== p && votes[i * n + k] + across[i * n + k] > 3) {
        torn.push(i);
        break;
      }
  });
  const pieceAt = new Int32Array(nw);
  for (let w = 0; w < nw; w++) pieceAt[w] = pieceOf[root[w]];
  if (torn.length) tear(c, wp, d, root, slot, torn, pieceAt, n);
  const piece = (w: number) => pieceAt[w];

  // New vertices. Weights are blended along the edge; the rest position is then solved so the vertex sits exactly on the cut in this pose.
  const P: number[] = [],
    N: number[] = [],
    T: number[] = [],
    J: number[] = [],
    W: number[] = [],
    K: number[] = [],
    own: number[] = [];
  let add = nv; // K: weld, one per half; own: piece
  const nj: number[] = [],
    nwt: number[] = [],
    nr: number[] = [],
    nin: number[] = [],
    bj: number[] = [],
    bw: number[] = [];
  const settle = (i: number, s: number, A: ArrayLike<number>, X: ArrayLike<number>, Q: ArrayLike<number>, a: number, b: number) => {
    // joints, weights and rest positions of the two ends
    bj.length = bw.length = 0;
    for (let e = 0; e < 8; e++) {
      const o = (e < 4 ? a : b) * 4 + (e & 3),
        q = X[o] * (e < 4 ? 1 - s : s);
      if (q <= 0) continue;
      const f = bj.indexOf(A[o]);
      if (f < 0) {
        bj.push(A[o]);
        bw.push(q);
      } else bw[f] += q;
    }
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      let m = -1;
      for (let e = 0; e < bw.length; e++) if (bw[e] > 0 && (m < 0 || bw[e] > bw[m])) m = e;
      nj[i * 4 + k] = m < 0 ? 0 : bj[m];
      nwt[i * 4 + k] = m < 0 ? 0 : bw[m];
      if (m >= 0) {
        sum += bw[m];
        bw[m] = 0;
      }
    }
    let m0 = 0,
      m1 = 0,
      m2 = 0,
      m3 = 0,
      m4 = 0,
      m5 = 0,
      m6 = 0,
      m7 = 0,
      m8 = 0,
      x = np[i * 3],
      y = np[i * 3 + 1],
      z = np[i * 3 + 2];
    for (let k = 0; k < 4; k++) {
      const q = (nwt[i * 4 + k] /= sum),
        o = nj[i * 4 + k] * 16;
      if (!q) continue;
      m0 += q * bones[o];
      m1 += q * bones[o + 1];
      m2 += q * bones[o + 2];
      m3 += q * bones[o + 4];
      m4 += q * bones[o + 5];
      m5 += q * bones[o + 6];
      m6 += q * bones[o + 8];
      m7 += q * bones[o + 9];
      m8 += q * bones[o + 10];
      x -= q * bones[o + 12];
      y -= q * bones[o + 13];
      z -= q * bones[o + 14];
    }
    const c0 = m4 * m8 - m5 * m7,
      c1 = m5 * m6 - m3 * m8,
      c2 = m3 * m7 - m4 * m6,
      det = m0 * c0 + m1 * c1 + m2 * c2,
      inv = Math.abs(det) > 0.05 ? 1 / det : 0;
    const d0 = m2 * m7 - m1 * m8,
      d1 = m0 * m8 - m2 * m6,
      d2 = m1 * m6 - m0 * m7,
      e0 = m1 * m5 - m2 * m4,
      e1 = m2 * m3 - m0 * m5,
      e2 = m0 * m4 - m1 * m3,
      l = (k: number) => Q[a * 3 + k] + (Q[b * 3 + k] - Q[a * 3 + k]) * s;
    const lx = l(0),
      ly = l(1),
      lz = l(2),
      qx = (c0 * x + c1 * y + c2 * z) * inv,
      qy = (d0 * x + d1 * y + d2 * z) * inv,
      qz = (e0 * x + e1 * y + e2 * z) * inv,
      good = inv && (qx - lx) ** 2 + (qy - ly) ** 2 + (qz - lz) ** 2 < 0.0036; // more than 6 cm off means the pose is too twisted to solve
    nr[i * 3] = good ? qx : lx;
    nr[i * 3 + 1] = good ? qy : ly;
    nr[i * 3 + 2] = good ? qz : lz;
    nin[i * 3] = inv ? (c0 * nx + c1 * ny + c2 * nz) * inv : nx;
    nin[i * 3 + 1] = inv ? (d0 * nx + d1 * ny + d2 * nz) * inv : ny;
    nin[i * 3 + 2] = inv ? (e0 * nx + e1 * ny + e2 * nz) * inv : nz;
  };
  for (let i = 0; i < nn; i++) settle(i, nt2[i], joint, weight, pos, rep[na[i]], rep[nb[i]]);
  const push = (i: number, back: number, p: number, X: number, Y: number, Z: number, u: number, v: number) => {
    const l = Math.hypot(X, Y, Z) || 1;
    P.push(nr[i * 3], nr[i * 3 + 1], nr[i * 3 + 2]);
    N.push(X / l, Y / l, Z / l);
    T.push(u, v);
    for (let k = 0; k < 4; k++) {
      J.push(nj[i * 4 + k]);
      W.push(nwt[i * 4 + k]);
    }
    K.push(nw + i * 2 + back);
    own.push(p);
    return add++;
  };
  /** The new vertex between p in front and q behind, for the front half; the one after it is for the half behind. */
  const made = new Map<number, number>(),
    vert = (p: number, q: number) => {
      const k = p * nv + q;
      let r = made.get(k);
      if (r === undefined) {
        const a = weld[p],
          b = weld[q],
          i = nodes.get(a * nw + b)!,
          s = nt2[i],
          X = nor[p * 3] + (nor[q * 3] - nor[p * 3]) * s,
          Y = nor[p * 3 + 1] + (nor[q * 3 + 1] - nor[p * 3 + 1]) * s,
          Z = nor[p * 3 + 2] + (nor[q * 3 + 2] - nor[p * 3 + 2]) * s,
          u = uv[p * 2] + (uv[q * 2] - uv[p * 2]) * s,
          v = uv[p * 2 + 1] + (uv[q * 2 + 1] - uv[p * 2 + 1]) * s;
        made.set(k, (r = push(i, 0, piece(a), X, Y, Z, u, v)));
        push(i, 1, piece(b), X, Y, Z, u, v);
      }
      return r;
    };

  // Hand out the triangles: whole ones as they are, crossed ones in three parts. extra: corners, material, shell; the first corner tells the piece.
  const extra: number[] = [],
    wounds: Wound[][] = hold.map(() => []);
  for (const t of crossed) {
    if (!split[t]) continue;
    const a = tri[t * 3],
      b = tri[t * 3 + 1],
      e = tri[t * 3 + 2],
      A = d[weld[a]] > 0,
      B = d[weld[b]] > 0,
      E = d[weld[e]] > 0,
      [p, q, r] = B === E ? [a, b, e] : A === E ? [b, e, a] : [e, a, b],
      up = d[weld[p]] > 0,
      i = up ? vert(p, q) : vert(q, p),
      j = up ? vert(p, r) : vert(r, p),
      x = up ? 0 : 1,
      y = 1 - x;
    extra.push(p, i + x, j + x, mat[t], shell[t], q, r, i + y, mat[t], shell[t], r, j + y, i + y, mat[t], shell[t]);
  }

  if (torn.length)
    for (let t = 0; t < nt; t++) {
      if (split[t]) continue;
      const a = tri[t * 3],
        b = tri[t * 3 + 1],
        e = tri[t * 3 + 2],
        p = piece(weld[a]);
      if (p === piece(weld[b]) && p === piece(weld[e])) continue;
      split[t] = 1;
      if (piece(weld[b]) === piece(weld[e])) extra.push(b, e, a, mat[t], shell[t]);
      else extra.push(a, b, e, mat[t], shell[t]);
    } // on the tear: goes with most of its corners

  // Fill the wounds, the same surface on both halves. Outlines between the same two pieces are filled as one.
  const shellFor = new Map<number, number>();
  shells.forEach((s, i) => {
    if (s.solid >= 0 && !shellFor.has(s.solid)) shellFor.set(s.solid, i);
  });
  const jobs = new Map<string, Loop[]>();
  for (const o of loops)
    if (o.cut) {
      const k = `${o.solid},${piece(na[o.n[0]])},${piece(nb[o.n[0]])}`;
      (jobs.get(k) ?? jobs.set(k, []).get(k)!).push(o);
    }
  const point = (a: number, b: number, s: number) => {
    const i = x2.length;
    x2.push(x2[a] + (x2[b] - x2[a]) * s);
    y2.push(y2[a] + (y2[b] - y2[a]) * s);
    for (let k = 0; k < 3; k++) np.push(np[a * 3 + k] + (np[b * 3 + k] - np[a * 3 + k]) * s);
    settle(i, s, nj, nwt, nr, a, b);
    return i;
  };
  for (const job of jobs.values()) {
    const o = job[0],
      { rings, flat: f } = uncross(
        job.map(o => o.n),
        x2,
        y2,
        point,
      ),
      size = rings.map(area),
      s = shellFor.get(o.solid)!,
      pf = piece(na[o.n[0]]),
      pr = piece(nb[o.n[0]]);
    const parent = rings.map((r, i) => {
        let p = -1;
        rings.forEach((q, j) => {
          if (i !== j && Math.abs(size[j]) > Math.abs(size[i]) && (p < 0 || Math.abs(size[j]) < Math.abs(size[p])) && share(r, q) > 0.5)
            p = j;
        });
        return p;
      }),
      hole = rings.map((_, i) => size[i] < 0 && parent[i] >= 0 && size[parent[i]] > 0);
    rings.forEach((r, i) => {
      if (hole[i]) return;
      for (const t of size[i] > 0
        ? fill(
            r,
            rings.filter((_, j) => hole[j] && parent[j] === i),
            x2,
            y2,
          )
        : fill([...r].reverse(), [], x2, y2).reverse())
        f.push(t);
    }); // holes are filled around, with the outline they lie in
    const front = new Map<number, number>(),
      rear = new Map<number, number>();
    let u0 = 0,
      v0 = 0;
    if (o.solid) {
      const v = tri[crossed[from.indexOf(o.n[0])] * 3];
      u0 = uv[v * 2];
      v0 = uv[v * 2 + 1];
    }
    const spot = o.solid ? undefined : cut.paint?.({ x: x2, y: y2, rings, U, V }),
      S = spot?.scale ?? 1;
    if (!o.solid) {
      u0 = spot?.u ?? 0;
      v0 = spot?.v ?? 0;
    }
    const cap = (M: Map<number, number>, i: number, z: number) => {
      let r = M.get(i);
      if (r === undefined)
        M.set(
          i,
          (r = push(
            i,
            z > 0 ? 1 : 0,
            z > 0 ? pr : pf,
            z * nin[i * 3],
            z * nin[i * 3 + 1],
            z * nin[i * 3 + 2],
            o.solid ? u0 : x2[i] * S + u0,
            o.solid ? v0 : y2[i] * S + v0,
          )),
        );
      return r;
    };
    let X = 0,
      Y = 0,
      Z = 0,
      sum = 0;
    for (let k = 0; k < f.length; k += 3) {
      const a = f[k],
        b = f[k + 1],
        e = f[k + 2],
        g = side(x2, y2, a, b, e) / 2;
      if (a === b || b === e || a === e) continue; // an outline that touches itself leaves some without any area
      extra.push(
        cap(front, a, -1),
        cap(front, b, -1),
        cap(front, e, -1),
        o.mat,
        s,
        cap(rear, a, 1),
        cap(rear, e, 1),
        cap(rear, b, 1),
        o.mat,
        s,
      );
      sum += g;
      X += (g * (np[a * 3] + np[b * 3] + np[e * 3])) / 3;
      Y += (g * (np[a * 3 + 1] + np[b * 3 + 1] + np[e * 3 + 1])) / 3;
      Z += (g * (np[a * 3 + 2] + np[b * 3 + 2] + np[e * 3 + 2])) / 3;
    }
    if (o.solid === 0 && sum > SMALL_CUT) {
      const center: [number, number, number] = [X / sum, Y / sum, Z / sum];
      wounds[pf].push({ center, normal: [-nx, -ny, -nz], area: sum });
      wounds[pr].push({ center, normal: [nx, ny, nz], area: sum });
    }
  }

  // Triangles on a tear take their own copy of the corners that belong to the other piece.
  let ww = nw + x2.length * 2;
  if (torn.length) {
    const copy = new Map<number, number>(),
      place = new Map<number, number>(),
      at = (v: number) => (v < nv ? piece(weld[v]) : own[v - nv]);
    for (let i = 0; i < extra.length; i += 5) {
      const p = at(extra[i]);
      for (let k = i + 1; k < i + 3; k++) {
        const v = extra[k];
        if (at(v) === p) continue;
        let q = copy.get(v * 256 + p);
        if (q === undefined) {
          const f = v < nv,
            o = f ? v : v - nv,
            take = (A: ArrayLike<number>, z: number, O: number[]) => {
              for (let e = 0; e < z; e++) O.push(A[o * z + e]);
            },
            w = (f ? weld[v] : K[o]) * 256 + p;
          let g = place.get(w);
          if (g === undefined) place.set(w, (g = ww++));
          take(f ? pos : P, 3, P);
          take(f ? nor : N, 3, N);
          take(f ? uv : T, 2, T);
          take(f ? joint : J, 4, J);
          take(f ? weight : W, 4, W);
          K.push(g);
          own.push(p);
          copy.set(v * 256 + p, (q = add++));
        }
        extra[k] = q;
      }
    }
  }

  // Pack each piece on its own, so it can be drawn or cut again. Everything belongs to exactly one piece.
  const vOf = new Uint8Array(add),
    vAt = new Uint32Array(add),
    wAt = new Uint32Array(ww).fill(ww),
    vc = new Uint32Array(n),
    wc = new Uint32Array(n),
    tc = new Uint32Array(n),
    sides = new Uint8Array(n),
    wOf = new Uint8Array(ww),
    all = Uint32Array.from(extra);
  owners(weld, pieceAt, K, own, wOf, vOf, vAt, wAt, vc, wc, ww);
  for (let w = 0; w < nw; w++) if (isBody[w]) sides[wOf[w]] |= d[w] > 0 ? 1 : 2;
  for (let t = 0; t < nt; t++) if (!split[t]) tc[vOf[tri[t * 3]]]++;
  for (let i = 0; i < all.length; i += 5) tc[vOf[all[i]]]++;
  const old = stretches(vOf.subarray(0, nv), n),
    fresh = stretches(vOf.subarray(nv), n),
    Pa = Float32Array.from(P),
    Na = Float32Array.from(N),
    Ta = Float32Array.from(T),
    Ja = Uint16Array.from(J),
    Wa = Float32Array.from(W);
  const pieces = hold.map((_, p): Piece => {
    const m = vc[p],
      b: Carcass = {
        mats: c.mats,
        pos: new Float32Array(m * 3),
        nor: new Float32Array(m * 3),
        uv: new Float32Array(m * 2),
        joint: new Uint16Array(m * 4),
        weight: new Float32Array(m * 4),
        weld: new Uint32Array(m),
        tri: new Uint32Array(tc[p] * 3),
        mat: new Uint8Array(tc[p]),
        shell: new Uint16Array(tc[p]),
        shells,
        rep: new Uint32Array(wc[p]),
        anchor: new Int32Array(wc[p]).fill(-1),
        body: new Uint8Array(wc[p]),
      };
    const o = m - fresh[p].reduce((s, x, i) => s + (i & 1 ? x : -x), 0),
      two = (A: Float32Array | Uint16Array, B: Float32Array | Uint16Array, z: number, O: Float32Array | Uint16Array) => {
        gather(A, z, O, old[p], 0);
        gather(B, z, O, fresh[p], o * z);
      };
    two(pos, Pa, 3, b.pos);
    two(nor, Na, 3, b.nor);
    two(uv, Ta, 2, b.uv);
    two(joint, Ja, 4, b.joint);
    two(weight, Wa, 4, b.weight);
    triangles(b, p, c, split, all, vOf, vAt);
    return { body: b, wounds: wounds[p], side: sides[p] === 3 ? 0 : sides[p] === 1 ? 1 : -1 };
  });
  finish(pieces, weld, K, anchor, vOf, vAt, wOf, wAt);
  return pieces;
}

/** Open cloth that covers more than one piece, like a sleeve still joined to the shirt at the armpit, is torn between them: each place goes with the body underneath. */
function tear(c: Carcass, wp: Float64Array, d: Float64Array, root: Int32Array, slot: Int32Array, torn: number[], pieceAt: Int32Array, n: number) {
  const { tri, weld, shell, shells, anchor, body, rep, pos } = c,
    nw = pieceAt.length,
    on = new Set(torn),
    mine: number[] = [];
  for (let t = 0; t < shell.length; t++) {
    const i = slot[root[weld[tri[t * 3]]]];
    if (i >= 0 && on.has(i)) {
      if (shells[shell[t]].solid >= 0) on.delete(i);
      else mine.push(t);
    }
  }
  // The skirts of a coat lie on nothing: which leg they are nearest to depends on how he stands right now. One place in six is enough to tell.
  let some: number[] | undefined;
  const beside = (w: number) => {
    if (!some) {
      some = [];
      for (let b = 0; b < nw; b += 6) if (body[b]) some.push(b);
    }
    let best = Infinity,
      a = -1;
    for (const b of some) {
      const e =
        Math.hypot(wp[b * 3] - wp[w * 3], wp[b * 3 + 1] - wp[w * 3 + 1], wp[b * 3 + 2] - wp[w * 3 + 2]) +
        (d[b] > 0 === d[w] > 0 ? 0 : ACROSS);
      if (e < best) {
        best = e;
        a = b;
      }
    }
    return a;
  };
  const hangs = (w: number) => {
    const u = w * 3,
      v = anchor[w] * 3;
    return v >= 0 && Math.hypot(wp[u] - wp[v], wp[u + 1] - wp[v + 1], wp[u + 2] - wp[v + 2]) > HANGS;
  };
  const want = new Int32Array(nw).fill(-2);
  for (let w = 0; w < nw; w++) {
    const i = slot[root[w]];
    if (body[w] || i < 0 || !on.has(i)) continue;
    if (hangs(w)) {
      want[w] = pieceAt[beside(w)];
      continue;
    }
    const a = anchor[w];
    want[w] = a >= 0 && d[a] > 0 === d[w] > 0 ? pieceAt[a] : -1;
  }
  // Places with nothing underneath follow their neighbours, and single strays are smoothed away.
  const num = new Int32Array(nw).fill(-1),
    at: number[] = [],
    q = new Int32Array(mine.length * 3);
  let m = 0;
  for (const t of mine) {
    const a = weld[tri[t * 3]];
    if (want[a] === -2) continue;
    for (let k = 0; k < 3; k++) {
      const w = weld[tri[t * 3 + k]];
      if (num[w] < 0) {
        num[w] = at.length;
        at.push(w);
      }
      q[m++] = num[w];
    }
  }
  const now = Int32Array.from(at, w => want[w]),
    up = Uint8Array.from(at, w => (d[w] > 0 ? 1 : 0)),
    votes = new Uint16Array(at.length * n);
  // Cloth whose body lies across the cut follows its own side for up to 6 cm. Beyond that it is a ribbon along the cut, and stays on what it covers.
  const far = Float32Array.from(now, p => (p >= 0 ? 0 : 9)),
    todo: number[] = [];
  for (let i = 0; i < m; i += 3) if (now[q[i]] < 0 || now[q[i + 1]] < 0 || now[q[i + 2]] < 0) todo.push(i);
  for (let round = 0, moved = true; moved && round < 12; round++) {
    moved = false;
    for (const i of todo)
      for (let k = 0; k < 3; k++)
        for (let e = 1; e < 3; e++) {
          const a = q[i + k],
            b = q[i + ((k + e) % 3)];
          if (now[b] < 0 || up[a] !== up[b]) continue;
          const u = rep[at[a]] * 3,
            v = rep[at[b]] * 3,
            l = far[b] + Math.hypot(pos[u] - pos[v], pos[u + 1] - pos[v + 1], pos[u + 2] - pos[v + 2]);
          if (l < 0.06 && l < far[a] - 1e-6) {
            far[a] = l;
            now[a] = now[b];
            moved = true;
          }
        }
  }
  at.forEach((w, i) => {
    if (now[i] < 0 && anchor[w] >= 0) now[i] = pieceAt[anchor[w]];
  });
  for (let round = 0; round < 3; round++) {
    votes.fill(0);
    for (let i = 0; i < m; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = q[i + k],
          b = q[i + ((k + 1) % 3)];
        if (up[a] !== up[b]) continue;
        if (now[b] >= 0) votes[a * n + now[b]]++;
        if (now[a] >= 0) votes[b * n + now[a]]++;
      }
    let moved = false;
    for (let i = 0; i < at.length; i++) {
      let p = 0,
        all = 0;
      for (let k = 0; k < n; k++) {
        all += votes[i * n + k];
        if (votes[i * n + k] > votes[i * n + p]) p = k;
      }
      if (all && p !== now[i] && (now[i] < 0 || votes[i * n + p] > all * 0.7)) {
        now[i] = p;
        moved = true;
      }
    }
    if (!moved) break;
  }
  at.forEach((w, i) => {
    want[w] = now[i];
  });
  for (let w = 0; w < nw; w++) if (want[w] >= 0) pieceAt[w] = want[w];
}
/** Which piece each vertex and weld goes to, and its number there. */
function owners(
  weld: Uint32Array,
  pieceAt: Int32Array,
  K: number[],
  own: number[],
  wOf: Uint8Array,
  vOf: Uint8Array,
  vAt: Uint32Array,
  wAt: Uint32Array,
  vc: Uint32Array,
  wc: Uint32Array,
  none: number,
) {
  const nv = weld.length;
  for (let w = 0, n = pieceAt.length; w < n; w++) wOf[w] = pieceAt[w];
  for (let v = 0, n = vOf.length; v < n; v++) {
    let w: number, p: number;
    if (v < nv) {
      w = weld[v];
      p = wOf[w];
    } else {
      w = K[v - nv];
      p = own[v - nv];
    }
    vOf[v] = p;
    vAt[v] = vc[p]++;
    if (wAt[w] === none) wAt[w] = wc[p]++;
  }
}
function finish(
  pieces: Piece[],
  weld: Uint32Array,
  K: number[],
  anchor: Int32Array,
  vOf: Uint8Array,
  vAt: Uint32Array,
  wOf: Uint8Array,
  wAt: Uint32Array,
) {
  const W = pieces.map(p => p.body.weld),
    A = pieces.map(p => p.body.anchor),
    nv = weld.length;
  for (let v = 0, n = vOf.length; v < n; v++) W[vOf[v]][vAt[v]] = wAt[v < nv ? weld[v] : K[v - nv]];
  for (let w = 0, n = anchor.length; w < n; w++) {
    const a = anchor[w];
    if (a >= 0 && wOf[w] === wOf[a]) A[wOf[w]][wAt[w]] = wAt[a];
  }
  for (const p of pieces) flags(p.body);
}
