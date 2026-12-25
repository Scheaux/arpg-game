import { BufferGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Shape, TorusGeometry, CylinderGeometry, Vector3 } from 'three/webgpu';
import { Level } from '../game/Level';
import { haze } from './sky';
import { Built, Fire, Masonry, Props, RGB, Rng, banner, groundMesh, mist, model, motes, noise, rng, solid, surf } from './kit';

/** Where they hang people: a square between crooked houses. The scaffold stands on its far side, and whoever is on it looks at the camera. */
export const SCAFFOLD = { up: 1.4, z: -1.9, beam: 4.3, x: [-2.4, 2.4], back: -3.5, front: -.55 };
/** The cart that takes them away at night: its bed */
export const CART = { x: -4.1, z: 1.5, up: .78, long: 2.5, wide: 1.25 };
const FLOOR: [number, number, number, number][] = [[-8, 8, -.1, 6.6], [-8, -2.9, -3.6, 6.6], [4.3, 8, -3.6, 6.6]], OUT: [number, number][] = [[-7.6, 5.8], [7.6, 5.6], [7.4, -3.2]];
export const SQUARE = new Level(FLOOR, [], [], OUT);
export const SQUARE_NIGHT = new Level(FLOOR, [[CART.x - .7, CART.z, .72], [CART.x, CART.z, .72], [CART.x + .7, CART.z, .72], [CART.x + 1.9, CART.z, .3]], [], OUT);

