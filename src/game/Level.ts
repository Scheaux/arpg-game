import type { Vector3 } from 'three/webgpu';

/** Where people can stand: a set of overlapping rectangles, minus round obstacles. Enough for ruins, bridges and graves. */
export class Level {
  constructor(
    readonly floor: [x0: number, x1: number, z0: number, z1: number][],
    readonly posts: [x: number, z: number, r: number][] = [],
    readonly spawns: [x: number, z: number, yaw: number][] = [],
  ) {}
  inside(x: number, z: number) {
    return this.floor.some(([a, b, c, d]) => x >= a && x <= b && z >= c && z <= d);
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
