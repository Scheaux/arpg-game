import { Vector3 } from 'three/webgpu';
import type { World } from '../game/World';
import { FIRES } from '../looks/castle';
import type { Mixer } from './Sound';
import { type Ground, throat } from './sounds';

/** What a place sounds like. x and z are where she is. */
export interface Setting {
  /** dB */ wind: (x: number, z: number) => number;
  /** What she walks on. Stone if it is left out */ ground?: (x: number, z: number) => Ground;
  /** 0 outside .. 1 in a hall of stone */ hall?: (x: number, z: number) => number;
  /** dB of what comes back from the walls */ echo?: number;
  fires?: readonly (readonly [x: number, y: number, z: number, dB: number])[];
  /** What can be heard from far away, and where she has to be for it */ far?: (x: number, z: number) => string[];
}
const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  earth = () => 'earth' as const;

/** The looks. The test room is not here and stays silent. */
export const PLACES: Record<string, Setting> = {
  castle: {
    // sheltered between the walls, in the open on the bridge, and something in between among the graves
    wind: x => -33 + 9 * smooth(5, 13, x) - 4 * smooth(20, 28, x),
    ground: x => (x < 24.3 ? 'stone' : 'earth'),
    hall: x => 1 - smooth(6.5, 12.5, x),
    echo: -13,
    fires: FIRES,
    far: x =>
      x < 9 ? ['chain', 'door', 'chain', 'rubble'] : x < 24 ? ['rubble', 'crow', 'rubble', 'door'] : ['crow', 'crow', 'door', 'rubble'],
  },
  castleday: {
    wind: x => -35 + 9 * smooth(5, 13, x) - 4 * smooth(20, 28, x),
    ground: x => (x < 24.3 ? 'stone' : 'earth'),
    hall: x => 1 - smooth(6.5, 12.5, x),
    echo: -13,
    fires: FIRES,
    far: x => (x < 9 ? ['bell', 'door', 'rubble'] : ['crow', 'bell', 'crow']),
  },
  gallows: { wind: () => -36, far: () => ['bell', 'crow', 'door'] },
  gallowsnight: { wind: () => -31, far: () => ['door', 'crow', 'chain'] },
  den: { wind: () => -46, hall: () => 0.35, echo: -20, fires: [[1.9, 0.4, -3.3, -21]], far: () => ['door', 'chain'] },
  denday: { wind: () => -46, hall: () => 0.35, echo: -20, fires: [[1.9, 0.4, -3.3, -21]], far: () => ['bell', 'crow', 'door'] },
  crypt: { wind: () => -40 },
  graveyard: { wind: () => -30, ground: earth },
  temple: { wind: () => -36 },
  desert: { wind: () => -27, ground: earth },
};
/** How far off a fire can be heard, m */
const GLOW = 9,
  /** s between two sounds from far away, and two groans of somebody who stands around */ FAR = [20, 60],
  GROAN = [4, 11],
  /** Health below which she hears her heart, and s between two beats, at worst and at best */ FAINT = 35,
  BEAT = [0.62, 1],
  /** m/s: from here she runs, and from here she stands */ RUNS = 2.5,
  STANDS = 0.8,
  v = new Vector3();

/** Everything that is heard without anything happening. Only called while the game plays; it looks at the world and never touches it. */
export class Place {
  private t = 0;
  private far = 12;
  private groan = 3;
  private beat = 0;
  private runs = false;
  private seed = 3301;
  constructor(
    private mixer: Mixer,
    /** Left or right of the picture, and how near to her */ private spot: (at: Vector3) => { side: number; near: number; dull: boolean },
    private set?: Setting,
  ) {}
  private r([a, b]: number[] = [0, 1]) {
    this.seed = (this.seed * 48271) % 2147483647;
    return a + ((b - a) * this.seed) / 2147483647;
  }
  ground(at: Vector3): Ground {
    return this.set?.ground?.(at.x, at.z) ?? 'stone';
  }
  /** dB of the two winds: they swell and die down, never together, and differently where she goes. */
  gusts(x: number, z: number) {
    const t = this.t,
      base = this.set?.wind(x, z) ?? -99,
      gust = (a: number) =>
        3.2 * Math.sin(t * 0.21 + a + x * 0.12) + 2.2 * Math.sin(t * 0.53 + a * 2.3 - z * 0.1) + 1.2 * Math.sin(t * 1.27 + a * 5);
    return [base + gust(0), base - 1 + gust(2.4)];
  }
  /** dB of a fire. */
  glow([x, , z, loud]: readonly number[], at: Vector3) {
    const near = 1 - Math.hypot(x - at.x, z - at.z) / GLOW;
    return near > 0 ? loud + 40 * Math.log10(near) : -99;
  }
  /** dt: s the game has gone on. */
  step(dt: number, w: World) {
    const { mixer: M, set } = this,
      h = w.hero,
      { x, z } = h.pos;
    this.t += dt;
    if (set) {
      this.gusts(x, z).forEach((dB, i) => M.loop('wind' + i, 'wind', i, dB, i ? 0.45 : -0.45));
      set.fires?.forEach((f, i) => M.loop('fire' + i, 'fire', 0, this.glow(f, h.pos), this.spot(v.set(f[0], f[1], f[2])).side));
      if (set.echo !== undefined) M.echo(set.hall?.(x, z) ?? 0, set.echo);
      if (set.far && (this.far -= dt) < 0) {
        this.far = this.r(FAR);
        const all = set.far(x, z);
        M.play(all[Math.floor(this.r() * all.length)], { side: this.r([-0.7, 0.7]), dull: true });
      }
    }
    // One of those who stand around and have not noticed her
    if ((this.groan -= dt) < 0) {
      this.groan = this.r(GROAN);
      const idle = w.enemies.filter(e => e.alive && !e.kind.voice && !e.mind.after && e.pos.distanceTo(h.pos) < 14),
        e = idle[Math.floor(this.r() * idle.length)];
      if (e) M.play('groan', { ...this.spot(e.pos), power: 0.5, who: e, pitch: throat(w.enemies.indexOf(e)) });
    }
    if (h.hp > 0 && h.hp < FAINT && !h.down) {
      if ((this.beat -= dt) < 0) {
        M.play('heart', { power: 1 - (0.5 * h.hp) / FAINT });
        this.beat = BEAT[0] + ((BEAT[1] - BEAT[0]) * h.hp) / FAINT;
      }
    } else this.beat = 0;
    const speed = h.vel.length();
    if (this.runs ? speed < STANDS : speed > RUNS) {
      this.runs = !this.runs;
      if (!h.act && !h.casting && !h.swing) M.play('cloth', { power: this.runs ? 0.7 : 1 });
    }
  }
}
