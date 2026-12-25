import { BackSide, BufferAttribute, Color, Group, Mesh, MeshBasicMaterial, Scene, SphereGeometry, Vector3 } from 'three/webgpu';
import { Level } from '../game/Level';
import { LEVEL, buildCastle } from './castle';
import { HOUSE, buildDen } from './den';
import { SQUARE, SQUARE_NIGHT, buildSquare, buildSquareNight } from './gallows';
import type { Built, RGB } from './kit';

/** A look is a place: its stones, its light, its fog and its colours. Everything worth tuning is in these tables. */
export interface Grade { exposure: number; sat: number; shadow: RGB; high: RGB; bloom: number; vignette: number; /** >1 deepens the darks */ contrast: number }
export interface Look {
  name: string; line: string; bg: number; /** fog per metre, and extra fog lying low */ fog: number; low: number; lowTop: number;
  env: { sky: number; mid: number; ground: number; i: number }; hemi: [number, number, number];
  /** main light: direction it comes from, colour, strength */ key: { from: RGB; color: number; i: number; soft: number }; rim: { from: RGB; color: number; i: number };
  /** visible light shafts, 0 = none */ rays: number; /** soft light that follows the hero so she always reads against the dark */ aura: { color: number; i: number }; grade: Grade; /** the sky above it is the night sky */ moonlit?: boolean; /** Only the story goes there */ story?: boolean; level?: Level;
  /** Mist, if there is any */ haze?: RGB; /** Its own stones. The same place at another hour shares them */ build(root: Group): Promise<Built>; day?: boolean;
}
/** The moonlight of every night: violet, as dark as it may be without losing her */
const NIGHT = {
  haze: [.0436, .0399, .08] as RGB, bg: 0x0d0c13, fog: .02, low: .03, lowTop: 1.2, moonlit: true, env: { sky: 0x706b94, mid: 0x3e3b54, ground: 0x07060a, i: .6 }, hemi: [0x706b94, 0x0c0b10, .42] as [number, number, number], rim: { from: [.8, .45, -.4] as RGB, color: 0xc8beee, i: 1.7 },
  grade: { exposure: 1.2, sat: .66, shadow: [.967, .933, 1.147] as RGB, high: [1.013, .98, 1.04] as RGB, bloom: .55, vignette: .85, contrast: 1.1 },
}, MOON = 0xc8beee;

export const LOOKS: Record<string, Look> = {
  castle: {
    ...NIGHT, name: 'Church', line: 'Ruined chapel, bridge over the mist, graves under a violet moon', level: LEVEL,
    key: { from: [-.34, .64, -.68], color: MOON, i: 5, soft: 2.2 }, rays: .45, aura: { color: 0xf3ecf2, i: 8.5 }, build: buildCastle,
  },
  // the same place in the sun
  castleday: {
    name: 'Castle by day', line: 'The chapel, the bridge and the graves at noon', bg: 0x93a3ae, fog: .014, low: .012, lowTop: 1.2, level: LEVEL, story: true,
    env: { sky: 0xb4c8dc, mid: 0x8d8778, ground: 0x3a342a, i: .8 }, hemi: [0xbcd2ea, 0x5b4e3c, 1.15],
    key: { from: [-.3, .85, .42], color: 0xffe6bd, i: 10, soft: 1.4 }, rim: { from: [.8, .45, -.4], color: 0xcfe0f2, i: .9 }, rays: 0, aura: { color: 0xfff2dc, i: 1.2 },
    grade: { exposure: .95, sat: .82, shadow: [.95, 1, 1.07], high: [1.04, 1.01, .95], bloom: .25, vignette: .45, contrast: 1.08 }, build: buildCastle, haze: [.2, .21, .21], day: true,
  },
  gallows: {
    name: 'Gallows at noon', line: 'A square, a scaffold, and everybody has come', bg: 0x9db0bd, fog: .012, low: .008, lowTop: 1.2, level: SQUARE, story: true,
    env: { sky: 0xb8cce0, mid: 0x968c7a, ground: 0x40382c, i: .8 }, hemi: [0xc0d6ee, 0x64533e, 1.15],
    key: { from: [.4, .82, .42], color: 0xffeccc, i: 6.4, soft: 1.6 }, rim: { from: [-.8, .4, -.4], color: 0xd6e4f2, i: .9 }, rays: 0, aura: { color: 0xfff2dc, i: .8 },
    grade: { exposure: .95, sat: .85, shadow: [.95, 1, 1.07], high: [1.04, 1.01, .95], bloom: .25, vignette: .5, contrast: 1.08 }, build: buildSquare,
  },
  gallowsnight: {
    ...NIGHT, name: 'Gallows at night', line: 'A cart under the scaffold', level: SQUARE_NIGHT, story: true,
    key: { from: [-.4, .7, .3], color: MOON, i: 5, soft: 2.2 }, rays: 0, aura: { color: 0xf3ecf2, i: 8 }, build: buildSquareNight,
  },
  den: {
    name: 'The hangman\'s house', line: 'A table, a fire, and a door nobody knocks at', bg: 0x040305, fog: .01, low: .01, lowTop: 1, level: HOUSE, story: true,
    env: { sky: 0x2a2a3c, mid: 0x3a2414, ground: 0x0a0705, i: .7 }, hemi: [0x6a6488, 0x2c1c10, .7],
    key: { from: [-.3, .85, .42], color: 0xffc590, i: 1.5, soft: 5 }, rim: { from: [.3, .5, -.8], color: 0x8a9ae0, i: .9 }, rays: 0, aura: { color: 0xffd9b0, i: 4 },
    grade: { exposure: 1.2, sat: .8, shadow: [.92, .96, 1.14], high: [1.06, 1, .92], bloom: .5, vignette: .85, contrast: 1.08 }, build: buildDen,
  },
  denday: {
    name: 'The hangman\'s house by day', line: 'The same table', bg: 0x0a0907, fog: .01, low: .01, lowTop: 1, level: HOUSE, story: true,
    env: { sky: 0x9aa6b2, mid: 0x5a4a38, ground: 0x1c140d, i: .75 }, hemi: [0xaebccc, 0x4a3826, 1],
    key: { from: [-.35, .8, -.4], color: 0xfff0d6, i: 3.2, soft: 3 }, rim: { from: [.3, .5, -.8], color: 0xcfe0f2, i: .9 }, rays: 0, aura: { color: 0xffe9cc, i: 3 },
    grade: { exposure: 1.1, sat: .82, shadow: [.95, .99, 1.08], high: [1.05, 1, .94], bloom: .35, vignette: .7, contrast: 1.08 }, build: buildDen, day: true,
  },
};

/** What shiny things reflect: a soft sky over a dark ground with a glow where the key light is. */
export function envScene(L: Pick<Look, 'env' | 'key'>) {
  const s = new Scene(), g = new SphereGeometry(10, 48, 32), P = g.attributes.position, c = new Float32Array(P.count * 3), a = new Color(L.env.sky), b = new Color(L.env.mid), d = new Color(L.env.ground), k = new Vector3(...L.key.from).normalize(), kc = new Color(L.key.color), q = new Color(), v = new Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); q.copy(b).lerp(v.y > 0 ? a : d, Math.min(1, Math.abs(v.y) * 1.7)); const e = Math.max(0, v.dot(k)) ** 14 * 5; q.r += kc.r * e; q.g += kc.g * e; q.b += kc.b * e; c.set([q.r, q.g, q.b], i * 3); }
  g.setAttribute('color', new BufferAttribute(c, 3)); s.add(new Mesh(g, new MeshBasicMaterial({ side: BackSide, vertexColors: true }))); return s;
}
