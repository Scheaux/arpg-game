import {
  AdditiveBlending,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import { attribute, mx_fractal_noise_float, positionGeometry, smoothstep, uv, vec3 } from 'three/tsl';
import { Inertializer, Pose, blend, twist } from '../../anim/pose';
import type { Loose, Split } from '../../gore/Pieces';
import type { Assassin, Layer } from '../Assassin';
import type { Enemy } from '../Enemy';
import { ease } from '../skill';
import type { World } from '../World';
import { type Aim, Pool, type Slot } from './slot';

/** KNIVES (right mouse button). Thrown one after another without breaking her stride. */
export const KNIVES = {
  charges: 5,
  back: 2, // s until the next one is back
  gap: 0.18, // s between two throws
  damage: 30,
  speed: 26,
  range: 14,
  knock: 0.5,
  flinch: 0.55,
  shake: 0.012,
  size: 0.62, // of her dagger
  // the throw, in seconds of the clip OverhandThrow: arm back, let go, settled
  clip: [0.29, 0.38, 0.56],
  letGo: 0.06,
  follow: 0.12,
  fade: 0.15,
  turn: 100, // degrees the upper body turns at most
};
const K = KNIVES,
  MOST = 24, // drawn at once
  EACH = 8, // in one thrall
  STAY = 20, // s in stone
  LYING = 1.5, // s on the ground
  VANISH = 0.5,
  WIDE = 0.28, // how far from the middle of him still hits
  DEEP = 0.12, // how thick he is there
  TIP = 0.345 * K.size,
  TAIL = 0.09; // s of flight that the trail shows
const UP = new Vector3(0, 1, 0),
  a = new Vector3(),
  b = new Vector3(),
  c = new Vector3(),
  q = new Quaternion(),
  _spin = new Quaternion(),
  m = new Matrix4(),
  _at = new Matrix4(),
  size = new Vector3(K.size, K.size, K.size),
  smooth = (x: number) => ease(Math.min(1, Math.max(0, x)), 'inOut'),
  wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

interface Knife {
  is: 'air' | 'flesh' | 'stone' | 'fall';
  /** Its grip, which way it flies or points, and how it is turned about that */ p: Vector3;
  d: Vector3;
  roll: number;
  /** m flown, and s since it stopped */ far: number;
  age: number;
  v: Vector3;
  /** Its trail begins here, and is drawn to where it is now */ tail: number;
  /** In flesh: whom, which bone, how it sits there */ of?: Enemy | Loose;
  life: number;
  bone: number;
  /** Which point of his skin instead, once he is dead */ skin?: number;
  at: Matrix4;
  /** 0 there .. 1 dissolved */ gone: number;
}

/** The throw: arm, head and back, over whatever her legs do. */
class Throw implements Layer {
  t = 0;
  aim: Aim = { at: new Vector3(), who: null };
  /** The knife has left her hand */ gone = true;
  private fresh = true;
  private again = 0;
  private w = 1;
  private w0 = 1;
  private turn = 0;
  private from = 0;
  private pose!: Pose;
  private inert!: Inertializer;
  private mask!: Float32Array;
  private chain!: number[];
  start(h: Assassin, aim: Aim) {
    if (!this.pose) {
      const n = h.bank.bones.length,
        W: Record<string, number> = { spine_01: 0.3, spine_02: 0.6, spine_03: 1, clavicle_r: 1, upperarm_r: 1, lowerarm_r: 1, hand_r: 1 };
      this.pose = new Pose(n);
      this.inert = new Inertializer(n);
      this.mask = h.mask(b => W[b] ?? (/^(neck_01|Head|clavicle_l|upperarm_l|lowerarm_l|hand_l)$/.test(b) ? 0.5 : 0)); // never the pelvis: that would move her hips
      this.chain = ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03'].map(b => h.bank.index.get(b)!);
    }
    this.fresh = h.over !== this;
    if (this.fresh) {
      this.w = 1;
      this.turn = 0;
    }
    this.w0 = this.w;
    this.from = this.turn;
    this.again = 0.02;
    this.t = 0;
    this.gone = false;
    this.aim = aim;
    h.lay(this);
  }
  private place(out: Vector3) {
    return this.aim.who ? out.copy(this.aim.who.pos) : out.copy(this.aim.at);
  }
  step(h: Assassin, dt: number) {
    if ((this.t += dt) >= K.gap + K.fade) return false;
    const t = this.t,
      d = Math.max(dt, 1e-4),
      [back, go, end] = K.clip;
    if (this.fresh) {
      this.inert.reset(); // it begins from how she is
      for (let i = 0; i < 2; i++) this.inert.update(h.pose, d);
      this.fresh = false;
    }
    h.bank.sample(
      'OverhandThrow',
      t < K.letGo
        ? back + ((go - back) * t) / K.letGo
        : go + (end - go) * (1 - (1 - Math.min(1, (t - K.letGo) / K.follow)) ** 1.4) /* as fast as the arm was */,
      false,
      this.pose,
    );
    this.inert.update(this.pose, d, this.again);
    this.again = 0;
    this.w = t < K.gap ? this.w0 + (1 - this.w0) * smooth(t / 0.05) : 1 - smooth((t - K.gap) / K.fade);
    blend(h.pose, this.pose, this.w, this.mask);
    this.place(a).sub(h.pos).setY(0);
    if (a.lengthSq() > 0.04) {
      const to = Math.atan2(a.x, a.z),
        most = (K.turn * Math.PI) / 180;
      if (h.wish.lengthSq() < 0.1 && h.vel.lengthSq() < 1 && !h.swing) h.turn(to, 14, dt);
      let x = wrap(to - h.yaw);
      if (Math.abs(x) > 2.6 && x * this.turn < 0) x = -x; // right behind her: stay on the side she is on
      this.turn = this.from + (Math.max(-most, Math.min(most, x)) - this.from) * smooth(t / K.letGo);
    }
    const hips = h.swing || h.act ? 0 : h.poise.hips * (1 - h.walks); // however she stands, her shoulders do the same
    twist(h.pose, this.chain, 2, ((this.turn - hips) * this.w) / 3);
    h.hasRight = false;
    return true;
  }
  end(h: Assassin) {
    h.hasRight = true;
  }
}

export class Knives implements Slot {
  readonly id = 'knives';
  readonly name = 'Knives';
  readonly key = 'Mouse2';
  readonly icon = '<path d="M4 9 14 5l5-1-3 4-10 4zM4 9l2 3M9 17l8-3 4-.5-2.5 3-8 3zM9 17l1.5 2.5"/>';
  readonly repeat = true;
  readonly pool = new Pool(K.charges, K.back);
  readonly marks = { throw: 'Throw' };
  readonly tune = KNIVES;
  list: Knife[] = [];
  private world!: World;
  private wait = 0;
  private seed = 1;
  private hand = new Throw();
  private blades: InstancedMesh[] = [];
  private trails!: InstancedMesh;
  private fade = new InstancedBufferAttribute(new Float32Array(MOST + 1), 1).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
  readonly demo = {
    length: 2.5,
    play: (w: World, step: number) => {
      const e = w.enemies[0],
        n = step / Math.round(K.gap * 120),
        d = b.copy(e.pos).sub(w.hero.pos).setY(0).normalize();
      if (n < K.charges && Number.isInteger(n)) w.press(this.id, { at: e.pos, who: e });
      if (n === 2) w.hero.wish.set(d.z, 0, -d.x).multiplyScalar(5.4);
      if (step === 190) w.hero.wish.set(0, 0, 0);
    },
  };
  private r() {
    this.seed = (this.seed * 48271) % 2147483647;
    return this.seed / 2147483647;
  }
  init(w: World) {
    this.world = w;
    w.knife.traverse(o => {
      const src = o as Mesh;
      if (!src.isMesh) return;
      const s = src.material as MeshStandardMaterial,
        g = src.geometry.clone(),
        k = new MeshStandardNodeMaterial({ color: s.color, roughness: s.roughness, metalness: s.metalness });
      for (const t of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const) if (s[t]) k[t] = s[t];
      k.envMapIntensity = s.envMapIntensity;
      k.maskNode = mx_fractal_noise_float(positionGeometry.mul(60), 2)
        .mul(0.5)
        .add(0.5)
        .clamp(0.01, 0.99)
        .greaterThan(attribute('gone', 'float') as any);
      g.setAttribute('gone', this.fade);
      this.blades.push(new InstancedMesh(g, k, MOST + 1)); // one more for the knife in her hand
    });
    const t = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
    t.colorNode = vec3(1.1, 1.9, 3.4)
      .mul(uv().y.pow(3))
      .mul(smoothstep(0, 0.5, uv().x).mul(smoothstep(1, 0.5, uv().x)))
      .mul(0.5);
    this.trails = new InstancedMesh(new PlaneGeometry(1, 1).translate(0, 0.5, 0), t, MOST);
    this.trails.renderOrder = 4;
    for (const o of [...this.blades, this.trails]) {
      o.count = 0;
      o.frustumCulled = false;
      o.castShadow = o !== this.trails;
      o.instanceMatrix.setUsage(DynamicDrawUsage);
      w.scene.add(o);
    }
  }
  reset() {
    this.list = [];
    this.wait = 0;
    this.seed = 4711;
    this.hand.gone = true;
  }
  can(w: World) {
    return !w.hero.busy;
  }
  use(w: World, aim: Aim) {
    if (this.wait > 1e-6 || !this.can(w)) return false;
    this.wait = K.gap;
    this.hand.start(w.hero, aim);
    return true;
  }
  step(w: World, dt: number) {
    this.wait -= dt;
    const T = this.hand,
      h = w.hero;
    if (!T.gone && (T.t >= K.letGo - 1e-6 || h.over !== T)) {
      T.gone = true;
      this.launch(w, T.aim);
    }
    if (dt <= 0 || !this.list.length) return;
    for (const k of this.list) this.move(w, k, dt);
    this.list = this.list.filter(k => k.gone < 1);
  }
  private launch(w: World, { at, who }: Aim) {
    const h = w.hero,
      p = new Vector3().setFromMatrixPosition(h.right.matrixWorld),
      d = new Vector3();
    if (who?.alive) {
      // somewhere in his chest, never twice in the same place
      who.rig.pos('spine_01', d).lerp(who.rig.pos('spine_03', b), 0.35 + 0.65 * this.r());
      a.subVectors(d, p).cross(UP).normalize();
      d.addScaledVector(a, (this.r() - 0.5) * 0.14).addScaledVector(who.vel, d.distanceTo(p) / K.speed);
    } else {
      d.copy(who?.pos ?? at)
        .sub(h.pos)
        .setY(0);
      if (d.lengthSq() < 0.01) h.forward(d);
      d.setLength(Math.max(3, d.length())).add(h.pos).setY(1.15);
    }
    d.sub(p);
    if (d.lengthSq() < 0.09 || d.dot(b.copy(p).sub(h.pos).setY(0)) < 0) d.copy(p).sub(h.pos).setY(0).addScaledVector(h.forward(b), 0.1); // he stands closer than her hand
    d.normalize();
    const k: Knife = { is: 'air', p, d, roll: 0, far: 0, age: 0, v: new Vector3(), tail: 0, life: 0, bone: 0, at: new Matrix4(), gone: 0 };
    if (this.list.length >= MOST) this.list.shift();
    this.list.push(k);
    w.onEvent('throw', p, 1);
    // Her hand may already be behind him, or in a wall
    const from = h.pos.clone().setY(p.y),
      way = p.clone().sub(from),
      l = way.length();
    if (l > 0.05) this.sweep(w, k, from, way.divideScalar(l), l);
  }
  /** Flies l metres from p along d, unless something is in the way. */
  private sweep(w: World, k: Knife, p: Vector3, d: Vector3, l: number) {
    const wall = w.parts?.physics.ray(p, d, l);
    let far = wall ? wall.p.distanceTo(p) : l + 1,
      him: Enemy | undefined;
    for (const e of w.enemies) {
      if (!e.alive || Math.hypot(e.pos.x - p.x, e.pos.z - p.z) > l + 1.2) continue;
      e.rig.pos('pelvis', a);
      e.rig.pos('Head', b).sub(a);
      for (let i = 0; i <= 8; i++) {
        const s = (l * i) / 8;
        if (s >= far) break;
        c.copy(p).addScaledVector(d, s).sub(a);
        if (c.addScaledVector(b, -Math.min(1, Math.max(0, c.dot(b) / b.lengthSq()))).lengthSq() < WIDE * WIDE) {
          far = s;
          him = e;
          break;
        }
      }
    }
    if (him) this.stab(w, k, him, p, d);
    else if (wall) this.stick(w, k, wall.p, d);
    return !!him || !!wall;
  }
  private stab(w: World, k: Knife, e: Enemy, p: Vector3, d: Vector3) {
    // Where its line passes the middle of him; a near miss is moved in until the blade sits in flesh
    const A = e.rig.pos('pelvis', new Vector3()),
      u = e.rig.pos('Head', new Vector3()).sub(A),
      r = p.clone().sub(A),
      x = u.dot(d),
      den = u.lengthSq() - x * x,
      s = Math.min(1, Math.max(0, den > 1e-6 ? (r.dot(u) - r.dot(d) * x) / den : 0.5)),
      mid = A.addScaledVector(u, s),
      off = p
        .clone()
        .addScaledVector(d, mid.clone().sub(p).dot(d))
        .sub(mid)
        .clampLength(0, DEEP * 0.6),
      skin = mid.add(off).addScaledVector(d, -Math.sqrt(DEEP * DEEP - off.lengthSq()));
    k.age = 0;
    k.d.copy(d);
    k.p.copy(skin).addScaledVector(d, -0.62 * TIP); // half of the blade shows
    k.of = e;
    k.life = e.life;
    k.bone = w.parts!.nearest(e, skin, /^(pelvis|spine|neck|Head)/);
    this.matrix(k, m);
    w.parts!.bone(e, k.bone, k.at).invert().multiply(m);
    k.is = 'flesh';
    const mine = this.list.filter(o => o.of === e);
    if (mine.length > EACH) mine[0].gone = 1;
    const dir = d.clone().setY(0).normalize();
    e.hit({ dir, damage: K.damage, knock: K.knock, bend: K.flinch, clip: 'Hit_Chest', flash: 0.55, shake: 0.2 });
    w.shake += K.shake;
    w.bleed(skin, d.clone().negate().setY(0.2), 8, 1.9);
    if (w.gore) w.parts?.bleed?.spray(skin, d, 2, 0.22);
    w.onEvent('knife', skin, 1);
  }
  private stick(w: World, k: Knife, at: Vector3, d: Vector3) {
    k.is = 'stone';
    k.age = 0;
    k.d.copy(d);
    k.p.copy(at).addScaledVector(d, -0.84 * TIP);
    w.sparks(at.clone().addScaledVector(d, -0.03), 7);
    w.onEvent('clink', at, 1);
  }
  private move(w: World, k: Knife, dt: number) {
    k.age += dt;
    if (k.is === 'air') {
      const l = K.speed * dt;
      if (this.sweep(w, k, k.p, k.d, l)) return;
      k.p.addScaledVector(k.d, l);
      k.far += l;
      k.tail = Math.min(k.far, K.speed * TAIL);
      k.roll += 40 * dt;
      if (k.far >= K.range) {
        k.is = 'fall';
        k.age = 0;
        k.v.copy(k.d).multiplyScalar(K.speed * 0.3);
        k.life = 0;
      }
      return;
    }
    k.tail = Math.max(0, k.tail - K.speed * dt);
    if (k.is === 'flesh') {
      const e = k.of as Enemy;
      if ('skeleton' in k.of! ? k.of.gone : e.life !== k.life) k.gone = 1;
      else k.gone = Math.min(0.99, k.of!.u.dissolve.value);
    } else if (k.is === 'stone') k.gone = Math.max(0, (k.age - STAY) / VANISH);
    else if (k.life)
      k.gone = Math.max(0, (k.age - LYING) / VANISH); // lies there
    else {
      k.v.y -= 9.81 * dt;
      const l = k.v.length() * dt,
        hit = w.parts?.physics.ray(k.p, c.copy(k.v).normalize(), l + 0.02);
      k.p.addScaledVector(k.v, dt);
      k.d.applyAxisAngle(a.set(k.v.z, 0, -k.v.x).normalize(), 9 * dt); // tumbles forward
      if (hit) {
        k.v.addScaledVector(hit.n, -1.35 * k.v.dot(hit.n)).multiplyScalar(0.45);
        k.p.copy(hit.p).addScaledVector(hit.n, 0.01);
        if (hit.n.y > 0.5 && k.v.length() < 1.2) {
          k.life = 1;
          k.age = 0;
          k.d.addScaledVector(hit.n, -k.d.dot(hit.n));
          if (k.d.lengthSq() < 0.01) k.d.set(1, 0, 0);
          k.d.normalize();
          k.roll = Math.round(k.roll / Math.PI) * Math.PI;
        }
      }
      if (k.p.y < -11 || k.age > 4) k.gone = 1;
    }
  }
  /** He came apart: every knife stays with the piece it sits in, and goes with the skin there. */
  split({ from, cut, into }: Split) {
    for (const k of this.list.filter(k => k.of === from)) {
      this.matrix(k, m);
      const tip = a.set(0, 0.9 * 0.345, 0).applyMatrix4(m),
        side = cut ? Math.sign(cut.n[0] * tip.x + cut.n[1] * tip.y + cut.n[2] * tip.z - cut.d) : 0;
      // Compared in the rest pose
      const P = this.world.parts!;
      if (k.skin === undefined) b.copy(tip).applyMatrix4(P.moved(from, k.bone, _at).invert());
      else b.fromArray((from.body ?? P.wholeOf(from)).pos, k.skin * 3);
      let best = 1e9,
        to = into[0],
        skin = 0;
      for (const x of into) {
        const p = x.body.pos,
          extra = side && x.side && x.side !== side ? 0.05 : 0; // at the cut both sides are equally near
        let d = 1e9,
          at = 0;
        for (const v of x.body.rep) {
          const l = (p[v * 3] - b.x) ** 2 + (p[v * 3 + 1] - b.y) ** 2 + (p[v * 3 + 2] - b.z) ** 2;
          if (l < d) {
            d = l;
            at = v;
          }
        }
        d = Math.sqrt(d) + extra;
        if (d < best) {
          best = d;
          to = x;
          skin = at;
        }
      }
      k.of = to.of;
      k.skin = skin;
      P.skin(k.of, skin, k.at).invert().multiply(m);
    }
  }
  /** Where it is, at the size it has. */
  private matrix(k: Knife, out: Matrix4) {
    if (k.is === 'flesh') {
      const P = this.world.parts!;
      return (k.skin === undefined ? P.bone(k.of!, k.bone, out) : P.skin(k.of!, k.skin, out)).multiply(k.at);
    }
    q.setFromUnitVectors(UP, k.d).multiply(_spin.setFromAxisAngle(UP, k.roll));
    if (k.is === 'stone' && k.age < 0.15)
      q.premultiply(_spin.setFromAxisAngle(a.set(k.d.z, 0, -k.d.x).normalize(), Math.sin(k.age * 190) * 0.12 * (1 - k.age / 0.15)));
    return out.compose(k.p, q, size);
  }
  sync(w: World) {
    const T = this.hand,
      held = !T.gone && w.hero.over === T;
    let n = 0,
      l = 0;
    for (const k of this.list) {
      this.matrix(k, m);
      for (const o of this.blades) o.setMatrixAt(n, m);
      this.fade.setX(n++, k.gone);
      if (k.tail > 0.05) {
        // flat, so that it shows from above
        const x = a.crossVectors(k.d, UP).normalize(),
          y = b.copy(k.d);
        m.makeBasis(x.clone().multiplyScalar(0.05), y.clone().multiplyScalar(k.tail), c.crossVectors(x, y)).setPosition(
          k.p.clone().addScaledVector(k.d, -k.tail),
        );
        this.trails.setMatrixAt(l++, m);
      }
    }
    if (held) {
      m.copy(w.hero.right.matrixWorld).scale(size);
      for (const o of this.blades) o.setMatrixAt(n, m);
      this.fade.setX(n++, 0);
    }
    if (!n && !this.blades[0].count) return;
    for (const o of this.blades) {
      o.count = n;
      o.instanceMatrix.needsUpdate = true;
    }
    this.fade.needsUpdate = true;
    this.trails.count = l;
    this.trails.instanceMatrix.needsUpdate = true;
  }
}
