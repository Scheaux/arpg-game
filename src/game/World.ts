import { Group, Mesh, Object3D, PointLight, Quaternion, Scene, SkinnedMesh, Vector3 } from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Particles } from '../fx/Particles';
import { Ribbon } from '../fx/Ribbon';
import { BodyU, ghostMaterial } from '../fx/materials';
import { Assassin, RUN } from './Assassin';
import { Enemy } from './Enemy';
import { Fall, HURT } from './fall';
import { FEED as BITE, Feed } from './feed';
import { Hunger } from './hunger';
import { FIGHT, Fight } from './fight';
import type { Level } from './Level';
import type { Fate } from './mark';
import type { LineId } from '../story/lines';
import { holds, met, sever } from './limbs';
import { Skill } from './skill';
import { REACH, SEEK, SEVER, THROUGH } from './slash';
import { fan, plane, within, type Pieces } from '../gore/Pieces';
import { makeSkills } from './skills';
import type { Aim, Slot } from './skills/slot';

export const DT = 1 / 120;
/** s a key press waits until it is possible */
const PATIENT = 0.2;
/** Running to somebody: how close the first blow begins, m; how long without getting closer until she gives up, and how long a button is down until it counts as held, s */
const NEAR = 1.9,
  STUCK = 0.5,
  HELD = 0.2;
/** She is running to somebody to strike him. */
interface Chase {
  who: Enemy;
  best: number;
  stuck: number;
  age: number;
  held: boolean;
  side: number;
}
const v = new Vector3(),
  w = new Vector3(),
  UPV = new Vector3(0, 1, 0);

