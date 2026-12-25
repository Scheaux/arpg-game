import { Vector3 } from 'three/webgpu';
import type { Enemy } from './Enemy';
import type { Fight } from './fight';
import type { World } from './World';

/** How people who guard something fight. Metres, seconds, degrees. */
export const GUARDS = {
  see: 8.5, // how far off one of them notices her, if nothing is in the way
  hear: 3,
  wake: [0.08, 0.18],
  reach: 1.45, // the first one is in reach within so many s, however far away he was
  walk: 1.45, // m/s
  run: 3.1,
  hurried: 4.8, // the first one, if he has a long way
  collar: 1.2, // from here he takes hold of her
  alone: 2.6, // so long the others watch once it has turned serious for him, if he does not fall before
  held: 0.7, // and so long after he has had her by the collar
  near: 1.35, // from here he strikes, and no closer does he come
  ring: 2.5, // here he waits until he can strike again
  hurry: 3.6, // further away than this he runs
  pause: [0.8, 1.7], // between two strikes of the same one
  apart: 0.45, // between two of any of them
  parry: 0.3, // how often one who sees her blow coming catches it
  again: 2.6, // s until he can do that again
  few: 3, // a band that had at least so many
  may: 0.65, // and has one left: how likely he is to run
  flee: 3.9, // m/s. She runs 5.4
  out: 17, // so far from her he has got away
};
const G = GUARDS,
  v = new Vector3(),
  to = new Vector3(),
  wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

/** Those who stand together. calm: nobody has seen her. laughs: she is a thief, one of them goes to fetch her. earnest: they fight. */
interface Band {
  mood: 'calm' | 'laughs' | 'earnest';
  first?: Enemy;
  /** s since the mood changed */ t: number;
  /** s until the others join in */ watch: number;
  runs?: Enemy;
  asked: boolean;
  /** Where he runs to */ exit?: Vector3;
}

