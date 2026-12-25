import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, TorusGeometry, Vector3 } from 'three/webgpu';
import { Level } from '../game/Level';
import { Built, Fire, Masonry, Props, groundMesh, model, motes, rng, solid, surf } from './kit';

/** The hangman's house, one room. Cut open on the side of the camera. x -4.6..4.6, z -3.8..3.9; the hearth is in the back wall, the way out on the right, a chamber on the left. */
export const ROOM = { table: [0, .1, 2.9, 1.15] as const, high: .82, door: [4.45, .8] as const, window: [-2.3, -3.3] as const, chamber: [-4.55, -1.5] as const, hearth: [1.9, -3.6] as const };
/** Who sits where: x, z, which way he looks */
export const SEATS = { oldwoman: [-1.95, .1, Math.PI / 2], clerk: [-.65, -.95, 0], locksmith: [.65, -.95, 0], lookout: [1.95, .1, -Math.PI / 2], hangman: [3.15, -2.7, -.7], buried: [-3.7, 2.3, 2.1] } as const;
export const HOUSE = new Level([[-4.35, 4.35, -3.35, 3.7]], [[-1.05, .1, .62], [-.35, .1, .62], [.35, .1, .62], [1.05, .1, .62], [1.9, -3.5, .85], [-3.95, -3.2, .5]], [], [[4.25, .8]]);

