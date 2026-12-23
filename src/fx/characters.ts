import { DoubleSide, MeshStandardNodeMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from 'three/webgpu';
import { abs, clamp, float, max, min, mix, mx_fractal_noise_float, mx_noise_float, normalMap, positionGeometry, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import { FLESH } from '../gore/slice';
import { fleshMaterial } from '../gore/flesh';
import { BodyU, bodyMaterial, effects } from './materials';

/** Layered character materials. The painted textures only provide brushwork and masks; colour, wear, dirt and blood come from here. */
export type TexSet = { color: Texture; nrw: Texture; orm: Texture };
export type CharTextures = Record<'ranger' | 'peasant' | 'skin_f' | 'skin_m', TexSet> & { leather: Texture; cloth: Texture; eye: Texture };

export async function loadCharTextures(base = 'assets/tex/'): Promise<CharTextures> {
  const L = new TextureLoader(), get = async (f: string, srgb = false) => { const t = await L.loadAsync(base + f); t.flipY = false; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; return t; };
  const set = async (n: string): Promise<TexSet> => { const [color, nrw, orm] = await Promise.all([get(n + '_color.webp', true), get(n + '_nrw.jpg'), get(n + '_orm.webp')]); return { color, nrw, orm }; };
  const [ranger, peasant, skin_f, skin_m, leather, cloth, eye] = await Promise.all([set('ranger'), set('peasant'), set('skin_f'), set('skin_m'), get('detail_leather.jpg'), get('detail_cloth.jpg'), get('eye.webp', true)]);
  return { ranger, peasant, skin_f, skin_m, leather, cloth, eye };
}

const P = positionGeometry, fbm = (s: any, o = 3): any => mx_fractal_noise_float(P.mul(s), o).mul(.5).add(.5), band = (a: any, lo: number, hi: number, soft: number): any => smoothstep(lo - soft, lo + soft, a).mul(smoothstep(hi + soft, hi - soft, a));
const DRIED = vec3(.038, .0035, .0025), WET = vec3(.085, .003, .002);
/** Tangent-space normal from two packed channels plus a tiling detail layer. */
function bump(xy: any, detail: any, k: any) { const n = xy.mul(2).sub(1).add(detail.mul(2).sub(1).mul(k)), z = float(1).sub(min(n.dot(n), .92)).sqrt(); return normalMap(vec3(n.mul(.5).add(.5), z.mul(.5).add(.5)), vec2(1, -1)); }

export function assassinOutfit(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }), t = uv(), c = texture(T.ranger.color, t).rgb, nrw = texture(T.ranger.nrw, t), orm = texture(T.ranger.orm, t), L = c.dot(vec3(.3, .6, .1));
  const metal = smoothstep(.3, .7, orm.b), green = smoothstep(.05, .35, c.g.sub(c.r).div(max(c.g, .004))).mul(float(1).sub(metal)), leather = float(1).sub(green).mul(float(1).sub(metal));
  const wear = nrw.b.mul(2).sub(1), edge = smoothstep(.12, .75, wear), crease = smoothstep(-.05, -.7, wear), big = fbm(5.5, 4), fine = fbm(46, 2), dl = texture(T.leather, t.mul(9)), dc = texture(T.cloth, t.mul(11));
  const cloth = mix(vec3(.0085, .0092, .0125), vec3(.036, .036, .044), smoothstep(.0, .3, L)).mul(dc.b.mul(.7).add(.6));
  const hide = mix(vec3(.012, .0085, .0068), vec3(.074, .047, .031), smoothstep(.01, .3, L)).mul(dl.b.mul(.55).add(.62)), scuff = edge.mul(smoothstep(.3, .62, fine.mul(.6).add(big.mul(.4))));
  const tarnish = smoothstep(.34, .62, fbm(27, 4).add(crease.mul(.3))), nick = smoothstep(.66, .74, mx_fractal_noise_float(P.mul(vec3(210, 34, 90)), 2).mul(.5).add(.5));
  const steel = mix(mix(vec3(.11, .112, .122), vec3(.33, .335, .355), smoothstep(.1, .8, L)), vec3(.034, .03, .028), tarnish.mul(.8)).add(edge.mul(.2)).add(nick.mul(.16));
  let col: any = mix(mix(cloth.add(scuff.mul(.022)), hide.add(vec3(.12, .078, .05).mul(scuff)), leather), steel, metal);
  col = col.mul(mix(float(1), float(.42), crease));
  const dust = smoothstep(.62, .04, P.y).mul(smoothstep(.32, .75, fbm(9, 4).add(crease.mul(.2)))).mul(.75);
  col = mix(col, vec3(.062, .05, .037), dust);
  // Old blood on the hands and bracers, a few drops elsewhere.
  const reach = smoothstep(.42, .62, abs(P.x)), blood = smoothstep(.6, .72, fbm(24, 4).mul(.62).add(big.mul(.2)).add(reach.mul(.17)).add(crease.mul(.05))).mul(reach.mul(.75).add(.2));
  col = mix(col, DRIED, blood.mul(.9));
  m.colorNode = col; m.metalnessNode = metal.mul(float(1).sub(max(dust, blood))).mul(.95);
  m.roughnessNode = clamp(mix(mix(float(.9), mix(float(.47), float(.68), fine).sub(scuff.mul(.08)).add(crease.mul(.15)), leather), mix(float(.3), float(.72), tarnish).sub(nick.mul(.1)), metal).add(dust.mul(.35)).sub(blood.mul(.16)), .15, 1);
  m.aoNode = orm.r.mul(mix(float(1), float(.55), crease)); m.normalNode = bump(nrw.rg, mix(dc.rg, dl.rg, leather), mix(float(.55), float(.0), metal));
  return effects(m, u);
}

