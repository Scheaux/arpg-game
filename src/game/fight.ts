import { Vector3 } from 'three/webgpu';
import type { Enemy } from './Enemy';
import { Beasts } from './beasts';
import { Guards } from './guards';
import type { World } from './World';

/** How the thralls fight. Metres, seconds, degrees; damage out of her 100. */
export const FIGHT = {
  see: 9, // how far off one of them notices her, if nothing is in the way
  hear: 3, // the same behind his back
  lose: 15, // she is gone, and he goes home
  wake: [0.25, 0.6], // from noticing her to coming after her
  walk: [0.9, 1.05], // m/s: each has his own pace
  crawl: 0.5,
  turn: 3.2,
  near: 1.05, // this close he stops
  close: 0.8, // and no closer when he does
  strike: 1.35, // from here he strikes
  hit: 1.2, // his hand gets this far
  arc: 40,
  damage: 14,
  weak: 8, // without arms he only has his head, and on the ground only one hand
  pause: [0.7, 1.5], // between two strikes of the same one
  swipe: 0.16, // s before his hand gets there it can be heard. By then a blow has stopped him if it is going to
  apart: 0.4, // between two of any of them, so that she can tell them apart
  long: 0.35, // all of this is so much more for one on the ground: he reaches out in front of his hips
  room: 0.8, // between two of them
  body: 0.6, // between one of them and her
  back: 3, // whoever is dead does not come back while she stands this close to his place
};
const F = FIGHT,
  v = new Vector3(),
  to = new Vector3(),
  wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x)),
  RAD = Math.PI / 180,
  /** Steps between two looks around */ LOOK = 12;

/** What goes on in his head. */
export interface Mind {
  /** s until he comes after her; -1: he has not noticed her */ wake: number;
  after: boolean;
  /** s until he may strike again */ wait: number;
  yaw: number;
  side: number;
}
export const calm = (): Mind => ({ wake: -1, after: false, wait: 0, yaw: 0, side: 0 });

