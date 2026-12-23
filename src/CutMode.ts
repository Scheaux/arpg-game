import { PerspectiveCamera, Vector2, Vector3 } from 'three/webgpu';
import type { Enemy } from './game/Enemy';
import type { Pieces } from './gore/Pieces';
import type { Cut } from './gore/slice';
import { DT } from './game/World';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T,
  SVG = 'http://www.w3.org/2000/svg';
/** Test mode: drag a line across a thrall and he splits there. The other mouse button turns the camera, the wheel zooms, a click looks at another thrall. */
export class CutMode {
  /** What the camera looks at. */ spot = new Vector3();
  active = false;
  private yaw = 0;
  private pitch = 0.4;
  private dist = 5;
  private spread = 0.16;
  private from?: Vector2;
  private turning = false;
  private line = document.createElementNS(SVG, 'line');
  private jobs: (() => number)[] = [];
  private came = 0;
  private ms = 0;
  private hang = false;
  private acc = 0;
  constructor(
    canvas: HTMLCanvasElement,
    private camera: PerspectiveCamera,
    private enemies: Enemy[],
    private pieces: Pieces,
    /** what still moves while the thralls are paused */ private tick: (dt: number) => void,
  ) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.id = 'cutline';
    svg.append(this.line);
    document.body.append(svg);
    canvas.addEventListener('contextmenu', e => {
      if (this.active) e.preventDefault();
    });
    canvas.addEventListener('pointerdown', e => {
      if (!this.active) return;
      canvas.setPointerCapture(e.pointerId);
      if (e.button === 0 && !e.shiftKey) {
        this.from = new Vector2(e.clientX, e.clientY);
        this.draw(e.clientX, e.clientY);
      } else this.turning = true;
    });
    canvas.addEventListener('pointermove', e => {
      if (this.from) this.draw(e.clientX, e.clientY);
      else if (this.turning) {
        this.yaw -= e.movementX * 0.006;
        this.pitch = Math.min(1.45, Math.max(-0.12, this.pitch + e.movementY * 0.005));
      }
    });
    canvas.addEventListener('pointerup', e => {
      const a = this.from;
      this.stop();
      if (!a) return;
      const b = new Vector2(e.clientX, e.clientY);
      if (a.distanceTo(b) < 8) this.look(b);
      else this.slash(a, b);
    });
    canvas.addEventListener('pointercancel', () => this.stop());
    canvas.addEventListener(
      'wheel',
      e => {
        if (this.active) {
          e.preventDefault();
          this.dist = Math.min(9, Math.max(1.4, this.dist * Math.exp(e.deltaY * 0.0012)));
        }
      },
      { passive: false },
    );
    const s = $<HTMLInputElement>('spread');
    s.value = String(this.spread);
    s.oninput = () => {
      this.spread = +s.value;
    };
    $('mend').onclick = () => this.mend();
    $('drop').onclick = e => {
      const b = (e.target as HTMLElement).closest('button');
      if (b) {
        this.drop(b.dataset.v === 'hang');
        b.blur();
      }
    };
    this.drop(false);
    addEventListener('keydown', e => {
      if (!this.active || e.ctrlKey || e.metaKey) return;
      if (e.code === 'KeyR') this.mend();
      if (e.code === 'KeyF' && !e.repeat) this.drop(!this.hang);
    });
  }
  /** Cut parts fall, or hang in the air and can be pulled apart. */
  private drop(hang: boolean) {
    this.hang = hang;
    if (this.active) this.pieces.fall = !hang;
    document.body.dataset.hang = String(hang);
    $('drop')
      .querySelectorAll('button')
      .forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === 'hang') === hang)));
  }
  enter(off: Vector3) {
    this.active = this.pieces.keep = true;
    this.pieces.fall = !this.hang;
    this.acc = 0;
    this.spot.copy(this.enemies[0].pos);
    this.view(off);
    this.say('');
  }
  leave() {
    if (this.active) this.camera.clearViewOffset();
    this.active = this.pieces.keep = false;
    this.pieces.fall = true;
    this.jobs = [];
    this.stop();
  }
  /** Starts from one of the usual cameras, closer than the game's. */
  view(off: Vector3) {
    const l = off.length();
    this.yaw = Math.atan2(off.x, off.z);
    this.pitch = Math.asin((off.y - (l < 9 ? 0.9 : 0)) / l);
    this.dist = Math.min(5.2, l);
  }
  aim() {
    const c = this.camera,
      q = Math.cos(this.pitch) * this.dist;
    c.fov = 30 * (innerWidth / innerHeight < 1.2 ? 1.3 : 1);
    c.position.set(
      this.spot.x + Math.sin(this.yaw) * q,
      Math.max(0.12, 1 + Math.sin(this.pitch) * this.dist),
      this.spot.z + Math.cos(this.yaw) * q,
    );
    c.lookAt(this.spot.x, 0.95, this.spot.z);
    c.setViewOffset(innerWidth, innerHeight, 0, $('panel').offsetHeight / 2, innerWidth, innerHeight);
    /* centred above the panel */ c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
  }
  /** Once per drawn frame: at most one cut. The parts fall even while the thralls are paused; running: the world is moving them already. */
  frame(dt: number, running = false) {
    const j = this.jobs.shift();
    if (j) {
      this.came += j();
      if (!this.jobs.length) this.report();
    }
    if (this.hang) this.pieces.spread(this.spread, dt);
    else if (!running) for (this.acc += dt; this.acc >= DT; this.acc -= DT) this.tick(DT);
  }
  /** Cuts everything a line on the screen passes over. */
  slash(a: Vector2, b: Vector2) {
    this.camera.updateMatrixWorld(true);
    const eye = this.camera.position,
      ray = (p: Vector2) =>
        new Vector3((p.x / innerWidth) * 2 - 1, 1 - (p.y / innerHeight) * 2, 0.5).unproject(this.camera).sub(eye).normalize(),
      u = ray(a),
      v = ray(b),
      n = new Vector3().crossVectors(u, v);
    if (n.length() < 1e-4) return;
    n.normalize();
    const at = (d: Vector3, l: number): [number, number, number] => [eye.x + d.x * l, eye.y + d.y * l, eye.z + d.z * l],
      cut: Cut = { n: [n.x, n.y, n.z], d: n.dot(eye), reach: [at(u, 0.2), at(v, 0.2), at(v, 40), at(u, 40)] },
      mid = u.clone().add(v).normalize(),
      half = Math.acos(Math.min(1, u.dot(v))) / 2,
      push = v.clone().sub(u).normalize().multiplyScalar(1.1);
    this.came = this.ms = 0;
    const near = (at: Vector3, r: number) => {
      const c = at.clone().sub(eye),
        l = c.length(),
        h = n.dot(c);
      c.addScaledVector(n, -h);
      return Math.abs(h) < r && (c.dot(mid) > 0 || l < r) && c.angleTo(mid) < half + Math.asin(Math.min(1, r / l));
    }; // skips whatever the line cannot touch
    const run = (f: () => number) =>
      this.jobs.push(() => {
        const t = performance.now(),
          k = f();
        this.ms = Math.max(this.ms, performance.now() - t);
        return k;
      });
    for (const e of this.enemies) if (!e.down && near(e.pos.clone().setY(1), 1.5)) run(() => this.pieces.cut(e, cut, push));
    for (const l of this.pieces.parts()) if (near(l.at, 1.5)) run(() => this.pieces.cutLoose(l, cut, push));
    if (!this.jobs.length) this.report();
  }
  private report() {
    const n = this.enemies.reduce((s, e) => s + (e.main ? (e.down ? 0 : 1) + e.loose.length : 0), 0);
    this.say(
      this.came
        ? `${n} pieces · slowest cut ${this.ms.toFixed(1)} ms`
        : 'Nothing came apart. Draw the line all the way across a body part.',
    );
  }
  private mend() {
    this.pieces.reset();
    this.jobs = [];
    this.say('');
  }
  private look(p: Vector2) {
    let best = 140,
      to: Enemy | undefined;
    for (const e of this.enemies) {
      const s = e.pos.clone().setY(1).project(this.camera);
      if (s.z > 1) continue;
      const d = Math.hypot(((s.x + 1) / 2) * innerWidth - p.x, ((1 - s.y) / 2) * innerHeight - p.y);
      if (d < best) {
        best = d;
        to = e;
      }
    }
    if (to) this.spot.copy(to.pos);
  }
  private say(s: string) {
    $('cutinfo').textContent = s;
  }
  private draw(x: number, y: number) {
    const a = this.from!,
      l = this.line;
    l.setAttribute('x1', String(a.x));
    l.setAttribute('y1', String(a.y));
    l.setAttribute('x2', String(x));
    l.setAttribute('y2', String(y));
    l.style.opacity = '1';
  }
  private stop() {
    this.from = undefined;
    this.turning = false;
    this.line.style.opacity = '0';
  }
}
