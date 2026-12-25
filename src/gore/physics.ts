import { BufferGeometry, Mesh, Object3D, PlaneGeometry, Quaternion, Vector3 } from 'three/webgpu';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { RigidBody, World } from '@dimforge/rapier3d-compat';
import type { Solid } from '../looks/kit';
import type { Carcass } from './slice';

let R: typeof RAPIER;
/** A megabyte and a half, so it loads beside the models. */
export async function loadPhysics() {
  R = (await import('@dimforge/rapier3d-compat')).default;
  await R.init();
}

/** Fastest a jointed limb may turn, rad/s, and move against the rest of the body, m/s */
const SPIN = 12,
  FLING = 6,
  rel = new Vector3();
/** Who touches whom: the level stops everything, parts also hit each other and the limbs of a thrall who is still standing. */
const LEVEL = 1,
  PART = 2,
  LIMB = 4,
  touch = (is: number, hits: number) => ((is << 16) | hits) >>> 0;
/** Directions spread evenly over a ball. The furthest point along each gives the outline of a shape. */
const fan = (n: number) =>
  Float32Array.from({ length: n * 3 }, (_, i) => {
    const k = Math.floor(i / 3),
      y = 1 - (2 * k + 1) / n,
      r = Math.sqrt(1 - y * y),
      a = k * 2.399963;
    return [Math.cos(a) * r, y, Math.sin(a) * r][i % 3];
  });
const FINE = fan(96),
  COARSE = fan(30);
/** The points of p that make up its outline. */
function rim(p: ArrayLike<number>, dirs = FINE, of?: ArrayLike<number>) {
  const n = of ? of.length : p.length / 3,
    got = new Set<number>();
  if (n < 4) return null;
  for (let d = 0; d < dirs.length; d += 3) {
    const x = dirs[d],
      y = dirs[d + 1],
      z = dirs[d + 2];
    let best = -1e9,
      at = 0;
    for (let k = 0; k < n; k++) {
      const i = (of ? of[k] : k) * 3,
        s = p[i] * x + p[i + 1] * y + p[i + 2] * z;
      if (s > best) {
        best = s;
        at = i;
      }
    }
    got.add(at);
  }
  const out = new Float32Array(got.size * 3);
  let o = 0;
  for (const i of got) {
    out[o++] = p[i];
    out[o++] = p[i + 1];
    out[o++] = p[i + 2];
  }
  return out;
}

/** A part as solid shapes, one per segment, where it is. */
export interface Shape {
  hulls: Float32Array[];
  limbs: number[];
  /** Per segment: how many points of the body it has */ size: number[];
}
/** What swings around people and is not part of how thick they are: with a scabbard or the skirts of a coat in it, his hips would push his own legs away. */
const HANGS = new Set(['Tabard', 'Coat', 'Strap']);
/** bones: 16 numbers per joint, rest pose to world. limb: which segment a joint belongs to. */
export function shapeOf(b: Carcass, bones: Float32Array, limb: ArrayLike<number>): Shape {
  const n = b.rep.length,
    at = new Float32Array(n * 3),
    of: number[][] = [],
    cloth: number[][] = [],
    used = new Uint8Array(n);
  const hangs = b.mats.map(m => HANGS.has(m));
  for (let i = 0; i < b.tri.length; i++) if (!hangs[b.mat[(i / 3) | 0]]) used[b.weld[b.tri[i]]] = 1;
  for (let w = 0; w < n; w++) {
    if (!used[w]) continue;
    const v = b.rep[w],
      X = b.pos[v * 3],
      Y = b.pos[v * 3 + 1],
      Z = b.pos[v * 3 + 2];
    let x = 0,
      y = 0,
      z = 0,
      most = -1,
      j = 0;
    for (let k = v * 4; k < v * 4 + 4; k++) {
      const g = b.weight[k];
      if (!g) continue;
      const m = b.joint[k] * 16;
      if (g > most) {
        most = g;
        j = b.joint[k];
      }
      x += g * (bones[m] * X + bones[m + 4] * Y + bones[m + 8] * Z + bones[m + 12]);
      y += g * (bones[m + 1] * X + bones[m + 5] * Y + bones[m + 9] * Z + bones[m + 13]);
      z += g * (bones[m + 2] * X + bones[m + 6] * Y + bones[m + 10] * Z + bones[m + 14]);
    }
    at[w * 3] = x;
    at[w * 3 + 1] = y;
    at[w * 3 + 2] = z;
    ((b.body[w] ? of : cloth)[limb[j]] ??= []).push(w);
  }
  const hulls: Float32Array[] = [],
    limbs: number[] = [],
    size: number[] = [];
  cloth.forEach((_, i) => (of[i] ??= []));
  of.forEach((l, i) => {
    size[i] = l.length;
    // Clothes give way, unless there is hardly anything else, like the scarf around his neck
    const h = rim(at, COARSE, cloth[i]?.length > l.length * 4 ? l.concat(cloth[i]) : l);
    if (h) {
      hulls.push(h);
      limbs.push(i);
    }
  });
  return { hulls, limbs, size };
}

