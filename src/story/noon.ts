import { Vector3 } from 'three/webgpu';
import type { Role } from '../game/cast';
import { SCAFFOLD as S } from '../looks/gallows';
import { Stand } from './acts';
import { Rope, Trapdoor, drawing } from './props';
import type { Chapter } from './stage';

/** NOON. s from the first picture. A rope, she under it, everybody else, and then nothing. */
export const NOON = { rope: 2.4, face: 5, wide: 6.6, reads: 4.7, lever: 10.4, drops: 10.75, dark: 10.9, over: 12.4 };
const N = NOON,
  soft = (x: number) => {
    const k = Math.max(0, Math.min(1, x));
    return k * k * (3 - 2 * k);
  };
/** [what the camera looks at, from how far, how wide] */
const VIEW: [at: number[], off: number[], fov: number][] = [
  [[0, 3.72, S.z], [0.5, -0.5, 3.4], 20],
  [[0, 2.72, S.z], [0.75, -0.25, 4.2], 27],
  [[0, 2.05, S.z], [1.6, 1.0, 10.8], 36],
];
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
  cast: () => [
    { who: 'reader', at: [-1.3, -1.35, 0.35], up: S.up, has: 'paper' },
    { who: 'hangman', at: [1.62, -1.62, -Math.PI / 2], up: S.up },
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
      read = false,
      pulled = false;
    const shot = { at: new Vector3(), off: new Vector3(), fov: 30 };
    const cam = () => {
      const k = t < N.wide ? soft((t - N.rope) / (N.face - N.rope)) : 1 + soft((t - N.wide) / 2.6),
        i = Math.min(1, Math.floor(k)),
        f = k - i,
        [a, b] = [VIEW[i], VIEW[i + 1]];
      shot.at.fromArray(a[0]).lerp(neck.fromArray(b[0]), f);
      shot.off.fromArray(a[1]).lerp(neck.fromArray(b[1]), f);
      shot.fov = a[2] + (b[2] - a[2]) * f;
      w.shot = shot;
    };
    w.offers.unshift(() =>
      t > 1 && t < N.lever - 0.4 && !s.next ? { text: 'Get it over with', go: () => (t = N.lever - 0.4) } : undefined,
    );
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
        read = pulled = false;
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
      },
      step(_, dt) {
        t += dt;
        cam();
        if (!read && t > N.reads) {
          read = true;
          s.say('theft', s.who('reader'));
        }
        const man = s.who('hangman')!;
        if (!pulled && t > N.lever - 0.55) {
          pulled = true;
          s.folk(man)!.seat = undefined;
          man.perform({ clip: 'Interact', from: 0.25, rate: 1, hold: true, to: 1.3, blend: 0.12 });
          s.folk(man)!.seat = { clip: 'Interact', from: 1.3, to: 1.31, hold: true };
        }
        if (t - dt < N.lever && t >= N.lever) w.onEvent('lever', man.pos, 1);
        trap.set(soft((t - N.drops) / 0.16), soft((t - N.lever) / 0.3));
        if (stand.falls < 0 && t > N.drops) {
          stand.falls = 0;
          w.onEvent('trap', h.pos, 1);
        }
        if (t > N.dark) {
          s.black = true;
          s.dark = 1;
        }
        if (t > N.over) s.go('night');
      },
    };
  },
};
