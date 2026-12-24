import { Vector3 } from 'three/webgpu';
import { CART } from '../looks/gallows';
import { Wake } from './acts';
import { drawing } from './props';
import { type Chapter, add } from './stage';

/** NIGHT. s she lies there at most; how close he comes to her, m */
const LIES = 3.2,
  GIVES = 1.35,
  /** The way to his house */ HOME = [7.2, 5.4] as const;

export const night: Chapter = {
  name: 'Night',
  look: () => 'gallowsnight',
  start: [CART.x - 0.15, CART.z, -Math.PI / 2],
  mantle: false,
  cast: () => [
    { who: 'hangman', at: [-1.2, 2.7, 2.5], has: 'lantern' },
    { who: 'hanged', at: [CART.x - 0.1, CART.z - 0.42, -Math.PI / 2 + 0.1], up: CART.up },
    { who: 'hanged2', at: [CART.x, CART.z + 0.44, -Math.PI / 2 - 0.12], up: CART.up },
  ],
  play(s) {
    const w = s.world,
      h = w.hero,
      man = s.who('hangman')!;
    s.put(drawing(0));
    let t = 0,
      wake: Wake,
      stage: 'lies' | 'rises' | 'comes' | 'gives' | 'goes' = 'lies',
      since = 0,
      dropped = false;
    const view = { at: new Vector3(CART.x + 0.9, 0.95, CART.z + 0.35), off: new Vector3(1.6, 2.1, 5.6), fov: 32 };
    const to = (x: typeof stage) => {
      stage = x;
      since = 0;
    };
    w.offers.unshift(() => {
      if (s.next || w.bare) return;
      const near = Math.hypot(h.pos.x - HOME[0], h.pos.z - HOME[1]) < 1.9;
      return near ? { text: 'Go home', go: () => s.go('den') } : undefined;
    });
    return {
      reset() {
        t = since = 0;
        stage = 'lies';
        dropped = false;
        w.bare = true;
        w.shot = view;
        w.hunger.on = false;
        wake = new Wake(CART.up, [CART.x + 0.75, CART.z + 1.75, 1.2]);
        h.pos.set(CART.x - 0.15, CART.up, CART.z);
        h.yaw = -Math.PI / 2;
        h.perform(wake);
        for (const [i, id] of ['hanged', 'hanged2'].entries())
          s.folk(s.who(id))!.seat = { clip: 'Death01', from: 2.3 + i * 0.05, to: 2.4, hold: true };
        s.folk(man)!.pace = 1.15;
      },
      step(_, dt) {
        t += dt;
        since += dt;
        // close, until she stands on her own feet
        w.shot = stage === 'lies' || (stage === 'rises' && since < 2.6) ? view : undefined;
        const f = s.folk(man)!;
        if (stage === 'lies' && (t > LIES || (t > 1.2 && h.wish.lengthSq() > 0))) {
          wake.t = 0;
          w.onEvent('rise', h.pos, 0.6);
          to('rises');
        }
        if (stage === 'rises') {
          // he hears it, turns round, and lets go of the light
          if (since > 0.55) f.watches = true;
          if (!dropped && since > 1.35) {
            dropped = true;
            if (man.alive) man.held.lantern.drop(man.forward(new Vector3()).multiplyScalar(0.35).setY(0.2));
          }
          if (h.act !== wake && since > 3.4) to('comes');
        }
        if (!man.alive) {
          // there is nobody to give them to her. They are in his belt
          if (w.bare) w.bare = false;
          add(s.tale.dead, 'hangman');
          return;
        }
        const d = man.pos.distanceTo(h.pos);
        if (stage === 'comes') {
          f.goal = d > GIVES ? (f.goal ?? new Vector3()).copy(h.pos) : undefined;
          if (d <= GIVES + 0.05) {
            to('gives');
            f.goal = undefined;
            f.seat = { clip: 'Interact', from: 0.2, to: 1.9 };
          }
        }
        if (stage === 'gives') {
          if (since - dt < 0.65 && since >= 0.65) {
            w.bare = false;
            w.onEvent('take', h.pos, 1);
          }
          if (since - dt < 1 && since >= 1) s.say('tied', man);
          if (since > 1.7) {
            f.seat = undefined;
            to('goes');
          }
        }
        if (stage === 'goes') {
          const there = Math.hypot(man.pos.x - HOME[0], man.pos.z - HOME[1]) < 1;
          f.goal = since > 1.2 && !there ? (f.goal ?? new Vector3(HOME[0] - 0.5, 0, HOME[1] - 0.6)) : undefined;
        }
      },
    };
  },
};