/** The solid world: the level never moves, body parts fall. Rebuilt from the same bytes on every reset, so the same cuts land the same way. */
export class Physics {
  private world!: World;
  private fresh!: Uint8Array;
  private used = false;
  /** Fixed shapes in the level */ solids = 0;
  constructor(readonly dt: number) {}
  /** Another level: everything in userData.solids below these. */
  enter(level: Object3D[]) {
    const w = new R.World({ x: 0, y: -9.81, z: 0 });
    w.timestep = this.dt;
    this.solids = 0;
    w.integrationParameters.maxCcdSubsteps = 2;
    let ground = false;
    for (const l of level) l.updateMatrixWorld(true);
    const put = (d: RAPIER.ColliderDesc | null) => {
      if (!d) return;
      w.createCollider(d.setFriction(0.85).setRestitution(0.02).setCollisionGroups(touch(LEVEL, PART)));
      this.solids++;
    };
    const read = (o: Object3D) => {
      for (const s of (o.userData.solids ?? []) as Solid[]) {
        if ('box' in s)
          put(
            R.ColliderDesc.cuboid(s.box[0] / 2, s.box[1] / 2, s.box[2] / 2)
              .setTranslation(s.p.x, s.p.y, s.p.z)
              .setRotation(s.q),
          );
        else if ('lump' in s) {
          const h = rim(
            (s.lump as Object3D).isObject3D ? points(s.lump as Object3D, s.up) : (s.lump as BufferGeometry).attributes.position.array,
          );
          if (h) put(R.ColliderDesc.convexHull(h));
        } else if ('faces' in s) {
          const g = s.faces,
            p = g.attributes.position;
          put(
            R.ColliderDesc.trimesh(
              new Float32Array(p.array),
              g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i),
              R.TriMeshFlags.FIX_INTERNAL_EDGES,
            ),
          );
        } else {
          ground = true;
          field(s.ground).forEach(put);
        }
      }
    };
    for (const l of level) l.traverse(read);
    if (!ground) put(R.ColliderDesc.cuboid(40, 1, 40).setTranslation(0, -1, 0)); // the plain test room
    w.step();
    /* so that rays find things */ this.fresh = w.takeSnapshot();
    w.free();
    this.world?.free();
    this.used = false;
    this.world = R.World.restoreSnapshot(this.fresh);
  }
  reset() {
    if (!this.used) return;
    this.world.free();
    this.world = R.World.restoreSnapshot(this.fresh);
    this.used = false;
  }
  /** A stiff piece of something loose. The hulls count from p and q; quick: small and fast, so it must not slip through anything between two steps. */
  part(hulls: Float32Array[], p: Vector3, q: Quaternion, quick: boolean, jointed: boolean) {
    this.used = true;
    const b = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setRotation(q)
        .setCcdEnabled(quick && !jointed) // it stops a body halfway through a step, which tears joints open
        .setSoftCcdPrediction(quick && jointed ? 0.06 : 0)
        .setLinearDamping(0.05)
        .setAngularDamping(0.6)
        .setCanSleep(false), // Rapier 0.21 puts jointed bodies half to sleep: no contacts, but gravity, so they sink through the floor
    );
    for (const h of hulls)
      this.solid(h, b, d =>
        d
          .setDensity(1000)
          .setFriction(0.8)
          .setRestitution(0.02)
          .setContactSkin(0.002)
          .setCollisionGroups(touch(PART, LEVEL | PART | LIMB)),
      );
    if (!hulls.length) this.world.createCollider(R.ColliderDesc.ball(0.025).setDensity(1000).setCollisionGroups(touch(PART, LEVEL)), b);
    b.recomputeMassPropertiesFromColliders();
    if (jointed) {
      // Long thin limbs hardly resist turning about themselves, and joints would make them whirl
      const I = b.principalInertia(),
        least = Math.max(I.x, I.y, I.z) * 0.5,
        more = (x: number) => Math.max(0, least - x);
      b.setAdditionalMassProperties(1e-4, b.localCom(), { x: more(I.x), y: more(I.y), z: more(I.z) }, b.principalInertiaLocalFrame(), true);
      b.recomputeMassPropertiesFromColliders();
      this.care(b, false);
    }
    return b;
  }
  /** Sets b off: v is the speed of its origin. */
  push(b: RigidBody, v: Vector3, w: Vector3) {
    const c = b.worldCom() as Vector3,
      p = b.translation();
    b.setAngvel(w, true);
    b.setLinvel(new Vector3().crossVectors(w, new Vector3(c.x - p.x, c.y - p.y, c.z - p.z)).add(v), true);
  }
  /** hard: work its joints out more exactly, which costs twice as much. */
  care(b: RigidBody, hard: boolean) {
    b.setAdditionalSolverIterations(hard ? 14 : 4);
  }
  /** A limb caught between its joints may not whirl. mean: how fast the whole of him moves. Returns how fast it was turning. */
  calm(b: RigidBody, mean: Vector3) {
    const w = b.angvel(),
      n = Math.hypot(w.x, w.y, w.z);
    if (n > SPIN) b.setAngvel({ x: (w.x / n) * SPIN, y: (w.y / n) * SPIN, z: (w.z / n) * SPIN }, true);
    const v = rel.copy(b.linvel() as Vector3).sub(mean);
    if (v.lengthSq() > FLING * FLING) b.setLinvel(v.setLength(FLING).add(mean), true);
    return n;
  }
  /** Nails b to where it is, or lets go of it again. */
  pin(b: RigidBody, on: boolean) {
    b.setBodyType(on ? R.RigidBodyType.Fixed : R.RigidBodyType.Dynamic, true);
  }
  /** Hangs b on a. at and to: where, seen from either. axes: which way the joint is turned in either. */
  join(a: RigidBody, b: RigidBody, at: Vector3, to: Vector3, axes: [Quaternion, Quaternion], hinge: boolean): Joint {
    const j = this.world.createImpulseJoint(
      hinge ? R.JointData.revolute(at, to, { x: 1, y: 0, z: 0 }) : R.JointData.spherical(at, to),
      a,
      b,
      true,
    );
    j.setFrameX1(axes[0]);
    j.setFrameX2(axes[1]);
    j.setContactsEnabled(false);
    const raw = (j as any).rawSet; // ball joints have limits and motors, but only down there
    return {
      limit: (i, min, max) => raw.jointSetLimits(j.handle, 3 + i, min, max),
      motor: (i, to, stiff, damp) => raw.jointConfigureMotorPosition(j.handle, 3 + i, to, stiff, damp),
    };
  }
  /** Lets two parts pass through each other if they do so already; otherwise they would jump apart. */
  excuse(a: RigidBody, b: RigidBody, near = 0.004) {
    for (let i = 0; i < a.numColliders(); i++)
      for (let k = 0; k < b.numColliders(); k++) {
        const c = a.collider(i).contactCollider(b.collider(k), near);
        if (!c) continue;
        const o = { x: 0, y: 0, z: 0 };
        this.world.createImpulseJoint(R.JointData.generic(o, o, { x: 1, y: 0, z: 0 }, 0 as any), a, b, false).setContactsEnabled(false);
        return;
      }
  }
  /** A limb of a thrall who is still standing: it follows him, and parts slide off it. at: its bone, 16 numbers. */
  limb(hull: Float32Array, at: Pose) {
    this.used = true;
    const b = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(at.p.x, at.p.y, at.p.z).setRotation(at.q));
    this.solid(hull, b, d => d.setFriction(0.3).setCollisionGroups(touch(LIMB, PART)));
    return b;
  }
  /** The shape stretched around h. A sliver too thin to have a volume gets the box around it. */
  private solid(h: Float32Array, b: RigidBody, set: (d: RAPIER.ColliderDesc) => RAPIER.ColliderDesc) {
    try {
      const d = R.ColliderDesc.convexHull(h);
      if (d) {
        this.world.createCollider(set(d), b);
        return;
      }
    } catch {
      /* Rapier only notices here, before it changes anything */
    }
    const a = [1e9, 1e9, 1e9],
      z = [-1e9, -1e9, -1e9];
    for (let i = 0; i < h.length; i++) {
      a[i % 3] = Math.min(a[i % 3], h[i]);
      z[i % 3] = Math.max(z[i % 3], h[i]);
    }
    const half = (k: number) => Math.max(0.008, (z[k] - a[k]) / 2);
    this.world.createCollider(
      set(R.ColliderDesc.cuboid(half(0), half(1), half(2)).setTranslation((a[0] + z[0]) / 2, (a[1] + z[1]) / 2, (a[2] + z[2]) / 2)),
      b,
    );
  }
  /** The first thing of the level in the way. */
  ray(from: Vector3, way: Vector3, far: number) {
    const h = this.world.castRayAndGetNormal(new R.Ray(from, way), far, true, undefined, touch(PART, LEVEL));
    return h && { p: from.clone().addScaledVector(way, h.timeOfImpact), n: new Vector3().copy(h.normal as Vector3) };
  }
  remove(b: RigidBody) {
    this.world.removeRigidBody(b);
  }
  step() {
    if (this.used) this.world.step();
  }
}
/** Axes 0, 1 and 2 are x, y and z. Radians. */
export interface Joint {
  limit(axis: number, min: number, max: number): void;
  motor(axis: number, to: number, stiff: number, damp: number): void;
}
export interface Pose {
  p: Vector3;
  q: Quaternion;
}
export type { RigidBody };

