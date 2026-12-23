import { Group, Mesh, Object3D, PointLight, Quaternion, Scene, SkinnedMesh, Vector3 } from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Particles } from '../fx/Particles';
import { Ribbon } from '../fx/Ribbon';
import { BodyU, ghostMaterial } from '../fx/materials';
import { Assassin } from './Assassin';
import { Enemy } from './Enemy';
import type { Level } from './Level';
import { Skill, track } from './skill';
import { REACH, SEEK, SEVER } from './slash';
import { plane, type Pieces } from '../gore/Pieces';

export const DT = 1 / 120;
const v = new Vector3(), w = new Vector3(), UPV = new Vector3(0, 1, 0);

/** Fixed-step, seeded simulation: the same time always gives the same frame, which is what makes scrubbing possible. */
export class World {
  time = 0; stop = 0; shake = 0; kick = new Vector3(); smoke = new Particles('smoke', 260); blood = new Particles('blood', 700); spark = new Particles('spark', 260);
  slash = new Ribbon([.8, 1.25, 2.1], .1); throwTrail = new Ribbon([1.1, 1.9, 3.4], .2); flash = new PointLight(0xffffff, 0, 7, 1.8); knife: Object3D; ghost: Object3D; ghostFade: { value: number };
  private fired = new Set<string>(); private from = new Vector3(); private stuck = false; private seed = 1; private drip = 0; private lastTip = new Vector3(); cooldown = 0; vfx = true; onEvent = (_: string) => {}; /** Loose body parts */ parts?: Pieces; private cuts: (() => void)[] = []; private landed = false; private was = new Vector3(); private blowAt = -1;
  constructor(public scene: Scene, public hero: Assassin, public enemies: Enemy[], dagger: Object3D, ghostSrc: Object3D, private level?: Level) {
    const fx = new Group(); fx.name = 'fx'; this.knife = dagger; this.knife.visible = false;
    const g = ghostMaterial(); this.ghostFade = g.fade; this.ghost = clone(ghostSrc); this.ghost.traverse(o => { if ((o as Mesh).isMesh) { (o as Mesh).material = g.m; o.castShadow = o.receiveShadow = false; o.frustumCulled = false; o.renderOrder = 1; } });
    fx.add(this.smoke.mesh, this.blood.mesh, this.spark.mesh, this.slash.mesh, this.throwTrail.mesh, this.flash); scene.add(hero.group, hero.cloak.mesh, ...enemies.map(e => e.group), this.knife, this.ghost, fx);
  }
  private r() { this.seed = (this.seed * 48271) % 2147483647; return this.seed / 2147483647; }
  private rs(a = 1) { return (this.r() * 2 - 1) * a; }
  reset() {
    this.time = this.stop = this.shake = this.drip = this.cooldown = 0; this.seed = 20261; this.kick.set(0, 0, 0); this.fired.clear(); this.cuts = []; this.blowAt = -1; this.stuck = false; this.knife.visible = false; this.ghostFade.value = 0; this.flash.intensity = 0;
    for (const p of [this.smoke, this.blood, this.spark]) p.list = []; this.slash.clear(); this.throwTrail.clear(); this.parts?.reset(); this.enemies.forEach(e => e.reset()); this.hero.reset();
  }
  cast(e: Enemy, S: Skill) { if (this.hero.casting || !e.alive || this.cooldown > 0) return false; if (e.pos.distanceTo(this.hero.pos) > S.range) return false; this.fired.clear(); this.stuck = false; this.hero.cast(e, S); return true; }
  /** The basic attack, aimed at a point on the ground. */
  attack(at: Vector3) {
    const h = this.hero, to = at.clone().sub(h.pos).setY(0), yaw = to.lengthSq() > .01 ? Math.atan2(to.x, to.z) : h.yaw; let best = 1e9, e: Enemy | null = null;
    for (const x of this.enemies) { if (!x.alive) continue; const d = x.pos.clone().sub(h.pos).setY(0), l = d.length(); if (l > SEEK) continue; const off = Math.abs(Math.atan2(Math.sin(Math.atan2(d.x, d.z) - yaw), Math.cos(Math.atan2(d.x, d.z) - yaw))), near = x.pos.distanceTo(at); if (off > 1 && near > 1.2) continue; const k = near + l * .5; if (k < best) { best = k; e = x; } }
    return h.attack(e, yaw);
  }
  private once(n: string, at: number | undefined, t: number) { if (at !== undefined && t >= at && !this.fired.has(n)) { this.fired.add(n); this.onEvent(n); return true; } return false; }

