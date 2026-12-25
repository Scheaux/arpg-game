import { Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, SphereGeometry, Vector3 } from 'three/webgpu';
import { noise } from '../looks/kit';
import type { Enemy } from './Enemy';
import { Mark } from './mark';
import { Oil } from './oil';
import { Glide } from './skill';
import type { World } from './World';

/** THE GRAVEKEEPER. Metres, seconds, m/s, degrees. How hard he hits is in kinds.ts. */
export const KEEPER_ = {
  sees: 7.5, // he looks up
  looks: 1.9, // for so long. Then he turns his back again
  wakes: 1.15, // from her first hit until he fights
  walk: 1.35,
  run: 2.7,
  hurry: 5.5, // further away than this he runs
  near: 1.7, // no closer
  strike: 2.35, // from here
  behind: 1.1, // rad: whoever is further round than that gets the sweep
  pause: [0.35, 0.9],
  hot: [0.15, 0.55], // the same once his blade burns
  chop: 0.45, // how often it is that and not the sweep
  oil: [3.2, 9], // m: she has to be this far away
  again: 6, // s between two throws
  half: 0.5, // of his health
  smash: 1.05,
  breaks: 0.42, // of that: glass on iron
  dead: 1.9, // a thrall this close to him comes first, unless she is closer than
  her: 2.6,
  far: 7, // she is further away than this: then he has time for the dead up to here
  lost: 17, // and from here he lets her go
};
const K = KEEPER_,
  SWEEP = 0,
  CHOP = 1,
  THROW = 2,
  to = new Vector3(),
  v = new Vector3(),
  p = new Vector3(),
  q = new Quaternion(),
  q2 = new Quaternion(),
  s = new Vector3(),
  UP = new Vector3(0, 1, 0),
  wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x)),
  soft = (x: number) => {
    const k = Math.max(0, Math.min(1, x));
    return k * k * (3 - 2 * k);
  };

/** One spadeful: [s, how far before him the blade is, how far to his left, how high, how far the spade leans back towards him in degrees, how far he bends] */
const DIG = [
    [0, 0.62, 0, 0.3, 30, 20],
    [0.42, 0.62, 0, -0.14, 22, 36],
    [0.62, 0.62, 0, -0.16, 24, 38],
    [1.0, 0.58, 0, -0.1, 47, 40],
    [1.5, 0.72, 0.1, 0.36, 58, 24],
    [1.95, 0.45, 0.72, 0.5, 60, 14],
    [2.45, 0.6, 0.2, 0.42, 40, 14],
    [2.9, 0.62, 0, 0.3, 30, 20],
  ],
  ROUND = DIG.at(-1)![0],
  /** m along the spade: its edge, and where his hands are */ EDGE = 1.06,
  LOW = 0.2,
  HIGH = -0.4;
function dig(t: number) {
  t %= ROUND;
  const i = Math.max(
      1,
      DIG.findIndex(k => t < k[0]),
    ),
    a = DIG[i - 1],
    b = DIG[i],
    k = soft((t - a[0]) / (b[0] - a[0]));
  return a.map((x, j) => x + (b[j] - x) * k);
}

const earth = new MeshStandardMaterial({ name: 'Earth', color: 0x17100a, roughness: 1 }),
  deep = new MeshBasicMaterial({ name: 'Hole', color: 0x020203 });
/** The grave he is digging: a dark hole and what came out of it. */
export function openGrave(x: number, z: number) {
  const g = new Object3D(),
    hole = new Mesh(new PlaneGeometry(1.0, 2.1).rotateX(-Math.PI / 2), deep);
  hole.position.set(0, 0.022, 0);
  g.add(hole);
  const heap = (X: number, Z: number, w: number, h: number, l: number, k: number) => {
    const o = new SphereGeometry(1, 26, 14),
      P = o.attributes.position;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const n = 1 + 0.32 * noise(v.x * 2.2 + k, v.y * 2.2, v.z * 2.2) + 0.12 * noise(v.x * 7, v.y * 7 + k, v.z * 7);
      P.setXYZ(i, v.x * w * n, Math.max(-0.05, v.y * h * n), v.z * l * n);
    }
    o.computeVertexNormals();
    const m = new Mesh(o, earth);
    m.position.set(X, 0, Z);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  heap(-0.1, -1.55, 0.75, 0.42, 0.5, 1);
  heap(0.78, 0.2, 0.3, 0.16, 1.1, 4);
  heap(-0.62, 0.55, 0.16, 0.07, 0.5, 9);
  g.position.set(x, 0, z);
  return g;
}