/** Every point of an object where it stands; up: only those this far above its foot. */
function points(o: Object3D, up = 1e9) {
  const out: number[] = [],
    v = new Vector3(),
    y0 = o.getWorldPosition(new Vector3()).y;
  o.updateWorldMatrix(true, true);
  o.traverse(c => {
    const m = c as Mesh;
    if (!m.isMesh) return;
    const P = m.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      if (v.y < y0 + up) out.push(v.x, v.y, v.z);
    }
  });
  return out;
}
/** The ground: solid slabs where it is flat, so nothing gets stuck in a thin surface, and its own grid of heights everywhere else. */
function field(g: PlaneGeometry) {
  const { width: w, height: d, widthSegments: nx, heightSegments: nz } = g.parameters,
    P = g.attributes.position,
    H = new Float32Array((nx + 1) * (nz + 1));
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) H[x * (nz + 1) + z] = P.getY(z * (nx + 1) + x);
  const flat = new Uint8Array(nx * nz),
    h = (x: number, z: number) => H[x * (nz + 1) + z],
    out: RAPIER.ColliderDesc[] = [];
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++)
      flat[z * nx + x] = +(Math.max(Math.abs(h(x, z)), Math.abs(h(x + 1, z)), Math.abs(h(x, z + 1)), Math.abs(h(x + 1, z + 1))) < 1e-4);
  for (let z = 1; z < nz; z++)
    for (let x = 1; x < nx; x++)
      if (flat[z * nx + x] && flat[z * nx + x - 1] && flat[(z - 1) * nx + x] && flat[(z - 1) * nx + x - 1]) H[x * (nz + 1) + z] = -0.6; // out of the way, under the slabs
  g.computeBoundingBox();
  const c = g.boundingBox!.getCenter(new Vector3()),
    X = (i: number) => c.x - w / 2 + (i / nx) * w,
    Z = (i: number) => c.z - d / 2 + (i / nz) * d;
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      // the widest run of flat squares, then as deep as it stays that wide
      if (!flat[z * nx + x]) continue;
      let a = x,
        b = z;
      while (a < nx && flat[z * nx + a]) a++;
      for (b = z + 1; b < nz; b++) {
        let i = x;
        while (i < a && flat[b * nx + i]) i++;
        if (i < a) break;
      }
      for (let j = z; j < b; j++) flat.fill(0, j * nx + x, j * nx + a);
      out.push(R.ColliderDesc.cuboid((X(a) - X(x)) / 2, 0.5, (Z(b) - Z(z)) / 2).setTranslation((X(a) + X(x)) / 2, -0.5, (Z(b) + Z(z)) / 2));
    }
  out.push(R.ColliderDesc.heightfield(nz, nx, H, { x: w, y: 1, z: d }, R.HeightFieldFlags.FIX_INTERNAL_EDGES).setTranslation(c.x, 0, c.z));
  return out;
}
