import { type Object3D, Vector3 } from 'three/webgpu';
import type { Role } from '../game/cast';
import type { Enemy } from '../game/Enemy';
import type { Folk } from '../game/folk';
import type { World } from '../game/World';
import { LINES, type LineId } from './lines';
import type { Tale } from './tale';

export type ChapterId = 'noon' | 'night' | 'den' | 'grave' | 'deal';

/** One place in the story: who is there, and what happens by itself. What the player does is never asked for, only noticed. */
export interface Chapter {
  name: string;
  look(t: Tale): string;
  start: [x: number, z: number, yaw: number];
  /** Tace wears her feathers */ mantle: boolean;
  cast(t: Tale): Role[];
  /** Everybody who may be there, so that they are ready before she is */ people: Role['who'][];
  /** and every place it may be at: names of looks */ places: string[];
  /** On black, while the place is being built */ written?(t: Tale): LineId[];
  play(s: Stage): { step(w: World, dt: number): void; reset(): void };
}
/** s before the next one speaks: the line has been read, but is still there */
const READ = (id: LineId) => 0.9 + 0.24 * LINES[id].text.split(' ').length;
/** s it takes to go dark, and to come back */
const DARK = 0.7,
  LIGHT = 1.1,
  /** and for how long a line cannot be put away: that press was meant for something else */ SETTLE = 0.25,
  /** From where whoever speaks is seen: m away, rad to the side, m above the eyes. And m it looks below the eyes, to leave room for the words */
  FACE = { far: 2.9, side: 0.6, up: 0.12, below: 0.34 };

