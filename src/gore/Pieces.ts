import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  DetachedBindMode,
  Group,
  Matrix4,
  Object3D,
  Quaternion,
  Scene,
  Skeleton,
  SkinnedMesh,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { Enemy } from '../game/Enemy';
import { BodyU, bodyUniforms } from '../fx/materials';
import { Q } from '../quality';
import { painter, sendWounds } from './flesh';
import type { Bleed } from './Bleed';
import { Physics, RigidBody, Shape, shapeOf } from './physics';
import { Carcass, Cut, Part, Piece, SEAL, Wound, prepare, slice } from './slice';

/** A severed part: its own meshes, frozen in the pose it was cut in. Moving `group` moves it as one solid thing. */
export interface Loose {
  group: Group;
  body: Carcass;
  wounds: Wound[];
  side: number;
  skeleton: Skeleton;
  /** Rest pose to where it was cut, before `group` moves it */ bones: Float32Array;
  /** Direction away from the rest of him, before `group` turns it */ away: Vector3;
  of: Enemy;
  u: BodyU;
  age: number;
  /** Speed and spin it starts to fall with */ v: Vector3;
  w: Vector3;
  shape?: Shape;
  solid?: RigidBody;
  /** Middle of it in the world */ at: Vector3;
  /** Lies still */ rest: boolean;
  /** Not there any more */ gone?: boolean;
  /** Where it was at age look */ was?: { p: Vector3; q: Quaternion };
  look: number;
}
/** What came apart, along which plane, and what became of it. side as in Piece: 1 in front of the plane, -1 behind it, 0 both. */
export interface Split {
  from: Enemy | Loose;
  cut?: Cut;
  into: { of: Enemy | Loose; body: Carcass; side: number }[];
}
interface Limb {
  solid: RigidBody;
  joint: number;
  /** From its bone to the solid */ p: Vector3;
  q: Quaternion;
}
/** Most parts per thrall in Cut mode, and how deep one falls before it is gone. */
const MOST = 40,
  GONE = -11,
  FADE = 1.1,
  SETTLE = 2.5;
const LIMBS: [RegExp, number][] = [
    [/^(neck|Head)/, 1],
    [/^upperarm_l/, 2],
    [/^upperarm_r/, 3],
    [/^(lowerarm|hand|index|middle|ring|pinky|thumb).*_l/, 4],
    [/^(lowerarm|hand|index|middle|ring|pinky|thumb).*_r/, 5],
    [/^thigh_l/, 6],
    [/^thigh_r/, 7],
    [/^calf_l/, 8],
    [/^calf_r/, 9],
    [/^(foot|ball).*_l/, 10],
    [/^(foot|ball).*_r/, 11],
  ],
  MAIN = [
    'spine_02',
    'Head',
    'upperarm_l',
    'upperarm_r',
    'lowerarm_l',
    'lowerarm_r',
    'thigh_l',
    'thigh_r',
    'calf_l',
    'calf_r',
    'foot_l',
    'foot_r',
  ];
const one = new Vector3(1, 1, 1),
  spin = new Quaternion(),
  mid = new Vector3();