/** The thralls notice her, walk up and strike. People have minds of their own. Off: they stand where they are. */
export class Fight {
  on = false;
  readonly guards = new Guards(this);
  readonly beasts = new Beasts(this);
  /** Those with a name think for themselves. fights: the dead go for them too */ readonly minds: {
    e: Enemy;
    fights: boolean;
    /** He does not touch her unless she begins */ readonly peaceful?: boolean;
    step(w: World, dt: number): void;
    reset(): void;
    sync?(): void;
  }[] = [];
  private n = 0;
  private seed = 1;
  /** s until the next one may strike */ gap = 0;
  /** A number in between, the same every time */ r([a, b]: number[]) {
    this.seed = (this.seed * 48271) % 2147483647;
    return a + ((b - a) * this.seed) / 2147483647;
  }
  reset() {
    this.n = this.gap = 0;
    this.seed = 9091;
    this.guards.reset();
    this.beasts.reset();
    for (const m of this.minds) m.reset();
  }
  step(w: World, dt: number) {
    if (!this.on || dt <= 0) return;
    this.n++;
    this.gap -= dt;
    const guards = w.enemies.filter(e => e.kind.id === 'guard');
    if (guards.length) this.guards.step(w, guards, dt);
    const beasts = w.enemies.filter(e => e.kind.id === 'beast');
    if (beasts.length) this.beasts.step(w, beasts, dt);
    for (const m of this.minds) m.step(w, dt);
    w.enemies.forEach((e, i) => {
      if (e.kind.mortal) return;
      if (e.alive) this.mind(w, e, i, dt);
      e.hold = !e.alive && w.hero.pos.distanceTo(e.home) < F.back;
    });
    this.spread(w, dt);
  }
  /** He leaves her alone as long as she leaves him alone. */
  peaceful(e: Enemy) {
    return e.kind.id === 'guard' ? this.guards.peaceful(e) : !!this.minds.find(m => m.e === e)?.peaceful;
  }
  /** The living closest to one of the dead, if that is not her. */
  private other(w: World, e: Enemy) {
    let best: Enemy | undefined,
      least = w.hero.down ? F.lose : Math.min(F.lose, w.hero.pos.distanceTo(e.pos) - (e.prey ? -0.5 : 0.5));
    for (const m of this.minds) {
      const d = m.e.pos.distanceTo(e.pos);
      if (m.fights && d < least) {
        least = d;
        best = m.e;
      }
    }
    return best;
  }
  private mind(w: World, e: Enemy, i: number, dt: number) {
    const m = e.mind,
      look = (this.n + i) % LOOK === 0;
    if (look && e.strike < 0 && this.minds.length) e.prey = this.other(w, e);
    const other = e.prey?.alive ? e.prey : undefined,
      h = other ?? w.hero,
      d = to.copy(h.pos).sub(e.pos).setY(0).length(),
      off = wrap(Math.atan2(to.x, to.z) - e.yaw),
      long = e.crawls ? F.long : 0;
    m.wait -= dt;
    if (!other && w.hero.down) {
      m.after = false;
      m.wake = -1;
    } else if (!m.after) {
      if (
        m.wake < 0 &&
        (e.hurt ||
          (look && d < (other ? F.lose : F.see) && (d < F.hear || other || Math.abs(off) < 1.9) && (w.level?.clear(e.pos, h.pos) ?? true)))
      )
        m.wake = e.hurt ? 0.1 : this.r(F.wake);
      else if (m.wake >= 0 && (m.wake -= dt) < 0) {
        m.after = true;
        m.wait = 0.2;
        w.onEvent('notice', e.pos, 1, e);
      }
    } else if (d > F.lose) m.after = false;
    e.hurt = false;
    if (e.strike >= 0) {
      this.strike(w, e, d, off, dt);
      return;
    }
    // Where he wants to be
    const goal = m.after ? h.pos : e.home,
      far = m.after ? d : to.copy(e.home).sub(e.pos).setY(0).length(),
      walks = m.wake < 0 && far > (m.after ? F.near + long : 0.15) && !e.reels;
    if (look || !m.yaw) [m.yaw, m.side] = w.level?.way(e.pos, goal, m.side, 0.3) ?? [Math.atan2(goal.x - e.pos.x, goal.z - e.pos.z), 0];
    const face = m.after || m.wake >= 0 ? (far < 2 ? e.yaw + off : m.yaw) : walks ? m.yaw : e.homeYaw,
      turn = wrap(face - e.yaw);
    e.yaw += Math.max(-F.turn * dt, Math.min(F.turn * dt, turn * (1 - Math.exp(-5 * dt)))) * (e.crawls ? 0.6 : 1);
    const pace = e.crawls ? F.crawl : F.walk[0] + (F.walk[1] - F.walk[0]) * ((i * 0.618) % 1);
    e.go.copy(e.forward(v)).multiplyScalar(walks ? pace * Math.max(0, Math.cos(turn)) * Math.min(1, far / 0.4) : 0);
    if (m.after && d < F.strike + long && Math.abs(off) < 0.45 && m.wait <= 0 && this.gap <= 0 && !e.reels) {
      e.begin(d - F.close - long);
      this.gap = F.apart;
      w.onEvent('claw', e.pos, 1, e);
    }
  }
  /** One who strikes: he turns with her until it is too late for that, and it hits her or it does not. */
  strike(w: World, e: Enemy, d: number, off: number, dt: number) {
    const S = e.claw,
      h = w.hero,
      was = e.strike - dt,
      other = e.kind.mortal,
      warn = S.warn ?? F.swipe;
    e.go.set(0, 0, 0);
    if (was < S.hit - warn && e.strike >= S.hit - warn) w.onEvent('swipe', e.pos, e.crawls || !e.arm ? 0.6 : 1, e);
    if (e.strike < S.aim) e.yaw += off * (1 - Math.exp(-6 * dt)); // from then on she can step aside
    if (e.strike >= S.end) {
      e.strike = -1;
      if (!other) e.mind.wait = this.r(F.pause);
    } else if (was < S.hit && e.strike >= S.hit) {
      const reach = other ? S.reach : F.hit + (e.crawls ? F.long : 0);
      if (d < reach && Math.abs(off) < (other ? S.arc : F.arc) * RAD) {
        if (e.prey) {
          const p = e.prey;
          p.hit({
            dir: p.pos.clone().sub(e.pos).setY(0).normalize(),
            damage: F.damage,
            knock: 0.3,
            bend: 0.3,
            clip: 'Hit_Chest',
            flash: 0.2,
            flat: true,
          });
          return;
        }
        const dir = h.pos.clone().sub(e.pos).setY(0).normalize();
        w.wound(dir, other ? S.damage : e.crawls || !e.arm ? F.weak : F.damage, e);
        if (S.push && !h.safe) h.throw(dir, S.push);
      }
    }
  }
  /** Nobody stands in anybody: they make room, for her as well. */
  private spread(w: World, dt: number) {
    const h = w.hero,
      push = (e: Enemy, from: Vector3, room: number, most: number) => {
        v.copy(e.pos).sub(from).setY(0);
        const d = v.length();
        if (d >= room || d < 1e-4) return;
        e.pos.addScaledVector(v, (Math.min(most, (room - d) * 9) * dt) / d);
      };
    for (const e of w.enemies) {
      if (!e.alive || e.rooted) continue;
      for (const o of w.enemies) if (o !== e && o.alive) push(e, o.pos, F.room, 1.2);
      if (!h.casting && !h.act) push(e, h.pos, F.body + (e.crawls ? F.long : 0), 2.5);
      w.level?.solve(e.pos, 0.3);
    }
  }
}
