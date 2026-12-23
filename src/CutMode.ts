import { PerspectiveCamera, Vector2, Vector3 } from 'three/webgpu';
import type { Enemy } from './game/Enemy';
import type { Pieces } from './gore/Pieces';
import type { Cut } from './gore/slice';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T, SVG = 'http://www.w3.org/2000/svg';
/** Test mode: drag a line across a thrall and he splits there. The other mouse button turns the camera, the wheel zooms, a click looks at another thrall. */
export class CutMode {
  /** What the camera looks at. */ spot = new Vector3(); active = false; private yaw = 0; private pitch = .4; private dist = 5; private spread = .16;
  private from?: Vector2; private turning = false; private line = document.createElementNS(SVG, 'line'); private jobs: (() => number)[] = []; private came = 0; private ms = 0;
  constructor(canvas: HTMLCanvasElement, private camera: PerspectiveCamera, private enemies: Enemy[], private pieces: Pieces) {
    const svg = document.createElementNS(SVG, 'svg'); svg.id = 'cutline'; svg.append(this.line); document.body.append(svg);
    canvas.addEventListener('contextmenu', e => { if (this.active) e.preventDefault(); });
    canvas.addEventListener('pointerdown', e => { if (!this.active) return; canvas.setPointerCapture(e.pointerId); if (e.button === 0 && !e.shiftKey) { this.from = new Vector2(e.clientX, e.clientY); this.draw(e.clientX, e.clientY); } else this.turning = true; });
    canvas.addEventListener('pointermove', e => { if (this.from) this.draw(e.clientX, e.clientY); else if (this.turning) { this.yaw -= e.movementX * .006; this.pitch = Math.min(1.45, Math.max(-.12, this.pitch + e.movementY * .005)); } });
    canvas.addEventListener('pointerup', e => { const a = this.from; this.stop(); if (!a) return; const b = new Vector2(e.clientX, e.clientY); if (a.distanceTo(b) < 8) this.look(b); else this.slash(a, b); });
    canvas.addEventListener('pointercancel', () => this.stop());
    canvas.addEventListener('wheel', e => { if (this.active) { e.preventDefault(); this.dist = Math.min(9, Math.max(1.4, this.dist * Math.exp(e.deltaY * .0012))); } }, { passive: false });
    const s = $<HTMLInputElement>('spread'); s.value = String(this.spread); s.oninput = () => { this.spread = +s.value; }; $('mend').onclick = () => this.mend(); addEventListener('keydown', e => { if (this.active && e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) this.mend(); });
  }
  enter(off: Vector3) { this.active = true; this.spot.copy(this.enemies[0].pos); this.view(off); this.say(''); }
  leave() { if (this.active) this.camera.clearViewOffset(); this.active = false; this.jobs = []; this.stop(); }
  /** Starts from one of the usual cameras, closer than the game's. */
  view(off: Vector3) { const l = off.length(); this.yaw = Math.atan2(off.x, off.z); this.pitch = Math.asin((off.y - (l < 9 ? .9 : 0)) / l); this.dist = Math.min(5.2, l); }
  aim() { const c = this.camera, q = Math.cos(this.pitch) * this.dist; c.fov = 30 * (innerWidth / innerHeight < 1.2 ? 1.3 : 1); c.position.set(this.spot.x + Math.sin(this.yaw) * q, Math.max(.12, 1 + Math.sin(this.pitch) * this.dist), this.spot.z + Math.cos(this.yaw) * q); c.lookAt(this.spot.x, .95, this.spot.z); c.setViewOffset(innerWidth, innerHeight, 0, $('panel').offsetHeight / 2, innerWidth, innerHeight); /* centred above the panel */ c.updateProjectionMatrix(); c.updateMatrixWorld(true); }
  /** Once per drawn frame: at most one cut, and the parts drift apart. */
  frame(dt: number) { const j = this.jobs.shift(); if (j) { this.came += j(); if (!this.jobs.length) this.report(); } this.pieces.spread(this.enemies, this.spread, dt); }
  /** Cuts everything a line on the screen passes over. */
  slash(a: Vector2, b: Vector2) {
    this.camera.updateMatrixWorld(true); const eye = this.camera.position, ray = (p: Vector2) => new Vector3(p.x / innerWidth * 2 - 1, 1 - p.y / innerHeight * 2, .5).unproject(this.camera).sub(eye).normalize(), u = ray(a), v = ray(b), n = new Vector3().crossVectors(u, v); if (n.length() < 1e-4) return; n.normalize();
    const at = (d: Vector3, l: number): [number, number, number] => [eye.x + d.x * l, eye.y + d.y * l, eye.z + d.z * l], cut: Cut = { n: [n.x, n.y, n.z], d: n.dot(eye), reach: [at(u, .2), at(v, .2), at(v, 40), at(u, 40)] }, mid = u.clone().add(v).normalize(), half = Math.acos(Math.min(1, u.dot(v))) / 2; this.came = this.ms = 0;
    for (const e of this.enemies) { // skip whoever the line cannot touch
      const c = e.pos.clone().setY(1).sub(eye), l = c.length(), h = n.dot(c); c.addScaledVector(n, -h); if (Math.abs(h) > 1.5 || c.dot(mid) < 0 && l > 1.5 || c.angleTo(mid) > half + Math.asin(Math.min(1, 1.5 / l))) continue;
      const run = (f: () => number) => () => { const t = performance.now(), k = f(); this.ms = Math.max(this.ms, performance.now() - t); return k; }; this.jobs.push(run(() => this.pieces.cut(e, cut))); for (const p of e.loose) this.jobs.push(run(() => this.pieces.cutLoose(e, p, cut)));
    }
    if (!this.jobs.length) this.report();
  }
  private report() { const n = this.enemies.reduce((s, e) => s + (e.main ? 1 + e.loose.length : 0), 0); this.say(this.came ? `${n} pieces · slowest cut ${this.ms.toFixed(1)} ms` : 'Nothing came apart. Draw the line all the way across a body part.'); }
  private mend() { for (const e of this.enemies) this.pieces.restore(e); this.jobs = []; this.say(''); }
  private look(p: Vector2) { let best = 140, to: Enemy | undefined; for (const e of this.enemies) { const s = e.pos.clone().setY(1).project(this.camera); if (s.z > 1) continue; const d = Math.hypot((s.x + 1) / 2 * innerWidth - p.x, (1 - s.y) / 2 * innerHeight - p.y); if (d < best) { best = d; to = e; } } if (to) this.spot.copy(to.pos); }
  private say(s: string) { $('cutinfo').textContent = s; }
  private draw(x: number, y: number) { const a = this.from!, l = this.line; l.setAttribute('x1', String(a.x)); l.setAttribute('y1', String(a.y)); l.setAttribute('x2', String(x)); l.setAttribute('y2', String(y)); l.style.opacity = '1'; }
  private stop() { this.from = undefined; this.turning = false; this.line.style.opacity = '0'; }
}
