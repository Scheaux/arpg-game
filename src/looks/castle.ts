import { ConeGeometry, Group, Mesh, Vector3 } from 'three/webgpu';
import { Built, Fire, Ground, Masonry, Props, RGB, banner, deadTree, grass, groundMesh, mist, model, motes, noise, rng, solid, surf } from './kit';
import { abs, smoothstep } from 'three/tsl';
import { Level } from '../game/Level';
import { haze } from './sky';

/**
 * The opening: a ruined chapel in a cliff castle, a gate, a bridge over a drop full of mist, and a graveyard on the far side.
 * The way forward runs left to right (+x), so the camera always looks ahead. x: chapel -9.5..9, bridge 9..24, graveyard 24..47.
 */
export const LEVEL = new Level(
  [[-8.6, 8.9, -5.6, 7.9], [8, 25, -1.35, 1.35], [24.3, 46.2, -9.3, 7.2]],
  [[-7.2, -4, .62], [2.6, -4, .62], [5.9, -4, .62], [-6.9, 5.2, .6], [2.9, 5.4, .6], [6.6, 4.9, .6], [-1.9, -5.3, 1.5], // chapel columns and altar
    [6.6, 1.95, .75], [7.5, 2.4, .7], [36.3, -8.6, 2.6], [34.6, -7.2, 1.2], [38, -7.2, 1.2], [40.5, -1.6, 1.05], [29.4, -7.9, .5], [43.6, -7.6, .5], [44.6, 4.6, .5]],
  [[30.2, -2.6, -1.3], [33.4, 3.1, -1.9], [36.6, -3.6, -.9], [39, 3.4, -2.2], [43.2, .4, -1.5]],
  [[45.6, -1], [-8.2, 7.4], [-7, -5.3]],
);
/** What burns loud enough to be heard: where, and dB. The two fire pits, and the candles on the altar. */
const PITS = [[7.6, -2.5], [26, -3.2]] as const;
export const FIRES = [...PITS.map(([x, z]) => [x, .4, z, -19] as const), [-3.3, 1, -4.4, -33] as const];
const cliffEdge = (x: number, z: number, x0: number, x1: number, z0: number, z1: number) => { const j = noise(x * .45, 3, z * .45) * .9 + noise(x * 1.3, 5, z * 1.3) * .3, out = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)), e = out > 0 ? out + j * .6 : 0; return e < .35 ? 0 : -Math.min(14, (e - .35) * 3.4 + .25); };

