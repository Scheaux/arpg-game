import type { Vector3 } from 'three/webgpu';

/** Where people can stand: a set of overlapping rectangles, minus round obstacles. Enough for ruins, bridges and graves. */
export class Level {
  constructor(
    readonly floor: [x0: number, x1: number, z0: number, z1: number][],
    readonly posts: [x: number, z: number, r: number][] = [],
    readonly spawns: [x: number, z: number, yaw: number][] = [],
    /** Where somebody who runs away is gone */ readonly exits: [x: number, z: number][] = [],
  ) {}
  inside(x: number, z: number) {
    return this.floor.some(([a, b, c, d]) => x >= a && x <= b && z >= c && z <= d);
  }
  /** Whether she can walk straight on from (x, z) for l metres. r: how wide she is */
  private open(x: number, z: number, dx: number, dz: number, l: number, r: number) {
    if (!this.inside(x + dx * Math.min(l, 0.5), z + dz * Math.min(l, 0.5)) || !this.inside(x + dx * l, z + dz * l)) return false;
    return this.posts.every(([X, Z, R]) => {
      const a = X - x,
        b = Z - z,
        s = Math.min(l, Math.max(0, a * dx + b * dz));
      return s <= 0 || Math.hypot(a - dx * s, b - dz * s) > R + r;
    });
  }
  /** Whether nothing stands between two places. */
  clear(a: Vector3, b: Vector3) {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      l = Math.hypot(dx, dz) || 1;
    for (let s = 1; s < l; s++) if (!this.inside(a.x + (dx * s) / l, a.z + (dz * s) / l)) return false; // walls: where there is no floor
    return this.open(a.x, a.z, dx / l, dz / l, l, 0);
  }
  /** Which way to go for a point: straight at it, or past what stands between. side: the way round she took last (-1, 1, or 0), so that she does not waver. Angle and side come back. */
  way(from: Vector3, to: Vector3, side = 0, r = 0.36): [yaw: number, side: number] {
    const dx = to.x - from.x,
      dz = to.z - from.z,
      far = Math.hypot(dx, dz),
      yaw = Math.atan2(dx, dz),
      clear = (a: number, l: number) => this.open(from.x, from.z, Math.sin(a), Math.cos(a), l, r);
    if (clear(yaw, far)) return [yaw, 0];
    for (const look of [Math.min(far, 3), Math.min(far, 1.2)])
      for (let k = 1; k <= 24; k++)
        for (const s of side ? [side, -side] : [1, -1]) {
          const a = k * 0.09;
          if (s === -side && a < 1.2) continue; // only turn back when there is no way on
          if (clear(yaw + s * a, look)) return [yaw + s * a, s];
        }
    return [yaw, side];
  }
  /** Slides p out of obstacles and back onto the floor. */
  solve(p: Vector3, r = 0.32) {
    for (let k = 0; k < 3; k++) {
      for (const [x, z, R] of this.posts) {
        const dx = p.x - x,
          dz = p.z - z,
          d = Math.hypot(dx, dz),
          m = R + r;
        if (d < m) {
          const f = d > 1e-4 ? m / d : 0,
            X = x + (f ? dx * f : m),
            Z = z + dz * f,
            // straight out would be off the floor: along its edge instead
            ax = x + (dx < 0 ? -1 : 1) * Math.sqrt(m * m - dz * dz),
            az = z + (dz < 0 ? -1 : 1) * Math.sqrt(m * m - dx * dx);
          if (this.inside(X, Z) || !this.inside(p.x, p.z)) [p.x, p.z] = [X, Z];
          else if (this.inside(ax, p.z) && !(this.inside(p.x, az) && Math.abs(az - p.z) < Math.abs(ax - p.x))) p.x = ax;
          else if (this.inside(p.x, az)) p.z = az;
          else [p.x, p.z] = [X, Z];
        }
      }
      if (this.inside(p.x, p.z)) continue;
      let best = 1e9,
        bx = p.x,
        bz = p.z;
      for (const [a, b, c, d] of this.floor) {
        const x = Math.min(b, Math.max(a, p.x)),
          z = Math.min(d, Math.max(c, p.z)),
          q = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (q < best) {
          best = q;
          bx = x;
          bz = z;
        }
      }
      p.x = bx;
      p.z = bz;
    }
  }
}