/** What a chapter can do to the game, and what it knows. */
export class Stage {
  /** 0: the picture is there. 1: black */ dark = 1;
  /** Where the story goes next */ next?: ChapterId;
  /** It is black, and nothing is left to do here */ onLeave = (_: ChapterId, _t: Tale) => {};
  /** What has become of everything so far. As it was at the beginning, again after a reset */ tale: Tale;
  /** The picture stays black for as long as this is on */ black = false;
  private left = false;
  /** What is still to be said, or done in between */ private talk: { id?: LineId; who?: Enemy; then?: () => void }[] = [];
  private pause = 0;
  /** What is said to her stays until the player goes on. Without it everybody waits for as long as it takes to read */ waits = false;
  /** That is what stands there right now, and for how many s */ open?: { id: LineId; who?: Enemy; t: number };
  /** There is something to be seen that can be left out */ skip?: () => void;
  private face = { at: new Vector3(), off: new Vector3(), fov: 30, soft: true };
  /** How this place looks at people */ frame = FACE;
  /** Whoever the camera is on, and which side of him it is on */ private on?: Enemy;
  private side = 1;
  constructor(
    readonly world: World,
    readonly cast: Role[],
    private was: Tale,
    /** Puts something into the place */ readonly put: (o: Object3D) => void,
    /** With the mantle, or without */ readonly dress: (on: boolean) => void,
  ) {
    this.tale = structuredClone(was);
  }
  reset() {
    this.tale = structuredClone(this.was);
    this.dark = 1;
    this.next = undefined;
    this.black = this.left = false;
    this.hush();
    this.skip = this.on = undefined;
    this.world.shot = undefined;
    const { hunger, fight, hero } = this.world;
    this.world.bare = false;
    hero.hasLeft = true;
    fight.guards.truce = this.tale.deal === 'yes';
    fight.guards.warned = this.tale.deal === 'no' || this.tale.told;
    hunger.on = true;
    hunger.gain = this.tale.drained;
    hunger.left = hunger.start = Math.max(this.tale.fed ?? Infinity, this.tale.full ? 300 : 0);
  }
  /** Whoever plays that part. */
  who(role: string): Enemy | undefined {
    return this.world.enemies[this.cast.findIndex(r => r.who === role)];
  }
  folk(e?: Enemy) {
    return this.world.fight.minds.find(m => m.e === e) as Folk | undefined;
  }
  mind<T>(e?: Enemy) {
    return this.world.fight.minds.find(m => m.e === e) as T | undefined;
  }
  /** Calls something out in passing. */
  say(id: LineId, who?: Enemy) {
    this.world.onSay(id, who);
  }
  /** Says it to her, after everything that is still to be said. then: as he says it. Whoever is dead or has run away says nothing more */
  tell(id: LineId, who?: Enemy, then?: () => void) {
    this.talk.push({ id, who, then });
  }
  /** Does it once everything before it has been said. */
  after(then: () => void) {
    this.talk.push({ then });
  }
  /** Somebody is talking, or about to. */
  get talks() {
    return this.talk.length > 0 || this.pause > 0 || !!this.open;
  }
  /** s of silence before the next line. */
  wait(s: number) {
    this.pause = Math.max(this.pause, s);
  }
  /** Nothing more is said. */
  hush() {
    this.talk = [];
    this.pause = 0;
    this.open = undefined;
  }
  /** The player has read it. */
  more() {
    if (this.open && this.open.t > SETTLE) this.open = undefined;
  }
  go(to: ChapterId) {
    if (this.next) return;
    this.next = to;
    this.tale.escaped += this.world.escaped;
  }
  step(dt: number) {
    this.pause = Math.max(0, this.pause - dt);
    const mute = (e?: Enemy) => e && (!e.alive || e.gone || e.gripped);
    if (this.open && ((this.open.t += dt), mute(this.open.who) || this.next)) this.open = undefined;
    while (this.talk.length && !this.pause && !this.open && !this.next) {
      const { id, who, then } = this.talk.shift()!;
      if (mute(who)) continue;
      if (id && this.waits) this.open = { id, who, t: 0 };
      else if (id) {
        this.say(id, who);
        this.pause = READ(id);
      }
      then?.();
    }
    if (this.next || this.black) {
      this.dark = Math.min(1, this.dark + dt / DARK);
      if (this.dark >= 1 && this.next && !this.left) {
        this.left = true;
        this.onLeave(this.next, this.tale);
      }
    } else this.dark = Math.max(0, this.dark - dt / LIGHT);
  }
  /** The camera comes closer to whoever speaks to her. After the scene has had its turn: where that has a camera of its own, it stays. */
  look() {
    const w = this.world,
      who = this.open?.who;
    if (w.shot && w.shot !== this.face) return;
    if (!who) {
      if (!this.talk.length || !this.waits) w.shot = this.on = undefined;
      return;
    }
    const head = who.rig.pos('Head', new Vector3()),
      { far, side: turned, up, below } = this.frame,
      from = (side: number) => {
        // half from her, half from where he looks: his face, and not the back of her head
        const a = Math.atan2(w.hero.pos.x - head.x, w.hero.pos.z - head.z),
          turn = Math.atan2(Math.sin(a - who.yaw), Math.cos(a - who.yaw)),
          yaw = who.yaw + Math.max(-1.1, Math.min(1.1, turn)) * 0.6 + side * turned;
        return new Vector3(Math.sin(yaw) * far, up + below, Math.cos(yaw) * far);
      };
    if (this.on !== who) {
      this.on = who;
      this.side = this.blocked(who, head, from(this.side)) <= this.blocked(who, head, from(-this.side)) ? this.side : -this.side;
    }
    this.face.off.copy(from(this.side));
    this.face.at.copy(head).y -= below;
    w.shot = this.face;
  }
  /** What stands between him and a camera there: a wall, or how many people */
  private blocked(who: Enemy, head: Vector3, off: Vector3) {
    const { level, enemies, hero } = this.world,
      eye = head.clone().add(off),
      l = Math.hypot(off.x, off.z);
    let n = level && !level.inside(eye.x, eye.z) ? 9 : 0;
    for (const e of [hero, ...enemies]) {
      if (e === who) continue;
      const x = e.pos.x - head.x,
        z = e.pos.z - head.z,
        along = (x * off.x + z * off.z) / l;
      if (along > 0 && along < l + 0.3 && Math.abs(x * off.z - z * off.x) / l < 0.3 + 0.12 * along) n++;
    }
    return n;
  }
}
/** The same thing said to a list only once. */
export const add = <T>(all: T[], x: T) => {
  if (!all.includes(x)) all.push(x);
};