/** Wood and lime: a frame of beams on a bright wall, with a steep roof. The front looks to +z before it is turned by ry. */
export function house(o: { wall: Masonry; wood: Masonry; roof: Masonry; glow?: Mesh[] }, r: Rng, x: number, z: number, w: number, d: number, h: number, ry = 0, lit = false) {
  const c = Math.cos(ry), s = Math.sin(ry), at = (X: number, Z: number): [number, number] => [x + X * c + Z * s, z - X * s + Z * c], put = (m: Masonry, W: number, H: number, D: number, X: number, y: number, Z: number, rz = 0, rx = 0) => { const [a, b] = at(X, Z); m.box(W, H, D, a, y, b, ry, rx, rz); }, f = d / 2 + .02;
  put(o.wall, w, h, d, 0, h / 2, 0); put(o.wall, w + .14, .5, d + .14, 0, .2, 0);
  for (const X of [-w / 2 + .1, -w / 6, w / 6, w / 2 - .1]) put(o.wood, .2, h, .13, X, h / 2, f); for (const y of [.55, h * .5, h - .08]) put(o.wood, w + .1, .18, .15, 0, y, f);
  for (const k of [-1, 1]) { put(o.wood, .15, h * .52, .11, k * w * .335, h * .75, f, k * .62); put(o.wood, .14, h, .12, k * (w / 2 + .02), h / 2, -.1); }
  const g = new Shape(), a = w / 2, H = w * .5; void a; g.moveTo(-d / 2, 0); g.lineTo(d / 2, 0); g.lineTo(0, H); g.lineTo(-d / 2, 0); const gable = new ExtrudeGeometry(g, { depth: w - .1, bevelEnabled: false }).translate(0, 0, -(w - .1) / 2) as BufferGeometry, n = gable.attributes.position.count; gable.setIndex([...Array(n).keys()]); const [gx, gz] = at(0, 0); o.wall.add(gable, gx, h, gz, ry + Math.PI / 2);
  const slope = Math.atan2(H, d / 2), L = Math.hypot(H, d / 2) + .45; for (const k of [-1, 1]) for (let i = 0; i < 5; i++) { const t = (i + .5) / 5, y = h + H - (H + .22) * t + .06, Z = k * (d / 2 + .22) * t; put(o.roof, w + .5 + r.s(.05), .1, L / 5 + .1, r.s(.03), y + r.s(.012), Z, 0, k * slope); }
  for (const X of [-w / 3, w / 3]) { const y = h * .74, [a2, b2] = at(X, f + .035), on = lit && r() < .55, m = new Mesh(new PlaneGeometry(.5, .62), new MeshBasicMaterial({ color: on ? 0xc9772c : 0x050608 })); m.position.set(a2, y, b2); m.rotation.y = ry; o.glow?.push(m); put(o.wood, .62, .07, .1, X, y + .35, f + .03); put(o.wood, .62, .07, .1, X, y - .35, f + .03); put(o.wood, .05, .62, .07, X, y, f + .045); }
  put(o.wood, .95, 1.9, .1, 0, 1.0, f + .02); return o;
}
async function build(root: Group, day: boolean): Promise<Built> {
  const [cob, mud, bark, rock, blocks, rocks, pit, sticks] = await Promise.all([surf('mossy_cobblestone'), surf('brown_mud_03'), surf('bark_willow'), surf('gravelly_sand'), surf('medieval_blocks_03'), model('rock_moss_set_02'), model('stone_fire_pit'), model('dry_branches_medium_01')]), r = rng(91), P = new Props(root), F = new Fire(root), S = SCAFFOLD, t = (c: RGB, k = day ? 1 : .8) => c.map(x => x * k) as RGB;
  root.add(groundMesh({ area: [-22, 22, -18, 16], base: { s: cob, scale: .34, tint: t([.62, .58, .52]), sat: .45 }, over: { s: mud, scale: .42, tint: t([.46, .4, .34]), sat: .6 }, cover: .5, patch: .3, water: day ? .24 : .38, waterTint: day ? [.05, .055, .06] : [.012, .012, .016], flow: .06, height: (x, z) => { const k = Math.max(0, Math.max(Math.abs(x) - 8.4, z - 7.4, -z - 5)); return Math.min(.5, k * .12) * (noise(x * .4, 0, z * .4) * .5 + .5); } }));
  const wood = new Masonry(r), plain = new Masonry(r), wall = new Masonry(r), frame = new Masonry(r), roof = new Masonry(r), glow: Mesh[] = [], all = { wall, wood: frame, roof, glow };
  // the scaffold, with a hole where the trapdoor is: story/noon.ts brings that
  for (let x = S.x[0] + .16, i = 0; x < S.x[1]; x += .325, i++) { const hole = Math.abs(x) < .45, z0 = S.back, z1 = S.front; if (hole) { wood.box(.31, .07, S.z - .42 - z0, x, S.up - .035, (z0 + S.z - .42) / 2).box(.31, .07, z1 - S.z - .42, x, S.up - .035, (z1 + S.z + .42) / 2); } else wood.box(.31, .07, z1 - z0 + r.s(.08), x, S.up - .035 + r.s(.008), (z0 + z1) / 2, r.s(.006)); }
  for (const x of [S.x[0] + .15, 0, S.x[1] - .15]) for (const z of [S.back + .2, S.front - .15]) if (x || z < -2) wood.box(.2, S.up, .2, x, S.up / 2 - .04, z, r.s(.05)); for (const z of [S.back + .2, S.front - .15]) wood.box(4.8, .17, .13, 0, S.up - .16, z).box(4.5, .11, .09, 0, .5, z, 0, 0, r.s(.03)); for (const k of [-1, 1]) wood.box(.1, 1.5, .1, k * 1.7, .72, S.front - .15, 0, 0, k * .8);
  for (const k of [-1, 1]) { wood.box(.19, S.beam, .19, k * 1.45, S.beam / 2, S.z).box(.1, 1.15, .1, k * 1.08, S.beam - .42, S.z, 0, 0, k * .78).box(.1, 1.2, .1, k * 1.45, S.up + .45, S.z - .42, 0, .75); } wood.box(3.7, .2, .2, 0, S.beam + .02, S.z, 0, 0, .012);
  for (let i = 0; i < 6; i++) wood.box(.34, .06, 1.05, S.x[1] + .2 + i * .3, S.up - .2 - i * .22, -2.3).box(.06, .24, 1, S.x[1] + .06 + i * .3, S.up - .16 - i * .22, -2.3);
 
  house(all, r, -6.2, -8.3, 4.6, 4, 3.4, .06, !day); house(all, r, -1.2, -9.4, 4.4, 4.2, 4.1, -.05, !day); house(all, r, 3.8, -8.8, 4.2, 4, 3.3, .04, !day); house(all, r, 8.6, -8, 4.4, 4, 3.8, -.12, !day); house(all, r, -11.4, -2.6, 5, 4, 3.5, Math.PI / 2 - .05, !day); house(all, r, -11.6, 3.4, 4.6, 4, 3, Math.PI / 2 + .06, !day); house(all, r, 11.6, -1.8, 5, 4, 3.6, -Math.PI / 2 + .05, !day); house(all, r, 11.8, 4.2, 4.6, 4, 3.1, -Math.PI / 2 - .04, !day);
  // a post with the drawing on it, a well, barrels
  wood.box(.13, 2.3, .13, -3.55, 1.1, -.75).box(1.15, .9, .06, -3.55, 1.55, -.67, 0, -.12); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; plain.box(.5, .75, .3, 6.4 + Math.cos(a) * .72, .36, 1.2 + Math.sin(a) * .72, Math.PI / 2 - a); } wood.box(.12, 1.9, .12, 5.6, .95, 1.2).box(.12, 1.9, .12, 7.2, .95, 1.2).box(1.9, .12, .12, 6.4, 1.9, 1.2);
  if (!day) cart(root, solid({ s: bark, scale: 1.3, tint: t([.34, .28, .24]), sat: .5 }));
  const timber = solid({ s: bark, scale: 1.1, tint: t([.4, .32, .26]), sat: .5 }), beams = solid({ s: bark, scale: .9, tint: t([.2, .155, .125]), sat: .5 }), lime = solid({ s: rock, scale: .3, tint: t([1.25, 1.14, .96]), sat: .25 }, { tint: [.05, .045, .035], amount: .12 }), tile = solid({ s: blocks, scale: .7, tint: t([.4, .23, .17]), sat: .7 }, { tint: [.05, .055, .03], amount: .22 }), stone = solid({ s: blocks, scale: .4, tint: t([.62, .6, .57]), sat: .3 }, { tint: [.03, .035, .02], amount: .3 });
  if (day) for (const [x, w, h] of [[-10.5, 4.6, 3.3], [-5.4, 4.4, 3.9], [-.4, 4.8, 3.2], [4.8, 4.3, 4], [9.8, 4.6, 3.4]]) house(all, r, x, 13.4 + r.s(.4), w, 4, h, Math.PI + r.s(.06)); // behind the crowd: only noon.ts looks that way
  root.add(wood.build(timber), frame.build(beams), wall.build(lime), roof.build(tile), plain.build(stone), ...glow);
  P.dress(rocks, t([.5, .48, .45]), .4); for (let i = 0; i < 9; i++) P.put(rocks, 'rock_moss_set_02_rock' + String(7 + i % 7).padStart(2, '0'), r.s(8.3), i % 2 ? 7.2 : -5 + r.s(.4), { s: r.in(.15, .32), ry: r() * 6, y: -.04 }); P.dress(sticks, t([.5, .42, .36]), .6); for (let i = 0; i < 4; i++) P.put(sticks, 'dry_branches_medium_01_' + 'abca'[i], r.s(6), r.in(3, 6), { ry: r() * 6, y: -.02, s: .7 });
  for (const [x, z] of [[-2.6, -.35], [2.7, -.35]]) { const b = banner(.8, 1.9, [.1, .008, .01], x * 3); b.position.set(x, 3.1, z - .55); root.add(b); }
  if (!day) { P.dress(pit, [.4, .38, .38], .4); P.put(pit, null, 3.4, .7, { s: .5 }); for (let i = 0; i < 3; i++) F.flame(3.4 + r.s(.1), .1, .7 + r.s(.1), r.in(.45, .7)); F.light(3.4, .9, .9, 0xff8c42, 20, 8); root.add(mist(haze, .16, [.14, .4], .05, [0, 0, 40, 34], .4)); }
  const dust = motes(day ? 200 : 140, day ? [1, .92, .7] : [.8, .75, 1], { glow: day ? .22 : .2, rise: .01, drift: .2 }); root.add(dust.mesh); return { fire: F, tick(time: number, f: Vector3) { F.update(time, f); dust.follow(f); } };
}
/** Two wheels and a bed of boards. It stands along x, its shafts to +x. */
function cart(root: Group, m: ReturnType<typeof solid>) {
  const r = rng(12), W = new Masonry(r), C = CART, y = C.up - .045; for (let i = 0; i < 4; i++) W.box(C.long, .05, C.wide / 4 - .015, C.x, y, C.z - C.wide / 2 + C.wide / 8 + i * C.wide / 4, r.s(.004)); for (const k of [-1, 1]) { W.box(C.long, .2, .05, C.x, y + .1, C.z + k * C.wide / 2).box(1.5, .07, .07, C.x + C.long / 2 + .6, y - .12, C.z + k * .42, 0, 0, -.17); } W.box(.05, .26, C.wide, C.x - C.long / 2, y + .11, C.z).box(.12, .12, C.wide + .5, C.x - .1, .5, C.z);
  for (const k of [-1, 1]) { const z = C.z + k * (C.wide / 2 + .16); W.add(new TorusGeometry(.48, .045, 6, 26), C.x - .1, .5, z).add(new CylinderGeometry(.09, .09, .16, 10).rotateX(Math.PI / 2), C.x - .1, .5, z); for (let i = 0; i < 8; i++) W.add(new CylinderGeometry(.018, .022, .42, 5).translate(0, .25, 0), C.x - .1, .5, z, 0, 0, i / 8 * Math.PI * 2); } root.add(W.build(m));
}
export const buildSquare = (root: Group) => build(root, true), buildSquareNight = (root: Group) => build(root, false);