/** Fixed-step, seeded simulation: the same time always gives the same frame, which is what makes scrubbing possible. */
/** What E does right now. */
export interface Offer {
  text: string;
  go(): void;
}
export class World {
  /** 2: cuts and blood, 1: blood only, 0: neither. */ gore = 2;
  time = 0;
  stop = 0;
  shake = 0;
  kick = new Vector3();
  smoke = new Particles('smoke', 260);
  blood = new Particles('blood', 700);
  spark = new Particles('spark', 260);
  slash = new Ribbon([0.8, 1.25, 2.1], 0.1);
  throwTrail = new Ribbon([1.1, 1.9, 3.4], 0.2);
  flash = new PointLight(0xffffff, 0, 7, 1.8);
  knife: Object3D;
  ghost: Object3D;
  ghostFade: { value: number };
  private fired = new Set<string>();
  private from = new Vector3();
  private stuck = false;
  private seed = 1;
  private drip = 0;
  vfx = true;
  /** Something happened: what, where, how hard from 0 to 1, and which of them, if it is one of them. For the marks on the Timeline, the sound and the checks. The place is only good until the call returns */
  onEvent = (_name: string, _at: Vector3, _power: number, _who?: Enemy) => {};
  /** A skill has made somebody her target */ onTake = (_: Enemy) => {};
  /** Somebody says something, or she reads it */ onSay = (_: LineId, _who?: Enemy) => {};
  /** Somebody with a name was on his knees, and this is what became of him */ onFate = (_: Fate, _who: Enemy) => {};
  /** Whatever else goes on in this place: the scripts in src/story */ readonly scenes: {
    step(w: World, dt: number): void;
    reset(): void;
    sync?(): void;
    /** Once everybody else stands where he begins */ late?(): void;
  }[] = [];
  /** How many have got away from her */ escaped = 0;
  readonly hunger = new Hunger();
  readonly feed: Feed = new Feed(this);
  private bite = (): Offer | undefined => {
    const who = this.hunger.on && this.feed.prey();
    return who ? { text: 'Feed', go: () => this.feed.start(who) } : undefined;
  };
  /** What E would do right now, the first one that says something. The place she is in adds to it */
  readonly offers: (() => Offer | undefined)[] = [];
  offer() {
    if (this.hero.down || this.hero.casting) return;
    for (const f of this.offers) {
      const o = f();
      if (o) return o;
    }
  }
  readonly skills: Slot[] = makeSkills();
  /** The key press that is still waiting */ private want?: { slot: Slot; aim: Aim; left: number };
  chase?: Chase;
  /** She could not get to him. No second try before the button is let go */ private barred?: Enemy;
  /** Loose body parts */ parts?: Pieces;
  private cuts: (() => void)[] = [];
  /** Time stands still for everything but her */ still = false;
  /** The camera shows all of this: its middle, and how far out it reaches */ view: { at: Vector3; wide: number } | null = null;
  /** How dark it is, 0..1: somebody has put out the light */ dim = 0;
  /** Her knives have been taken from her */ bare = false;
  /** Where the camera looks and from where, if not as always. soft: it goes there instead of cutting to it */ shot?: {
    at: Vector3;
    off: Vector3;
    fov: number;
    soft?: boolean;
  };
  readonly fight = new Fight();
  private fall = new Fall(this);
  /** The picture reddens: 0..1 */ pain = 0;
  private landed = false;
  private was = new Vector3();
  private blowAt = -1;
  /** Who else is there. The same list all the time, for all who look into it */ readonly enemies: Enemy[] = [];
  level?: Level;
  /** Everything that is only there for as long as she is in this place: its people, what they carry, what the story puts there */
  here = new Group();
  constructor(
    public scene: Scene,
    public hero: Assassin,
    dagger: Object3D,
    private ghostSrc: Object3D,
  ) {
    const fx = new Group();
    fx.name = 'fx';
    this.knife = dagger;
    this.knife.visible = false;
    const g = this.makeGhost();
    this.ghost = g.body;
    this.ghostFade = g.fade;
    fx.add(this.smoke.mesh, this.blood.mesh, this.spark.mesh, this.slash.mesh, this.throwTrail.mesh, this.flash);
    scene.add(hero.group, hero.cloak.mesh, this.knife, this.ghost, fx);
    for (const s of this.skills) s.init?.(this);
    hero.group.traverse(o => this.hers.add(o));
    this.leave();
  }
  /** She comes to a place. After leave(), and with here already in the scene */
  enter(enemies: Enemy[], level?: Level) {
    this.level = level;
    this.enemies.push(...enemies);
    this.here.add(...enemies.map(e => e.group));
    for (const e of enemies) {
      e.onVoice = n => this.onEvent(n, e.pos, 1, e);
      this.soles.set(e, (n, at) => this.onEvent(n, at, 1, e));
    }
  }
  /** Nothing of the place she was in is left, and she is as she always begins. here is gone as well, whoever calls this puts a new one there */
  leave() {
    const { hero: h, hunger, fight, feed } = this;
    this.scenes.length = fight.minds.length = 0;
    if (this.enemies.length) this.reset();
    this.enemies.length = 0;
    this.offers.splice(0, this.offers.length, this.bite);
    this.soles.clear();
    this.level = undefined;
    this.onFate = () => {};
    this.shot = undefined;
    this.view = null;
    this.dim = 0;
    this.bare = this.still = false;
    hunger.on = false;
    hunger.left = hunger.start = hunger.gain = 0;
    fight.guards.truce = fight.guards.warned = false;
    feed.reach = BITE.reach;
    h.after = dt => feed.pose(dt);
    h.hasLeft = true;
    const more: Object3D[] = [];
    h.group.traverse(o => this.hers.has(o) || more.push(o));
    for (const o of more) o.removeFromParent();
  }
  /** What she consists of and always has with her */ private hers = new Set<Object3D>();
  private clatter = (at: Vector3, power: number) => this.onEvent('clatter', at, power);
  private soles = new Map<Enemy, (what: string, at: Vector3) => void>();
  /** Whose feet can be heard: whoever walks, and is not in the middle of something else. */
  private walk() {
    const h = this.hero;
    h.feet.step(
      h,
      h.runW > 0.3 && !h.act && !h.casting && !h.swing,
      (n, at) => n === 'step' && this.onEvent(n, at, Math.min(1, h.vel.length() / RUN)),
    );
    for (const e of this.enemies) e.feet.step(e, e.alive && !e.crawls && e.runW > 0.3 && e.strike < 0, this.soles.get(e)!);
  }
  private r() {
    this.seed = (this.seed * 48271) % 2147483647;
    return this.seed / 2147483647;
  }
  private rs(a = 1) {
    return (this.r() * 2 - 1) * a;
  }
  reset() {
    this.time = this.stop = this.shake = this.drip = this.pain = 0;
    this.escaped = 0;
    this.hunger.reset();
    this.feed.reset();
    this.fight.reset();
    for (const s of this.scenes) s.reset();
    this.seed = 20261;
    this.kick.set(0, 0, 0);
    this.fired.clear();
    this.cuts = [];
    this.want = this.chase = this.barred = undefined;
    this.still = false;
    this.view = null;
    this.blowAt = -1;
    this.stuck = false;
    this.knife.visible = false;
    this.ghostFade.value = 0;
    this.flash.intensity = 0;
    for (const p of [this.smoke, this.blood, this.spark]) p.list = [];
    this.slash.clear();
    this.throwTrail.clear();
    this.parts?.reset();
    this.enemies.forEach(e => e.reset());
    this.beware();
    this.hero.reset();
    for (const s of this.skills) {
      s.pool.reset();
      s.reset();
    }
    for (const s of this.scenes) s.late?.();
  }
  /** Asks for a skill. It is tried on every step until it works or PATIENT is over; the newest press wins. held: the key was down already, which never pushes another press aside. */
  press(id: string, aim: Aim, held = false) {
    const slot = this.skills.find(s => s.id === id);
    if (!slot || (this.bare && id !== 'shadow') || (held && this.want && this.want.slot !== slot)) return;
    this.want = { slot, aim: { at: aim.at.clone(), who: aim.who }, left: PATIENT };
  }
  private grant(real: number) {
    for (const s of this.skills) s.pool.step(real); // also during the freeze of a hit
    const w = this.want;
    if (!w) return;
    if (w.slot.pool.left && w.slot.use(this, w.aim)) {
      w.slot.pool.spend();
      this.chase = undefined;
    } else if ((w.left -= real) > 1e-6) return;
    this.want = undefined;
  }
  /** Whom she has to watch out for: that decides how she stands. */
  beware() {
    this.hero.poise.foe = this.nearest(this.hero.pos)?.pos ?? null;
  }
  /** The living enemy closest to a point. Not somebody who leaves her alone. */
  nearest(at: Vector3) {
    let e: Enemy | null = null;
    for (const x of this.enemies) if (x.alive && (!e || x.pos.distanceTo(at) < e.pos.distanceTo(at)) && !this.fight.peaceful(x)) e = x;
    return e;
  }
  cast(e: Enemy, S: Skill) {
    if (this.hero.casting || this.hero.bound || !e.alive) return false;
    if (e.pos.distanceTo(this.hero.pos) > S.range) return false;
    this.fired.clear();
    this.stuck = false;
    this.hero.cast(e, S);
    return true;
  }
  /** The basic attack, aimed at a point on the ground, or at somebody. Returns whom it is meant for. */
  attack(at: Vector3, who: Enemy | null = null) {
    const h = this.hero;
    if (this.bare) return null;
    if (h.casting) {
      const t = h.target!,
        e = who?.alive && who.pos.distanceTo(t.pos) < 2.2 ? who : t;
      h.attack(e, h.yaw);
      return e;
    } // remembered for after the teleport
    if (who?.alive && (who === this.chase?.who || who.pos.distanceTo(h.pos) > SEEK)) return this.runTo(who);
    this.chase = undefined;
    const { e, yaw } = this.choose(at, who);
    h.attack(e, yaw, h.bound ? () => this.choose(at, who) : undefined);
    return e;
  }
  /** Out of reach: she runs up to him first. */
  private runTo(who: Enemy) {
    const c = this.chase;
    if (c?.who === who) {
      if (c.age > HELD) c.held = true;
      return who;
    }
    if (this.barred === who) return null;
    this.barred = undefined;
    this.chase = { who, best: 1e9, stuck: 0, age: 0, held: false, side: 0 };
    return who;
  }
  /** The button is up. A click is carried through, holding is over. */
  release() {
    this.barred = undefined;
    if (this.chase?.held) this.chase = undefined;
  }
  private stepChase(dt: number) {
    const h = this.hero,
      c = this.chase;
    h.drive.set(0, 0, 0);
    if (!c) return;
    c.age += dt;
    if (!c.who.alive || h.wish.lengthSq() > 0.1 || h.casting) {
      this.chase = undefined;
      return;
    }
    const d = c.who.pos.distanceTo(h.pos);
    if (d <= NEAR && !h.busy) {
      this.chase = undefined;
      h.attack(c.who, h.yaw);
      return;
    }
    if (d < c.best - 0.02) {
      c.best = d;
      c.stuck = 0;
    } else if (!h.busy && (c.stuck += dt) > STUCK) {
      this.chase = undefined;
      this.barred = c.who;
      return;
    }
    const [yaw, side] = this.level?.way(h.pos, c.who.pos, c.side) ?? [Math.atan2(c.who.pos.x - h.pos.x, c.who.pos.z - h.pos.z), 0];
    c.side = side;
    h.drive.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(RUN);
  }
  private choose(at: Vector3, who: Enemy | null): { e: Enemy | null; yaw: number } {
    const h = this.hero;
    if (who?.alive && who.pos.distanceTo(h.pos) <= SEEK) {
      return { e: who, yaw: h.yaw };
    }
    if (who) at = who.pos;
    const to = at.clone().sub(h.pos).setY(0),
      yaw = to.lengthSq() > 0.01 ? Math.atan2(to.x, to.z) : h.yaw;
    let best = 1e9,
      e: Enemy | null = null;
    for (const x of this.enemies) {
      if (!x.alive || this.fight.peaceful(x)) continue; // whoever leaves her alone has to be pointed at
      const d = x.pos.clone().sub(h.pos).setY(0),
        l = d.length();
      if (l > SEEK) continue;
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(d.x, d.z) - yaw), Math.cos(Math.atan2(d.x, d.z) - yaw))),
        near = x.pos.distanceTo(at);
      if (off > 1 && near > 1.2) continue;
      const k = near + l * 0.5;
      if (k < best) {
        best = k;
        e = x;
      }
    }
    return { e, yaw };
  }
  private once(n: string, at: number | undefined, t: number, where = this.hero.pos) {
    if (at !== undefined && t >= at && !this.fired.has(n)) {
      this.fired.add(n);
      this.onEvent(n, where, 1);
      return true;
    }
    return false;
  }

  step(real = DT) {
    this.time += real;
    this.grant(real);
    this.stop = Math.max(0, this.stop - real);
    const dt = this.stop > 0 ? 0 : real,
      h = this.hero,
      S = h.skill,
      still = this.still,
      fxdt = this.stop > 0 ? real * 0.3 : real,
      rest = still ? 0 : fxdt; // for whatever is not hers
    const T = h.casting ? h.t + dt : -1,
      e = h.target;
    if (T >= 0 && e && T >= S.events.teleport && !this.fired.has('teleport')) {
      this.puff(h.pos, 12);
      h.teleport(p => this.level?.solve(p));
      this.fired.add('teleport');
      this.onEvent('teleport', h.pos, 1);
      this.puff(h.pos, 26);
      this.slash.clear();
      h.hasRight = true;
      this.knife.visible = false;
      this.stuck = false;
    }
    this.hunger.step(still ? 0 : dt);
    for (const x of this.enemies) x.against = this.hunger.deals;
    if (this.cuts.length) this.cuts.shift()!(); // one per step, during the freeze
    if (!still) this.fight.step(this, dt);
    if (!still) this.enemies.forEach(x => x.step(dt, real));
    if (dt > 0 && !still) {
      this.parts?.step(dt);
      for (const x of this.enemies) for (const k in x.held) x.held[k].step(dt, this.clatter);
    }
    this.stepChase(dt);
    if (h.hp < HURT.health && !h.down && (h.sound += dt) > HURT.rest) h.hp = Math.min(HURT.health, h.hp + HURT.heal * dt);
    this.pain *= Math.exp(-5 * real);
    this.beware();
    h.step(dt);
    if (dt > 0 && !still) this.walk();
    if (this.level && !h.casting && !h.act?.lifted) this.level.solve(h.pos);
    if (h.casting && e && dt > 0) this.skillEvents(e, h.t);
    if (h.swing && dt > 0) this.swingEvents(dt);
    if (this.knife.visible && e) this.fly(e, h.t);
    for (const s of this.scenes) s.step(this, still ? 0 : dt);
    for (const s of this.skills) s.step(this, still ? 0 : dt);
    h.right.visible = h.hasRight && !this.bare;
    h.left.visible = h.hasLeft && !this.bare;
    this.slash.step(fxdt);
    this.throwTrail.step(rest);
    this.smoke.step(still ? fxdt * 0.1 : fxdt);
    this.blood.step(rest);
    this.spark.step(still ? fxdt * 0.1 : fxdt);
    this.ghostFade.value = Math.max(0, this.ghostFade.value - fxdt * 2.1);
    this.flash.intensity *= Math.exp(-19 * real);
    this.shake *= Math.exp(-11 * real);
    this.kick.multiplyScalar(Math.exp(-10 * real));
    for (const x of this.enemies)
      if (x.debuff > 0 && x.alive) {
        this.drip -= rest;
        if (this.drip < 0 && this.gore && !still) {
          this.drip = 0.055;
          x.wound(v);
          this.blood.emit({
            x: v.add(w.set(this.rs(0.05), this.rs(0.05), this.rs(0.03))),
            v: w.set(this.rs(0.25), 0.1, this.rs(0.25)),
            life: 0.9,
            s0: 0.017,
            s1: 0.011,
            g: 9,
            col: [0.2, 0.004, 0.003],
          });
        }
      }
  }
  /** One of them strikes her. */
  wound(dir: Vector3, damage: number, by: Enemy) {
    const h = this.hero;
    if (h.safe) return;
    const at = h.rig.pos('spine_03', new Vector3()).addScaledVector(dir, -0.14);
    if (by.crawls) at.y *= 0.45;
    this.stop = Math.max(this.stop, HURT.stop);
    this.shake += HURT.shake;
    this.pain = Math.min(1, this.pain + 0.55);
    this.kick.addScaledVector(dir, HURT.shake * 0.8);
    this.bleed(at, dir, 14, 2.2);
    this.onEvent('hurt', at, Math.min(1, damage / FIGHT.damage));
    if (h.hurt(dir, damage * this.hunger.takes, by.crawls ? 'Hit_Chest' : 'Hit_Head')) {
      this.chase = this.want = undefined;
      this.fall.start(h);
    }
  }
  /** She stands in something that burns: no blow, but it adds up. */
  scorch(damage: number) {
    const h = this.hero;
    h.hp = Math.max(0, h.hp - damage * this.hunger.takes);
    h.sound = 0;
    this.pain = Math.max(this.pain, 0.4);
    if (h.hp > 0) return;
    this.chase = this.want = undefined;
    this.fall.start(h);
  }
  /** Somebody else kills one of them with one blow, across n. */
  cleave(e: Enemy, dir: Vector3, n: Vector3) {
    const at = e.chest(new Vector3());
    if (!e.hit({ dir, damage: e.maxHp * 9, knock: 1.4, bend: 1, clip: 'Hit_Chest', flat: true })) return;
    this.bleed(at, dir.clone().setY(0.3), 50, 3.6);
    if (this.gore) this.parts?.bleed?.spray(at, dir, 8, 0.5);
    this.onEvent('slash', at, 1);
    if (this.gore > 1)
      this.cuts.push(() => {
        this.parts?.cut(e, within(plane(at, n), at, dir, 1.4, 1.4), dir.clone().multiplyScalar(2.2).setY(0.8));
        this.onEvent('sever', at, 1, e);
      });
  }
  /** She gets up, and whoever stands around her is thrown back. */
  rise() {
    const h = this.hero;
    this.puff(h.pos, 40);
    this.shake += 0.1;
    for (const e of this.enemies) {
      const d = e.pos.clone().sub(h.pos).setY(0),
        l = d.length();
      if (e.alive && l < HURT.clear)
        e.hit({
          dir: l > 0.01 ? d.divideScalar(l) : e.forward(d).negate(),
          damage: 0,
          knock: 10,
          bend: 1.4,
          clip: 'Hit_Chest',
          flash: 0.3,
        });
    }
    this.onEvent('rise', h.pos, 1);
  }
  /** Damage to one of his limbs, which comes off once it has had enough. at and n: where the blade goes through him. */
  maim(e: Enemy, i: number, damage: number, at: Vector3, n: Vector3, push: Vector3) {
    if (i < 0 || !e.alive || e.lost[i] || e.kind.yields) return; // whoever has a name is cut apart by the last blow only
    e.wear[i] += damage * e.weak;
    if (e.wear[i] < holds(i) || this.gore < 2 || !this.parts) return;
    this.stop = Math.max(this.stop, 0.05);
    this.cuts.push(() => {
      if (!e.alive || e.lost[i] || !sever(this.parts!, e, i, at, n, push)) return;
      this.onEvent('limb', at, 1);
      if (e.helpless || e.kind.mortal)
        e.hit({ dir: push.clone().setY(0).normalize(), damage: e.maxHp, knock: 0.3, bend: 0.5, clip: 'Hit_Chest' });
    });
  }
  /** The basic attack: a trail behind the blade, and whoever stands in its way. */
  private swingEvents(dt: number) {
    const h = this.hero,
      s = h.swing!,
      t = h.blowT,
      tip = h.tip(new Vector3()),
      hand = h.tip(new Vector3(), 0),
      fast = tip.clone().sub(this.was).divideScalar(dt);
    this.was.copy(tip);
    if (this.blowAt < 0 || t < this.blowAt) {
      this.landed = false;
      this.slash.clear();
      this.onEvent('swing', h.pos, 1);
    }
    this.blowAt = t;
    if (t >= s.trail[0] && t <= s.trail[1]) this.slash.push(h.tip(v, 0.1), h.tip(w, 0.345));
    if (this.landed || t < s.hit) return;
    this.landed = true;
    const f = h.forward(new Vector3()),
      way = fast.clone().normalize(),
      n = new Vector3().crossVectors(tip.clone().sub(hand), way).normalize();
    let hits = 0,
      worst = 0;
    for (const e of this.enemies) {
      const d = e.pos.clone().sub(h.pos).setY(0),
        l = d.length();
      if (!e.alive || l > REACH || d.dot(f) < Math.cos((s.arc * Math.PI) / 180) * l) continue;
      d.normalize();
      if (e.catches(d)) {
        // steel on steel: it hardly reaches him, and she has not lost anything but this blow
        const at = tip.clone().lerp(e.chest(new Vector3()), 0.5);
        e.hit({ dir: d, damage: s.damage * 0.2, knock: 0.9, bend: 0.25, clip: 'Hit_Chest', flash: 0.2 });
        this.sparks(at, 22);
        this.flash.position.copy(at);
        this.flash.color.set(0xffd9a0);
        this.flash.intensity = 2.4;
        this.stop = Math.max(this.stop, 0.04);
        this.shake += 0.05;
        this.onEvent('block', at, 1, e);
        continue;
      }
      hits++;
      const at = e.chest(new Vector3()),
        dead = e.hit({
          dir: d,
          damage: s.damage,
          knock: s.knock,
          bend: s.bend,
          clip: s.arc > 60 ? 'Hit_Head' : 'Hit_Chest',
          shake: s.stop * 9,
        });
      at.y += Math.max(-0.45, Math.min(0.12, (n.dot(tip) - n.dot(at)) / (Math.abs(n.y) < 0.05 ? 0.05 : n.y))); // where the blade's plane crosses his middle
      this.bleed(at.clone().addScaledVector(d, -0.12), way.clone().addScaledVector(d, 0.35), dead ? 80 : 26, dead ? 4.4 : 3.2);
      this.sparks(at.clone().addScaledVector(d, -0.15), 5);
      if (this.gore) this.parts?.bleed?.spray(at, way.clone().addScaledVector(d, 0.8), dead ? 12 : 3, dead ? 0.55 : 0.3);
      worst = Math.max(worst, dead ? 1 : Math.min(1, s.damage / 100));
      if (dead) {
        const push = way.clone().multiplyScalar(s.drag).addScaledVector(d, 0.9);
        push.y = Math.max(push.y, -0.4);
        const cut = fan(plane(at, n), at.clone().addScaledVector(d, -l), f, l + THROUGH, 1.48);
        if (this.gore > 1)
          this.cuts.push(() => {
            this.parts?.cut(e, cut, push);
            this.onEvent('sever', at, 1, e);
          });
        this.stop = s.stop + SEVER;
      } else this.maim(e, met(e, way), s.damage, at, n, way.clone().multiplyScalar(s.drag).addScaledVector(d, 0.9));
    }
    if (hits) {
      this.stop = Math.max(this.stop, s.stop);
      this.shake += s.shake;
      this.kick
        .copy(way)
        .setY(0)
        .multiplyScalar(s.shake * 0.9);
      this.onEvent('slash', tip, worst);
      this.flash.position.copy(tip).addScaledVector(f, -0.2);
      this.flash.color.set(0xffb38a);
      this.flash.intensity = s.shake * 11;
    }
  }
  private skillEvents(e: Enemy, t: number) {
    const h = this.hero,
      S = h.skill,
      dir = h.forward(new Vector3());
    if (this.once('release', S.events.release, t)) {
      e.mark(dir);
      h.right.getWorldPosition(this.from);
      h.hasRight = false;
      this.knife.visible = true;
      this.throwTrail.clear();
    }
    if (this.once('dagger', S.events.release + S.flight, t, e.pos)) {
      this.stuck = true;
      e.hit({ dir, damage: S.damage, knock: 1.1, bend: S.flinch, clip: 'Hit_Chest', flash: 0.8, open: [S.debuff, S.exposed] });
      this.stop = S.hitstop;
      this.shake += S.shake;
      this.bleed(e.wound(new Vector3()), dir.clone().negate(), 12, 2.6);
      this.sparks(e.wound(new Vector3()), 7);
    }
    if (this.once('vanish', S.events.vanish, t)) {
      this.leaveGhost();
      this.puff(h.pos, 20);
    }
  }
  private fly(e: Enemy, t: number) {
    const S = this.hero.skill,
      to = e.wound(new Vector3()),
      k = this.stuck ? 1 : Math.min(1, Math.max(0, (t - S.events.release) / S.flight)),
      d = to.clone().sub(this.from).normalize(),
      p = this.knife;
    p.position.lerpVectors(this.from, to, k).addScaledVector(d, -0.2);
    p.quaternion.setFromUnitVectors(UPV, d);
    if (!this.stuck) {
      p.quaternion.multiply(new Quaternion().setFromAxisAngle(UPV, t * 40));
      const s = new Vector3().crossVectors(d, UPV).normalize().multiplyScalar(0.035);
      this.throwTrail.push(p.position.clone().sub(s), p.position.clone().add(s));
    }
  }
  /** An echo of her stays where she is right now, and fades. */
  leaveGhost() {
    this.poseGhost(this.ghost);
    this.ghostFade.value = 1;
  }
  makeGhost() {
    const { m, fade } = ghostMaterial(),
      body = clone(this.ghostSrc);
    body.traverse(o => {
      if ((o as Mesh).isMesh) {
        (o as Mesh).material = m;
        o.castShadow = o.receiveShadow = false;
        o.frustumCulled = false;
        o.renderOrder = 1;
      }
    });
    const worn = this.hero.cloak.echo?.(m);
    if (worn) body.add((body.userData.worn = worn));
    return { body, fade };
  }
  poseGhost(ghost: Object3D) {
    const h = this.hero;
    ghost.position.copy(h.group.position);
    ghost.quaternion.copy(h.group.quaternion);
    const map: Record<string, Object3D> = {};
    h.group.traverse(o => {
      if ((o as any).isBone || (o as any).isSkinnedMesh) map[o.name] = o;
    });
    ghost.traverse(o => {
      const s = map[o.name];
      if ((s as any)?.isSkinnedMesh) o.visible = s.visible;
      else if (s) {
        o.position.copy(s.position);
        o.quaternion.copy(s.quaternion);
      }
    });
    ghost.updateMatrixWorld(true);
    if (ghost.userData.worn) h.cloak.freeze!(ghost.userData.worn, ghost);
  }
  /** Smoke and blue sparks around a point on the ground. */
  puff(at: Vector3, n: number) {
    if (!this.vfx) return;
    for (let i = 0; i < n; i++) {
      const a = this.r() * 6.283,
        y = this.r() * 1.6,
        sp = 0.4 + this.r() * 1.5,
        c = 0.035 + this.r() * 0.05;
      this.smoke.emit({
        x: v.set(at.x + Math.cos(a) * 0.22, y + 0.08, at.z + Math.sin(a) * 0.22),
        v: w.set(Math.cos(a) * sp, 0.15 + this.r() * 0.7, Math.sin(a) * sp),
        life: 0.45 + this.r() * 0.6,
        s0: 0.3,
        s1: 0.8 + this.r() * 0.6,
        rot: this.r() * 6,
        spin: this.rs(1.6),
        drag: 3.6,
        alpha: 0.95,
        col: [c, c * 1.12, c * 1.5],
      });
    }
    for (let i = 0; i < n * 1.4; i++)
      this.spark.emit({
        x: v.set(at.x + this.rs(0.3), this.r() * 1.7, at.z + this.rs(0.3)),
        v: w.set(this.rs(1.4), 0.3 + this.r() * 1.6, this.rs(1.4)),
        life: 0.25 + this.r() * 0.5,
        s0: 0.017,
        s1: 0.004,
        drag: 2,
        col: [0.7, 1.5, 3.2],
      });
  }
  /** n drops thrown along dir at about sp m/s. */
  bleed(at: Vector3, dir: Vector3, n: number, sp: number) {
    if (!this.vfx || !this.gore) return;
    for (let i = 0; i < n; i++) {
      const k = 0.25 + this.r() ** 1.6 * 1.1,
        c = 0.045 + this.r() ** 2 * 0.2;
      this.blood.emit({
        x: at,
        v: v
          .copy(dir)
          .multiplyScalar(sp * k)
          .add(w.set(this.rs(1.15), this.r() * 1.9 - 0.2, this.rs(1.15))),
        life: 0.45 + this.r() * 0.6,
        s0: 0.009 + this.r() ** 2 * 0.036,
        s1: 0.009,
        g: 11,
        drag: 1.3,
        col: [c, 0.006, 0.005],
      });
    }
    for (let i = 0; i < n / 7; i++)
      this.smoke.emit({
        x: at,
        v: v
          .copy(dir)
          .multiplyScalar(sp * 0.35 * this.r())
          .add(w.set(this.rs(0.4), this.r() * 0.4, this.rs(0.4))),
        life: 0.3 + this.r() * 0.3,
        s0: 0.12,
        s1: 0.5,
        rot: this.r() * 6,
        drag: 4,
        alpha: 0.6,
        col: [0.11, 0.004, 0.004],
      });
  }
  sparks(at: Vector3, n: number) {
    if (this.vfx)
      for (let i = 0; i < n; i++)
        this.spark.emit({
          x: at,
          v: v.set(this.rs(4.5), this.r() * 3.4, this.rs(4.5)),
          life: 0.1 + this.r() * 0.2,
          s0: 0.016,
          s1: 0.004,
          g: 7,
          drag: 2,
          col: [4, 2.3, 1.1],
        });
  }
  sync() {
    this.hero.cloak.sync();
    for (const p of [this.smoke, this.blood, this.spark]) p.sync();
    this.slash.sync();
    this.throwTrail.sync();
    this.ghost.visible = this.ghostFade.value > 0.01;
    for (const s of this.skills) s.sync?.(this);
    for (const m of this.fight.minds) m.sync?.();
    for (const s of this.scenes) s.sync?.();
  }
}
/** body: values for materials made with sharedUniforms. */
export const bindMaterials = (root: Object3D, f: (name: string) => any, body?: BodyU) =>
  root.traverse(o => {
    const m = o as SkinnedMesh;
    if (m.isMesh) {
      if (body) m.userData.body = body;
      m.material = f((m.userData.part = (m.material as any).name));
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
    }
  });
