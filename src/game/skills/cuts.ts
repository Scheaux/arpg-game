import { BufferAttribute, BufferGeometry, Mesh, Object3D, Vector3 } from 'three/webgpu';
import { ribbonMaterial } from '../../fx/materials';
import { plane, within } from '../../gore/Pieces';
import { Q } from '../../quality';
import type { Act, Assassin } from '../Assassin';
import { type Enemy, KNEELS } from '../Enemy';
import { ease } from '../skill';
import type { World } from '../World';
import { type Aim, Pool, type Slot } from './slot';

/** THOUSAND CUTS (R). Time stands still, she flashes through everybody near her, and then all of them fall apart at once. */
export const CUTS = {
  again: 20,
  reach: 12, // m from her
  damage: 400,
  still: 0.1, // s: from here on nothing moves but her
  gone: 0.28, // she dissolves
  fade: 0.04,
  each: 0.1, // s per flash
  shown: 0.05, // of that she can be seen
  least: 6, // flashes, however few they are
  through: 1.2, // m before him where she comes in, and behind him where she leaves
  past: 2.5, // m behind the last one where she lands
  land: 0.18,
  silence: 0.5,
  rise: 0.75,
  look: 0.8, // s after the end until the camera comes back
  push: 2, // m/s
  shake: 0.16,
  twice: 3, // up to so many are cut twice
  pace: 3, // steps between two cuts
  ghost: 1.7, // 1/s, how fast one fades
};
const C = CUTS,
  STEP = 1 / 120,
  FIRST = C.gone + C.fade,
  /** One strong moment of each blow */ POSES: [string, number][] = [
    ['Sword_Regular_A', 0.24],
    ['Sword_Regular_B', 0.26],
    ['Sword_Dash', 0.37],
    ['Sword_Regular_C', 0.66],
  ],
  /** How steep each line is, in radians */ TILT = [0.5, -0.35, 0.8, -0.65, 0.2, -0.9, 0.35, -0.5],
  /** Lines and ghosts there can be at once */ LINES = 12,
  GHOSTS = 6,
  UP = new Vector3(0, 1, 0);

/** One pass through somebody. */
interface Pass {
  who: Enemy;
  /** The way she goes */ d: Vector3;
  /** Along the cut, and across the plane of it */ along: Vector3;
  n: Vector3;
  at: Vector3;
}

