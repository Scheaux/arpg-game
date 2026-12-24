import type { Inquisitor } from '../game/inquisitor';
import { drawing } from './props';
import type { Chapter } from './stage';

/** THE DEAL. m from him: he says it, she can take the paper, and by then she has turned her back on him. s until the second line */
const SAYS = 6,
  TAKES = 2.2,
  LEAVES = 9.5,
  SECOND = 3.6,
  HOME = [7.2, 5.4] as const;

export const deal: Chapter = {
  name: 'Deal',
  look: () => 'gallowsnight',
  start: [6.3, 4.9, -2.2],
  mantle: true,
  cast: () => [{ who: 'inquisitor', at: [-0.6, 1.3, 1.1], has: 'paper' }],
  play(s) {
    const w = s.world,
      h = w.hero,
      e = s.who('inquisitor')!,
      him = s.mind<Inquisitor>(e)!;
    s.put(drawing(s.tale.escaped));
    let said = -1;
    const no = () => {
      if (s.tale.inquisitor) return;
      s.tale.deal = 'no';
      w.fight.guards.truce = false;
      him.fight();
    };
    him.onHurt = no;
    const was = w.onFate;
    w.onFate = (f, x) => {
      was(f, x);
      if (x !== e) return;
      s.tale.inquisitor = f;
      s.tale.full = f === 'fed';
    };
    w.offers.unshift(() => {
      if (s.next || h.act) return;
      const d = e.pos.distanceTo(h.pos);
      if (said > 0.6 && him.mood === 'waits' && d < TAKES)
        return {
          text: 'Take the paper',
          go: () => {
            s.tale.deal = 'yes';
            w.fight.guards.truce = true;
            e.held.paper.thing.visible = false;
            w.onEvent('take', h.pos, 1);
            him.leave();
          },
        };
      const over = s.tale.inquisitor || (s.tale.deal === 'yes' && (e.gone || d > 5));
      if (over && Math.hypot(h.pos.x - HOME[0], h.pos.z - HOME[1]) < 2.2) return { text: 'Go home', go: () => s.go('den') };
    });
    return {
      reset() {
        said = -1;
        e.perform({ clip: 'Idle_Loop', loop: true });
      },
      step(_, dt) {
        const d = e.pos.distanceTo(h.pos);
        if (said >= 0) said += dt;
        if (him.mood !== 'waits') return;
        him.watches = d < SAYS + 2;
        if (said < 0) {
          if (d < SAYS) {
            said = 0;
            s.say('work', e);
          }
          return;
        }
        if (said - dt < SECOND && said >= SECOND) s.say('offer', e);
        if (d > LEAVES && said > 1) no();
      },
    };
  },
};