/** Distance to the claw marks on the chest and the lashes on the back; the shirt opens along them and the skin below is cut. */
function cuts() {
  const rag = mx_noise_float(P.mul(vec3(38, 38, 20))).mul(.016).add(mx_noise_float(P.mul(120)).mul(.005)), q = P.xy.sub(vec2(.055, 1.235)), along = q.dot(vec2(.5, -.866)), across = q.dot(vec2(.866, .5)), lane = abs(across.div(.052).fract().sub(.5)).mul(.052), taper = smoothstep(.15, .02, abs(along));
  const claw = max(lane, max(abs(across).sub(.078), 0).mul(9)).add(rag).sub(taper.mul(.0125)), bq = P.xy.sub(vec2(-.03, 1.23)), ba = bq.dot(vec2(.82, .57)), bc = bq.dot(vec2(-.57, .82)), lash = max(abs(bc.div(.075).fract().sub(.5)).mul(.075), max(abs(bc).sub(.112), 0).mul(9)).add(rag.mul(1.1)).sub(smoothstep(.17, .03, abs(ba)).mul(.0115));
  return { rag, claw, lash };
}

export function thrallOutfit(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }), t = uv(), c = texture(T.peasant.color, t).rgb, nrw = texture(T.peasant.nrw, t), orm = texture(T.peasant.orm, t), L = c.dot(vec3(.3, .6, .1)), ax = abs(P.x);
  const metal = smoothstep(.3, .7, orm.b), pale = smoothstep(.17, .3, L).mul(smoothstep(.44, .46, P.y)).mul(float(1).sub(metal)), trousers = band(P.y, .43, 1.04, .015).mul(float(1).sub(pale)).mul(float(1).sub(metal)), leather = float(1).sub(max(pale, trousers)).mul(float(1).sub(metal));
  const wear = nrw.b.mul(2).sub(1), edge = smoothstep(.12, .75, wear), crease = smoothstep(-.05, -.7, wear), big = fbm(5, 4), fine = fbm(44, 2), dl = texture(T.leather, t.mul(8)), dc = texture(T.cloth, t.mul(9));
  const linen = mix(vec3(.075, .066, .05), vec3(.25, .225, .175), smoothstep(.2, .75, L).mul(.6).add(big.mul(.55))).mul(dc.b.mul(.6).add(.62));
  const wool = mix(vec3(.009, .008, .008), vec3(.058, .05, .043), smoothstep(0, .12, L).mul(.5).add(edge.mul(.5)).add(fine.mul(.35))).mul(dc.b.mul(.7).add(.6)), hide = mix(vec3(.018, .012, .009), vec3(.1, .066, .04), smoothstep(.0, .35, L)).mul(dl.b.mul(.6).add(.6)).add(vec3(.07, .048, .03).mul(edge).mul(fine));
  const rust = smoothstep(.3, .52, big.mul(.6).add(fine.mul(.4))), iron = mix(vec3(.12, .117, .112), vec3(.11, .042, .017), rust);
  let col: any = mix(mix(mix(hide, wool, trousers), linen, pale), iron, metal).mul(mix(float(1), float(.4), crease));
  // Grave dirt climbs from the hem and soaks the lower half; sweat and rot stain the rest.
  const dirt = clamp(smoothstep(1, .05, P.y).mul(smoothstep(.36, .62, fbm(vec3(13, 7, 13), 4).add(crease.mul(.18)).sub(edge.mul(.2)))).mul(.95).add(smoothstep(.45, .78, fbm(vec3(8, 4, 8), 4)).mul(.6)).add(smoothstep(1.12, .93, P.y).mul(pale).mul(.5)), 0, .92);
  col = mix(col, mix(vec3(.02, .0155, .01), vec3(.07, .056, .038), fine), dirt.mul(.85)); col = mix(col, col.mul(vec3(.62, .66, .36)), smoothstep(.5, .7, fbm(3.7, 3)).mul(pale));
  // Three claw marks across the chest, a flogged back, and a frayed hem.
  const { rag, claw, lash } = cuts();
  const front = P.z.greaterThan(.0), cut = front.select(claw, lash), hem = P.y.sub(.955).add(rag.mul(2.6)).add(mx_noise_float(vec3(P.x.mul(19), P.z.mul(19), 3)).mul(.055)), hole = fbm(vec3(15, 11, 15), 3).sub(.735);
  const torso = pale.greaterThan(.4), gap = torso.select(min(min(cut, hem), hole.negate().mul(.12)), float(1));
  const fray = smoothstep(.0085, .0, gap); col = mix(col, vec3(.03, .02, .014), fray.mul(.6));
  const soak = smoothstep(.034, .0, cut.add(mx_noise_float(P.mul(24)).mul(.018))).mul(pale), drip = smoothstep(.5, .66, fbm(vec3(30, 5, 30), 3).mul(.7).add(smoothstep(.2, .0, P.xy.distance(vec2(0, 1.42))).mul(.38)).add(smoothstep(.4, .52, ax).mul(.22))), blood = max(soak, drip.mul(P.y.greaterThan(1).select(1, .35)));
  col = mix(col, mix(DRIED, WET, soak.mul(.5)), blood.mul(.9));
  m.colorNode = col; m.metalnessNode = metal.mul(float(1).sub(rust.mul(.8))).mul(float(1).sub(dirt));
  m.roughnessNode = clamp(mix(mix(float(.96), float(.62), leather), float(.5), metal).add(dirt.mul(.2)).sub(blood.mul(.38)), .2, 1);
  m.aoNode = orm.r.mul(mix(float(1), float(.5), crease)); m.normalNode = bump(nrw.rg, mix(dc.rg, dl.rg, leather), mix(float(.8), float(.2), metal));
  return effects(m, u, gap.greaterThan(0));
}