class Flurry implements Act {
  readonly name = 'cuts';
  free = false;
  safe = true;
  private t = 0;
  private prey: Enemy[] = [];
  /** Those of them who will not survive it */ private falls: Enemy[] = [];
  private way: Pass[] = [];
  private land = new Vector3();
  private yaw = 0;
  private i = -1;
  private down = 0;
  private over = 0;
  private jobs: (() => void)[] = [];
  private wait = 0;
  /** Cuts so far */ private done = 0;
  constructor(
    private world: World,
    private fx: Cuts,
  ) {}
  start(h: Assassin, prey: Enemy[]) {
    const w = this.world;
    this.t = 0;
    this.i = -1;
    this.wait = 0;
    this.free = false;
    this.safe = true;
    this.done = this.fx.look = 0;
    this.prey = prey;
    this.way = [];
    this.jobs = [];
    // Always the nearest one left, and round again while there are too few
    const from = h.pos.clone();
    let left: Enemy[] = [];
    for (let k = 0; k < Math.max(C.least, prey.length); k++) {
      const round = Math.floor(k / prey.length);
      if (!left.length) left = [...prey];
      const last = this.way.at(-1)?.who,
        who = left
          .filter(e => e !== last || left.length === 1)
          .reduce((a, b) => (b.pos.distanceToSquared(from) < a.pos.distanceToSquared(from) ? b : a));
      left.splice(left.indexOf(who), 1);
      const end = k === Math.max(C.least, prey.length) - 1,
        d = this.aim(who, from, round * 0.9, end ? C.past : C.through),
        side = new Vector3().crossVectors(d, UP),
        tilt = TILT[k % TILT.length],
        along = d.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(UP, Math.sin(tilt));
      this.way.push({ who, d, along, n: new Vector3().crossVectors(side, along).normalize(), at: who.rig.pos('spine_03', new Vector3()) });
      from.copy(who.pos).addScaledVector(d, C.through);
    }
    const z = this.way.at(-1)!;
    this.land.copy(z.who.pos).addScaledVector(z.d, C.past);
    w.level?.solve(this.land);
    this.yaw = Math.atan2(this.land.x - z.who.pos.x, this.land.z - z.who.pos.z);
    this.down = FIRST + this.way.length * C.each;
    this.over = this.down + C.land + C.silence;
    // everyone she goes to, and where she stood
    const all = [h.pos, this.land, ...prey.map(e => e.pos)],
      mid = (k: 'x' | 'z') => (Math.min(...all.map(p => p[k])) + Math.max(...all.map(p => p[k]))) / 2,
      at = new Vector3(mid('x'), 0, mid('z'));
    w.view = { at, wide: Math.max(...all.map(p => Math.hypot(p.x - at.x, p.z - at.z))) };
    h.target = this.way[0].who;
    h.perform(this, 0);
  }
  /** Straight on through him, or as close to that as there is floor behind him for far metres. */
  private aim(e: Enemy, from: Vector3, turn: number, far: number) {
    const w = this.world,
      d = e.pos.clone().sub(from).setY(0),
      yaw = (d.lengthSq() > 0.01 ? Math.atan2(d.x, d.z) : w.hero.yaw) + turn,
      p = new Vector3(),
      s = new Vector3();
    let best = -1e9;
    for (let k = 0; k <= 16; k++) {
      const a = yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.39;
      p.set(e.pos.x + Math.sin(a) * far, 0, e.pos.z + Math.cos(a) * far);
      s.copy(p);
      w.level?.solve(s);
      const near = Math.min(...w.enemies.map(x => (x.alive && x !== e ? x.pos.distanceTo(s) : 9)), 9),
        good = -s.distanceTo(p) - Math.max(0, 0.9 - near) * 2 - k * 0.02;
      if (good <= best) continue;
      best = good;
      d.set(Math.sin(a), 0, Math.cos(a));
      if (s.distanceTo(p) < 0.05 && near > 0.9) break;
    }
    return d;
  }
  step(h: Assassin, dt: number) {
    const w = this.world,
      t = (this.t += dt);
    h.runW = 0;
    if (t >= this.over + C.rise) return false;
    if (dt > 0 && t >= C.still && !this.free && t < this.over - 1e-6) w.still = true;
    if (t < FIRST) {
      const { who } = this.way[0];
      h.enter('cuts', 0.075);
      h.bank.sample('Sword_Dash', 0.15 * ease(Math.min(1, t / 0.26), 'inOut'), false, h.pose);
      h.turn(Math.atan2(who.pos.x - h.pos.x, who.pos.z - h.pos.z), 22 * Math.min(1, t / 0.1), dt);
      h.vel.multiplyScalar(Math.exp(-18 * dt));
      h.pos.addScaledVector(h.vel, dt);
      if (t >= C.gone && h.u.dissolve.value < 0.01) {
        this.fx.leave();
        w.puff(h.pos, 16);
      }
      h.u.dissolve.value = 1.05 * Math.min(1, Math.max(0, (t - C.gone) / C.fade));
      return true;
    }
    if (t < this.down) {
      const i = Math.min(this.way.length - 1, Math.floor((t - FIRST) / C.each + 1e-6)),
        p = this.way[i],
        k = Math.min(1, (t - FIRST) / C.each - i),
        [clip, at] = POSES[i % POSES.length];
      if (i !== this.i) {
        this.i = i;
        h.jump(p.who.pos.clone().addScaledVector(p.d, -C.through), Math.atan2(p.d.x, p.d.z));
      }
      h.pos.copy(p.who.pos).addScaledVector(p.d, C.through * (2 * k - 1));
      h.bank.sample(clip, at, false, h.pose);
      const seen = Math.abs(k - 0.5) * C.each <= C.shown / 2 + 1e-6;
      if (seen && h.u.dissolve.value > 0.5) {
        this.fx.line(p.at, p.along);
        w.sparks(p.at, 6);
        w.flash.position.copy(p.at);
        w.flash.color.set(0xbfd4ff);
        w.flash.intensity = 5;
        w.onEvent('flash', p.at, 1);
      } else if (!seen && h.u.dissolve.value < 0.5) this.fx.leave();
      h.u.dissolve.value = seen ? 0 : 1.05;
      return true;
    }
    const u = t - this.down;
    if (this.i < this.way.length) {
      this.i = this.way.length;
      h.jump(this.land, this.yaw);
      this.plan();
      w.onEvent('land', h.pos, 1);
    }
    h.enter('land', 0.05);
    h.vel.set(0, 0, 0);
    h.bank.sample(
      'Sword_Regular_C',
      u < C.land + C.silence
        ? 0.7 + 0.35 * ease(Math.min(1, u / C.land), 'out')
        : 1.05 + 0.9 * ease(Math.min(1, (u - C.land - C.silence) / C.rise), 'inOut'),
      false,
      h.pose,
    );
    h.u.dissolve.value = 1.05 * (1 - ease(Math.min(1, u / 0.09), 'out'));
    if (u > C.land && !this.free) this.work();
    if (t >= this.over - 1e-6 && !this.free) this.finish();
    return true;
  }
  /** What there is to do in the silence: every cut, and working out how they will all fall. */
  private plan() {
    const w = this.world,
      P = w.parts;
    if (!P) return;
    const falls = (this.falls = this.prey.filter(e => e.hp <= C.damage * e.weak && !(e.kind.yields && e.knees < KNEELS)));
    if (w.gore > 1)
      for (let round = 0; round < (falls.length <= C.twice ? 2 : 1); round++)
        for (const e of falls) {
          const p = this.way.filter(x => x.who === e)[round];
          if (!p) continue;
          this.jobs.push(() => {
            // each of them leaves a body besides what comes off
            if (falls.length + ++this.done > Q.parts) return;
            const cut = within(plane(p.at, p.n), p.at, p.along, 1.6, 1.6),
              push = p.d.clone().multiplyScalar(C.push),
              top = e.loose.length ? e.loose.reduce((a, b) => (b.body.mat.length > a.body.mat.length ? b : a)) : undefined;
            if ((top && P.cutLoose(top, cut, push)) || P.cut(e, cut, push)) w.onEvent('sever', p.at, 1, e);
          });
        }
  }
  private work() {
    const P = this.world.parts;
    if (this.jobs.length) {
      if (this.wait-- > 0) return;
      this.wait = C.pace - 1;
      this.jobs.shift()!();
      return;
    }
    const e = this.falls.find(e => !e.ready || e.loose.some(l => !l.stiff));
    if (e && P) P.prepare(e.ready ? e.loose.find(l => !l.stiff)! : e);
  }
  private finish() {
    const w = this.world;
    while (this.jobs.length) this.jobs.shift()!();
    this.free = true;
    this.safe = false;
    w.still = false;
    this.fx.look = C.look;
    for (const e of this.prey) {
      const p = this.way.filter(x => x.who === e).at(-1)!;
      e.hit({ dir: p.d, damage: C.damage, knock: C.push, bend: 1, clip: 'Hit_Chest', flash: 1 });
      w.bleed(p.at, p.d.clone().setY(0.25), 60, 3.6);
      if (w.gore) w.parts?.bleed?.spray(p.at, p.d.clone().setY(0.1), 8, 0.5);
    }
    this.fx.burn();
    w.shake += C.shake;
    w.onEvent('apart', w.hero.pos, 1);
  }
  end(h: Assassin) {
    h.u.dissolve.value = 0;
    this.world.still = false;
    if (!this.free) this.world.view = null;
    h.enter('loco', 0.13); // from deep down straight into a run
  }
}