export class Keeper {
  mood: 'digs' | 'looks' | 'wakes' | 'fights' | 'smash' | 'knees' = 'digs';
  /** His blade burns */ burning = false;
  /** s since the mood changed */ t = 0;
  private digs = 0;
  private asked = false;
  private wait = 0;
  private oils = 2;
  private n = 0;
  /** Where the spade is while he digs, and how much of that is left, 1..0 */ private work = new Object3D();
  private free = 0;
  private lift = -1;
  private two = new Glide();
  readonly oil: Oil;
  readonly mark: Mark;
  constructor(
    private world: World,
    readonly e: Enemy,
  ) {
    this.oil = new Oil(world.here);
    world.here.add(this.work);
    this.work.matrixAutoUpdate = false;
    e.after = dt => this.pose(dt);
    this.mark = new Mark(world, e);
    e.onKnees = () => {
      this.turn('knees');
      const v0 = e.forward(new Vector3()).multiplyScalar(0.8).setY(0.4);
      e.held.spade.drop(v0);
      if (e.held.lantern.at === e.hands.l) e.held.lantern.drop(v0);
      world.onEvent('knees', e.pos, 1, e);
    };
  }
  reset() {
    this.mood = 'digs';
    this.burning = this.asked = false;
    this.t = this.digs = this.wait = this.n = 0;
    this.two.set(0);
    this.oils = 2;
    this.free = 0;
    this.lift = -1;
    this.world.dim = 0;
    this.oil.reset();
    this.mark.reset();
  }
  sync() {
    this.oil.sync();
  }
  private turn(m: Keeper['mood']) {
    this.mood = m;
    this.t = 0;
  }
  /** Whoever fights him is worth it to the dead as well */ get fights() {
    return this.e.alive && this.mood !== 'digs' && this.mood !== 'looks' && this.mood !== 'knees';
  }
  /** He minds his own business, or is beaten */ get peaceful() {
    return this.mood === 'digs' || this.mood === 'looks' || this.mood === 'knees';
  }
  step(w: World, dt: number) {
    const e = this.e;
    this.oil.step(w, dt);
    e.go.set(0, 0, 0);
    if (this.mark.step(w, dt) && !e.alive) {
      w.dim = Math.max(0, w.dim - dt * 0.5);
      return;
    }
    this.t += dt;
    this.n++;
    const h = w.hero,
      d = to.copy(h.pos).sub(e.pos).setY(0).length(),
      off = wrap(Math.atan2(to.x, to.z) - e.yaw);
    e.mind.after = this.mood !== 'digs';
    w.dim += ((this.burning && this.mood !== 'knees' ? 1 : this.burning ? 0.55 : 0) - w.dim) * (1 - Math.exp(-1.8 * dt));
    if (this.mood === 'digs' || this.mood === 'looks') {
      if (e.hurt) {
        e.hurt = false;
        this.turn('wakes');
        w.onEvent('claw', e.pos, 1, e);
        return;
      }
      if (this.mood === 'digs') {
        const was = this.digs;
        if (this.free > 0.98) this.digs += dt;
        this.free = Math.min(1, this.free + dt / 0.5);
        this.sounds(w, was % ROUND, this.digs % ROUND);
        this.face(e.homeYaw, 3, dt);
        e.eyes = undefined;
        // at the end of a spadeful
        if (!this.asked && d < K.sees && !h.down && this.digs % ROUND > ROUND - 0.15) {
          this.asked = true;
          this.turn('looks');
          w.onSay('graves', e);
        }
        return;
      }
      e.eyes = h.rig.pos('Head', this.at);
      this.face(this.t < K.looks - 0.5 ? e.yaw + Math.max(-1.3, Math.min(1.3, off)) * 0.5 : e.homeYaw, 2.2, dt);
      if (this.t > K.looks) this.turn('digs');
      return;
    }
    e.hurt = false;
    this.free = Math.max(0, this.free - dt / 0.32);
    if (this.mood === 'knees') {
      if (this.mark.fate) return;
      // past her, at the graves
      e.eyes = this.at.set(36, 0.4, 5.5);
      return;
    }
    e.eyes = h.rig.pos('Head', this.at);
    if (this.mood === 'wakes') {
      this.face(e.yaw + off, 4.2, dt);
      if (this.t > 0.3 && this.lift < 0 && e.held.lantern.at !== e.hands.l) this.lift = 0;
      if (this.t > K.wakes) {
        this.turn('fights');
        this.wait = 0.2;
      }
      return;
    }
    if (this.mood === 'smash') {
      this.face(e.yaw + off, 3, dt);
      if (this.t >= K.breaks && !this.burning) {
        this.burning = true;
        const at = e.hands.l.getWorldPosition(new Vector3());
        e.held.lantern.put(e.held.lantern.home);
        e.held.lantern.thing.visible = false;
        w.sparks(at, 70);
        w.shake += 0.2;
        w.flash.position.copy(at);
        w.flash.color.set(0xffa050);
        w.flash.intensity = 9;
        w.onEvent('glass', at, 1, e);
        this.oil.throw(at, at.clone().addScaledVector(e.forward(v), 0.5), 0.02);
      }
      if (this.t > K.smash) {
        this.turn('fights');
        this.wait = 0.15;
      }
      return;
    }
    this.fight(w, d, off, dt);
  }
  private at = new Vector3();
  private fight(w: World, d: number, off: number, dt: number) {
    const e = this.e,
      h = w.hero,
      r = (x: number[]) => w.fight.r(x);
    if (e.strike >= 0) return this.strike(w, dt);
    this.wait -= dt;
    this.oils -= dt;
    if (!this.burning && e.hp <= e.maxHp * K.half) {
      this.turn('smash');
      e.perform({ clip: 'Punch_Jab', from: 0, to: 0.75, rate: 0.6, blend: 0.1 });
      w.onEvent('claw', e.pos, 1, e);
      return;
    }
    // one of the dead who is at him comes first
    const dead = w.enemies
        .filter(x => x.alive && !x.kind.mortal && x.pos.distanceTo(e.pos) < (d > K.far ? K.far : K.dead))
        .sort((a, b) => a.pos.distanceTo(e.pos) - b.pos.distanceTo(e.pos))[0],
      prey = dead && (h.down || d > K.her) ? dead.pos : h.pos,
      D = to.copy(prey).sub(e.pos).setY(0).length(),
      O = prey === h.pos ? off : wrap(Math.atan2(to.x, to.z) - e.yaw);
    this.target = prey;
    if ((h.down || d > K.lost) && prey === h.pos) {
      this.face(e.yaw + off, 1.5, dt);
      e.fast = false;
      return;
    }
    const ready = this.wait <= 0;
    if (ready && D < K.strike && Math.abs(O) > K.behind) return this.begin(w, SWEEP, 0);
    if (ready && D < K.strike && Math.abs(O) < 0.7) return this.begin(w, prey !== h.pos || r([0, 1]) > K.chop ? SWEEP : CHOP, D - 1.15);
    if (
      ready &&
      !this.burning &&
      this.oils <= 0 &&
      D > K.oil[0] &&
      D < K.oil[1] &&
      Math.abs(O) < 0.5 &&
      (w.level?.clear(e.pos, h.pos) ?? true)
    ) {
      this.oils = K.again;
      return this.begin(w, THROW, 0);
    }
    e.fast = D > (e.fast ? K.hurry - 2 : K.hurry) && (e.fast || e.vel.length() > 0.9);
    w.fight.guards.walk(w, e, prey, e.fast ? K.run : K.walk, K.near, dt);
  }
  private target = new Vector3();
  private begin(w: World, no: number, room: number) {
    this.e.begin(Math.max(0, room), no);
    this.e.fast = false;
    w.onEvent('claw', this.e.pos, 1, this.e);
  }
  /** One of his strikes goes on. It does not ask whom it hits. */
  private strike(w: World, dt: number) {
    const e = this.e,
      S = e.claw,
      h = w.hero,
      was = e.strike - dt;
    to.copy(this.target).sub(e.pos);
    if (e.strike < S.aim) this.face(Math.atan2(to.x, to.z), e.no === SWEEP ? 9 : 4, dt);
    if (was < S.hit - S.warn! && e.strike >= S.hit - S.warn!) w.onEvent('swipe', e.pos, 1, e);
    if (e.strike >= S.end) {
      e.strike = -1;
      this.wait = w.fight.r(this.burning ? K.hot : K.pause);
      return;
    }
    if (was >= S.hit || e.strike < S.hit) return;
    if (e.no === THROW) {
      const from = e.hands.l.getWorldPosition(new Vector3());
      // where she will be, if she goes on like this
      w.level?.solve(v.copy(h.pos).addScaledVector(h.vel, 0.35));
      this.oil.throw(from, v);
      w.onEvent('huff', from, 1);
      return;
    }
    const near = (x: Vector3) => {
      const D = to.copy(x).sub(e.pos).setY(0).length();
      return D < S.reach && Math.abs(wrap(Math.atan2(to.x, to.z) - e.yaw)) < (S.arc * Math.PI) / 180;
    };
    if (e.no === CHOP) {
      const at = e.pos.clone().addScaledVector(e.forward(v), 1.75);
      w.shake += 0.17;
      w.onEvent('chop', at, 1);
      this.dirt(w, at, 16);
      if (this.burning) this.oil.throw(at, at, 0);
    }
    for (const x of w.enemies)
      if (x !== e && x.alive && !x.kind.mortal && near(x.pos)) {
        x.buried = true;
        w.cleave(
          x,
          to.normalize().clone(),
          e.no === CHOP ? new Vector3(Math.cos(e.yaw), 0, -Math.sin(e.yaw)) : new Vector3(0.12, 1, 0.1).normalize(),
        );
      }
    if (near(h.pos) && !h.safe && !h.down) {
      const dir = to.normalize().clone();
      w.wound(dir, S.damage, e);
      if (S.push) h.throw(dir, S.push);
    }
  }
  private face(yaw: number, most: number, dt: number) {
    const x = wrap(yaw - this.e.yaw);
    this.e.yaw += Math.max(-most * dt, Math.min(most * dt, x * (1 - Math.exp(-9 * dt))));
  }
  private dirt(w: World, at: Vector3, n: number, dir = UP) {
    for (let i = 0; i < n; i++) {
      const a = i * 2.4,
        k = (i * 0.618) % 1;
      w.blood.emit({
        x: p.copy(at).setY(at.y + 0.05),
        v: s.set(Math.sin(a) * 0.9 * k + dir.x * 1.6, 1.4 + 1.8 * ((i * 0.38) % 1), Math.cos(a) * 0.9 * k + dir.z * 1.6),
        life: 0.55,
        s0: 0.012 + 0.03 * k,
        s1: 0.012,
        g: 9,
        col: [0.03, 0.02, 0.012],
      });
    }
  }
  private sounds(w: World, was: number, now: number) {
    const e = this.e,
      over = (t: number) => was < t && now >= t;
    if (over(0.4)) w.onEvent('dig', e.pos, 0.8);
    if (over(1.8)) {
      this.work.matrix.decompose(p, q, s);
      this.dirt(w, new Vector3(0, EDGE - 0.12, 0).applyMatrix4(this.work.matrix), 14, new Vector3(Math.cos(e.yaw), 0, -Math.sin(e.yaw)));
      w.onEvent('dirt', e.pos, 0.6);
    }
  }
  /** After his pose: his hands and the spade. */
  private pose(dt: number) {
    const e = this.e,
      { spade } = e.held;
    if (!e.alive) return;
    const on = this.world.fight.on;
    if (this.free > 0) {
      const [, fwd, left, up, lean, bend] = dig(this.digs),
        k = soft(this.free),
        f = e.forward(v).clone(),
        side = new Vector3(f.z, 0, -f.x), // his left
        shaft = f
          .clone()
          .multiplyScalar(-Math.sin((lean * Math.PI) / 180))
          .addScaledVector(UP, Math.cos((lean * Math.PI) / 180))
          .addScaledVector(side, -0.25 * left)
          .normalize(),
        edge = e.pos.clone().addScaledVector(f, fwd).addScaledVector(side, left).setY(up),
        at = edge.addScaledVector(shaft, EDGE),
        blade = shaft.clone().negate();
      e.pitch('spine_01', bend * 0.55 * k);
      e.pitch('spine_03', bend * 0.45 * k);
      e.yawBone('spine_02', left * 38 * k);
      e.pitch('Head', bend * 0.2 * k);
      // the blade's flat side looks at him
      const z = f.clone().addScaledVector(blade, -f.dot(blade)).normalize(),
        x = new Vector3().crossVectors(blade, z);
      this.work.matrix.makeBasis(x, blade, z).decompose(p, q, s);
      if (k < 1) {
        e.hands.r.matrixWorld.decompose(p, q2, s);
        at.lerp(p, 1 - k);
        q.slerp(q2, 1 - k);
      }
      this.work.matrix.compose(at, q, s.set(1, 1, 1));
      this.work.updateMatrixWorld(true);
      if (spade.at !== this.work) spade.put(this.work);
      const hand = (sd: 'l' | 'r', y: number, w: number) => {
        const g = p.set(0, y, 0).applyMatrix4(this.work.matrix).addScaledVector(f, -0.05).addScaledVector(UP, 0.03).clone();
        e.rig.ik('upperarm_' + sd, 'lowerarm_' + sd, 'hand_' + sd, g, w);
      };
      hand('r', LOW, k);
      hand('l', HIGH, k);
      return;
    }
    if (spade.at === this.work || (!on && spade.at && spade.at !== e.hands.r)) spade.put(e.hands.r);
    // the lantern beside him
    if (this.lift >= 0) {
      this.lift += dt;
      const k = Math.sin(Math.PI * Math.min(1, this.lift / 0.7)) ** 2,
        L = e.held.lantern;
      e.pitch('spine_01', 34 * k);
      e.pitch('spine_03', 22 * k);
      e.rig.ik('upperarm_l', 'lowerarm_l', 'hand_l', L.home.getWorldPosition(p).clone().addScaledVector(UP, 0.05), k);
      if (this.lift >= 0.35 && L.at !== e.hands.l) {
        L.put(e.hands.l);
        this.world.onEvent('clatter', e.pos, 0.4);
      }
      if (this.lift > 0.7) this.lift = -1;
    }
    // both hands on the spade once the lantern is gone, and for the chop
    const both =
      this.burning &&
      this.mood !== 'knees' &&
      spade.at === e.hands.r &&
      e.held.lantern.at !== e.hands.l &&
      !(e.strike >= 0 && e.no === SWEEP);
    this.two.to(both ? 1 : 0, 12, dt);
    if (this.two.x > 0.002) {
      const g = p.set(0, -0.36, 0).applyMatrix4(e.hands.r.matrixWorld).clone();
      e.rig.ik('upperarm_l', 'lowerarm_l', 'hand_l', g, this.two.x);
    }
  }
}
