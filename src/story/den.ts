import { Vector3 } from 'three/webgpu';
import type { Role } from '../game/cast';
import type { Enemy } from '../game/Enemy';
import { socket } from '../game/held';
import { ROOM, SEATS } from '../looks/den';
import { Once } from './acts';
import type { LineId } from './lines';
import { bar, full } from './props';
import { type Chapter, type ChapterId, add } from './stage';
import { type Friend, type Tale, cup, give, home } from './tale';

/** THE DEN. m */
const REACH = { cup: 1.6, door: 1.25, window: 1.5, friend: 1.75, feed: 1.3 };
/** What somebody says who has been shown the truth */
const TRUTH: Partial<Record<Friend, LineId>> = { oldwoman: 'turn', clerk: 'all', locksmith: 'mine', lookout: 'nobody' };
type Seat = keyof typeof SEATS;
const seat = (f: Friend): Seat => (f === 'keeper' ? 'buried' : f),
  friend = (who: string) => (who === 'buried' ? 'keeper' : who) as Friend;

/** She comes back from the gallows. A tale that was begun before there was `home` has her out already */
const first = (t: Tale) => !t.home && !t.jobs;
/** Where she goes when she leaves the house. */
export const job = (t: Tale): ChapterId => (t.keeper && !t.deal ? 'deal' : 'grave');
/** Time goes by: whoever wondered and was left to it has drawn his own conclusions. The old woman has not got long. */
export function pass(t: Tale) {
  for (const f of t.wonder.splice(0)) {
    if (!home(t).includes(f)) continue;
    add(t.gone, f);
    if (f === 'clerk') t.told = true;
  }
}
/** She comes home, and one of them notices something. fed: on somebody. seen: how many have got away from her this time */
export function comeHome(t: Tale, fed: boolean, seen: number) {
  if (t.jobs >= 4 && home(t).includes('oldwoman') && !t.knows.includes('oldwoman')) add(t.dead, 'oldwoman');
  const who: [Friend, boolean][] = [
      ['clerk', t.keeper === 'fed'],
      ['locksmith', fed],
      ['lookout', seen >= 3],
      ['oldwoman', t.jobs >= 2],
    ],
    f = who.find(([f, why]) => why && home(t).includes(f) && !t.knows.includes(f) && !t.wonder.includes(f));
  if (f) add(t.wonder, f[0]);
}