/** Turns cuts into things on screen, and lets them fall. One for the whole world; every thrall shares the prepared body until it is cut. */
export class Pieces {
  private whole: Carcass;
  private joint: Map<string, number>;
  /** Bones, counted as in his meshes */ readonly names: string[];
  private pelvis: number;
  private limb: Uint8Array;
  private M = new Matrix4();
  last = { slice: 0, paint: 0, build: 0 };
  /** Off: parts hang where they were cut, for Cut mode. */ fall = true;
  /** On: parts stay until he is put back together. Cut mode again. */ keep = false;
  /** Parts of thralls who have come back since. */ litter: Loose[] = [];
  /** Blood, once there is any. */ bleed?: Bleed;
  onSplit = (_: Split) => {};
  /** Whether a place is on screen. */ seen = (_: Vector3) => true;
  private limbs = new Map<Enemy, Limb[]>();
  /** model: an untouched thrall, still with the material names from its file. */
  constructor(
    private scene: Scene,
    model: Object3D,
    private all: Enemy[],
    readonly physics: Physics,
  ) {
    const meshes: SkinnedMesh[] = [];
    model.traverse(o => {
      if ((o as SkinnedMesh).isSkinnedMesh) meshes.push(o as SkinnedMesh);
    });
    const names = (this.names = meshes[0].skeleton.bones.map(b => b.name));
    this.joint = new Map(names.map((n, i) => [n, i]));
    this.pelvis = this.joint.get('pelvis')!;
    this.limb = Uint8Array.from(names, n => LIMBS.find(([r]) => r.test(n))?.[1] ?? 0);
    const parts = meshes.map((m): Part => {
      const g = m.geometry,
        get = (n: string) => {
          const A = g.getAttribute(n),
            z = A.itemSize,
            o = new Float32Array(A.count * z);
          for (let i = 0; i < A.count; i++) for (let k = 0; k < z; k++) o[i * z + k] = A.getComponent(i, k);
          return o;
        };
      /* the file interleaves them */ return {
        mat: (m.material as any).name,
        pos: get('position'),
        nor: get('normal'),
        uv: get('uv'),
        joint: get('skinIndex'),
        weight: get('skinWeight'),
        index: g.index!.array,
      };
    });
    this.whole = prepare(parts, ['Skin', 'Maw'], new Set(names.flatMap((n, i) => (/^(thigh|calf|foot|ball)/.test(n) ? [i] : []))));
  }
  /** Cuts a thrall as it stands right now. Returns how many parts came off, 0 if the blade separated nothing. The part with the pelvis stays the thrall and keeps moving. push: which way the blade drags what it cuts, in m/s. */
  cut(e: Enemy, cut: Cut, push?: Vector3) {
    if (e.down) return 0;
    const sk = e.rig.meshes[0].skeleton,
      bones = this.pose(e),
      R = this.run(e.body ?? this.whole, bones, cut);
    if (!R) return 0;
    const t1 = performance.now();
    this.clear(e.main);
    this.free(e);
    e.main = this.dress(e, R[0].body, sk, e.u);
    e.body = R[0].body;
    e.rig.root.add(e.main);
    for (const m of e.rig.meshes) m.visible = false;
    const still = this.still(e);
    for (const p of R.slice(1)) this.release(e, e.loose, p, still, bones, push);
    for (const w of R[0].wounds) this.bleed?.wound(e, w);
    e.u.dry.value = 0;
    this.onSplit({ from: e, cut, into: [{ of: e, body: R[0].body, side: R[0].side }, ...this.newest(e.loose, R.length - 1)] });
    this.last.build = performance.now() - t1;
    this.trim(e);
    return R.length - 1;
  }
  /** Cuts a part that already came off, where it is now. */
  cutLoose(l: Loose, cut: Cut, push?: Vector3) {
    const list = [l.of.loose, this.litter].find(a => a.includes(l));
    if (!list) return 0;
    l.group.updateMatrixWorld(true);
    const now = new Float32Array(l.bones.length),
      B = new Matrix4();
    for (let i = 0; i < now.length; i += 16) this.M.multiplyMatrices(l.group.matrixWorld, B.fromArray(l.bones, i)).toArray(now, i);
    const R = this.run(l.body, now, cut);
    if (!R) return 0;
    const t = performance.now();
    list.splice(list.indexOf(l), 1);
    for (const p of R) this.release(l.of, list, p, l.skeleton, l.bones, push, l);
    this.onSplit({ from: l, cut, into: this.newest(list, R.length) });
    this.drop(l);
    this.last.build = performance.now() - t;
    this.trim(l.of);
    return R.length - 1;
  }
  private newest(list: Loose[], n: number) {
    return n ? list.slice(-n).map(of => ({ of, body: of.body, side: of.side })) : [];
  }
  private pose(e: Enemy) {
    const sk = e.rig.meshes[0].skeleton,
      bones = new Float32Array(sk.bones.length * 16);
    sk.bones.forEach((b, i) => this.M.multiplyMatrices(b.matrixWorld, sk.boneInverses[i]).toArray(bones, i * 16));
    return bones;
  }
  private still(e: Enemy) {
    const sk = e.rig.meshes[0].skeleton;
    return new Skeleton(
      sk.bones.map(b => {
        const c = new Bone();
        c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false;
        c.matrixWorld.copy(b.matrixWorld);
        return c;
      }),
      sk.boneInverses,
    );
  }
  private run(body: Carcass, bones: Float32Array, cut: Cut) {
    const t = performance.now(),
      draw = painter(bones, this.joint, cut.n, cut.d);
    let paint = performance.now() - t;
    const R = slice(
      body,
      bones,
      {
        ...cut,
        paint: f => {
          const t = performance.now(),
            r = draw(f);
          paint += performance.now() - t;
          return r;
        },
      },
      this.pelvis,
    );
    this.last = { slice: performance.now() - t - paint, paint, build: 0 };
    return R;
  }
  private release(e: Enemy, list: Loose[], p: Piece, skeleton: Skeleton, bones: Float32Array, push?: Vector3, was?: Loose) {
    const u = bodyUniforms(),
      group = this.dress(e, p.body, skeleton, u, true),
      out = new Vector3(),
      v = new Vector3(),
      w = new Vector3(),
      at = new Vector3(...(p.wounds[0]?.center ?? [0, 0, 0]));
    if (was) {
      group.position.copy(was.group.position);
      group.quaternion.copy(was.group.quaternion);
    }
    this.scene.add(group);
    for (const c of p.wounds) out.addScaledVector(new Vector3(...c.normal), -c.area);
    if (out.lengthSq()) out.normalize();
    if (was?.solid) {
      v.copy(was.solid.velocityAtPoint(at) as Vector3);
      w.copy(was.solid.angvel() as Vector3);
    }
    const drag = push ?? e.forward(new Vector3()).multiplyScalar(-0.7),
      side = was ? p.side || 1 : 1;
    v.addScaledVector(out, 0.45).addScaledVector(drag, side > 0 ? 1 : 0.25);
    w.addScaledVector(new Vector3().crossVectors(drag, out), 1.7); // the blade drags at the wound, which tips the part over
    const away = out.multiplyScalar(was ? 0.6 : 1);
    if (was) away.applyQuaternion(spin.copy(group.quaternion).invert()).add(was.away);
    u.wound.value = e.u.wound.value;
    u.woundPos.value.copy(e.u.woundPos.value);
    u.dissolve.value = was?.u.dissolve.value ?? 0;
    list.push({
      group,
      body: p.body,
      wounds: p.wounds,
      side: p.side,
      skeleton,
      bones,
      away,
      of: e,
      u,
      age: 0,
      v,
      w,
      at,
      rest: false,
      look: 0,
    });
    for (const c of p.wounds) this.bleed?.wound(e, c, list.at(-1));
  }
  /** Too many parts. While they are kept the smallest go first, otherwise the oldest out of sight. */
  private trim(e: Enemy) {
    if (this.keep) {
      while (e.loose.length > MOST) {
        const l = e.loose.reduce((a, b) => (b.body.mat.length < a.body.mat.length ? b : a));
        e.loose.splice(e.loose.indexOf(l), 1);
        this.drop(l);
      }
      return;
    }
    for (let L = this.parts(); L.length > Q.parts; L = this.parts()) {
      const old = L.sort((a, b) => b.age - a.age),
        l = old.find(l => !this.seen(l.at)) ?? old[0];
      this.lose(l);
    }
  }
  /** Where bone i of a thrall, or of a part that came off one, is right now. i counts as in his meshes. */
  bone(of: Enemy | Loose, i: number, out: Matrix4) {
    if (!('group' in of && 'skeleton' in of)) return out.copy((of as Enemy).rig.meshes[0].skeleton.bones[i].matrixWorld);
    return out.compose(of.group.position, of.group.quaternion, one).multiply(of.skeleton.bones[i].matrixWorld);
  }
  /** The same from the rest pose: what its skin moves by. */
  moved(of: Enemy | Loose, i: number, out: Matrix4) {
    return this.bone(of, i, out).multiply(this.all[0].rig.meshes[0].skeleton.boneInverses[i]);
  }
  /** The bone closest to a point. Fingers do not count. */
  nearest(of: Enemy | Loose, p: Vector3, only = /^(?!index|middle|ring|pinky|thumb)/) {
    let best = 1e9,
      j = 0;
    for (let i = 0; i < this.names.length; i++) {
      if (!only.test(this.names[i])) continue;
      const l = mid.setFromMatrixPosition(this.bone(of, i, this.M)).distanceToSquared(p);
      if (l < best) {
        best = l;
        j = i;
      }
    }
    return j;
  }
  /** Every loose part there is, always in the same order. */
  parts() {
    return [...this.litter, ...this.all.flatMap(e => e.loose)];
  }
  private lose(l: Loose) {
    for (const a of [l.of.loose, this.litter]) {
      const i = a.indexOf(l);
      if (i >= 0) a.splice(i, 1);
    }
    this.drop(l);
  }
  private drop(l: Loose) {
    l.gone = true;
    this.bleed?.close(l.of, l);
    this.clear(l.group);
    if (l.solid) this.physics.remove(l.solid);
    l.solid = undefined;
  }