/** Corpse skin: livid, veined, rotting in patches, black at the fingertips, raw where the irons sit. */
export function thrallSkin(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial(), t = uv(), c = texture(T.skin_m.color, t).rgb, nrw = texture(T.skin_m.nrw, t), orm = texture(T.skin_m.orm, t), L = c.dot(vec3(.3, .6, .1)), ax = abs(P.x), dl = texture(T.leather, t.mul(16));
  const wear = nrw.b.mul(2).sub(1), wrinkle = smoothstep(.78, 1, float(1).sub(abs(mx_noise_float(P.mul(vec3(20, 62, 20)).add(mx_noise_float(P.mul(16)).mul(1.4)))))), crease = max(smoothstep(.0, -.6, wear), wrinkle.mul(.4)), big = fbm(6, 4), mott = fbm(21, 3);
  let col: any = mix(vec3(.085, .086, .064), vec3(.225, .212, .16), smoothstep(.25, .8, L).mul(.55).add(big.mul(.5)));
  col = mix(col, vec3(.115, .07, .085), smoothstep(.46, .66, mott).mul(.55)); // lividity
  const warp = mx_noise_float(P.mul(9)).mul(.6), vein = float(1).sub(abs(mx_noise_float(P.mul(vec3(17, 24, 24)).add(warp)))).pow(16).mul(smoothstep(.35, .6, big)); col = mix(col, vec3(.028, .032, .05), vein.mul(.55));
  const rot = smoothstep(.63, .7, fbm(vec3(10, 12, 10), 4).mul(.8).add(mott.mul(.2))); col = mix(col, mix(vec3(.05, .012, .008), vec3(.02, .014, .008), mott), rot.mul(.95));
  const irons = max(band(P.y, 1.525, 1.585, .012).mul(smoothstep(.12, .1, ax)), band(ax, .675, .74, .01)).mul(smoothstep(.25, .6, mott)); col = mix(col, vec3(.13, .018, .012), irons.mul(.8));
  const dead = smoothstep(.79, .91, ax); col = mix(col, vec3(.014, .012, .012), dead.mul(.93));
  // Blood has run from under the blindfold and out of the mouth.
  const face = P.z.greaterThan(.03).select(1, 0) as any, run = smoothstep(.018, .004, abs(ax.sub(.036)).add(mx_noise_float(vec3(P.x.mul(55), P.y.mul(20), 1)).mul(.012))).mul(band(P.y, 1.585, 1.7, .02)), mouth = smoothstep(.045, .012, P.sub(vec3(0, 1.592, .082)).mul(vec3(.95, .75, 1)).length().add(mx_noise_float(P.mul(vec3(75, 22, 40))).mul(.02)));
  const { claw, lash } = cuts(), torso = band(P.y, 1.02, 1.44, .03).mul(smoothstep(.24, .2, ax)), gash = smoothstep(.02, -.006, P.z.greaterThan(0).select(claw, lash).add(mott.sub(.5).mul(.02))).mul(torso), claws = smoothstep(.5, .7, mott.mul(.6).add(smoothstep(.72, .86, ax).mul(.42))), blood = max(max(max(run.mul(.85), mouth).mul(face), claws), gash); col = mix(col, mix(DRIED, WET, mott), blood.mul(.92)).mul(mix(float(1), float(.45), crease));
  m.colorNode = col; m.roughnessNode = clamp(mix(float(.8), float(.56), big).sub(blood.mul(.2)).sub(rot.mul(.16)), .22, 1); m.aoNode = orm.r; m.normalNode = bump(nrw.rg, dl.rg, rot.mul(.9).add(.3));
  return effects(m, u);
}

