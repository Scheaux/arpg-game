import { BackSide, BufferAttribute, Color, Group, Mesh, MeshBasicMaterial, Scene, SphereGeometry, Vector3 } from 'three/webgpu';
import { Level } from '../game/Level';
import { vec3 } from 'three/tsl';
import { LEVEL, buildCastle } from './castle';
import { HOUSE, buildDen, buildDenDay } from './den';
import { SQUARE, SQUARE_NIGHT, buildSquare, buildSquareNight } from './gallows';
import { Fire, Masonry, Props, RGB, canopy, deadTree, grass, groundMesh, mist, model, motes, noise, rng, solid, surf } from './kit';

/**
 * Four directions for the game's look: same characters, same fight, different light and ground.
 * A look is a palette (light, fog, grade) plus a small set piece. Everything worth tuning is in these tables.
 */
export interface Grade { exposure: number; sat: number; shadow: RGB; high: RGB; bloom: number; vignette: number; /** >1 deepens the darks */ contrast: number }
export interface Look {
  name: string; line: string; bg: number; /** fog per metre, and extra fog lying low */ fog: number; low: number; lowTop: number;
  env: { sky: number; mid: number; ground: number; i: number }; hemi: [number, number, number];
  /** main light: direction it comes from, colour, strength */ key: { from: RGB; color: number; i: number; soft: number }; rim: { from: RGB; color: number; i: number };
  /** visible light shafts, 0 = none */ rays: number; /** soft light that follows the hero so she always reads against the dark */ aura: { color: number; i: number }; grade: Grade; /** live moonlight controls */ moonlit?: boolean; /** Only the story goes there */ story?: boolean; level?: Level; build(root: Group, haze?: any): Promise<(t: number, focus: Vector3) => void>;
}
const at = (r: number, a: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
/** Flat where people fight, uneven beyond it. */
const rough = (amp: number, r0 = 6.2, r1 = 11, f = .33) => (x: number, z: number) => { const d = Math.hypot(x + 1, z), k = Math.min(1, Math.max(0, (d - r0) / (r1 - r0))); return k * k * (3 - 2 * k) * (noise(x * f, 0, z * f) * .5 + .55) * amp; };

export const LOOKS: Record<string, Look> = {
  castle: {
    name: 'Castle & graveyard', line: 'Ruined chapel, bridge over the mist, graves under a violet moon', bg: 0x0f0c1a, fog: .02, low: .03, lowTop: 1.2, moonlit: true, level: LEVEL,
    env: { sky: 0x6c60a6, mid: 0x1c1830, ground: 0x07060a, i: .6 }, hemi: [0x6c60a6, 0x0c0b10, .42],
    key: { from: [-.34, .64, -.68], color: 0xc6b4ff, i: 5, soft: 2.2 }, rim: { from: [.8, .45, -.4], color: 0xc6b4ff, i: 1.7 }, rays: .45, aura: { color: 0xf3ecf2, i: 8.5 },
    grade: { exposure: 1.2, sat: .74, shadow: [.95, .9, 1.22], high: [1.02, .97, 1.06], bloom: .55, vignette: .85, contrast: 1.1 }, build: buildCastle,
  },
  // the same place in the sun
  castleday: {
    name: 'Castle by day', line: 'The chapel, the bridge and the graves at noon', bg: 0x93a3ae, fog: .014, low: .012, lowTop: 1.2, level: LEVEL, story: true,
    env: { sky: 0xb4c8dc, mid: 0x8d8778, ground: 0x3a342a, i: .8 }, hemi: [0xbcd2ea, 0x5b4e3c, 1.15],
    key: { from: [-.3, .85, .42], color: 0xffe6bd, i: 10, soft: 1.4 }, rim: { from: [.8, .45, -.4], color: 0xcfe0f2, i: .9 }, rays: 0, aura: { color: 0xfff2dc, i: 1.2 },
    grade: { exposure: .95, sat: .82, shadow: [.95, 1, 1.07], high: [1.04, 1.01, .95], bloom: .25, vignette: .45, contrast: 1.08 }, build: root => buildCastle(root, vec3(.2, .21, .21)),
  },
  gallows: {
    name: 'Gallows at noon', line: 'A square, a scaffold, and everybody has come', bg: 0x9db0bd, fog: .012, low: .008, lowTop: 1.2, level: SQUARE, story: true,
    env: { sky: 0xb8cce0, mid: 0x968c7a, ground: 0x40382c, i: .8 }, hemi: [0xc0d6ee, 0x64533e, 1.15],
    key: { from: [.4, .82, .42], color: 0xffeccc, i: 6.4, soft: 1.6 }, rim: { from: [-.8, .4, -.4], color: 0xd6e4f2, i: .9 }, rays: 0, aura: { color: 0xfff2dc, i: .8 },
    grade: { exposure: .95, sat: .85, shadow: [.95, 1, 1.07], high: [1.04, 1.01, .95], bloom: .25, vignette: .5, contrast: 1.08 }, build: buildSquare,
  },
  gallowsnight: {
    name: 'Gallows at night', line: 'A cart under the scaffold', bg: 0x0f0c1a, fog: .02, low: .03, lowTop: 1.2, moonlit: true, level: SQUARE_NIGHT, story: true,
    env: { sky: 0x6c60a6, mid: 0x1c1830, ground: 0x07060a, i: .6 }, hemi: [0x6c60a6, 0x0c0b10, .42],
    key: { from: [-.4, .7, .3], color: 0xc6b4ff, i: 5, soft: 2.2 }, rim: { from: [.8, .45, -.4], color: 0xc6b4ff, i: 1.7 }, rays: 0, aura: { color: 0xf3ecf2, i: 8 },
    grade: { exposure: 1.2, sat: .74, shadow: [.95, .9, 1.22], high: [1.02, .97, 1.06], bloom: .55, vignette: .85, contrast: 1.1 }, build: buildSquareNight,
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
    grade: { exposure: 1.1, sat: .82, shadow: [.95, .99, 1.08], high: [1.05, 1, .94], bloom: .35, vignette: .7, contrast: 1.08 }, build: buildDenDay,
  },
  crypt: {
    name: 'Torchlit crypt', line: 'Warm fire pools in near-black stone', bg: 0x030303, fog: .03, low: .02, lowTop: .8,
    env: { sky: 0x1b2230, mid: 0x2a1a10, ground: 0x0a0705, i: .8 }, hemi: [0x5b74a6, 0x1a140f, .6],
    key: { from: [-.62, .72, -.38], color: 0xffb27c, i: 2.3, soft: 5 }, rim: { from: [.7, .5, -.7], color: 0x86a8ea, i: 1.9 }, rays: .2, aura: { color: 0xffd2a4, i: 9 },
    grade: { exposure: 1.2, sat: .74, shadow: [.86, .96, 1.16], high: [1.07, 1, .9], bloom: .6, vignette: .95, contrast: 1.12 },
    async build(root) {
      const [flag, blocks, dirt, statue, candles, rocks, pit] = await Promise.all([surf('monastery_stone_floor'), surf('medieval_blocks_03'), surf('forest_ground_04'), model('gothic_statue'), model('brass_candleholders'), model('rock_moss_set_02'), model('stone_fire_pit')]), r = rng(41), P = new Props(root), F = new Fire(root), M = new Masonry(r), S = new Masonry(r);
      root.add(groundMesh({ base: { s: flag, scale: .34, tint: [.4, .41, .45], sat: .3, rough: .92 }, over: { s: dirt, scale: .5, tint: [.24, .22, .2], sat: .5 }, cover: .4, patch: .42, water: .31, waterTint: [.014, .013, .013], mirror: true, flow: .1 }));
      M.wall(-11, -5.6, 8, -5.6, t => 2.9 + noise(t * 9, 1, 0) * .7, .7).wall(-9.4, -5.6, -9.4, 7, t => 2.6 - t * 1.4 + noise(t * 8, 4, 0) * .5, .7).wall(7, -5.6, 7, 7, t => 2.3 - t * 1.5 + noise(t * 7, 8, 0) * .5, .7);
      M.column(-7.2, -3.6, .42, 4.6, { whole: true }).column(-3.4, -4.2, .42, 4.6, { whole: true }).column(1.6, -4.2, .42, 4.6, { whole: true }).column(5.4, -3.4, .42, 1.5).column(-7.6, 2.4, .42, .95).column(5.2, 2.7, .42, 1.1);
      for (let i = 0; i < 4; i++) M.add(M.drum(.42, .6), 3.7 + i * .66, .4, .5 + i * .24, -.35, 0, Math.PI / 2 + r.s(.05)); // the fallen column
      M.box(2.1, .3, 1.7, -.9, .15, -4.3).box(1.6, .28, 1.3, -.9, .44, -4.3);
      for (const [x, z, a] of [[-6.4, -.6, 1.45], [4.6, -1.9, -.25]] as const) { S.box(2.3, .2, 1.15, x, .1, z, a).box(2.05, .58, .9, x, .49, z, a).box(2.25, .17, 1.08, x + .06, .87, z + .04, a + .07); }
      for (let i = 0; i < 26; i++) { const [x, z] = at(r.in(5.4, 8.2), r() * 6.3); if (z < 4.2) M.box(r.in(.12, .42), r.in(.1, .26), r.in(.12, .34), x - .8, .08, z, r() * 6, r.s(.3), r.s(.3)); }
      root.add(M.build(solid({ s: blocks, scale: .42, tint: [.4, .4, .43], sat: .35 }, { tint: [.02, .018, .016], amount: .28 })), S.build(solid({ s: blocks, scale: .3, tint: [.62, .6, .58], sat: .25 }, { tint: [.03, .027, .024], amount: .3 })));
      P.dress(statue, [.62, .6, .56], .5, { tint: [.03, .028, .025], amount: .25 }); P.put(statue, null, -.9, -4.35, { s: 1.25, y: .57 });
      P.dress(candles, [.8, .75, .7]); const top = P.height(candles, 'brass_candleholder_01'); for (const [x, z, s] of [[-2.35, -3.5, 1.5], [-2.12, -3.28, 1.1], [.6, -3.45, 1.5], [.38, -3.22, 1.1], [-5.75, .5, 1.3], [-5.6, .22, 1], [3.5, -.98, 1.4], [3.28, -1.2, 1], [3.75, -.85, 1.1]]) { P.put(candles, 'brass_candleholder_01', x, z, { s, ry: x }); F.flame(x, top * s - .012, z, .13 * s, [1, .5, .14]); }
      P.dress(rocks, [.38, .38, .42], .3); for (let i = 0; i < 9; i++) { const [x, z] = at(r.in(5.6, 7.4), i * .7 + 2.4); P.put(rocks, 'rock_moss_set_02_rock' + String(7 + i % 7).padStart(2, '0'), x - .8, z, { s: r.in(.2, .42), ry: r() * 6 }); }
      P.dress(pit, [.3, .28, .27], .4); for (const [x, z] of [[-5.2, -2.7], [3.2, -3.1], [-6.1, 3.7]] as const) { P.put(pit, null, x, z, { s: .62 }); for (let i = 0; i < 3; i++) F.flame(x + r.s(.13), .1, z + r.s(.13), r.in(.62, .95)); F.light(x + .1, .95, z + .12, 0xff9148, 30, 9.5); }
      for (const [x, z] of [[-2.2, -3.2], [.5, -3.1], [-5.5, .5], [3.4, -.8]]) F.light(x, .75, z, 0xffb060, 3.2, 4);
      const D = motes(260, [1, .55, .25], { rise: .1, drift: .05, glow: .45, size: .016 }); root.add(D.mesh); return (t, f) => { F.update(t, f); D.follow(f); };
    },
  },
  graveyard: {
    name: 'Moonlit graveyard', line: 'Cold moon, wet mud, mist and one warm lantern', bg: 0x0a1018, fog: .03, low: .04, lowTop: 1.1,
    env: { sky: 0x4a6a94, mid: 0x1c2836, ground: 0x07080a, i: .62 }, hemi: [0x5f83b8, 0x0b0c0f, .5],
    key: { from: [.55, .62, -.6], color: 0xa9c8ff, i: 4.6, soft: 2.4 }, rim: { from: [-.8, .4, -.3], color: 0xa9bfdc, i: 1.5 }, rays: .35, aura: { color: 0xd8e2f2, i: 8 },
    grade: { exposure: 1.2, sat: .56, shadow: [.84, .97, 1.2], high: [.96, 1, 1.05], bloom: .5, vignette: .85, contrast: 1.08 },
    async build(root) {
      const [mud, leaves, rock, bark, trunk, sticks, lantern, stump, rocks] = await Promise.all([surf('brown_mud_03'), surf('brown_mud_leaves_01'), surf('lichen_rock'), surf('bark_willow'), model('dead_tree_trunk_02'), model('dry_branches_medium_01'), model('wooden_lantern_01'), model('tree_stump_01'), model('rock_moss_set_02')]), r = rng(77), P = new Props(root), F = new Fire(root), h = rough(.62);
      root.add(groundMesh({ base: { s: mud, scale: .4, tint: [.42, .42, .45], sat: .45, rough: .9 }, over: { s: leaves, scale: .42, tint: [.36, .4, .36], sat: .5 }, cover: .5, patch: .3, water: .43, waterTint: [.008, .011, .015], mirror: true, flow: .12, height: h }));
      const G = new Masonry(r), kinds = ['round', 'gothic', 'square', 'round'] as const, spots: [number, number][] = [[-7.4, -3.5], [-5.6, -4.1], [-3.7, -3.8], [-1.7, -4.3], [.5, -3.9], [2.5, -4.4], [4.9, -4], [-7.9, -.9], [-7.2, 1.6], [4.3, .6], [4.9, 2.9], [-8.8, 3.6], [6.8, -1.4], [-6.3, -6.4], [-3, -6.6], [.2, -6.8], [3.5, -6.6]];
      spots.forEach(([x, z], i) => { const w = r.in(.55, .8), H = r.in(.75, 1.2), a = r.s(.25), y = h(x, z); if (i === 3) { G.box(1, .34, 1, x, y + .1, z, a).box(.7, .3, .7, x, y + .4, z, a).box(.24, 1.7, .2, x, y + 1.35, z, a).box(.95, .24, .19, x, y + 1.75, z, a); return; } G.add(G.slab(kinds[i % 4], w, H, r.in(.13, .2)), x, y - .06, z, a, r.s(.17), r.s(.13)).box(w * 1.35, .16, .42, x, y + .03, z, a); });
      root.add(G.build(solid({ s: rock, scale: .5, tint: [.72, .76, .82], sat: .25 }, { tint: [.03, .042, .02], amount: .42 })));
      const iron = new Masonry(r); for (let x = -12; x < 9; x += .27) { const z = -5.35 + noise(x * .4, 2, 0) * .1, y = h(x, z), k = r.s(.05) + noise(x * .3, 9, 0) * .22; if (noise(x * .55, 5, 0) < -.42) continue; iron.box(.03, 1.45, .03, x, y + .65, z, 0, k, r.s(.05)).box(.055, .13, .055, x, y + 1.4, z + k * .7, .78, k); if (Math.round(x / .27) % 9 === 0) iron.box(.09, 1.7, .09, x, y + .75, z, 0, k); }
      for (let x = -12; x < 9; x += 1.2) for (const y of [.3, 1.1]) iron.box(1.22, .04, .03, x, h(x, -5.35) + y, -5.35, 0, 0, r.s(.03)); root.add(iron.build(solid({ s: bark, scale: 2, tint: [.16, .15, .15], sat: .4, rough: .7 })));
      const bk = solid({ s: bark, scale: .7, tint: [.42, .4, .4], sat: .4 }, { tint: [.02, .03, .016], amount: .2 }); for (const [x, z, H, s] of [[3.9, -6.3, 7.5, 5], [-7.7, -5.9, 6.5, 12], [9.2, -10, 9, 31]] as const) { const t = new Mesh(deadTree(rng(s), H), bk); t.position.set(x, h(x, z), z); t.castShadow = t.receiveShadow = true; t.userData.solids = [{ lump: t, up: 1.3 }]; root.add(t); }
      P.dress(trunk, [.5, .5, .54], .4, { tint: [.025, .035, .018], amount: .3 }); P.put(trunk, null, 4.9, 1.7, { ry: 1.2, s: .8, y: -.08 }); P.dress(sticks, [.4, .38, .38], .4); 'abcabca'.split('').forEach((k, i) => { const [x, z] = at(r.in(4.6, 7), i * .9 + .4); P.put(sticks, 'dry_branches_medium_01_' + k, x - 1, z, { ry: r() * 6, y: h(x - 1, z) - .02, s: .9 }); });
      P.dress(stump, [.4, .42, .42], .5, { tint: [.025, .035, .018], amount: .3 }); P.put(stump, null, -7, 3.6, { y: -.1, s: .9 }); P.dress(rocks, [.42, .45, .5], .3, { tint: [.02, .03, .014], amount: .4 }); for (let i = 0; i < 10; i++) { const [x, z] = at(r.in(5.4, 8), i * .63); P.put(rocks, 'rock_moss_set_02_rock' + String(7 + i % 7).padStart(2, '0'), x - 1, z, { s: r.in(.25, .6), ry: r() * 6, y: h(x - 1, z) - .06 }); }
      P.dress(lantern, [.8, .7, .6]); P.put(lantern, null, -3.05, -3.35, { s: 1.15, ry: .5 }); F.flame(-3.05, .1, -3.35, .22); F.light(-2.95, .55, -3.0, 0xffa050, 26, 9);
      root.add(grass(r, 1500, q => { const x = q.in(-13, 10), z = q.in(-9, 6), d = Math.hypot(x + 1, z); return noise(x * .5, 1, z * .5) < (d < 4.6 ? .38 : -.12) ? null : [x, h(x, z) - .02, z]; }, [.012, .014, .012], [.13, .135, .105], .34, .06));
      root.add(mist([.085, .105, .13], .27)); const D = motes(160, [.6, .75, 1], { glow: .18, rise: -.02, drift: .2 }); root.add(D.mesh); return (t, f) => { F.update(t, f); D.follow(f); };
    },
  },
  temple: {
    name: 'Drowned temple', line: 'Light shafts, moss and standing water', bg: 0x0a1512, fog: .034, low: .03, lowTop: 1.5,
    env: { sky: 0x86b8a0, mid: 0x24403a, ground: 0x0a1410, i: .62 }, hemi: [0x8fb4b4, 0x16190f, .6],
    key: { from: [-.5, .78, -.42], color: 0xffe2b0, i: 6.4, soft: 2 }, rim: { from: [.8, .4, -.5], color: 0x9fd8d0, i: 1.7 }, rays: .8, aura: { color: 0xfff0d0, i: 7 },
    grade: { exposure: 1.08, sat: .74, shadow: [.88, 1.02, 1.06], high: [1.05, 1.02, .92], bloom: .5, vignette: .8, contrast: 1.1 },
    async build(root) {
      const [cob, moss, sand, statue, rocks, fern, roots, bark] = await Promise.all([surf('mossy_cobblestone'), surf('mossy_rock'), surf('large_sandstone_blocks_01'), model('gothic_statue'), model('rock_moss_set_01'), model('fern_02'), model('root_cluster_01'), surf('bark_willow')]), r = rng(19), P = new Props(root), M = new Masonry(r), h = rough(.4, 6.6, 11), green: { tint: RGB; amount: number; s: typeof moss; scale: number } = { tint: [.34, .5, .2], amount: .5, s: moss, scale: .8 };
      root.add(groundMesh({ base: { s: cob, scale: .36, tint: [.52, .56, .5], sat: .7 }, over: { s: moss, scale: .5, tint: [.34, .44, .24], sat: .9 }, cover: .4, patch: .4, water: .5, waterTint: [.006, .024, .021], mirror: true, flow: .35, height: h }));
      M.wall(-10, -5.4, -2.6, -5.4, t => 2.1 + noise(t * 7, 3, 0) * 1.1, .8, .46).wall(.9, -5.4, 8, -5.4, t => 1.7 + noise(t * 7, 9, 0) * 1, .8, .46).wall(-9.2, -5.4, -9.2, 5, t => 1.9 - t * 1.4 + noise(t * 6, 2, 0) * .5, .8, .46);
      M.column(-6.6, -3.5, .5, 4.4, { whole: true, flute: .035 }).column(-3.2, -4.1, .5, 3.1, { flute: .035 }).column(1.5, -4.1, .5, 4.4, { whole: true, flute: .035 }).column(4.7, -3.3, .5, 1.4, { flute: .035 }).column(-7.3, 1.7, .5, 1, { flute: .035 }).column(5, 2.3, .5, .8, { flute: .035 });
      for (let i = 0; i < 4; i++) M.add(M.drum(.5, .66, .035), 3.6 + i * .7, .38, -.9 + i * .33, -.44, 0, Math.PI / 2 + r.s(.06)); for (let i = 0; i < 3; i++) M.box(3.4 - i * .5, .2, 1.9 - i * .35, -.9, .1 + i * .2, -4.7 - i * .1);
      for (let i = 0; i < 22; i++) { const [x, z] = at(r.in(5.4, 8), r() * 6.3); if (z < 4) M.box(r.in(.2, .7), r.in(.16, .4), r.in(.2, .5), x - .9, .08, z, r() * 6, r.s(.3), r.s(.3)); }
      root.add(M.build(solid({ s: sand, scale: .3, tint: [.5, .53, .47], sat: .5 }, green)));
      P.dress(statue, [.5, .56, .48], .5, { ...green, amount: .42 }); P.put(statue, null, -.9, -4.85, { s: 1.45, y: .58 });
      P.dress(rocks, [.5, .55, .48], .7, green); for (let i = 0; i < 12; i++) { const [x, z] = at(r.in(5.3, 7.6), i * .54 + .3); P.put(rocks, `rock_moss_set_01_rock0${1 + i % 6}`, x - 1, z, { s: r.in(.22, .5), ry: r() * 6, y: h(x - 1, z) - .06 }); }
      P.dress(fern, [.62, .72, .5], .85); for (let i = 0; i < 26; i++) { const [x, z] = at(r.in(4.9, 7.6), i * .245 + r.s(.1)); if (z < 4.6) P.put(fern, 'fern_02_' + 'abcd'[i % 4], x - 1, z, { s: r.in(.8, 1.35), ry: r() * 6, y: h(x - 1, z) - .02 }); }
      P.dress(roots, [.3, .32, .24], .5, green); P.put(roots, null, -7.4, -2.2, { s: .7, ry: 1.9, y: -.25, soft: true }); P.put(roots, null, 6, -.6, { s: .75, ry: -1.2, y: -.3, soft: true });
      const bk = solid({ s: bark, scale: .6, tint: [.4, .42, .34], sat: .5 }, green), tree = new Mesh(deadTree(rng(23), 8, .9), bk); tree.position.set(-9.6, 0, -7.6); tree.castShadow = true; tree.userData.solids = [{ lump: tree, up: 1.3 }]; root.add(tree);
      root.add(canopy(r, 2600, new Vector3(-6.5, 10, -6), new Vector3(10, 1.6, 9), .24));
      root.add(grass(r, 900, q => { const x = q.in(-12, 9), z = q.in(-7, 5), d = Math.hypot(x + 1, z); return d < 4.4 || noise(x * .5, 1, z * .5) < -.05 ? null : [x, h(x, z) - .02, z]; }, [.012, .024, .008], [.09, .15, .04], .3, .05));
      const D = motes(320, [1, .95, .6], { glow: .5, rise: .02, drift: .06, size: .017 }); root.add(D.mesh); return (_t, f) => D.follow(f);
    },
  },
  desert: {
    name: 'Buried city at dusk', line: 'Low red sun, long shadows, blowing sand', bg: 0x453229, fog: .026, low: .035, lowTop: 1.4,
    env: { sky: 0x5f6f96, mid: 0xb0653a, ground: 0x3a2214, i: .55 }, hemi: [0x7c8fc4, 0x5a3018, .55],
    key: { from: [.86, .36, -.36], color: 0xffb679, i: 8.2, soft: 2.2 }, rim: { from: [-.7, .5, -.5], color: 0x93aae6, i: 2 }, rays: .4, aura: { color: 0xffe0c0, i: 6 },
    grade: { exposure: 1.05, sat: .72, shadow: [.9, .97, 1.18], high: [1.07, 1, .9], bloom: .42, vignette: .72, contrast: 1.1 },
    async build(root) {
      const [grit, dune, blocks, boulder, trunk, sticks] = await Promise.all([surf('gravelly_sand'), surf('aerial_beach_01'), surf('large_sandstone_blocks_01'), model('namaqualand_boulder_02'), model('dead_quiver_trunk'), model('dry_branches_medium_01')]), r = rng(53), P = new Props(root), M = new Masonry(r), h = rough(1.05, 5.8, 11, .24), sand = { tint: [.62, .5, .4] as RGB, amount: .5, s: dune, scale: .4 };
      root.add(groundMesh({ base: { s: grit, scale: .42, tint: [.62, .58, .54], sat: .7 }, over: { s: dune, scale: .3, tint: [.66, .55, .43], sat: .85 }, cover: .56, patch: .24, height: h }));
      for (let x = -8; x < 6; x += .9) for (let z = -4.5; z < 5; z += .66) { const g = noise(x * .3 + 3, 7, z * .3); if (g < -.02 + r() * .12) continue; M.box(.88, .2, .64, x + (Math.round(z / .66) % 2 ? .45 : 0), -.094 + Math.min(.02, g * .04), z, r.s(.015), r.s(.008), r.s(.008)); } // paving that still shows through
      M.wall(-10, -5.6, -3.2, -5.9, t => 2.5 - t * 1.2 + noise(t * 6, 3, 0) * .8, .8, .5).wall(3.6, -5.6, 9, -4.4, t => 1.1 + t * 1.5 + noise(t * 6, 6, 0) * .7, .8, .5);
      M.column(-6.6, -3.4, .48, 3.6, { flute: .03 }).column(-3.4, -4.3, .48, 4.6, { whole: true, flute: .03 }).column(1.2, -4.4, .48, 4.6, { whole: true, flute: .03 }).column(4.9, -2.5, .48, 2.3, { flute: .03 }).column(-7.4, 1.6, .48, .9, { flute: .03 }).column(5.4, 2.4, .48, 1.5, { flute: .03 }); M.box(4.9, .42, .9, -1.1, 5.1, -4.35);
      for (let i = 0; i < 4; i++) M.add(M.drum(.48, .66, .03), -6.9 + i * .69, .24, .1 - i * .3, .42, 0, Math.PI / 2 + r.s(.05)); for (let i = 0; i < 24; i++) { const [x, z] = at(r.in(5.2, 8), r() * 6.3); if (z < 4) M.box(r.in(.2, .75), r.in(.15, .45), r.in(.2, .55), x - .9, h(x - .9, z) + .04, z, r() * 6, r.s(.4), r.s(.4)); }
      root.add(M.build(solid({ s: blocks, scale: .3, tint: [.74, .6, .5], sat: .7 }, sand)));
      P.dress(boulder, [.66, .56, .5], .7, sand); P.put(boulder, null, 5.6, .1, { s: .8, ry: .6, y: -.15 }); P.put(boulder, null, -8, 3.6, { s: .9, ry: 2.4, y: -.12 }); P.put(boulder, null, -1.4, -6.4, { s: 1.2, ry: 4, y: -.1 });
      P.dress(trunk, [.6, .52, .46], .6); P.put(trunk, null, 3.9, -4.1, { s: 1.3, rz: .16, ry: 1, y: -.1 }); P.dress(sticks, [.6, .5, .42], .6); 'abcab'.split('').forEach((k, i) => { const [x, z] = at(r.in(4.8, 6.5), i * 1.2 + .7); P.put(sticks, 'dry_branches_medium_01_' + k, x - 1, z, { ry: r() * 6, y: h(x - 1, z) - .03 }); });
      root.add(grass(r, 420, q => { const x = q.in(-12, 9), z = q.in(-7, 5), d = Math.hypot(x + 1, z); return d < 4.2 || noise(x * .7, 1, z * .7) < .12 ? null : [x, h(x, z) - .02, z]; }, [.07, .045, .025], [.33, .23, .12], .34, .09));
      root.add(mist([.33, .23, .16], .16, [.1, .28, .5], .5)); const D = motes(420, [1, .6, .32], { glow: .4, rise: .03, drift: 1.6, size: .014 }); root.add(D.mesh); return (_t, f) => D.follow(f);
    },
  },
};

/** What shiny things reflect: a soft sky over a dark ground with a glow where the key light is. */
export function envScene(L: Pick<Look, 'env' | 'key'>) {
  const s = new Scene(), g = new SphereGeometry(10, 48, 32), P = g.attributes.position, c = new Float32Array(P.count * 3), a = new Color(L.env.sky), b = new Color(L.env.mid), d = new Color(L.env.ground), k = new Vector3(...L.key.from).normalize(), kc = new Color(L.key.color), q = new Color(), v = new Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); q.copy(b).lerp(v.y > 0 ? a : d, Math.min(1, Math.abs(v.y) * 1.7)); const e = Math.max(0, v.dot(k)) ** 14 * 5; q.r += kc.r * e; q.g += kc.g * e; q.b += kc.b * e; c.set([q.r, q.g, q.b], i * 3); }
  g.setAttribute('color', new BufferAttribute(c, 3)); s.add(new Mesh(g, new MeshBasicMaterial({ side: BackSide, vertexColors: true }))); return s;
}
