import { Vector3 } from 'three/webgpu';
import type { Role } from '../game/cast';
import { SCAFFOLD as S } from '../looks/gallows';
import { Stand } from './acts';
import { Rope, Trapdoor, drawing } from './props';
import type { Chapter } from './stage';

/**
 * NOON. Somebody reads out what she has done, somebody in the crowd says what everybody thinks, and the inquisitor sees to it that the knot is
 * tight: that is what the hangman explains at night.
 * s from the first picture: how long there is only a rope, and when she can be seen, and when the first word is said */
const ROPE = 1.8,
  FACE = 3.9,
  SPEAKS = 3.3,
  /** s after the last word, or after it has been skipped, until the hangman moves */ NODS = 1.1,
  SOON = 0.1,
  /** and from then on: the lever, the trapdoor, dark, over */ LEVER = 0.55,
  DROPS = 0.9,
  DARK = 1.05,
  OVER = 2.55;
const soft = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};
/** What the camera looks at, from how far, how wide */
type View = [at: number[], off: number[], fov: number];
const VIEW = {
  rope: [[0, 3.72, S.z], [0.5, -0.5, 3.4], 20],
  face: [[0, 2.86, S.z], [0.62, -0.2, 3.5], 21],
  /** She, and the one who reads */ read: [[-0.1, 2.66, S.z], [0.95, -0.2, 4.5], 28],
  /** What she sees, over her shoulder */ people: [[0.1, 1.9, 1.2], [-0.95, 1.9, -5], 34],
  wide: [[0, 2.0, S.z], [1.7, 1.0, 10.8], 36],
  close: [[0, 2.15, S.z], [1.3, 0.75, 9.2], 34],
  /** The inquisitor has his eyes on the hangman, and she is between them */ knots: [[0.08, 2.62, S.z], [0.5, 0.05, 6.2], 30],
  last: [[0.08, 2.66, S.z], [0.42, 0, 5.3], 30],
} satisfies Record<string, View>;
const CROWD: [who: Role['who'], x: number, z: number, yaw: number][] = [
  ['farmer', -1.9, 1.3, 2.9],
  ['widow', -0.75, 1.5, 3.1],
  ['pilgrim', 1.1, 1.25, -3],
  ['farmer', 2.2, 1.7, -2.9],
  ['widow', -2.8, 2.4, 2.8],
  ['pilgrim', -1.5, 2.7, 3],
  ['farmer', 0.3, 2.6, 3.1],
  ['widow', 1.75, 2.9, -3],
  ['pilgrim', 3.2, 2.7, -2.8],
];