export const den: Chapter = {
  name: 'Den',
  look: t => (t.hour === 'day' ? 'denday' : 'den'),
  start: [3.75, ROOM.door[1] + 0.25, -Math.PI / 2],
  mantle: false,
  people: ['hangman', 'oldwoman', 'clerk', 'locksmith', 'lookout', 'buried'],
  places: ['den', 'denday'],
  written: t => (first(t) ? ['house'] : []),
  cast: t => home(t).map(f => ({ who: seat(f), at: [...SEATS[seat(f)]] }) as Role),
  play(s) {
    const w = s.world,
      h = w.hero,
      cupAt = new Vector3(0.12, ROOM.high, 0.3),
      thing = full(),
      hand = socket(h.rig, 'l'),
      locked = bar(),
      door = new Vector3(ROOM.door[0] - 0.25, 0, ROOM.door[1]),
      window = new Vector3(ROOM.window[0], 0, ROOM.window[1] + 0.15);
    thing.scale.setScalar(1.5);
    s.put(thing);
    s.put(locked);
    w.feed.reach = REACH.feed;
    // they sit around a table: from a little higher, all of it
    s.frame = { far: 3.9, side: 0.45, up: 1, below: 0.4 };
    let t = 0,
      has = false,
      empty = false,
      quiet = false,
      said = false,
      runs = false,
      /** They have yet to tell her what there is to do */ news = false;
    const people = () => s.cast.map((r, i) => [friend(r.who), w.enemies[i]] as [Friend, Enemy]).filter(([, e]) => e.alive);
    const put = () => {
      const on = has ? hand : undefined;
      if (on) on.add(thing);
      else s.put(thing);
      thing.position.copy(has ? new Vector3(0, 0.02, 0) : cupAt);
      thing.quaternion.identity();
      thing.visible = !empty;
      h.hasLeft = !has;
    };
    /** Everybody who does not know better is out of the door */
    const fright = () => {
      runs = true;
      news = false;
      s.hush();
      for (const [f, e] of people()) if (!s.tale.knows.includes(f)) s.folk(e)?.flee();
    };
    const out = () => {
      s.tale.fed = has ? cup(s.tale) : 0;
      s.tale.jobs++;
      const to = job(s.tale);
      pass(s.tale);
      if (to === 'deal') s.tale.hour = 'night';
      s.go(to);
    };
    const near = (p: Vector3, d: number) => Math.hypot(p.x - h.pos.x, p.z - h.pos.z) < d;
    const drink = () =>
      h.perform(
        new Once('Consume', 0.1, 1.25, 1, 0.5, () => {
          w.onEvent('drink', h.pos, 1);
          w.hunger.feed(1);
          has = false;
          empty = true;
          put();
          // the old woman sits right opposite, and has been waiting for something like it
          const f = (['oldwoman', 'clerk', 'locksmith', 'lookout'] as Friend[]).find(
            f => people().some(p => p[0] === f) && !s.tale.knows.includes(f) && !s.tale.wonder.includes(f),
          );
          if (f) add(s.tale.wonder, f);
          still();
        }),
      );
    const show = (f: Friend, e: Enemy) => {
      add(s.tale.knows, f);
      s.tale.wonder = s.tale.wonder.filter(x => x !== f);
      w.leaveGhost();
      w.puff(h.pos, 30);
      w.onEvent('rise', h.pos, 0.6);
      if (f !== 'clerk') still();
      s.tell(TRUTH[f]!, e);
      if (f !== 'clerk') return;
      // he says it, puts on his hat and goes straight to the Vigil
      s.after(() => {
        const folk = s.folk(e)!;
        folk.seat = undefined;
        folk.flee();
      });
    };
    /** Who talks, who is silent and who does not take his eyes off her */
    const still = () => {
      quiet = s.tale.wonder.length > 0;
      if (quiet) {
        s.hush();
        news = false;
      }
      for (const [f, e] of people()) {
        const folk = s.folk(e)!,
          doubts = s.tale.wonder.includes(f);
        folk.watches = doubts || f === 'keeper';
        e.easy = () => !s.tale.wonder.includes(f);
        if (f !== 'hangman' && !folk.runs) {
          const talks = !quiet && (f === 'clerk' || f === 'lookout'),
            clip = talks ? 'Sitting_Talking_Loop' : 'Sitting_Idle_Loop';
          if (folk.seat?.clip !== clip) {
            folk.seat = { clip, from: 0.4 * f.length - 2, loop: true, blend: 0.3 };
            if (e.play && !e.gripped) e.perform();
          }
        }
      }
      locked.visible = quiet;
    };
    for (const [i, r] of s.cast.entries()) {
      const e = w.enemies[i],
        f = friend(r.who),
        folk = s.folk(e);
      if (!folk) continue;
      folk.onHurt = () => {
        add(s.tale.knows, f);
        folk.flee();
        fright();
      };
      folk.onGone = () => {
        add(s.tale.gone, f);
        if (f === 'clerk') s.tale.told = true;
      };
    }
    const done = w.feed.onDone;
    w.feed.onDone = e => {
      done(e);
      if (w.enemies.includes(e)) w.hunger.gain = ++s.tale.drained;
    };
    w.offers.unshift(() => {
      if (s.next || h.act || w.bare) return;
      if (near(door, REACH.door) && !news)
        return has
          ? { text: 'Carry the cup out', go: out }
          : { text: job(s.tale) === 'grave' ? 'Go out to the graveyard' : 'Go out', go: out };
      if (has) return { text: 'Drink', go: drink };
      if (near(window, REACH.window) && !runs) {
        const day = s.tale.hour === 'day';
        return {
          text: day ? 'Wait for the night' : 'Wait for the day',
          go: () => {
            s.tale.hour = day ? 'night' : 'day';
            pass(s.tale);
            s.go('den');
          },
        };
      }
      if (thing.visible && near(cupAt, REACH.cup))
        return {
          text: 'Take the cup',
          go: () =>
            h.perform(
              new Once('PickUp_Table', 0.05, 0.8, 1, 0.3, () => {
                has = true;
                put();
                w.onEvent('take', h.pos, 1);
              }),
            ),
        };
      for (const [f, e] of people())
        if (s.tale.wonder.includes(f) && TRUTH[f] && !s.folk(e)!.runs && near(e.pos, REACH.friend))
          return { text: 'Show the truth', go: () => show(f, e) };
    });
    return {
      reset() {
        t = 0;
        has = said = runs = false;
        news = first(s.tale);
        s.tale.home = true;
        empty = give(s.tale) === 0;
        w.fight.guards.truce = true;
        const k = Math.min(1, give(s.tale) / 5);
        thing.getObjectByName('blood')!.position.y = 0.012 + 0.026 * k;
        put();
        for (const [f, e] of people()) if (f === 'hangman') s.folk(e)!.seat = { clip: 'Idle_FoldArms_Loop', loop: true };
        still();
        // they were talking until the door opened
        if (quiet)
          for (const [f, e] of people()) if (f === 'clerk' || f === 'lookout') e.perform({ clip: 'Sitting_Talking_Loop', to: 1.4 });
      },
      step(_, dt) {
        t += dt;
        for (const [f, e] of s.cast.map((r, i) => [friend(r.who), w.enemies[i]] as const))
          if (!e.alive && !e.gone && e.deadT >= 0 && !s.tale.dead.includes(f)) {
            add(s.tale.dead, f);
            s.tale.wonder = s.tale.wonder.filter(x => x !== f);
            fright();
          }
        if (said || t < 2.2 || runs) return;
        said = true;
        const here = people(),
          tell = (f: Friend, id: LineId, then?: () => void) => {
            const p = here.find(p => p[0] === f);
            if (p) s.tell(id, p[1], then);
          };
        if (s.tale.wonder.includes('locksmith')) tell('locksmith', 'cuff');
        else if (quiet) return;
        else if (s.tale.jobs) {
          if (s.tale.escaped) tell('lookout', 'cart');
          if (s.tale.jobs === 1) tell('clerk', 'pays');
        } else if (news) {
          tell('lookout', 'lives');
          tell('oldwoman', 'job');
          tell('clerk', 'beast', () => (news = false));
          tell('locksmith', 'cup');
        }
      },
    };
  },
};