  /** One fixed step of falling. */
  step(dt: number) {
    if (this.fall) {
      for (const e of this.all)
        if (e.main && !e.down) {
          if (!this.stands(e)) this.topple(e);
          else this.follow(e);
        }
      const L = this.parts();
      for (const l of L)
        if (!l.solid) {
          l.shape ??= shapeOf(l.body, l.bones, this.limb);
          l.solid = this.physics.part(
            l.shape,
            mid.copy(l.shape.center).applyQuaternion(l.group.quaternion).add(l.group.position),
            l.group.quaternion,
            l.v,
            l.w,
          );
          l.rest = false;
        }
      if (L.length) this.physics.step();
      for (const l of L) {
        const b = l.solid!;
        if ((l.rest = b.isSleeping())) continue;
        if (l.age > SETTLE) {
          b.setAngularDamping(4);
          b.setLinearDamping(1);
          if (l.age > l.look + 0.5) {
            const p = b.translation() as Vector3,
              q = b.rotation() as Quaternion;
            if (l.was && l.was.p.distanceTo(p) < 0.006 && l.was.q.angleTo(q) < 0.09) b.sleep();
            l.was = { p: new Vector3().copy(p), q: new Quaternion().copy(q) };
            l.look = l.age;
          }
        }
        /* round ones would rock for ages, thin ones shiver: whatever has gone nowhere in half a second is done */ l.at.copy(
          b.translation() as Vector3,
        );
        l.group.quaternion.copy(b.rotation() as Quaternion);
        l.group.position.copy(l.shape!.center).applyQuaternion(l.group.quaternion).negate().add(l.at);
        if (l.at.y < GONE) this.lose(l);
      }
    }
    for (const l of this.parts()) {
      l.age += dt;
      l.u.dry.value = Math.min(1, l.u.dry.value + dt / 20);
      l.u.wound.value *= Math.exp(-3 * dt);
      if (!this.keep && l.age > Q.fade) {
        l.u.dissolve.value = (l.age - Q.fade) / FADE;
        if (l.age > Q.fade + FADE) this.lose(l);
      }
    }
    this.bleed?.step(dt);
  }
  /** Whether both his feet are still on him. */
  private stands(e: Enemy) {
    const b = e.body!;
    let l = false,
      r = false;
    if (e.stands?.[0] === b) return e.stands[1];
    for (let i = 0; i < b.joint.length && !(l && r); i += 4) {
      const k = this.limb[b.joint[i]];
      if (k === 10) l = true;
      else if (k === 11) r = true;
    }
    e.stands = [b, l && r];
    return l && r;
  }
  /** With a leg gone the rest of him falls too, stiff as he is until bodies can bend (step 7 of the plan). */
  private topple(e: Enemy) {
    const body = e.body!,
      main = e.main!;
    this.bleed?.close(e);
    this.free(e);
    e.down = true;
    const back = e.forward(new Vector3()).multiplyScalar(0.25);
    this.release(e, e.loose, { body, wounds: [], side: 1 }, this.still(e), this.pose(e), back);
    this.clear(main);
    e.main = new Group();
    const l = e.loose.at(-1)!;
    l.u.dry.value = e.u.dry.value;
    this.onSplit({ from: e, into: this.newest(e.loose, 1) });
    l.w.set(0, 0, 0);
  }
  /** What still stands stops falling parts: one solid per limb, moving with its bone. */
  private follow(e: Enemy) {
    const sk = e.rig.meshes[0].skeleton,
      pose = (j: number) => {
        const p = new Vector3(),
          q = new Quaternion();
        this.M.multiplyMatrices(sk.bones[j].matrixWorld, sk.boneInverses[j]).decompose(p, q, one.clone());
        return { p, q };
      };
    if (e.deadT >= 0) {
      this.free(e);
      return;
    }
    let L = this.limbs.get(e);
    if (!L) {
      const s = shapeOf(e.body!, this.pose(e), this.limb);
      L = s.hulls.map((h, i) => {
        const j = this.joint.get(MAIN[s.limbs[i]])!,
          a = pose(j),
          p = s.center.clone().sub(a.p).applyQuaternion(a.q.clone().invert()),
          q = a.q.clone().invert();
        return { solid: this.physics.limb(h, { p: s.center, q: spin.identity() }), joint: j, p, q };
      });
      this.limbs.set(e, L);
      return;
    }
    for (const l of L) {
      const a = pose(l.joint);
      l.solid.setNextKinematicTranslation(l.p.clone().applyQuaternion(a.q).add(a.p));
      l.solid.setNextKinematicRotation(a.q.multiply(l.q));
    }
  }
  private free(e: Enemy) {
    for (const l of this.limbs.get(e) ?? []) this.physics.remove(l.solid);
    this.limbs.delete(e);
  }
  /** Holds the parts a little apart so the wounds show, wherever they have fallen. */
  spread(far: number, dt: number) {
    const k = 1 - Math.exp(-9 * dt);
    for (const l of this.parts()) {
      if (l.solid) {
        this.physics.remove(l.solid);
        l.solid = undefined;
      }
      l.v.set(0, 0, 0);
      l.w.set(0, 0, 0);
      l.group.position.lerp(mid.copy(l.away).multiplyScalar(far), k);
      l.group.quaternion.slerp(spin.identity(), k);
      if (l.shape) l.at.copy(l.shape.center).applyQuaternion(l.group.quaternion).add(l.group.position);
    }
  }
  /** Makes a thrall whole again. leave: what came off him stays on the ground. */
  restore(e: Enemy, leave = false) {
    if (!e.main) return;
    this.bleed?.close(e);
    this.free(e);
    this.clear(e.main);
    if (leave) this.litter.push(...e.loose);
    else for (const l of e.loose) this.drop(l);
    e.loose = [];
    e.main = e.body = e.stands = undefined;
    e.down = false;
    e.u.dry.value = 0;
    for (const m of e.rig.meshes) m.visible = true;
  }
  /** Everyone whole, nothing on the ground, and the solid world as new. */
  reset() {
    for (const e of this.all) this.restore(e);
    for (const l of this.litter) this.drop(l);
    this.litter = [];
    this.physics.reset();
    this.bleed?.clear();
  }
  /** Call before drawing. */
  sync(renderer: WebGPURenderer) {
    sendWounds(renderer);
  }
  private clear(g?: Group) {
    if (!g) return;
    g.removeFromParent();
    g.traverse(o => {
      const m = o as SkinnedMesh;
      if (m.isMesh) m.geometry.dispose();
    });
  }
  /** One mesh per material, all reading the same vertices. */
  private dress(e: Enemy, b: Carcass, skeleton: Skeleton, u: BodyU, still = false) {
    const g = new Group(),
      at = {
        position: new BufferAttribute(b.pos, 3),
        normal: new BufferAttribute(b.nor, 3),
        uv: new BufferAttribute(b.uv, 2),
        skinIndex: new BufferAttribute(b.joint, 4),
        skinWeight: new BufferAttribute(b.weight, 4),
      },
      count = new Uint32Array(b.mats.length),
      maw = b.mats.indexOf('Maw'),
      as = b.mats.map((n, i) => (n === SEAL ? maw : i));
    for (const m of b.mat) count[as[m]]++; // the hidden triangles show once the clothes over them are gone: dark flesh
    const index = b.mats.map((_, i) => new Uint32Array(count[i] * 3)),
      fill = new Uint32Array(b.mats.length);
    for (let t = 0; t < b.mat.length; t++) {
      const m = as[b.mat[t]],
        I = index[m],
        o = fill[m];
      fill[m] = o + 3;
      I[o] = b.tri[t * 3];
      I[o + 1] = b.tri[t * 3 + 1];
      I[o + 2] = b.tri[t * 3 + 2];
    }
    b.mats.forEach((n, i) => {
      if (!index[i].length) return;
      const q = new BufferGeometry();
      for (const k in at) q.setAttribute(k, at[k as keyof typeof at]);
      q.setIndex(new BufferAttribute(index[i], 1));
      const m = new SkinnedMesh(q, e.look(n));
      m.name = n;
      m.userData.body = u;
      if (still) m.bindMode = DetachedBindMode;
      m.bind(skeleton, new Matrix4());
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      g.add(m);
    });
    return g;
  }
}
/** Plane through a point. */
export function plane(p: Vector3, n: Vector3): Cut {
  const q = n.clone().normalize();
  return { n: [q.x, q.y, q.z], d: q.dot(p) };
}
/** Limits a cut to a rectangle around p: along is one of its directions, w and h its half sizes. */
export function within(c: Cut, p: Vector3, along: Vector3, w: number, h: number): Cut {
  const n = new Vector3(...c.n),
    a = along.clone().addScaledVector(n, -along.dot(n)).normalize().multiplyScalar(w),
    b = new Vector3().crossVectors(n, a).setLength(h);
  return {
    ...c,
    reach: (
      [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ] as const
    ).map(([i, j]) => {
      const q = p.clone().addScaledVector(a, i).addScaledVector(b, j);
      return [q.x, q.y, q.z] as [number, number, number];
    }),
  };
}
/** Limits a cut to what a blade swung around from can touch: ahead is the middle of the swing, r how far out it gets, half how far it turns to either side (radians, less than a quarter turn). */
export function fan(c: Cut, from: Vector3, ahead: Vector3, r: number, half: number): Cut {
  const n = new Vector3(...c.n),
    o = from.clone().addScaledVector(n, c.d - n.dot(from)),
    a = ahead.clone().addScaledVector(n, -ahead.dot(n)).normalize(),
    b = new Vector3().crossVectors(n, a),
    at = (p: Vector3) => p.toArray() as [number, number, number],
    turns = [-1, -0.5, 0, 0.5, 1].map(k => k * half);
  return {
    ...c,
    reach: [
      at(o),
      ...turns.map(t =>
        at(
          o
            .clone()
            .addScaledVector(a, Math.cos(t) * r)
            .addScaledVector(b, Math.sin(t) * r),
        ),
      ),
    ],
  };
}