  step(real = DT) {
    this.time += real; this.stop = Math.max(0, this.stop - real); const dt = this.stop > 0 ? 0 : real, h = this.hero, S = h.skill, fxdt = this.stop > 0 ? real * .3 : real; this.cooldown = Math.max(0, this.cooldown - real);
    const T = h.casting ? h.t + dt : -1, e = h.target;
    if (T >= 0 && e && T >= S.events.teleport && !this.fired.has('teleport')) { this.puff(h.pos, 12); h.teleport(); this.fired.add('teleport'); this.onEvent('teleport'); this.puff(h.pos, 26); this.slash.clear(); h.hasRight = true; this.knife.visible = false; this.stuck = false; }
    if (this.cuts.length) this.cuts.shift()!(); // one per step, during the freeze
    this.enemies.forEach(x => x.step(dt, real)); if (dt > 0) this.parts?.step(dt); h.step(dt); if (this.level && !h.casting) this.level.solve(h.pos);
    if (h.casting && e && dt > 0) this.skillEvents(e, h.t); if (h.swing && dt > 0) this.swingEvents(dt);
    if (this.knife.visible && e) this.fly(e, h.t);
    h.right.visible = h.hasRight;
    if (h.casting && h.t > S.events.teleport + .085 && h.t < S.events.contact + .015 && dt > 0) this.slash.push(h.tip(v, .14), h.tip(w, .345));
    if (h.casting && dt > 0) {
      const t = h.t, tip = h.tip(new Vector3()), sp = tip.clone().sub(this.lastTip).divideScalar(dt); this.lastTip.copy(tip);
      if (t > S.events.rip && t < S.events.rip + .11) { if (this.vfx) for (let i = 0; i < 5; i++) this.blood.emit({ x: h.tip(v, .15 + this.r() * .19), v: w.copy(sp).multiplyScalar(.1 + this.r() * .22).clampLength(0, 6).add(new Vector3(this.rs(.5), this.r() * .7, this.rs(.5))), life: .5 + this.r() * .5, s0: .008 + this.r() ** 2 * .03, s1: .008, g: 11, drag: 1.6, col: [.06 + this.r() * .16, .006, .005] }); }
      if (this.once('flick', S.events.flick, t) && this.vfx) for (let i = 0; i < 16; i++) this.blood.emit({ x: h.tip(v, .16 + this.r() * .18), v: w.copy(sp).multiplyScalar(.35 + this.r() * .5).clampLength(0, 5).add(new Vector3(this.rs(.35), this.rs(.35), this.rs(.35))), life: .6, s0: .008 + this.r() * .016, s1: .008, g: 11, col: [.06 + this.r() * .12, .006, .005] });
    }
    this.slash.step(fxdt); this.throwTrail.step(fxdt); this.smoke.step(fxdt); this.blood.step(fxdt); this.spark.step(fxdt);
    this.ghostFade.value = Math.max(0, this.ghostFade.value - fxdt * 2.1); this.flash.intensity *= Math.exp(-19 * real); this.shake *= Math.exp(-11 * real); this.kick.multiplyScalar(Math.exp(-10 * real));
    for (const x of this.enemies) if (x.debuff > 0 && x.alive) { this.drip -= fxdt; if (this.drip < 0) { this.drip = .055; x.wound(v); this.blood.emit({ x: v.add(w.set(this.rs(.05), this.rs(.05), this.rs(.03))), v: w.set(this.rs(.25), .1, this.rs(.25)), life: .9, s0: .017, s1: .011, g: 9, col: [.2, .004, .003] }); } }
  }
  /** The basic attack: a trail behind the blade, and whoever stands in its way. */
  private swingEvents(dt: number) {
    const h = this.hero, s = h.swing!, t = h.blowT, tip = h.tip(new Vector3()), hand = h.tip(new Vector3(), 0), fast = tip.clone().sub(this.was).divideScalar(dt); this.was.copy(tip);
    if (this.blowAt < 0 || t < this.blowAt) { this.landed = false; this.slash.clear(); this.onEvent('swing'); } this.blowAt = t; if (t >= s.trail[0] && t <= s.trail[1]) this.slash.push(h.tip(v, .1), h.tip(w, .345));
    if (this.landed || t < s.hit) return; this.landed = true; const f = h.forward(new Vector3()), way = fast.clone().normalize(), n = new Vector3().crossVectors(tip.clone().sub(hand), way).normalize(); let hits = 0;
    for (const e of this.enemies) {
      const d = e.pos.clone().sub(h.pos).setY(0), l = d.length(); if (!e.alive || l > REACH || d.dot(f) < Math.cos(s.arc * Math.PI / 180) * l) continue; hits++; d.normalize();
      const at = e.chest(new Vector3()), dead = e.hitSlash(d, s); at.y += Math.max(-.45, Math.min(.12, (n.dot(tip) - n.dot(at)) / (Math.abs(n.y) < .05 ? .05 : n.y))); // where the blade's plane crosses his middle
      this.bleed(at.clone().addScaledVector(d, -.12), way.clone().addScaledVector(d, .35), dead ? 80 : 26, dead ? 4.4 : 3.2); this.sparks(at.clone().addScaledVector(d, -.15), 5);
      if (dead) { const push = way.clone().multiplyScalar(s.drag).addScaledVector(d, .9); push.y = Math.max(push.y, -.4); this.cuts.push(() => { this.parts?.cut(e, plane(at, n), push); this.onEvent('sever'); }); this.stop = s.stop + SEVER; }
    }
    if (hits) { this.stop = Math.max(this.stop, s.stop); this.shake += s.shake; this.kick.copy(way).setY(0).multiplyScalar(s.shake * .9); this.onEvent('slash'); }
  }
  private skillEvents(e: Enemy, t: number) {
    const h = this.hero, S = h.skill, dir = h.forward(new Vector3());
    if (S.hold) e.hold = t < S.events.rip ? track(S.hold, t) : 0;
    if (this.once('release', S.events.release, t)) { h.right.getWorldPosition(this.from); h.hasRight = false; this.knife.visible = true; this.throwTrail.clear(); }
    if (this.once('dagger', S.events.release + S.flight, t)) { this.stuck = true; e.hitDagger(dir, S); this.stop = S.hitstop.dagger; this.shake += S.shake.dagger; this.bleed(e.chest(new Vector3()), dir.clone().negate(), 12, 2.6); this.sparks(e.chest(new Vector3()), 7); }
    if (this.once('vanish', S.events.vanish, t)) {
      this.ghost.position.copy(h.group.position); this.ghost.quaternion.copy(h.group.quaternion); const map: Record<string, Object3D> = {}; h.group.traverse(o => { if ((o as any).isBone) map[o.name] = o; });
      this.ghost.traverse(o => { const s = map[o.name]; if (s) { o.position.copy(s.position); o.quaternion.copy(s.quaternion); } }); this.ghost.updateMatrixWorld(true); this.ghostFade.value = 1; this.puff(h.pos, 20);
    }
    if (this.once('contact', S.events.contact, t)) {
      const p = e.wound(new Vector3()); e.hitBack(dir, S); this.shake += S.shake.contact; this.kick.copy(dir).multiplyScalar(.22);
      this.bleed(p, dir.clone().negate(), 40, 3.4); this.bleed(e.chest(new Vector3()), dir, 70, 5.5); this.sparks(p, 16); this.flash.position.copy(p).addScaledVector(dir, -.25).y += .1; this.flash.color.set(0xffb38a); this.flash.intensity = 1.9;
    }
    if (!this.fired.has('freeze') && t >= S.events.contact + (S.hitstop.sink ?? 0)) { this.fired.add('freeze'); this.stop = S.hitstop.contact; }
    if (this.once('twist', S.events.twist, t)) { const p = e.wound(new Vector3()); e.hitTwist(dir); this.stop = S.hitstop.twist ?? 0; this.shake += .07; this.bleed(p, dir.clone().negate().addScaledVector(UPV, .3), 26, 2.2); this.bleed(e.chest(new Vector3()), dir, 16, 2.4); }
    if (this.once('rip', S.events.rip, t)) { this.slash.clear(); e.hitRip(dir); this.shake += .05; this.bleed(e.wound(new Vector3()), dir.clone().negate().addScaledVector(UPV, .5), 18, 2.8); }
  }
  private fly(e: Enemy, t: number) {
    const S = this.hero.skill, to = e.chest(new Vector3()), k = this.stuck ? 1 : Math.min(1, Math.max(0, (t - S.events.release) / S.flight)), d = to.clone().sub(this.from).normalize(), p = this.knife;
    p.position.lerpVectors(this.from, to, k).addScaledVector(d, -.2); p.quaternion.setFromUnitVectors(UPV, d);
    if (!this.stuck) { p.quaternion.multiply(new Quaternion().setFromAxisAngle(UPV, t * 40)); const s = new Vector3().crossVectors(d, UPV).normalize().multiplyScalar(.035); this.throwTrail.push(p.position.clone().sub(s), p.position.clone().add(s)); }
  }
  private puff(at: Vector3, n: number) {
    if (!this.vfx) return;
    for (let i = 0; i < n; i++) { const a = this.r() * 6.283, y = this.r() * 1.6, sp = .4 + this.r() * 1.5, c = .035 + this.r() * .05; this.smoke.emit({ x: v.set(at.x + Math.cos(a) * .22, y + .08, at.z + Math.sin(a) * .22), v: w.set(Math.cos(a) * sp, .15 + this.r() * .7, Math.sin(a) * sp), life: .45 + this.r() * .6, s0: .3, s1: .8 + this.r() * .6, rot: this.r() * 6, spin: this.rs(1.6), drag: 3.6, alpha: .95, col: [c, c * 1.12, c * 1.5] }); }
    for (let i = 0; i < n * 1.4; i++) this.spark.emit({ x: v.set(at.x + this.rs(.3), this.r() * 1.7, at.z + this.rs(.3)), v: w.set(this.rs(1.4), .3 + this.r() * 1.6, this.rs(1.4)), life: .25 + this.r() * .5, s0: .017, s1: .004, drag: 2, col: [.7, 1.5, 3.2] });
  }
  private bleed(at: Vector3, dir: Vector3, n: number, sp: number) {
    if (!this.vfx) return;
    for (let i = 0; i < n; i++) { const k = .25 + this.r() ** 1.6 * 1.1, c = .045 + this.r() ** 2 * .2; this.blood.emit({ x: at, v: v.copy(dir).multiplyScalar(sp * k).add(w.set(this.rs(1.15), this.r() * 1.9 - .2, this.rs(1.15))), life: .45 + this.r() * .6, s0: .009 + this.r() ** 2 * .036, s1: .009, g: 11, drag: 1.3, col: [c, .006, .005] }); }
    for (let i = 0; i < n / 7; i++) this.smoke.emit({ x: at, v: v.copy(dir).multiplyScalar(sp * .35 * this.r()).add(w.set(this.rs(.4), this.r() * .4, this.rs(.4))), life: .3 + this.r() * .3, s0: .12, s1: .5, rot: this.r() * 6, drag: 4, alpha: .6, col: [.11, .004, .004] });
  }
  private sparks(at: Vector3, n: number) { if (this.vfx) for (let i = 0; i < n; i++) this.spark.emit({ x: at, v: v.set(this.rs(4.5), this.r() * 3.4, this.rs(4.5)), life: .1 + this.r() * .2, s0: .016, s1: .004, g: 7, drag: 2, col: [4, 2.3, 1.1] }); }
  sync() { this.hero.cloak.sync(); for (const p of [this.smoke, this.blood, this.spark]) p.sync(); this.slash.sync(); this.throwTrail.sync(); this.ghost.visible = this.ghostFade.value > .01; }
}
/** body: values for materials made with sharedUniforms. */
export const bindMaterials = (root: Object3D, f: (name: string) => any, body?: BodyU) => root.traverse(o => { const m = o as SkinnedMesh; if (m.isMesh) { if (body) m.userData.body = body; m.material = f((m.material as any).name); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; } });