export async function buildDen(root: Group): Promise<Built> {
  const [flag, bark, rock, blocks, dirt, candles, pit] = await Promise.all([surf('monastery_stone_floor'), surf('bark_willow'), surf('gravelly_sand'), surf('medieval_blocks_03'), surf('forest_ground_04'), model('brass_candleholders'), model('stone_fire_pit')]), r = rng(63), P = new Props(root), F = new Fire(root), wall = new Masonry(r), wood = new Masonry(r), board = new Masonry(r), stone = new Masonry(r), H = 2.7;
  root.add(groundMesh({ area: [-4.9, 4.9, -4.2, 4.1], base: { s: flag, scale: .36, tint: [.42, .37, .33], sat: .4, rough: .95 }, over: { s: dirt, scale: .5, tint: [.26, .22, .18], sat: .5 }, cover: .36, patch: .4 }));
  // lime between beams
  wall.box(9.9, H, .3, 0, H / 2, -4.15).box(.3, H, 8.1, -4.9, H / 2, -.1).box(.3, H, 4.4, 4.9, H / 2, -2.05).box(.3, H, 2.55, 4.9, H / 2, 2.7).box(.3, .6, 1.3, 4.9, H - .3, .8).box(10.1, .24, .3, 0, .1, 4.1);
  for (const x of [-4.7, -3.3, -1.3, .7, 3.1, 4.7]) wood.box(.17, H, .12, x, H / 2, -3.96); for (const y of [.14, 1.35, H]) wood.box(9.7, .16, .13, 0, y, -3.95); for (const k of [-1, 1]) { for (const z of [-3.9, -2.4, -.55, 1.75, 3.9]) if (k < 0 ? z !== -.55 || true : z < -.6 || z > 1.6) wood.box(.12, H, .17, k * 4.71, H / 2, z); wood.box(.13, .16, 8, k * 4.7, H, -.05); }
  wood.box(.13, H, .17, 4.71, H / 2, .1).box(.13, H, .17, 4.71, H / 2, 1.5).box(.15, .16, 1.5, 4.71, 2.12, .8); // the door frame
  for (let i = 0; i < 4; i++) { board.box(.07, 2.02, .29, 4.82, 1.02, .37 + i * .3).box(.07, 1.95, .22, -4.74, .98, -1.95 + i * .23); } wood.box(.09, .1, 1.15, 4.77, .6, .82).box(.09, .1, 1.15, 4.77, 1.5, .82); for (const z of [-2.15, -.98]) wood.box(.13, 2.05, .11, -4.7, 1.02, z); wood.box(.13, .12, 1.3, -4.7, 2.06, -1.56);
  // the hearth: stones around a fire, and a hood that goes up
  const [hx, hz] = ROOM.hearth; for (const k of [-1, 1]) for (let y = 0; y < 1.1; y += .28) stone.box(.34, .27, .62, hx + k * .72, y + .14, hz + .06, r.s(.03)); stone.box(1.95, .22, .72, hx, 1.2, hz + .06).box(1.6, .1, .8, hx, .05, hz + .2); for (let i = 0; i < 5; i++) stone.box(1.6 - i * .17, .33, .6 - i * .05, hx, 1.46 + i * .32, hz - .06); P.dress(pit, [.3, .28, .27], .4); P.put(pit, null, hx, hz + .12, { s: .4, y: .08 }); for (let i = 0; i < 4; i++) F.flame(hx + r.s(.22), .14, hz + .14 + r.s(.06), r.in(.4, .62)); F.light(hx, .95, hz + .75, 0xff8b3e, 34, 9);
  // the table everybody sits at, stools, a bench by the wall, a shelf
  const [tx, tz, tw, td] = ROOM.table, top = ROOM.high; for (let i = 0; i < 4; i++) board.box(tw + r.s(.04), .065, td / 4 - .008, tx, top - .035 + r.s(.003), tz - td / 2 + td / 8 + i * td / 4); for (const x of [-1.15, 1.15]) { wood.box(.13, top - .07, .13, tx + x, top / 2 - .03, tz - .36).box(.13, top - .07, .13, tx + x, top / 2 - .03, tz + .36).box(.1, .1, .8, tx + x, .3, tz); } wood.box(2.2, .09, .08, tx, .3, tz);
  const stool = (x: number, z: number) => { board.add(new CylinderGeometry(.19, .18, .05, 14), x, .455, z); for (let i = 0; i < 3; i++) wood.add(new CylinderGeometry(.02, .026, .46, 6), x + Math.sin(i * 2.1) * .11, .22, z + Math.cos(i * 2.1) * .11, 0, Math.cos(i * 2.1) * -.14, Math.sin(i * 2.1) * .14); };
  for (const k of ['oldwoman', 'clerk', 'locksmith', 'lookout', 'buried'] as const) { const [x, z, a] = SEATS[k]; stool(x - Math.sin(a) * .22, z - Math.cos(a) * .22); }
  board.box(1.5, .05, .28, -3.95 + .15, 1.5, -3.8).box(1.5, .05, .28, -3.8, 1.95, -3.8).box(.9, .8, .55, -3.95, .4, -3.3); for (let i = 0; i < 7; i++) stone.add(new CylinderGeometry(.045, .055, .12 + .05 * (i % 3), 9), -4.4 + i * .19, 1.6 + (i % 2) * .46, -3.8);
  // what he works with: ropes on their hooks
  const rope = new Masonry(r); for (let i = 0; i < 4; i++) { const z = .3 + i * .62; rope.add(new TorusGeometry(.17, .022, 6, 22).rotateY(Math.PI / 2), -4.6, 1.45, z).add(new TorusGeometry(.15, .02, 6, 22).rotateY(Math.PI / 2), -4.57, 1.42, z + .03, .15); wood.box(.16, .03, .03, -4.62, 1.63, z); if (i % 2) rope.add(new TorusGeometry(.1, .016, 6, 18).rotateY(Math.PI / 2), -4.55, 1.05, z).add(new CylinderGeometry(.016, .016, .34, 6), -4.55, 1.3, z); }
  const beam = solid({ s: bark, scale: .9, tint: [.24, .18, .14], sat: .5 }), planks = solid({ s: bark, scale: 1.4, tint: [.46, .34, .25], sat: .6 }), lime = solid({ s: rock, scale: .3, tint: [.72, .62, .5], sat: .3 }), dark = solid({ s: blocks, scale: .5, tint: [.34, .31, .29], sat: .3 }), hemp = solid({ s: bark, scale: 6, tint: [.62, .5, .33], sat: .5 }); root.add(wood.build(beam), board.build(planks), wall.build(lime), stone.build(dark), rope.build(hemp));
  const [wx] = ROOM.window, pane = new Mesh(new PlaneGeometry(.95, .85), new MeshBasicMaterial()), bars = new Masonry(r); pane.position.set(wx, 1.65, -3.92); for (const x of [-.48, 0, .48]) bars.add(new BoxGeometry(.06, .95, .08), wx + x, 1.65, -3.88); for (const y of [1.2, 1.65, 2.1]) bars.add(new BoxGeometry(1.05, .06, .09), wx, y, -3.88); root.add(pane, bars.build(beam)); const outside = F.light(wx, 1.7, -3.2, 0, 0, 6);
  P.dress(candles, [.8, .72, .62]); const tall = P.height(candles, 'brass_candleholder_01'); for (const [x, y, z, s] of [[-.95, top, .02, .8], [.85, top, .22, .9], [-3.35, .82, -3.25, .9], [2.65, 1.31, -3.5, .7]]) { P.put(candles, 'brass_candleholder_01', x, z, { s, ry: x, y }); F.flame(x, y + tall * s - .012, z, .12 * s, [1, .5, .14]); } F.light(-.1, 1.5, .3, 0xffb060, 13, 6.5); F.light(-3.3, 1.4, -2.9, 0xffb060, 5, 4.5);
  const dust = motes(90, [1, .6, .3], { glow: .25, rise: .02, drift: .04, box: [9, 3, 8] }); root.add(dust.mesh); return {
    fire: F, tick(t: number, f: Vector3) { F.update(t, f); dust.follow(f); },
    /** It is the light in the window, and the dust in it, that says what hour it is */
    day(on: boolean) { pane.material.color.set(on ? 0xbfd0dc : 0x1c2338); outside.c.set(on ? 0xcfe0ee : 0x6f86c8); outside.i = on ? 16 : 7; dust.tint(on ? [1, .9, .7] : [1, .6, .3]); },
  };
}
