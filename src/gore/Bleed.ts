import { Bone, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Particles } from '../fx/Particles';
import type { Enemy } from '../game/Enemy';
import type { Loose } from './Pieces';
import type { Physics } from './physics';
import type { Wound } from './slice';
import type { Stains } from './Stains';

/** An open wound that follows a part, or a bone of what is left of him. */
interface Source {
  of: Enemy;
  part?: Loose;
  bone?: Bone;
  p: Vector3;
  n: Vector3;
  area: number;
  age: number;
  owed: number;
  at: Vector3;
  /** where its pool started, and how long that has been fed */ pool: Vector3;
  fed: number;
  paint: number;
  seed: number;
}
const MOST = 24,
  SPENT = 8,
  v = new Vector3(),
  d = new Vector3(),
  n = new Vector3(),
  m = new Matrix4(),
  q = new Quaternion();

/** Everything that bleeds: spurts from stumps, trails behind falling parts, pools under what lies still, splashes on walls. */
export class Bleed {
  private open: Source[] = [];
  private seed = 1;
  constructor(
    private stains: Stains,
    private drops: Particles,
    private physics: Physics,
    private floor: (x: number, z: number) => boolean,
  ) {
    drops.land = p => {
      if (!floor(p.x.x, p.x.z)) return false;
      const s = Math.hypot(p.v.x, p.v.z),
        w = p.s0 * 2.6 + 0.02;
      stains.spot([
        p.x.x,
        p.x.z,
        w * (1 + Math.min(1.1, s * 0.35)),
        w,
        Math.atan2(p.v.z, p.v.x),
        0.55 + Math.min(0.4, p.s0 * 14),
        this.r() * 40,
      ]);
      return true;
    };
  }
  private r() {
    this.seed = (this.seed * 48271) % 2147483647;
    return this.seed / 2147483647;
  }
  private s(a = 1) {
    return (this.r() * 2 - 1) * a;
  }
  clear() {
    this.open = [];
    this.seed = 7331;
    this.stains.clear();
  }
  /** Forgets the wounds of a part or of a whole thrall. */
  close(of: Enemy, part?: Loose) {
    this.open = this.open.filter(s => (part ? s.part !== part : s.of !== of || !!s.part));
  }
  wound(of: Enemy, w: Wound, part?: Loose) {
    if (w.area < 4e-4) return;
    const p = new Vector3(...w.center),
      n = new Vector3(...w.normal),
      at = p.clone();
    let bone: Bone | undefined;
    if (part) {
      q.copy(part.group.quaternion).invert();
      p.sub(part.group.position).applyQuaternion(q);
      n.applyQuaternion(q);
    } else {
      let best = 1e9;
      for (const b of of.rig.bones) {
        if (/index|middle|ring|pinky|thumb/.test(b.name)) continue;
        const l = v.setFromMatrixPosition(b.matrixWorld).distanceToSquared(p);
        if (l < best) {
          best = l;
          bone = b;
        }
      }
      m.copy(bone!.matrixWorld).invert();
      p.applyMatrix4(m);
      n.transformDirection(m);
    }
    this.open.push({ of, part, bone, p, n, area: w.area, age: 0, owed: 0, at, pool: at.clone(), fed: 0, paint: 0, seed: this.r() * 40 });
    if (this.open.length > MOST) this.open.shift();
  }
  /** Blood thrown from a blow: what reaches a wall stays there. */
  spray(from: Vector3, way: Vector3, rays: number, size: number) {
    for (let i = 0; i < rays; i++) {
      d.copy(way)
        .normalize()
        .add(v.set(this.s(0.45), this.s(0.4) + 0.05, this.s(0.45)))
        .normalize();
      const h = this.physics.ray(from, d, 2.6);
      if (!h || Math.abs(h.n.y) > 0.5) continue;
      let s = size * (0.5 + this.r() * 0.9);
      const seed = this.r() * 40;
      for (let k = 0; k < 3 && !this.fits(h.p, h.n, s); k++) s *= 0.72;
      if (this.fits(h.p, h.n, s)) this.stains.splash(h.p, h.n, s, seed);
    }
  }
  /** Whether there is wall behind all of a splash, so that it does not hang over an edge. */
  private fits(p: Vector3, wall: Vector3, s: number) {
    const out = wall.clone().setY(0).normalize(),
      back = out.clone().negate(),
      side = new Vector3(out.z, 0, -out.x);
    return [
      [-0.3, 0.3],
      [0.3, 0.3],
      [0, 0.42],
      [0, -0.4],
    ].every(([x, y]) => {
      const h = this.physics.ray(
        p
          .clone()
          .addScaledVector(out, 0.1)
          .addScaledVector(side, x * s)
          .setY(p.y + y * s * 1.35),
        back,
        0.3,
      );
      return h && h.n.dot(out) > 0.3;
    });
  }
  step(dt: number) {
    this.stains.time += dt;
    for (const s of this.open) {
      const was = d.copy(s.at);
      if (s.part) {
        s.at.copy(s.p).applyQuaternion(s.part.group.quaternion).add(s.part.group.position);
        n.copy(s.n).applyQuaternion(s.part.group.quaternion);
      } else {
        s.at.copy(s.p).applyMatrix4(s.bone!.matrixWorld);
        n.copy(s.n).transformDirection(s.bone!.matrixWorld);
      }
      const move = was.sub(s.at).divideScalar(-dt),
        fast = s.age ? move.length() : 0,
        press = Math.exp(-s.age / 2.2) * Math.min(1, Math.sqrt(s.area / 0.02)),
        beat = Math.max(0, Math.sin((6.283 * s.age) / (0.42 + s.age * 0.05) + 1.2)) ** 3;
      s.age += dt;
      s.owed +=
        dt *
        ((s.part ? 45 : 170) * press * beat + (s.part ? Math.min(90, fast * 28) * Math.exp(-s.age / 2.5) * Math.min(1, s.area / 0.01) : 0));
      for (; s.owed > 1; s.owed--)
        this.drops.emit({
          x: v
            .copy(s.at)
            .add(n.clone().multiplyScalar(0.01))
            .add(new Vector3(this.s(), this.s(), this.s()).multiplyScalar(Math.sqrt(s.area) * 0.22)),
          v: new Vector3(this.s(0.35), this.s(0.35), this.s(0.35))
            .addScaledVector(n, (0.5 + 2.6 * press * beat) * (0.5 + this.r() * 0.6))
            .addScaledVector(move, s.part ? 0.5 : 0.2),
          life: 1.6,
          s0: 0.009 + this.r() ** 2 * 0.024,
          s1: 0.009,
          g: 11,
          drag: 0.7,
          col: [0.05 + this.r() * 0.13, 0.006, 0.005],
        });
      if (s.at.y > 0.4 || s.at.y < -0.3 || !this.floor(s.at.x, s.at.z)) continue;
      s.paint -= dt;
      const R = 0.85 * Math.sqrt(s.area) + 0.05; // close to the floor: a smear while it slides, a pool once it lies
      if (fast > 0.35) {
        if (s.paint <= 0 && s.at.y < 0.2) {
          s.paint = 0.025;
          this.stains.spot([
            s.at.x,
            s.at.z,
            Math.max(R * 0.4, fast * 0.045),
            R * 0.32,
            Math.atan2(move.z, move.x),
            0.5 * Math.exp(-s.age / 6),
            s.seed,
          ]);
        }
        s.pool.copy(s.at);
        s.fed *= Math.exp(-dt);
        continue;
      }
      if (s.pool.distanceTo(s.at) > R) {
        s.pool.copy(s.at);
        s.fed *= 0.3;
      }
      s.fed += dt;
      if (s.paint > 0) continue;
      s.paint = 0.07;
      const r = R * (1.15 - Math.exp(-s.fed / 2.6));
      this.stains.spot([s.pool.x + n.x * R * 0.5, s.pool.z + n.z * R * 0.5, r * 1.12, r, s.seed, 1, s.seed]);
    }
    this.open = this.open.filter(s => s.age < SPENT);
  }
}