export async function buildCastle(root: Group): Promise<Built> {
  const [flag, blocks, dirt, mud, leaves, rock, bark, statue, candles, rocks, trunk, sticks, lantern, stump, pit] = await Promise.all([surf('monastery_stone_floor'), surf('medieval_blocks_03'), surf('forest_ground_04'), surf('brown_mud_03'), surf('brown_mud_leaves_01'), surf('lichen_rock'), surf('bark_willow'), model('gothic_statue'), model('brass_candleholders'), model('rock_moss_set_02'), model('dead_tree_trunk_02'), model('dry_branches_medium_01'), model('wooden_lantern_01'), model('tree_stump_01'), model('stone_fire_pit')]);
  const r = rng(307), P = new Props(root), F = new Fire(root), cliff: Ground['cliff'] = { s: rock, scale: .28, tint: [.5, .52, .56], sat: .3 }, moss = { tint: [.03, .04, .022] as RGB, amount: .36 }, stone = solid({ s: blocks, scale: .42, tint: [.62, .62, .66], sat: .3 }, moss, true), carved = solid({ s: rock, scale: .5, tint: [.74, .77, .82], sat: .25 }, { ...moss, amount: .42 }), pale = solid({ s: blocks, scale: .3, tint: [.8, .79, .8], sat: .22 }, { ...moss, amount: .3 }, true);

  // ---- Castle: chapel ruin
  root.add(groundMesh({ area: [-26, 14, -20, 19], base: { s: flag, scale: .34, tint: [.56, .57, .62], sat: .28, rough: .9 }, over: { s: dirt, scale: .5, tint: [.32, .31, .3], sat: .5 }, cover: .4, patch: .42, water: .36, waterTint: [.012, .012, .016], flow: .1, cliff, height: (x, z) => cliffEdge(x, z, -13, 9.6, -9.5, 10) }));
  const W = new Masonry(r), D = new Masonry(r), win: [number, number, number, number] = [-1.4, 1.75, 3.7, 5.7], side: [number, number, number, number][] = [[-6, 2, 1.35, 4.3], [3.2, 2, 1.35, 4.1]];
  W.panel(18.8, x => 8.6 - Math.max(0, x - 1.5) * .52 + noise(x * .8, 2, 0) * .7 - (x < -7.5 ? 1.2 : 0), [win, ...side], .9, 0, -6.4); D.tracery(win, 0, -6.4, 2); for (const s of side) D.tracery(s, 0, -6.4, 1);
  W.panel(14.6, x => 5.6 - Math.max(0, x + 1) * .62 + noise(x * .9, 7, 0) * .6, [[-3.6, 1.8, 1.2, 3]], .85, -9.3, .9, Math.PI / 2); // west wall, falling away towards the camera
  W.panel(8, x => 6.4 - Math.max(0, -x - 1.2) * 1.55 - Math.max(0, x - 2.6) * .6 + noise(x, 11, 0) * .3, [[0, -.3, 3.1, 4.6]], 1.1, 9.35, 0, Math.PI / 2); D.tracery([0, 0, 3.1, 4.3], 8.75, 0, 0, Math.PI / 2); // the gate
  W.wall(-9.2, 8.6, -2.4, 8.7, t => .95 - t * .45 + noise(t * 9, 3, 0) * .3, .7).wall(1.4, 8.7, 9.2, 8.6, t => .5 + t * .5 + noise(t * 9, 5, 0) * .3, .7).wall(9.3, 4.1, 9.3, 8.5, t => 1.2 - t * .5 + noise(t * 9, 9, 0) * .2, .8);
  for (const x of [-9, -3.95, 1.1, 5.6]) for (let y = 0; y < (x > 4 ? 3.4 : 5.6); y += .62) W.box(.85, .6, .7 - y * .04, x, y + .3, -5.75, r.s(.01)); // buttresses between the windows
  D.column(-7.2, -4, .4, 6.4, { flute: .03 }).column(2.6, -4, .4, 5, { flute: .03 }).column(5.9, -4, .4, 2, { flute: .03 }).column(-6.9, 5.2, .4, 1.1, { flute: .03 }).column(2.9, 5.4, .4, .75, { flute: .03 }).column(6.6, 4.9, .4, 1.3, { flute: .03 });
  for (let i = 0; i < 3; i++) D.add(D.drum(.4, .62, .03), 5.7 + i * .66, .37, 1.7 + i * .3, -.42, 0, Math.PI / 2 + r.s(.06));
  D.box(3.6, .2, 1.9, -1.9, .1, -5.1).box(2.9, .2, 1.4, -1.9, .3, -5.3).box(2.1, .62, .8, -3.1, .5, -4.4, .06).box(2.3, .13, .95, -3.1, .87, -4.4, .06);
  for (let i = 0; i < 46; i++) { const x = r.in(-8.7, 8.7), z = r() < .6 ? r.in(-5.6, -4.3) : r.in(5.9, 8.2); W.box(r.in(.14, .55), r.in(.1, .34), r.in(.14, .42), x, .08, z, r() * 6, r.s(.35), r.s(.35)); }
  // ---- Bridge
  for (let x = 9.9; x < 24.6; x += .74) for (let z = -1.55, k = 0; z < 1.8; z += .78, k++) D.box(.72, .3, .76, x + (k % 2 ? .3 : 0), -.155 + r.s(.012), z, r.s(.02), r.s(.012), r.s(.012));
  W.box(15.4, 1.1, 3.9, 17.2, -.86, 0); for (const x of [13.2, 20.6]) for (let y = 0; y < 11; y += 1.1) W.box(2.6 + y * .05, 1.08, 4.5, x, -1.9 - y, 0); for (const s of [-1, 1]) for (let x = 10; x < 24.3; x += .82) { const g = noise(x * .5, 4, s * 7); if (g < -.3) continue; const h = g < -.08 ? .3 : .78; W.box(.8, h, .42, x, h / 2, s * 1.98, r.s(.03)); if (h > .5) D.box(.86, .13, .56, x, .84, s * 1.98, r.s(.02)); }
  // ---- Graveyard
  const yard = (x: number, z: number) => { const e = cliffEdge(x, z, 23.9, 60, -15, 14); if (e < 0) return e; const k = Math.min(1, Math.max(0, Math.max(-9.4 - z, z - 7.4, x - 46) / 3)); return k * (noise(x * .33, 0, z * .33) * .5 + .55) * .8; };
  root.add(groundMesh({ area: [18, 62, -20, 19], base: { s: mud, scale: .4, tint: [.42, .41, .43], sat: .42, rough: 1.12 }, over: { s: leaves, scale: .42, tint: [.4, .42, .38], sat: .5 }, cover: .58, patch: .3, water: .41, waterTint: [.01, .01, .016], mirror: true, flow: .12, cliff, height: yard, paint: (p: any) => smoothstep(1.7, .7, abs(p.y.sub(p.x.mul(.32).sin().mul(1.1)))).mul(-.3) })); // a trodden path winds through the leaves
  const G = new Masonry(r), kinds = ['round', 'gothic', 'square', 'round', 'gothic'] as const; for (const [z, off] of [[-6.6, 0], [-4.4, 1.1], [3.9, .4], [6.3, 1.4]] as const) for (let x = 26.6 + off, i = 0; x < 45.5; x += 2.25, i++) {
    if (r() < .14 || (z === -6.6 && x > 32.6 && x < 40) || Math.hypot(x - 40.5, z + 1.6) < 2.6 || LEVEL.posts.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + .6)) continue; const gx = x + r.s(.35), gz = z + r.s(.35), w = r.in(.55, .82), h = r.in(.75, 1.25), a = r.s(.22), y = yard(gx, gz); LEVEL.posts.push([gx, gz, .36]);
    if (i % 6 === 4) G.box(.9, .3, .9, gx, y + .1, gz, a).box(.6, .28, .6, gx, y + .38, gz, a).box(.22, 1.5, .19, gx, y + 1.2, gz, a, 0, r.s(.05)).box(.86, .22, .18, gx, y + 1.56, gz, a); else { G.add(G.slab(kinds[(i + Math.round(r() * 3)) % 5], w, h, r.in(.13, .2)), gx, y - .06, gz, a, r.s(.2), r.s(.14)).box(w * 1.35, .16, .42, gx, y + .03, gz, a); if (r() < .45) G.box(w * 1.25, .13, 1.55, gx, y + .02, gz + .95, a, r.s(.03), r.s(.03)); }
  }
  // the family tomb at the back, and the monument the path leads to
  D.box(5.6, .3, 4, 36.3, .1, -9).box(5, .22, 3.5, 36.3, .34, -9); W.panel(4.4, () => 3.1, [[0, -.3, 1.25, 2.9]], .5, 36.3, -7.7).wall(34.2, -10.4, 34.2, -7.9, () => 3, .5).wall(38.4, -10.4, 38.4, -7.9, () => 3, .5); D.tracery([0, .4, 1.25, 2.2], 36.3, -7.42, 0); for (const x of [34.6, 38]) D.column(x, -7.2, .23, 3, { whole: true });
  for (const s of [-1, 1]) W.box(3.1, .22, 3.6, 36.3 + s * 1.36, 4.35, -8.9, 0, 0, -s * .5); W.box(4.9, .3, 3.5, 36.3, 3.55, -8.9); W.box(1.7, 2.3, .2, 36.3, 1.4, -8.3);
  D.box(1.9, .3, 1.9, 40.5, .12, -1.6, .2).box(1.45, .5, 1.45, 40.5, .5, -1.6, .2); for (const z of [-2.15, 2.15]) for (let y = 0; y < 2.5; y += .5) W.box(.72, .49, .72, 24.5, y + .25, z, r.s(.03)); for (const z of [-2.15, 2.15]) D.box(.94, .18, .94, 24.5, 2.6, z).add(new ConeGeometry(.42, .6, 4, 1).rotateY(Math.PI / 4), 24.5, 2.98, z);
  const iron = new Masonry(r), rail = (ax: number, az: number, bx: number, bz: number) => { const L = Math.hypot(bx - ax, bz - az), ry = -Math.atan2(bz - az, bx - ax); for (let s = 0, i = 0; s < L; s += .27, i++) { const x = ax + (bx - ax) * s / L, z = az + (bz - az) * s / L; if (noise(x * .55, 5, z * .55) < -.42) continue; const y = yard(x, z), k = noise(x * .3, 9, z * .3) * .2 + r.s(.04); iron.box(.03, 1.4, .03, x, y + .64, z, ry, k).box(.055, .13, .055, x, y + 1.38, z, ry + .78, k); if (i % 9 === 0) iron.box(.09, 1.65, .09, x, y + .74, z, ry); if (i % 4 === 0) for (const h of [.3, 1.08]) iron.box(1.12, .04, .03, x, y + h, z, ry, 0, r.s(.03)); } };
  rail(24.7, -2.7, 24.7, -9.8); rail(24.7, 2.7, 24.7, 7.7); rail(24.7, -9.9, 33.6, -10); rail(39, -10, 46.8, -9.9); rail(46.8, -9.9, 46.8, 7.7);
  // castle keep on the skyline: only the low cameras ever see it
  const K = new Masonry(r); for (const [x, z, R, h] of [[-13, -21, 3.4, 17], [-4, -27, 4.6, 24], [6, -23, 2.8, 15], [-22, -15, 3, 12]] as const) { for (let y = -9; y < h; y += 3) K.add(K.drum(R * (y > h - 3.1 ? 1.12 : 1), 3.02), x, y, z, r() * 6); for (let i = 0; i < 9; i++) K.box(R * .42, 1.1, .7, x + Math.cos(i * .7) * R, Math.ceil((h + 9) / 3) * 3 - 8.5, z + Math.sin(i * .7) * R * 1.02, Math.PI / 2 - i * .7); } K.box(14, 20, 3, -8.5, 1, -24.5).box(12, 16, 2.6, 1, 0, -25.4);
  const far = K.build(solid({ s: blocks, scale: .12, tint: [.1, .1, .12], sat: .3 })); far.castShadow = false; for (const [m, mat] of [[W, stone], [D, pale], [G, carved]] as const) root.add(m.build(mat)); root.add(far, iron.build(solid({ s: bark, scale: 2, tint: [.16, .15, .16], sat: .4, rough: .7 })));
  // ---- Dressing
  P.dress(statue, [.62, .62, .66], .4, { ...moss, amount: .3 }); P.put(statue, null, -1.9, -5.35, { s: 1.05, y: .4 }); P.put(statue, null, 40.5, -1.6, { s: 1.15, y: .74, ry: -.5 });
  P.dress(candles, [.8, .75, .7]); const top = P.height(candles, 'brass_candleholder_01'); for (const [x, y, z, s] of [[-3.9, .94, -4.35, .8], [-3.65, .94, -4.5, 1.05], [-2.5, .94, -4.45, .9], [-3.35, 0, -3.65, 1.2], [-.35, .2, -4.55, 1.3], [-.1, .2, -4.8, 1], [-.62, 0, -4, .9]]) { P.put(candles, 'brass_candleholder_01', x, z, { s, ry: x, y }); F.flame(x, y + top * s - .012, z, .13 * s, [1, .5, .14]); }
  F.light(-3.3, 1.6, -3.95, 0xffb060, 8, 6.5); F.light(-.4, 1.15, -4, 0xffb060, 6, 5.5);
  P.dress(pit, [.4, .38, .38], .4); for (const [x, z] of PITS) { P.put(pit, null, x, z, { s: .6 }); for (let i = 0; i < 3; i++) F.flame(x + r.s(.13), .1, z + r.s(.13), r.in(.55, .85)); F.light(x + .05, .9, z + .15, 0xff8c42, 24, 8.5); LEVEL.posts.push([x, z, .5]); }
  P.dress(lantern, [.8, .7, .6]); for (const [x, y, z] of [[14.1, .9, -1.98], [20.8, .9, 1.98], [35.1, .45, -6.75], [39.6, .24, -.75], [30.9, 0, 1.75], [44.2, 0, -3]] as const) { P.put(lantern, null, x, z, { s: 1.05, ry: x, y }); F.flame(x, y + .1, z, .2); F.light(x + .1, y + .5, z + .3, 0xff9c48, 15, 7); }
  for (const [x, w, h, s] of [[-3.95, .9, 3.1, 3], [1.1, .9, 2.6, 8]] as const) { const b = banner(w, h, [.13, .018, .035], s); b.position.set(x, 5.5, -5.28); root.add(b); }
  P.dress(rocks, [.45, .46, .52], .3, { ...moss, amount: .4 }); for (let i = 0; i < 16; i++) { const c = i < 6, x = c ? r.in(-8.6, 8.6) : r.in(25.5, 46), z = c ? (i % 2 ? 7.9 : -5.6) : r.in(-9.4, -8) + (i % 3 ? 0 : 16); P.put(rocks, 'rock_moss_set_02_rock' + String(7 + i % 7).padStart(2, '0'), x, z, { s: r.in(.25, .55), ry: r() * 6, y: -.06 + (c ? 0 : Math.max(0, yard(x, z))) }); }
  const bk = solid({ s: bark, scale: .7, tint: [.44, .42, .44], sat: .4 }, { ...moss, amount: .2 }); for (const [x, z, H, s] of [[29.4, -7.9, 7.5, 5], [43.6, -7.6, 8, 12], [44.6, 4.6, 6, 31], [50, -13, 9, 9], [-11.4, -7.6, 6.5, 44]] as const) { const t = new Mesh(deadTree(rng(s), H), bk); t.position.set(x, Math.max(0, x > 20 ? yard(x, z) : 0), z); t.castShadow = t.receiveShadow = true; t.userData.solids = [{ lump: t, up: 1.3 }]; root.add(t); }
  P.dress(trunk, [.5, .5, .55], .4, { ...moss, amount: .3 }); P.put(trunk, null, 28.3, 6.9, { ry: .3, s: .85, y: -.08 }); P.dress(stump, [.42, .42, .45], .5, { ...moss, amount: .3 }); P.put(stump, null, 32.4, -8.9, { y: -.1, s: .8 }); P.dress(sticks, [.42, .4, .42], .4); for (let i = 0; i < 12; i++) { const x = i < 3 ? r.in(-8, 8) : r.in(26, 46), z = r.in(-8.5, 7); P.put(sticks, 'dry_branches_medium_01_' + 'abc'[i % 3], x, i < 3 ? 6.8 : z, { ry: r() * 6, y: -.02, s: .85 }); }
  root.add(grass(r, 2100, q => { const x = q.in(24, 52), z = q.in(-13, 11), path = Math.abs(z - Math.sin(x * .32) * 1.1); return path < 1.3 || noise(x * .5, 1, z * .5) < (path < 3 ? .2 : -.15) || yard(x, z) < 0 ? null : [x, yard(x, z) - .02, z]; }, [.014, .014, .014], [.15, .145, .13], .36, .06));
  root.add(grass(r, 420, q => { const x = q.in(-12, 9.4), z = q.in(-9, 9.6); return (Math.abs(x) < 8.2 && z > -5 && z < 7) || noise(x * .8, 1, z * .8) < -.1 ? null : [x, -.02, z]; }, [.014, .015, .013], [.13, .135, .11], .3, .06));
  root.add(mist(haze, .2, [.12, .34, .6], .05, [34, 0, 46, 46], .42), mist(haze, .1, [.15, .5], .04, [-2, 2, 26, 26]), mist(haze.mul(.75), .85, [-2.6, -4.2, -6], .09, [16, 0, 150, 110], .12));
  const dust = motes(240, [.85, .75, 1], { glow: .26, rise: -.015, drift: .16 }); root.add(dust.mesh); return { fire: F, tick(t: number, f: Vector3) { F.update(t, f); dust.follow(f); } };
}
