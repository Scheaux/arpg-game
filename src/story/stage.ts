import type { Object3D } from 'three/webgpu';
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
  /** On black, while the place is being built */ written?(t: Tale): LineId[];
  play(s: Stage): { step(w: World, dt: number): void; reset(): void };
}
/** s before the next one speaks: the line has been read, but is still there */
const READ = (id: LineId) => 0.9 + 0.24 * LINES[id].text.split(' ').length;
/** s it takes to go dark, and to come back */
const DARK = 0.7,
  LIGHT = 1.1;

/** What a chapter can do to the game, and what it knows. */
export class Stage {
  /** 0: the picture is there. 1: black */ dark = 1;
  /** Where the story goes next */ next?: ChapterId;
  /** It is black, and nothing is left to do here */ onLeave = (_: ChapterId, _t: Tale) => {};
  /** What has become of everything so far. As it was at the beginning, again after a reset */ tale: Tale;
  /** The picture stays black for as long as this is on */ black = false;
  private left = false;
  /** What is still to be said */ private talk: { id: LineId; who?: Enemy; then?: () => void }[] = [];
  private pause = 0;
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
  say(id: LineId, who?: Enemy) {
    this.world.onSay(id, who);
  }
  /** Says it after everything that is still to be said. then: as he says it. Whoever is dead or has run away says nothing more */
  tell(id: LineId, who?: Enemy, then?: () => void) {
    this.talk.push({ id, who, then });
  }
  /** Somebody is talking, or about to. */
  get talks() {
    return this.talk.length > 0 || this.pause > 0;
  }
  /** s of silence before the next line. */
  wait(s: number) {
    this.pause = Math.max(this.pause, s);
  }
  /** Nothing more is said. */
  hush() {
    this.talk = [];
    this.pause = 0;
  }
  go(to: ChapterId) {
    if (this.next) return;
    this.next = to;
    this.tale.escaped += this.world.escaped;
  }
  step(dt: number) {
    this.pause = Math.max(0, this.pause - dt);
    while (this.talk.length && !this.pause && !this.next) {
      const { id, who, then } = this.talk.shift()!;
      if (who && (!who.alive || who.gone || who.gripped)) continue;
      this.say(id, who);
      this.pause = READ(id);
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
}
/** The same thing said to a list only once. */
export const add = <T>(all: T[], x: T) => {
  if (!all.includes(x)) all.push(x);
};