/** Her skin only shows around the eyes, which are blackened with soot. */
export function assassinSkin(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial(), t = uv(), c = texture(T.skin_f.color, t).rgb, nrw = texture(T.skin_f.nrw, t), soot = band(P.y.add(mx_noise_float(P.mul(vec3(70, 30, 30))).mul(.006)), 1.618, 1.648, .007).mul(smoothstep(.2, .5, fbm(30, 3).add(.18)));
  m.colorNode = mix(c.mul(vec3(.46, .4, .39)).mul(fbm(14, 3).mul(.5).add(.72)), vec3(.008, .008, .01), soot.mul(.88)); m.roughnessNode = mix(float(.52), float(.7), soot); m.normalNode = bump(nrw.rg, vec2(.5), 0);
  return effects(m, u);
}
export function eyeMaterial(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial({ roughness: .12 }), c = texture(T.eye, uv()).rgb, L = c.dot(vec3(.3, .6, .1)); m.colorNode = L.mul(vec3(.62, .8, .92)); effects(m, u);
  m.emissiveNode = (m.emissiveNode as any).add(L.mul(vec3(.1, .17, .22)).mul(.55)); return m; // just enough to find the eyes in the hood's shadow
}

/** Rags wound around a face. */
export function wrapMaterial(u: BodyU, T: CharTextures, o: { a: [number, number, number]; b: [number, number, number]; blood?: boolean; tile: number }) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }), d = texture(T.cloth, uv().mul(o.tile)), n = fbm(20, 4); let col: any = mix(vec3(...o.a), vec3(...o.b), n).mul(d.b.mul(.75).add(.55)), wet: any = float(0);
  if (o.blood) { wet = smoothstep(.05, .012, vec2(abs(P.x).sub(.035), P.y.sub(1.692)).length().add(mx_noise_float(P.mul(40)).mul(.014))).mul(smoothstep(.02, .05, P.z)); col = mix(col, mix(DRIED, WET, n), wet.mul(.94)); }
  m.colorNode = col; m.roughnessNode = float(.95).sub(wet.mul(.4)); m.normalNode = bump(vec2(.5), d.rg, float(.9)); return effects(m, u);
}
export function strapMaterial(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }), n = fbm(vec3(30, 30, 30), 4), scratch = smoothstep(.6, .72, fbm(vec3(90, 22, 90), 2)), d = texture(T.leather, uv().mul(9)); m.colorNode = mix(vec3(.011, .0078, .0065), vec3(.036, .023, .016), n).mul(d.b.mul(.5).add(.65)).add(vec3(.034, .024, .017).mul(scratch)); m.roughnessNode = mix(float(.42), float(.68), n); return effects(m, u);
}
export function ironMaterial(u: BodyU) {
  const m = new MeshStandardNodeMaterial(), n = fbm(34, 4), pit = fbm(120, 2), rust = smoothstep(.36, .58, n.mul(.7).add(pit.mul(.3))); m.colorNode = mix(vec3(.2, .2, .205), mix(vec3(.05, .019, .009), vec3(.17, .066, .024), pit), rust); m.metalnessNode = float(1).sub(rust.mul(.85)); m.roughnessNode = mix(float(.36), float(.9), rust); return effects(m, u);
}