export class Cuts implements Slot {
  readonly id = 'cuts';
  readonly name = 'Thousand Cuts';
  readonly key = 'KeyR';
  readonly icon = '<path d="M3 17 21 7M4 6l16 12M12 2l-2 20"/><path d="M2 12l20 1M6 21 19 3" opacity=".5"/>';
  readonly repeat = false;
  readonly pool = new Pool(1, C.again);
  readonly marks = { cuts: 'Time stands still', flash: 'Flash', land: 'Silence', apart: 'All fall apart' };
  readonly tune = CUTS;
  private world!: World;
  private flurry!: Flurry;
  private ghosts: { body: Object3D; fade: { value: number } }[] = [];
  private next = 0;
  /** s the camera still stays */ look = 0;
  private lines: { at: Vector3; along: Vector3; age: number; burn: number }[] = [];
  private mesh!: Mesh;
  readonly demo = {
    length: 3.4,
    play: (w: World, step: number) => {
      if (step === 24) w.press(this.id, { at: w.enemies[0].pos, who: null });
    },
  };
  init(w: World) {
    this.world = w;
    this.flurry = new Flurry(w, this);
    for (let i = 0; i < GHOSTS; i++) {
      const g = w.makeGhost();
      g.body.visible = false;
      // a hidden one does not even move its bones
      g.body.updateMatrixWorld = function (this: Object3D, force?: boolean) {
        if (this.visible) Object3D.prototype.updateMatrixWorld.call(this, force);
      };
      this.ghosts.push(g);
      w.scene.add(g.body);
    }
    // Each line is two strips across each other, so that it shows from everywhere: 3 points along it, 3 across
    const g = new BufferGeometry(),
      idx: number[] = [],
      uv = new Float32Array(LINES * 36);
    for (let i = 0; i < LINES * 2; i++)
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++) {
          const k = i * 9 + a * 3 + b;
          uv.set([b === 1 ? 1 : 0, a / 2 + i * 0.37], k * 2);
          if (a < 2 && b < 2) idx.push(k, k + 1, k + 3, k + 3, k + 1, k + 4);
        }
    g.setAttribute('position', new BufferAttribute(new Float32Array(LINES * 54), 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setAttribute('fade', new BufferAttribute(new Float32Array(LINES * 18), 1));
    g.setIndex(idx);
    this.mesh = new Mesh(g, ribbonMaterial([1.5, 2.1, 3.4]));
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = 5;
    w.scene.add(this.mesh);
  }
  reset() {
    this.lines = [];
    this.next = this.look = 0;
    for (const g of this.ghosts) {
      g.fade.value = 0;
      g.body.visible = false;
    }
  }
  /** Everybody within reach, but nobody who leaves her alone unless she means him */
  private prey(w: World, who?: Enemy | null) {
    return w.enemies.filter(
      e => e.alive && Math.hypot(e.pos.x - w.hero.pos.x, e.pos.z - w.hero.pos.z) <= C.reach && (e === who || !w.fight.peaceful(e)),
    );
  }
  can(w: World) {
    return !w.hero.casting && !w.hero.bound && this.prey(w).length > 0;
  }
  use(w: World, { who }: Aim) {
    const prey = this.prey(w, who);
    if (w.hero.casting || w.hero.bound || !prey.length) return false;
    w.hero.lay();
    this.flurry.start(w.hero, prey);
    w.onEvent('cuts', w.hero.pos, 1);
    return true;
  }
  /** An echo of her stays where she is. */
  leave() {
    const g = this.ghosts[this.next++ % GHOSTS];
    g.body.visible = true;
    this.world.poseGhost(g.body);
    g.fade.value = 1;
  }
  line(at: Vector3, along: Vector3) {
    this.lines.push({ at, along, age: 0, burn: -1 });
    if (this.lines.length > LINES) this.lines.shift();
  }
  /** They flash and are gone. */
  burn() {
    for (const l of this.lines) l.burn = 0;
  }
  step(w: World, dt: number) {
    if (w.still) dt = STEP; // hers
    if (this.look > 0 && (this.look -= dt) <= 0) w.view = null;
    for (const g of this.ghosts) if (g.fade.value > 0) g.fade.value = Math.max(0, g.fade.value - dt * C.ghost);
    for (const l of this.lines) {
      l.age += dt;
      if (l.burn >= 0) l.burn += dt;
    }
    if (this.lines.length) this.lines = this.lines.filter(l => l.burn < 0.16);
  }
  sync() {
    for (const g of this.ghosts) g.body.visible = g.fade.value > 0.01;
    this.mesh.visible = this.lines.length > 0;
    if (!this.mesh.visible) return;
    const { position: P, fade: F } = this.mesh.geometry.attributes,
      a = new Vector3(),
      b = new Vector3(),
      p = new Vector3();
    (F.array as Float32Array).fill(0);
    this.lines.forEach((l, i) => {
      const long = 1.7 * ease(Math.min(1, l.age / 0.05), 'out'),
        hot = l.burn >= 0 ? 2.6 * (1 - l.burn / 0.16) : 1.15 + 0.7 * Math.exp(-l.age * 14),
        thick = l.burn >= 0 ? 0.07 : 0.035;
      a.crossVectors(l.along, UP).normalize();
      b.crossVectors(l.along, a);
      [a, b].forEach((s, k) => {
        for (let x = 0; x < 9; x++) {
          const v = (i * 2 + k) * 9 + x,
            u = Math.floor(x / 3) - 1;
          p.copy(l.at)
            .addScaledVector(l.along, u * long)
            .addScaledVector(s, ((x % 3) - 1) * thick);
          P.setXYZ(v, p.x, p.y, p.z);
          F.setX(v, u ? 0 : hot);
        }
      });
    });
    P.needsUpdate = F.needsUpdate = true;
  }
}