/** They take her for a thief: one walks up to her, the others watch. When he falls they fight in earnest, and the last one may run. */
export class Guards {
  private bands = new Map<number, Band>();
  /** Nothing to do with her: she works for the same people */ truce = false;
  /** They have been told what she looks like: nobody laughs */ warned = false;
  private n = 0;
  /** How far into a blow she was a step ago */ private seen = 9;
  constructor(private fight: Fight) {}
  reset() {
    this.bands.clear();
    this.n = 0;
    this.seen = 9;
  }
  /** Nobody expects a thief to do that. From then on he has to be weak, or on his way out. */
  easy(e: Enemy) {
    const B = this.bands.get(e.band);
    return e.hp < e.maxHp * 0.4 || !B || B.mood !== 'earnest' || B.runs === e || (B.watch > 0 && e !== B.first);
  }
  /** They work for the same people, and she has done nothing to them. */
  peaceful(e: Enemy) {
    return this.truce && this.mood(e.band) === 'calm';
  }
  mood(band: number) {
    return this.bands.get(band)?.mood ?? 'calm';
  }
  step(w: World, all: Enemy[], dt: number) {
    this.n++;
    const h = w.hero,
      begins = !!h.swing && h.blowT < this.seen;
    this.seen = h.swing ? h.blowT : 9;
    for (const id of new Set(all.map(e => e.band))) {
      const B = this.bands.get(id) ?? this.bands.set(id, { mood: 'calm', t: 0, watch: 0, asked: false }).get(id)!,
        members = all.filter(e => e.band === id),
        up = members.filter(e => e.alive);
      B.t += dt;
      this.together(w, B, members, up, dt);
      for (const e of up) if (!e.gripped) this.mind(w, B, e, all.indexOf(e), begins, dt);
    }
  }
  private turn(B: Band, mood: Band['mood']) {
    B.mood = mood;
    B.t = 0;
  }
  /** What they make of her, as a band. */
  private together(w: World, B: Band, members: Enemy[], up: Enemy[], dt: number) {
    const h = w.hero;
    if (B.mood === 'calm') {
      if (h.down) return;
      const hurt = up.find(e => e.hurt) ?? (up.length < members.length ? up[0] : undefined),
        saw = hurt ?? up.find((e, i) => (this.n + i) % 10 === 0 && this.sees(w, e));
      if (!saw || (this.truce && !hurt)) return;
      // whoever has a free hand and is closest
      const free = up.filter(e => !e.held.torch).sort((a, b) => a.pos.distanceTo(h.pos) - b.pos.distanceTo(h.pos))[0];
      if (hurt || !free || this.warned) {
        this.turn(B, 'earnest');
        B.watch = 0;
      } else {
        this.turn(B, 'laughs');
        B.first = free;
        w.onEvent('notice', free.pos, 1, free);
        w.onSay('thief', free);
        free.mind.wait = this.fight.r(G.wake);
      }
      for (const e of up) e.mind.wake = 0;
    } else if (B.mood === 'laughs') {
      const F = B.first!;
      if (!F.alive) {
        this.turn(B, 'earnest');
        B.watch = 0;
        if (up.length) w.onSay('earnest', up[0]);
      } else if (up.some(e => e.hurt)) {
        // he has noticed. The others still think it is funny, unless it was one of them
        B.watch = up.some(e => e.hurt && e !== F) ? 0 : G.alone;
        this.turn(B, 'earnest');
      }
    } else if (B.watch > 0) {
      const F = B.first!;
      B.watch -= dt;
      if (!F.alive || up.some(e => e.hurt && e !== F)) {
        if (!F.alive && up.length) w.onSay('earnest', up[0]);
        B.watch = 0;
      }
    } else if (!B.asked && up.length === 1 && members.length >= G.few) {
      B.asked = true;
      if (this.fight.r([0, 1]) < G.may) {
        const e = (B.runs = up[0]);
        B.exit = this.way(w, e);
        w.onSay('away', e);
        e.strike = -1;
        e.held.sword?.drop(e.vel.clone().add(v.set(0, 0.8, 0)));
        e.fists = e.held.torch?.at ? 'l' : '';
      }
    }
  }
  private sees(w: World, e: Enemy) {
    const d = to.copy(w.hero.pos).sub(e.pos).setY(0).length();
    return d < G.see && (d < G.hear || Math.abs(wrap(Math.atan2(to.x, to.z) - e.yaw)) < 1.9) && (w.level?.clear(e.pos, w.hero.pos) ?? true);
  }
  /** The way out that leads away from her. */
  private way(w: World, e: Enemy) {
    const all = w.level?.exits ?? [];
    let best: Vector3 | undefined,
      most = -1e9;
    for (const [x, z] of all) {
      const p = new Vector3(x, 0, z),
        k = p.distanceTo(w.hero.pos) - p.distanceTo(e.pos) * 0.6;
      if (k > most) {
        most = k;
        best = p;
      }
    }
    return best;
  }
  private mind(w: World, B: Band, e: Enemy, i: number, begins: boolean, dt: number) {
    const m = e.mind,
      h = w.hero,
      d = to.copy(h.pos).sub(e.pos).setY(0).length(),
      off = wrap(Math.atan2(to.x, to.z) - e.yaw),
      serious = B.mood === 'earnest' && (B.watch <= 0 || e === B.first),
      rest = e.held.torch ? 'torch' : '';
    m.wait -= dt;
    m.wake -= dt; // until he can catch another blow
    e.hurt = false;
    e.go.set(0, 0, 0);
    m.after = B.mood !== 'calm';
    e.eyes = m.after ? h.rig.pos('Head', (this.at[i] ??= new Vector3())) : undefined;
    if (e.strike >= 0) {
      const over = e.no === 0;
      this.fight.strike(w, e, d, off, dt);
      if (e.strike < 0) {
        m.wait = over ? 0.25 : this.fight.r(G.pause);
        if (over && B.mood === 'laughs') {
          // she has not come along quietly
          B.watch = G.held;
          this.turn(B, 'earnest');
        }
      }
      return;
    }
    if (B.runs === e) {
      e.stance = e.held.torch ? 'torch' : 'low';
      e.fast ||= e.vel.length() > 1.2;
      const goal = B.exit ?? to.copy(e.pos).multiplyScalar(2).sub(h.pos),
        [yaw, side] = w.level?.way(e.pos, goal, m.side, 0.3) ?? [Math.atan2(goal.x - e.pos.x, goal.z - e.pos.z), 0];
      m.side = side;
      this.face(e, yaw, 7, dt);
      if (!e.reels) e.go.copy(e.forward(v)).multiplyScalar(G.flee);
      if (d > G.out || (B.exit && e.pos.distanceTo(B.exit) < 0.9)) {
        e.leave();
        w.escaped++;
        w.onEvent('away', e.pos, 1, e);
      }
      return;
    }
    if (B.mood === 'calm') {
      e.stance = rest;
      e.fast = false;
      const home = e.pos.distanceTo(e.home);
      if (home > 0.3) this.walk(w, e, e.home, G.walk, 0.1, dt);
      else this.face(e, e.homeYaw, 3, dt);
      return;
    }
    if (B.mood === 'laughs' && e === B.first) {
      e.stance = 'low';
      this.draw(e);
      if (m.wait > 0) return; // only his head has turned to her so far
      // in reach in time, wherever he was. The last steps he always walks
      const left = Math.max(0.35, G.reach - B.t),
        pace = Math.min(G.hurried, Math.max(G.walk, (d - G.collar) / left));
      e.fast = pace > 2.3 && (e.fast || e.vel.length() > 1.2); // nobody runs from the first step
      this.walk(w, e, h.pos, pace, G.collar - 0.15, dt);
      if (d < G.collar + 0.25 && Math.abs(off) < 0.5 && !h.down && this.fight.gap <= 0) {
        e.begin(d - 0.8, 0);
        w.onEvent('claw', e.pos, 1, e);
      }
      return;
    }
    if (!serious) {
      // it is none of his business yet
      e.stance = rest;
      e.fast = false;
      this.face(e, e.yaw + off, 2.4, dt);
      return;
    }
    e.stance = 'ready';
    this.draw(e);
    if (h.down) {
      this.face(e, e.yaw + off, 2.4, dt);
      return;
    }
    if (begins && e.block < 0 && !e.reels && m.wake <= 0 && d < 2.6 && Math.abs(off) < 0.9 && e.held.sword?.at) {
      m.wake = G.again;
      if (this.fight.r([0, 1]) < G.parry) {
        e.parry();
        return;
      }
    }
    if (e.block >= 0) return;
    const ready = m.wait <= 0,
      stop = ready ? G.near : G.ring;
    e.fast = !e.reels && d > (e.fast ? stop + 0.7 : G.hurry) && (e.fast || e.vel.length() > 1.1);
    this.walk(w, e, h.pos, e.fast ? G.run : G.walk, stop, dt);
    if (ready && d < G.near + 0.35 && Math.abs(off) < 0.5 && this.fight.gap <= 0 && !e.reels) {
      e.begin(d - 0.85, 1 + (this.fight.r([0, 1]) < 0.5 ? 1 : 0));
      this.fight.gap = G.apart;
      w.onEvent('claw', e.pos, 1, e);
    }
  }
  private at: Vector3[] = [];
  private face(e: Enemy, yaw: number, most: number, dt: number) {
    const t = wrap(yaw - e.yaw);
    e.yaw += Math.max(-most * dt, Math.min(most * dt, t * (1 - Math.exp(-8 * dt))));
    return t;
  }
  /** Towards a place, and stops so many m before it. */
  walk(w: World, e: Enemy, goal: Vector3, pace: number, stop: number, dt: number) {
    const m = e.mind,
      d = to.copy(goal).sub(e.pos).setY(0).length();
    if ((this.n + e.legs.phase * 9) % 8 < 1 || !m.yaw)
      [m.yaw, m.side] = w.level?.way(e.pos, goal, m.side, 0.3) ?? [Math.atan2(goal.x - e.pos.x, goal.z - e.pos.z), 0];
    const straight = Math.atan2(to.x, to.z),
      turn = this.face(e, d < 2 ? straight : m.yaw, Math.min(5.5, 1.6 + e.vel.length() * 3), dt); // on the spot he turns slowly
    if (d > stop && !e.reels)
      e.go.copy(e.forward(v)).multiplyScalar(pace * Math.max(0.12, Math.cos(turn)) * Math.min(1, (d - stop) / 0.3 + 0.25));
    const speed = e.go.length(),
      most = e.vel.length() + 1.5; // from standing still nobody is at a run with the first step
    if (speed > most) e.go.multiplyScalar(most / speed);
  }
  /** His sword comes out of its sheath. */
  draw(e: Enemy) {
    const s = e.held.sword;
    if (!s || !e.belt || s.at !== s.home || s.home === e.hands.r) return;
    if (e.draws < 0) e.draws = 0;
  }
}