export function assassinMaterials(u: BodyU, T: CharTextures): (n: string) => any {
  const M: Record<string, any> = { Outfit: assassinOutfit(u, T), Skin: assassinSkin(u, T), Eyes: eyeMaterial(u, T), Hair: bodyMaterial(u, { color: 0x0c0a09, rough: .7 }), Wrap: wrapMaterial(u, T, { a: [.013, .0125, .015], b: [.05, .044, .045], tile: 14 }), Strap: strapMaterial(u, T),
    Steel: bodyMaterial(u, { color: 0x9aa3ae, rough: .3, metal: 1, grain: 30 }), Brass: bodyMaterial(u, { color: 0x6b4a22, rough: .45, metal: 1 }), Grip: bodyMaterial(u, { color: 0x1a120e, rough: .85, grain: 90 }) };
  return n => { if (!M[n]) throw new Error('No assassin material for ' + n); return M[n]; };
}
export function thrallMaterials(u: BodyU, T: CharTextures): (n: string) => any {
  const M: Record<string, any> = { Outfit: thrallOutfit(u, T), Skin: thrallSkin(u, T), Maw: bodyMaterial(u, { color: 0x140403, rough: .35 }), Wrap: wrapMaterial(u, T, { a: [.05, .042, .03], b: [.17, .15, .112], blood: true, tile: 14 }), Iron: ironMaterial(u), [FLESH]: fleshMaterial(u) };
  return n => { if (!M[n]) throw new Error('No thrall material for ' + n); return M[n]; };
}