export const noon: Chapter = {
  name: 'Noon',
  look: () => 'gallows',
  start: [0, S.z, 0],
  mantle: false,
  people: ['reader', 'hangman', 'guard', 'farmer', 'widow', 'pilgrim'],
  places: ['gallows'],
  cast: () => [
    { who: 'reader', at: [-1.3, -1.35, 0.35], up: S.up, has: 'paper' },
    { who: 'hangman', at: [1.45, -1.33, -Math.PI / 2], up: S.up },
    { who: 'guard', at: [-2.1, 0.35, 0], band: 0 },
    { who: 'guard', at: [2.1, 0.35, 0], band: 1 },
    ...CROWD.map(([who, x, z, yaw]) => ({ who, at: [x, z, yaw] }) as Role),
  ],
  play(s) {
    const w = s.world,
      h = w.hero,
      rope = new Rope(new Vector3(0, S.beam - 0.1, S.z)),
      trap = new Trapdoor(S.up, S.z),
      neck = new Vector3(),
      hands = [new Vector3(), new Vector3()];
    s.put(rope.root);
    s.put(trap.root);
    s.put(drawing(0));
    let t = 0,
      stand = new Stand(S.up),
      /** When the hangman moves */ pulls = Infinity,
      pulled = false,
      /** He has turned from the crowd to the hangman */ turns = false,
      from: View = VIEW.rope,
      to: View = VIEW.rope,
      since = 0,
      over = 1;
    const shot = { at: new Vector3(), off: new Vector3(), fov: 30 };
    /** b: where the camera goes, in how many seconds, and from where */
    const move = (b: View, s: number, a: View = to) => {
      from = a;
      to = b;
      since = t;
      over = s;
    };
    const cam = () => {
      const f = soft((t - since) / over);
      shot.at.fromArray(from[0]).lerp(neck.fromArray(to[0]), f);
      shot.off.fromArray(from[1]).lerp(neck.fromArray(to[1]), f);
      shot.fov = from[2] + (to[2] - from[2]) * f;
      w.shot = shot;
    };
    const skip = () => {
      if (t < 1) return;
      s.hush();
      s.skip = undefined;
      pulls = t + SOON;
      if (t < FACE) move(VIEW.wide, 1, VIEW.wide);
    };
    const man = s.who('hangman')!,
      hold = new Vector3();
    man.after = () => {
      const k = soft((t - pulls) / (LEVER - 0.1));
      if (!k) return;
      man.pitch('spine_01', 7 * k);
      man.fists = k > 0.6 ? 'r' : '';
      man.rig.ik('upperarm_r', 'lowerarm_r', 'hand_r', trap.grip(hold), k);
    };
    const own = h.after;
    h.after = dt => {
      own?.(dt);
      if (h.act !== stand) return;
      // her hands are tied behind her back
      const f = h.forward(new Vector3()),
        side = new Vector3(f.z, 0, -f.x),
        hip = h.rig.pos('pelvis', new Vector3());
      h.pitch('Head', -4);
      for (const [i, k, n] of [
        [0, 1, 'l'],
        [1, -1, 'r'],
      ] as const) {
        hands[i]
          .copy(hip)
          .addScaledVector(f, -0.19)
          .addScaledVector(side, 0.045 * k).y += 0.06;
        h.rig.ik('upperarm_' + n, 'lowerarm_' + n, 'hand_' + n, hands[i], 1);
      }
      h.rig.pos('neck_01', neck).y += 0.03;
      rope.set(neck, f.negate());
    };
    return {
      reset() {
        t = 0;
        pulls = Infinity;
        pulled = turns = false;
        move(VIEW.rope, 1, VIEW.rope);
        w.bare = true;
        w.fight.guards.truce = true;
        w.hunger.on = false;
        stand = new Stand(S.up);
        h.pos.set(0, S.up, S.z);
        h.yaw = 0;
        h.act = undefined;
        h.perform(stand);
        trap.set(0, 0);
        cam();
        const reader = s.folk(s.who('reader'))!;
        reader.seat = { clip: 'Idle_Talking_Loop', loop: true };
        reader.sees = new Vector3(-0.9, S.up + 0.9, -0.6);
        s.folk(s.who('hangman'))!.seat = { clip: 'Idle_FoldArms_Loop', loop: true };
        s.cast.forEach((r, i) => {
          const f = i > 3 && s.folk(w.enemies[i]);
          if (!f) return;
          f.sees = new Vector3(0, S.up + 1.5, S.z);
          if (r.who === 'widow') f.seat = { clip: 'Idle_FoldArms_Loop', from: 0.3 * (i % 5), loop: true };
        });
        s.skip = skip;
        s.wait(SPEAKS);
        s.tell('tace', s.who('reader'));
        s.tell('bread', s.who('reader'), () => move(VIEW.read, 3));
        s.tell('kneel', s.who('reader'));
        s.tell('only', s.who('widow'), () => {
          move(VIEW.people, 1, VIEW.people);
          const e = s.who('widow')!;
          s.folk(e)!.seat = { clip: 'Idle_No_Loop', loop: true, blend: 0.25 };
          e.perform();
        });
        s.tell('quiet', s.who('guard'));
        s.tell('theft', s.who('reader'), () => move(VIEW.close, 5, VIEW.wide));
        s.tell('knots', s.who('reader'), () => {
          move(VIEW.last, 6, VIEW.knots);
          turns = true;
          reader.e.yaw = 1.2;
          reader.sees = s.who('hangman')!.rig.pos('Head', new Vector3());
        });
      },
      step(_, dt) {
        t += dt;
        if (to === VIEW.rope && t > ROPE) move(VIEW.face, FACE - ROPE);
        if (pulls === Infinity && !s.talks) {
          pulls = t + NODS;
          s.skip = undefined;
        }
        cam();
        if (turns) {
          const e = s.who('reader')!;
          e.yaw += (1.75 - e.yaw) * (1 - Math.exp(-5 * dt));
        }
        const p = t - pulls,
          at = (x: number) => p >= x && p - dt < x;
        if (!pulled && p >= 0) {
          pulled = true;
          s.folk(man)!.seat = { clip: 'Idle_Loop', loop: true };
          man.perform({ clip: 'Idle_Loop', loop: true, blend: 0.3 });
        }
        if (at(LEVER)) w.onEvent('lever', man.pos, 1);
        trap.set(soft((p - DROPS) / 0.16), soft((p - LEVER) / 0.3));
        if (stand.falls < 0 && p > DROPS) {
          stand.falls = 0;
          w.onEvent('trap', h.pos, 1);
        }
        if (p > DARK) {
          s.black = true;
          s.dark = 1;
        }
        if (p > OVER) s.go('night');
      },
    };
  },
};
