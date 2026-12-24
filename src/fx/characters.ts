import { DoubleSide, MeshStandardNodeMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from 'three/webgpu';
import {
  abs,
  attribute,
  cameraProjectionMatrix,
  positionView,
  clamp,
  float,
  fract,
  max,
  min,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalMap,
  normalView,
  positionGeometry,
  positionViewDirection,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { FLESH } from '../gore/slice';
import { fleshMaterial } from '../gore/flesh';
import { BodyU, bodyMaterial, effects } from './materials';

/** Layered character materials. The painted textures only provide brushwork and masks; colour, wear, dirt and blood come from here. */
export type TexSet = { color: Texture; nrw: Texture; orm: Texture };
export type CharTextures = Record<'ranger' | 'peasant' | 'skin_f' | 'skin_m', TexSet> & {
  leather: Texture;
  cloth: Texture;
  eye: Texture;
  hair: Texture;
  feather: Texture;
};

export async function loadCharTextures(base = 'assets/tex/'): Promise<CharTextures> {
  const L = new TextureLoader(),
    get = async (f: string, srgb = false) => {
      const t = await L.loadAsync(base + f);
      t.flipY = false;
      t.wrapS = t.wrapT = RepeatWrapping;
      t.anisotropy = 8;
      t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
      return t;
    };
  const set = async (n: string): Promise<TexSet> => {
    const [color, nrw, orm] = await Promise.all([get(n + '_color.webp', true), get(n + '_nrw.jpg'), get(n + '_orm.webp')]);
    return { color, nrw, orm };
  };
  const [ranger, peasant, skin_f, skin_m, leather, cloth, eye, hair, feather] = await Promise.all([
    set('ranger'),
    set('peasant'),
    set('skin_f'),
    set('skin_m'),
    get('detail_leather.jpg'),
    get('detail_cloth.jpg'),
    get('eye.webp', true),
    get('hair.webp'),
    get('feather.webp'),
  ]);
  return { ranger, peasant, skin_f, skin_m, leather, cloth, eye, hair, feather };
}

const P = positionGeometry,
  fbm = (s: any, o = 3): any => mx_fractal_noise_float(P.mul(s), o).mul(0.5).add(0.5),
  band = (a: any, lo: number, hi: number, soft: number): any =>
    smoothstep(lo - soft, lo + soft, a).mul(smoothstep(hi + soft, hi - soft, a));
const DRIED = vec3(0.038, 0.0035, 0.0025),
  WET = vec3(0.085, 0.003, 0.002);
/** Tangent-space normal from two packed channels plus a tiling detail layer. */
function bump(xy: any, detail: any, k: any) {
  const n = xy.mul(2).sub(1).add(detail.mul(2).sub(1).mul(k)),
    z = float(1)
      .sub(min(n.dot(n), 0.92))
      .sqrt();
  return normalMap(vec3(n.mul(0.5).add(0.5), z.mul(0.5).add(0.5)), vec2(1, -1));
}

export function assassinOutfit(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    t = uv(),
    c = texture(T.ranger.color, t).rgb,
    nrw = texture(T.ranger.nrw, t),
    orm = texture(T.ranger.orm, t),
    L = c.dot(vec3(0.3, 0.6, 0.1));
  const metal = smoothstep(0.3, 0.7, orm.b),
    green = smoothstep(0.05, 0.35, c.g.sub(c.r).div(max(c.g, 0.004))).mul(float(1).sub(metal)),
    leather = float(1).sub(green).mul(float(1).sub(metal));
  const wear = nrw.b.mul(2).sub(1),
    edge = smoothstep(0.12, 0.75, wear),
    crease = smoothstep(-0.05, -0.7, wear),
    big = fbm(5.5, 4),
    fine = fbm(46, 2),
    dl = texture(T.leather, t.mul(9)),
    dc = texture(T.cloth, t.mul(11));
  const cloth = mix(vec3(0.0085, 0.0092, 0.0125), vec3(0.036, 0.036, 0.044), smoothstep(0.0, 0.3, L)).mul(dc.b.mul(0.7).add(0.6));
  const hide = mix(vec3(0.012, 0.0085, 0.0068), vec3(0.074, 0.047, 0.031), smoothstep(0.01, 0.3, L)).mul(dl.b.mul(0.55).add(0.62)),
    scuff = edge.mul(smoothstep(0.3, 0.62, fine.mul(0.6).add(big.mul(0.4))));
  const tarnish = smoothstep(0.34, 0.62, fbm(27, 4).add(crease.mul(0.3))),
    nick = smoothstep(
      0.66,
      0.74,
      mx_fractal_noise_float(P.mul(vec3(210, 34, 90)), 2)
        .mul(0.5)
        .add(0.5),
    );
  const steel = mix(
    mix(vec3(0.11, 0.112, 0.122), vec3(0.33, 0.335, 0.355), smoothstep(0.1, 0.8, L)),
    vec3(0.034, 0.03, 0.028),
    tarnish.mul(0.8),
  )
    .add(edge.mul(0.2))
    .add(nick.mul(0.16));
  let col: any = mix(mix(cloth.add(scuff.mul(0.022)), hide.add(vec3(0.12, 0.078, 0.05).mul(scuff)), leather), steel, metal);
  col = col.mul(mix(float(1), float(0.42), crease));
  const dust = smoothstep(0.62, 0.04, P.y)
    .mul(smoothstep(0.32, 0.75, fbm(9, 4).add(crease.mul(0.2))))
    .mul(0.75);
  col = mix(col, vec3(0.062, 0.05, 0.037), dust);
  // Old blood on the hands and bracers, a few drops elsewhere.
  const reach = smoothstep(0.42, 0.62, abs(P.x)),
    blood = smoothstep(0.6, 0.72, fbm(24, 4).mul(0.62).add(big.mul(0.2)).add(reach.mul(0.17)).add(crease.mul(0.05))).mul(
      reach.mul(0.75).add(0.2),
    );
  col = mix(col, DRIED, blood.mul(0.9));
  m.colorNode = col;
  m.metalnessNode = metal.mul(float(1).sub(max(dust, blood))).mul(0.95);
  m.roughnessNode = clamp(
    mix(
      mix(float(0.9), mix(float(0.47), float(0.68), fine).sub(scuff.mul(0.08)).add(crease.mul(0.15)), leather),
      mix(float(0.3), float(0.72), tarnish).sub(nick.mul(0.1)),
      metal,
    )
      .add(dust.mul(0.35))
      .sub(blood.mul(0.16)),
    0.15,
    1,
  );
  m.aoNode = orm.r.mul(mix(float(1), float(0.55), crease));
  m.normalNode = bump(nrw.rg, mix(dc.rg, dl.rg, leather), mix(float(0.55), float(0.0), metal));
  return effects(m, u);
}

/** Distance to the claw marks on the chest and the lashes on the back; the shirt opens along them and the skin below is cut. */
function cuts() {
  const rag = mx_noise_float(P.mul(vec3(38, 38, 20)))
      .mul(0.016)
      .add(mx_noise_float(P.mul(120)).mul(0.005)),
    q = P.xy.sub(vec2(0.055, 1.235)),
    along = q.dot(vec2(0.5, -0.866)),
    across = q.dot(vec2(0.866, 0.5)),
    lane = abs(across.div(0.052).fract().sub(0.5)).mul(0.052),
    taper = smoothstep(0.15, 0.02, abs(along));
  const claw = max(lane, max(abs(across).sub(0.078), 0).mul(9))
      .add(rag)
      .sub(taper.mul(0.0125)),
    bq = P.xy.sub(vec2(-0.03, 1.23)),
    ba = bq.dot(vec2(0.82, 0.57)),
    bc = bq.dot(vec2(-0.57, 0.82)),
    lash = max(abs(bc.div(0.075).fract().sub(0.5)).mul(0.075), max(abs(bc).sub(0.112), 0).mul(9))
      .add(rag.mul(1.1))
      .sub(smoothstep(0.17, 0.03, abs(ba)).mul(0.0115));
  return { rag, claw, lash };
}

export function thrallOutfit(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    t = uv(),
    c = texture(T.peasant.color, t).rgb,
    nrw = texture(T.peasant.nrw, t),
    orm = texture(T.peasant.orm, t),
    L = c.dot(vec3(0.3, 0.6, 0.1)),
    ax = abs(P.x);
  const metal = smoothstep(0.3, 0.7, orm.b),
    pale = smoothstep(0.17, 0.3, L)
      .mul(smoothstep(0.44, 0.46, P.y))
      .mul(float(1).sub(metal)),
    trousers = band(P.y, 0.43, 1.04, 0.015).mul(float(1).sub(pale)).mul(float(1).sub(metal)),
    leather = float(1).sub(max(pale, trousers)).mul(float(1).sub(metal));
  const wear = nrw.b.mul(2).sub(1),
    edge = smoothstep(0.12, 0.75, wear),
    crease = smoothstep(-0.05, -0.7, wear),
    big = fbm(5, 4),
    fine = fbm(44, 2),
    dl = texture(T.leather, t.mul(8)),
    dc = texture(T.cloth, t.mul(9));
  const linen = mix(vec3(0.075, 0.066, 0.05), vec3(0.25, 0.225, 0.175), smoothstep(0.2, 0.75, L).mul(0.6).add(big.mul(0.55))).mul(
    dc.b.mul(0.6).add(0.62),
  );
  const wool = mix(
      vec3(0.009, 0.008, 0.008),
      vec3(0.058, 0.05, 0.043),
      smoothstep(0, 0.12, L).mul(0.5).add(edge.mul(0.5)).add(fine.mul(0.35)),
    ).mul(dc.b.mul(0.7).add(0.6)),
    hide = mix(vec3(0.018, 0.012, 0.009), vec3(0.1, 0.066, 0.04), smoothstep(0.0, 0.35, L))
      .mul(dl.b.mul(0.6).add(0.6))
      .add(vec3(0.07, 0.048, 0.03).mul(edge).mul(fine));
  const rust = smoothstep(0.3, 0.52, big.mul(0.6).add(fine.mul(0.4))),
    iron = mix(vec3(0.12, 0.117, 0.112), vec3(0.11, 0.042, 0.017), rust);
  let col: any = mix(mix(mix(hide, wool, trousers), linen, pale), iron, metal).mul(mix(float(1), float(0.4), crease));
  // Grave dirt climbs from the hem and soaks the lower half; sweat and rot stain the rest.
  const dirt = clamp(
    smoothstep(1, 0.05, P.y)
      .mul(
        smoothstep(
          0.36,
          0.62,
          fbm(vec3(13, 7, 13), 4)
            .add(crease.mul(0.18))
            .sub(edge.mul(0.2)),
        ),
      )
      .mul(0.95)
      .add(smoothstep(0.45, 0.78, fbm(vec3(8, 4, 8), 4)).mul(0.6))
      .add(smoothstep(1.12, 0.93, P.y).mul(pale).mul(0.5)),
    0,
    0.92,
  );
  col = mix(col, mix(vec3(0.02, 0.0155, 0.01), vec3(0.07, 0.056, 0.038), fine), dirt.mul(0.85));
  col = mix(col, col.mul(vec3(0.62, 0.66, 0.36)), smoothstep(0.5, 0.7, fbm(3.7, 3)).mul(pale));
  // Three claw marks across the chest, a flogged back, and a frayed hem.
  const { rag, claw, lash } = cuts();
  const front = P.z.greaterThan(0.0),
    cut = front.select(claw, lash),
    hem = P.y
      .sub(0.955)
      .add(rag.mul(2.6))
      .add(mx_noise_float(vec3(P.x.mul(19), P.z.mul(19), 3)).mul(0.055)),
    hole = fbm(vec3(15, 11, 15), 3).sub(0.735);
  const torso = pale.greaterThan(0.4),
    gap = torso.select(min(min(cut, hem), hole.negate().mul(0.12)), float(1));
  const fray = smoothstep(0.0085, 0.0, gap);
  col = mix(col, vec3(0.03, 0.02, 0.014), fray.mul(0.6));
  const soak = smoothstep(0.034, 0.0, cut.add(mx_noise_float(P.mul(24)).mul(0.018))).mul(pale),
    drip = smoothstep(
      0.5,
      0.66,
      fbm(vec3(30, 5, 30), 3)
        .mul(0.7)
        .add(smoothstep(0.2, 0.0, P.xy.distance(vec2(0, 1.42))).mul(0.38))
        .add(smoothstep(0.4, 0.52, ax).mul(0.22)),
    ),
    blood = max(soak, drip.mul(P.y.greaterThan(1).select(1, 0.35)));
  col = mix(col, mix(DRIED, WET, soak.mul(0.5)), blood.mul(0.9));
  m.colorNode = col;
  m.metalnessNode = metal.mul(float(1).sub(rust.mul(0.8))).mul(float(1).sub(dirt));
  m.roughnessNode = clamp(
    mix(mix(float(0.96), float(0.62), leather), float(0.5), metal)
      .add(dirt.mul(0.2))
      .sub(blood.mul(0.38)),
    0.2,
    1,
  );
  m.aoNode = orm.r.mul(mix(float(1), float(0.5), crease));
  m.normalNode = bump(nrw.rg, mix(dc.rg, dl.rg, leather), mix(float(0.8), float(0.2), metal));
  return effects(m, u, gap.greaterThan(0));
}

/** Corpse skin: livid, veined, rotting in patches, black at the fingertips, raw where the irons sit. */
export function thrallSkin(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial(),
    t = uv(),
    c = texture(T.skin_m.color, t).rgb,
    nrw = texture(T.skin_m.nrw, t),
    orm = texture(T.skin_m.orm, t),
    L = c.dot(vec3(0.3, 0.6, 0.1)),
    ax = abs(P.x),
    dl = texture(T.leather, t.mul(16));
  const wear = nrw.b.mul(2).sub(1),
    wrinkle = smoothstep(0.78, 1, float(1).sub(abs(mx_noise_float(P.mul(vec3(20, 62, 20)).add(mx_noise_float(P.mul(16)).mul(1.4)))))),
    crease = max(smoothstep(0.0, -0.6, wear), wrinkle.mul(0.4)),
    big = fbm(6, 4),
    mott = fbm(21, 3);
  let col: any = mix(vec3(0.085, 0.086, 0.064), vec3(0.225, 0.212, 0.16), smoothstep(0.25, 0.8, L).mul(0.55).add(big.mul(0.5)));
  col = mix(col, vec3(0.115, 0.07, 0.085), smoothstep(0.46, 0.66, mott).mul(0.55)); // lividity
  const warp = mx_noise_float(P.mul(9)).mul(0.6),
    vein = float(1)
      .sub(abs(mx_noise_float(P.mul(vec3(17, 24, 24)).add(warp))))
      .pow(16)
      .mul(smoothstep(0.35, 0.6, big));
  col = mix(col, vec3(0.028, 0.032, 0.05), vein.mul(0.55));
  const rot = smoothstep(
    0.63,
    0.7,
    fbm(vec3(10, 12, 10), 4)
      .mul(0.8)
      .add(mott.mul(0.2)),
  );
  col = mix(col, mix(vec3(0.05, 0.012, 0.008), vec3(0.02, 0.014, 0.008), mott), rot.mul(0.95));
  const irons = max(band(P.y, 1.525, 1.585, 0.012).mul(smoothstep(0.12, 0.1, ax)), band(ax, 0.675, 0.74, 0.01)).mul(
    smoothstep(0.25, 0.6, mott),
  );
  col = mix(col, vec3(0.13, 0.018, 0.012), irons.mul(0.8));
  const dead = smoothstep(0.79, 0.91, ax);
  col = mix(col, vec3(0.014, 0.012, 0.012), dead.mul(0.93));
  // Blood has run from under the blindfold and out of the mouth.
  const face = P.z.greaterThan(0.03).select(1, 0) as any,
    run = smoothstep(0.018, 0.004, abs(ax.sub(0.036)).add(mx_noise_float(vec3(P.x.mul(55), P.y.mul(20), 1)).mul(0.012))).mul(
      band(P.y, 1.585, 1.7, 0.02),
    ),
    mouth = smoothstep(
      0.045,
      0.012,
      P.sub(vec3(0, 1.592, 0.082))
        .mul(vec3(0.95, 0.75, 1))
        .length()
        .add(mx_noise_float(P.mul(vec3(75, 22, 40))).mul(0.02)),
    );
  const { claw, lash } = cuts(),
    torso = band(P.y, 1.02, 1.44, 0.03).mul(smoothstep(0.24, 0.2, ax)),
    gash = smoothstep(0.02, -0.006, P.z.greaterThan(0).select(claw, lash).add(mott.sub(0.5).mul(0.02))).mul(torso),
    claws = smoothstep(0.5, 0.7, mott.mul(0.6).add(smoothstep(0.72, 0.86, ax).mul(0.42))),
    blood = max(max(max(run.mul(0.85), mouth).mul(face), claws), gash);
  col = mix(col, mix(DRIED, WET, mott), blood.mul(0.92)).mul(mix(float(1), float(0.45), crease));
  m.colorNode = col;
  m.roughnessNode = clamp(mix(float(0.8), float(0.56), big).sub(blood.mul(0.2)).sub(rot.mul(0.16)), 0.22, 1);
  m.aoNode = orm.r;
  m.normalNode = bump(nrw.rg, dl.rg, rot.mul(0.9).add(0.3));
  return effects(m, u);
}

/** Her skin only shows around the eyes, which are blackened with soot. */
export function assassinSkin(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial(),
    t = uv(),
    c = texture(T.skin_f.color, t).rgb,
    nrw = texture(T.skin_f.nrw, t),
    soot = band(P.y.add(mx_noise_float(P.mul(vec3(70, 30, 30))).mul(0.006)), 1.618, 1.648, 0.007).mul(
      smoothstep(0.2, 0.5, fbm(30, 3).add(0.18)),
    );
  m.colorNode = mix(c.mul(vec3(0.46, 0.4, 0.39)).mul(fbm(14, 3).mul(0.5).add(0.72)), vec3(0.008, 0.008, 0.01), soot.mul(0.88));
  m.roughnessNode = mix(float(0.52), float(0.7), soot);
  m.normalNode = bump(nrw.rg, vec2(0.5), 0);
  return effects(m, u);
}
export function eyeMaterial(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial({ roughness: 0.12 }),
    c = texture(T.eye, uv()).rgb,
    L = c.dot(vec3(0.3, 0.6, 0.1));
  m.colorNode = L.mul(vec3(0.62, 0.8, 0.92));
  effects(m, u);
  m.emissiveNode = (m.emissiveNode as any).add(L.mul(vec3(0.1, 0.17, 0.22)).mul(0.55));
  return m; // just enough to find the eyes in the hood's shadow
}

/** Rags wound around a face. */
export function wrapMaterial(
  u: BodyU,
  T: CharTextures,
  o: { a: [number, number, number]; b: [number, number, number]; blood?: boolean; tile: number },
) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    d = texture(T.cloth, uv().mul(o.tile)),
    n = fbm(20, 4);
  let col: any = mix(vec3(...o.a), vec3(...o.b), n).mul(d.b.mul(0.75).add(0.55)),
    wet: any = float(0);
  if (o.blood) {
    wet = smoothstep(
      0.05,
      0.012,
      vec2(abs(P.x).sub(0.035), P.y.sub(1.692))
        .length()
        .add(mx_noise_float(P.mul(40)).mul(0.014)),
    ).mul(smoothstep(0.02, 0.05, P.z));
    col = mix(col, mix(DRIED, WET, n), wet.mul(0.94));
  }
  m.colorNode = col;
  m.roughnessNode = float(0.95).sub(wet.mul(0.4));
  m.normalNode = bump(vec2(0.5), d.rg, float(0.9));
  return effects(m, u);
}
export function strapMaterial(u: BodyU, T: CharTextures, light = 1) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    n = fbm(vec3(30, 30, 30), 4),
    scratch = smoothstep(0.6, 0.72, fbm(vec3(90, 22, 90), 2)),
    d = texture(T.leather, uv().mul(9));
  m.colorNode = mix(vec3(0.011, 0.0078, 0.0065), vec3(0.036, 0.023, 0.016), n)
    .mul(d.b.mul(0.5).add(0.65))
    .add(vec3(0.034, 0.024, 0.017).mul(scratch))
    .mul(light);
  m.roughnessNode = mix(float(0.42), float(0.68), n);
  return effects(m, u);
}
export function ironMaterial(u: BodyU) {
  const m = new MeshStandardNodeMaterial(),
    n = fbm(34, 4),
    pit = fbm(120, 2),
    rust = smoothstep(0.36, 0.58, n.mul(0.7).add(pit.mul(0.3)));
  m.colorNode = mix(vec3(0.2, 0.2, 0.205), mix(vec3(0.05, 0.019, 0.009), vec3(0.17, 0.066, 0.024), pit), rust);
  m.metalnessNode = float(1).sub(rust.mul(0.85));
  m.roughnessNode = mix(float(0.36), float(0.9), rust);
  return effects(m, u);
}

export function assassinMaterials(u: BodyU, T: CharTextures): (n: string) => any {
  const M: Record<string, any> = {
    Outfit: assassinOutfit(u, T),
    Skin: assassinSkin(u, T),
    Eyes: eyeMaterial(u, T),
    Hair: bodyMaterial(u, { color: 0x0c0a09, rough: 0.7 }),
    Wrap: wrapMaterial(u, T, { a: [0.013, 0.0125, 0.015], b: [0.05, 0.044, 0.045], tile: 14 }),
    Strap: strapMaterial(u, T),
    Steel: bodyMaterial(u, { color: 0x9aa3ae, rough: 0.3, metal: 1, grain: 30 }),
    Brass: bodyMaterial(u, { color: 0x6b4a22, rough: 0.45, metal: 1 }),
    Grip: bodyMaterial(u, { color: 0x1a120e, rough: 0.85, grain: 90 }),
  };
  return n => {
    if (!M[n]) throw new Error('No assassin material for ' + n);
    return M[n];
  };
}
/** Grey working wool. p: where on her it is in rest pose, t: uv in metres */
export function woolMaterial(u: BodyU, T: CharTextures, p: any, t: any, dark = 1) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    d = texture(T.cloth, t.mul(13)),
    f = (s: number, o = 3): any => mx_fractal_noise_float(p.mul(s), o).mul(0.5).add(0.5),
    big = f(5, 4),
    fine = f(38, 2);
  let col: any = mix(vec3(0.021, 0.023, 0.03), vec3(0.06, 0.063, 0.074), big.mul(0.55).add(fine.mul(0.45)))
    .mul(d.b.mul(0.8).add(0.55))
    .mul(dark);
  // Worn pale where it rubs, soot from the hearth, mud along the hem.
  col = col.add(vec3(0.03, 0.03, 0.031).mul(smoothstep(0.6, 0.78, fine.mul(0.5).add(big.mul(0.5)))));
  const hem = smoothstep(0.52, 0.29, p.y.add(big.sub(0.5).mul(0.22)));
  col = mix(col, vec3(0.04, 0.032, 0.024), hem.mul(0.7));
  m.colorNode = col;
  m.roughnessNode = clamp(float(0.94).sub(hem.mul(0.1)), 0.2, 1);
  m.normalNode = bump(vec2(0.5), d.rg, float(0.8));
  return effects(m, u, undefined, p);
}
/** Washed linen, never quite white again. */
export function linenMaterial(u: BodyU, T: CharTextures, p: any, t: any) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    d = texture(T.cloth, t.mul(17)),
    f = (s: any, o = 3): any => mx_fractal_noise_float(p.mul(s), o).mul(0.5).add(0.5),
    big = f(6, 4),
    fine = f(30, 3);
  let col: any = mix(vec3(0.2, 0.185, 0.155), vec3(0.4, 0.385, 0.35), big.mul(0.6).add(fine.mul(0.4))).mul(d.b.mul(0.4).add(0.78));
  const wipe = smoothstep(
      0.57,
      0.74,
      f(vec3(17, 9, 17), 4)
        .mul(0.6)
        .add(big.mul(0.4)),
    ), // where hands are wiped, over and over
    hem = smoothstep(0.62, 0.4, p.y.add(fine.sub(0.5).mul(0.2)));
  col = mix(col, vec3(0.105, 0.085, 0.062), wipe.mul(0.55));
  col = mix(col, vec3(0.085, 0.07, 0.052), hem.mul(0.5));
  m.colorNode = col;
  m.roughnessNode = float(0.9);
  m.normalNode = bump(vec2(0.5), d.rg, float(0.55));
  return effects(m, u, undefined, p);
}
/** A pale face that has not seen much sleep, and hands that work with coal. */
export function maidSkin(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial(),
    t = uv(),
    c = texture(T.skin_f.color, t).rgb,
    nrw = texture(T.skin_f.nrw, t),
    ax = abs(P.x),
    grime = smoothstep(
      0.5,
      0.72,
      fbm(19, 4)
        .add(smoothstep(0.5, 0.72, ax).mul(0.2))
        .add(smoothstep(1.52, 1.46, P.y).mul(0.05)),
    );
  const pale = mix(c, vec3(c.dot(vec3(0.3, 0.6, 0.1))), 0.34).mul(vec3(0.86, 0.83, 0.85));
  m.colorNode = mix(pale.mul(fbm(12, 3).mul(0.2).add(0.86)), vec3(0.05, 0.043, 0.04), grime.mul(ax.greaterThan(0.3).select(0.62, 0.22)));
  m.roughnessNode = mix(float(0.5), float(0.72), grime);
  m.normalNode = bump(nrw.rg, vec2(0.5), 0);
  return effects(m, u);
}
/** Legs under a skirt are drawn a little further from the eye than they are, m: where a knee is pressed through the cloth for a moment, the cloth still covers it. */
export const BEHIND = 0.09;
function behind(m: MeshStandardNodeMaterial) {
  const far = smoothstep(0.24, 0.42, P.y).mul(BEHIND),
    eye = positionView as any;
  m.vertexNode = cameraProjectionMatrix.mul(vec4(eye.mul(far.div(eye.length()).add(1)), 1));
  return m;
}
export function maidMaterials(u: BodyU, T: CharTextures): (n: string) => any {
  const rest = attribute('rest', 'vec3') as any,
    skin = maidSkin(u, T),
    M: Record<string, any> = {
      Dress: woolMaterial(u, T, P, uv()),
      Skirt: woolMaterial(u, T, rest, uv().mul(vec2(2, 0.8))),
      Stockings: behind(woolMaterial(u, T, P, uv(), 0.4)),
      Linen: linenMaterial(u, T, P, uv()),
      Apron: linenMaterial(u, T, rest, uv().mul(vec2(0.6, 0.65))),
      Skin: skin,
      Arms: skin,
      Eyes: eyeMaterial(u, T),
      Hair: bodyMaterial(u, { color: 0x17100c, rough: 0.5, grain: 60 }),
      Boots: behind(assassinOutfit(u, T)),
      Steel: bodyMaterial(u, { color: 0xa6adb4, rough: 0.27, metal: 1, grain: 24 }),
      Brass: bodyMaterial(u, { color: 0x7a5a2c, rough: 0.45, metal: 1 }),
      Grip: bodyMaterial(u, { color: 0x3a2112, rough: 0.65, grain: 70 }),
    };
  return n => {
    if (!M[n]) throw new Error('No maid material for ' + n);
    return M[n];
  };
}
/** Cold skin that no sun has touched, thin at the temples. What is painted on it comes with the mesh: lips, shadow and lashes around the eyes, the tips of her ears */
export function taceSkin(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial(),
    t = uv(),
    c = texture(T.skin_f.color, t).rgb,
    nrw = texture(T.skin_f.nrw, t),
    paint = attribute('color', 'vec4') as any,
    warp = mx_noise_float(P.mul(26)).mul(0.5),
    vein = float(1)
      .sub(abs(mx_noise_float(P.mul(vec3(44, 30, 44)).add(warp))))
      .pow(18)
      .mul(smoothstep(0.045, 0.062, abs(P.x)))
      .mul(band(P.y, 1.63, 1.71, 0.02));
  let col: any = mix(mix(vec3(c.dot(vec3(0.3, 0.6, 0.1))), c, 0.42).mul(1.05), vec3(0.6, 0.53, 0.54), 0.6).mul(
    fbm(12, 3).mul(0.12).add(0.94),
  );
  col = mix(col, vec3(0.2, 0.22, 0.36), vein.mul(0.45));
  col = mix(col, vec3(0.42, 0.24, 0.27), paint.w.mul(0.3));
  col = mix(col, vec3(0.085, 0.034, 0.05), paint.y.mul(0.62));
  col = mix(col, vec3(0.013, 0.006, 0.009), smoothstep(0.15, 0.7, paint.z).mul(0.93));
  col = mix(col, vec3(0.15, 0.016, 0.026), smoothstep(0.1, 0.75, paint.x).mul(0.88));
  m.colorNode = col;
  m.roughnessNode = mix(float(0.47), float(0.3), paint.x);
  m.normalNode = bump(nrw.rg, vec2(0.5), 0);
  return effects(m, u);
}
/** Red. They catch the light when she looks this way, and flare up when she strikes. */
export function taceEyes(u: BodyU, T: CharTextures, glare: any) {
  const m = new MeshStandardNodeMaterial({ roughness: 0.08 }),
    c = texture(T.eye, uv()).rgb,
    most = max(c.r, max(c.g, c.b)),
    least = min(c.r, min(c.g, c.b)),
    iris = smoothstep(0.18, 0.45, most.sub(least).div(max(most, 0.01))),
    red = mix(vec3(0.02, 0, 0), vec3(0.8, 0.02, 0.012), most);
  m.colorNode = mix(vec3(0.34, 0.31, 0.33), red, iris);
  effects(m, u);
  const facing = clamp((normalView as any).dot(positionViewDirection), 0, 1).pow(6);
  m.emissiveNode = (m.emissiveNode as any).add(
    vec3(1, 0.022, 0.012)
      .mul(iris.mul(most))
      .mul(facing.mul(1.1).add(0.4).add(glare.mul(5))),
  );
  return m;
}
/** White hair. p: where it is when she stands still, for what moves by itself */
export function hairMaterial(u: BodyU, T: CharTextures, p: any, solid: any) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    t = texture(T.hair, uv()),
    tone = t.g,
    root = smoothstep(0, 0.12, uv().y);
  m.colorNode = mix(vec3(0.07, 0.07, 0.095), vec3(0.36, 0.355, 0.395), tone)
    .mul(t.b.mul(0.28).add(0.8))
    .mul(root.mul(0.3).add(0.7));
  m.roughnessNode = mix(float(0.7), float(0.45), tone);
  m.normalNode = bump(vec2(t.r, 0.5), vec2(0.5), 0);
  m.aoNode = tone.mul(0.6).add(0.4);
  return effects(m, u, max(t.a, solid).greaterThan(0.42), p);
}
/** Raven feathers: black, with a gleam of blue and violet where they turn away from the eye. p: where it is when she stands still */
export function featherMaterial(u: BodyU, T: CharTextures, p: any) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    t = texture(T.feather, uv()),
    shaft = smoothstep(0.92, 0.98, t.b),
    tone = t.g.mul(float(1).sub(shaft.mul(0.6))),
    each: any = mx_noise_float(p.mul(17)).mul(0.5).add(0.5),
    turn = float(1).sub(abs(normalView.dot(positionViewDirection))),
    gleam = mix(vec3(0.012, 0.04, 0.115), vec3(0.055, 0.018, 0.1), smoothstep(0.35, 0.7, each)).mul(turn.mul(turn).mul(0.9).add(0.12));
  // dark where it grows from under the others, a paler rim at the tip: so that each can be told from the next
  const tip = smoothstep(0.1, 0.95, uv().y);
  m.colorNode = mix(vec3(0.003, 0.003, 0.005), vec3(0.021, 0.022, 0.028), tone)
    .mul(each.mul(0.5).add(0.7))
    .add(gleam.mul(tone))
    .mul(tip.mul(tip).mul(1.05).add(0.1));
  m.roughnessNode = mix(float(0.7), float(0.42), tone);
  // it shines in its own colour, not in that of the light
  m.metalnessNode = float(0.88);
  m.normalNode = bump(vec2(t.r, 0.5), vec2(0.5), 0);
  m.aoNode = smoothstep(0, 0.45, uv().y).mul(0.6).add(0.4);
  return effects(m, u, t.a.greaterThan(0.42), p);
}
/** Close-fitting black leather. The points say how far it stands out and is rubbed (x), and which part it is (z: 0 jerkin, .5 trousers, 1 gloves and boots). */
export function taceLeather(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    paint = attribute('color', 'vec4') as any,
    part = paint.z,
    ax = abs(P.x),
    d = texture(T.leather, uv().mul(11)),
    big = fbm(6, 4),
    fine = fbm(52, 2),
    is = (a: number): any => smoothstep(0.2, 0.1, abs(part.sub(a))),
    /** A seam along f = 0, f in m: a groove with a rubbed ridge and stitches beside it */
    seam = (f: any): any => vec2(smoothstep(0.0022, 0.0008, abs(f)), smoothstep(0.0014, 0.0004, abs(abs(f).sub(0.0052)))),
    curve = smoothstep(1.08, 1.42, P.y),
    body = seam(ax.sub(mix(float(0.052), float(0.092), curve)))
      .add(seam(P.x).mul(smoothstep(-0.05, -0.09, P.z)))
      .mul(is(0))
      .mul(smoothstep(1.47, 1.45, P.y)),
    legs = seam(P.z.add(0.035))
      .mul(is(0.5))
      .mul(smoothstep(0.1, 0.13, ax)),
    limbs = seam(P.z.add(0.075))
      .mul(is(1))
      .mul(smoothstep(0.12, 0.2, P.y))
      .mul(ax.lessThan(0.58).select(1, 0)),
    line: any = clamp(body.add(legs).add(limbs), 0, 1),
    stitch = line.y.mul(smoothstep(0.35, 0.55, abs(fract(P.y.add(P.x).mul(95)).sub(0.5)).mul(2)));
  const rub = clamp(paint.x.mul(0.75).add(stitch.mul(0.25)), 0, 1).mul(smoothstep(0.25, 0.6, fine.mul(0.5).add(big.mul(0.5)))),
    scratch = smoothstep(0.64, 0.72, fbm(vec3(110, 26, 110), 2)).mul(0.5),
    // creases where it bends: knees, elbows, waist
    bend = max(smoothstep(0.09, 0, abs(P.y.sub(0.57))), smoothstep(0.05, 0, abs(ax.sub(0.375)))),
    crease = smoothstep(0.6, 0.75, fbm(vec3(12, 95, 12), 2))
      .mul(bend)
      .mul(0.7);
  let col: any = mix(vec3(0.0065, 0.0065, 0.008), vec3(0.03, 0.028, 0.031), big.mul(0.6).add(fine.mul(0.4)))
    .mul(d.b.mul(0.7).add(0.55))
    .mul(mix(float(1), float(1.35), is(0.5)));
  col = col.add(vec3(0.075, 0.062, 0.055).mul(max(rub, scratch.mul(0.35)))).mul(float(1).sub(max(line.x, crease).mul(0.75)));
  const dust = smoothstep(0.4, 0.02, P.y)
    .mul(smoothstep(0.35, 0.75, fbm(9, 4)))
    .mul(0.6);
  m.colorNode = mix(col, vec3(0.05, 0.043, 0.036), dust);
  m.roughnessNode = clamp(
    mix(float(0.47), float(0.72), fine).add(crease.mul(0.2)).add(dust.mul(0.4)).add(is(0.5).mul(0.12)).sub(rub.mul(0.05)),
    0.2,
    1,
  );
  m.normalNode = bump(vec2(0.5), d.rg, float(0.75));
  m.aoNode = float(1).sub(line.x.mul(0.6));
  return effects(m, u);
}
/** The torn cloth on her hip: old dark red, nearly black where it is wet from the ground. */
export function ragMaterial(u: BodyU, T: CharTextures) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    p = attribute('rest', 'vec3') as any,
    t = uv(),
    d = texture(T.cloth, t.mul(vec2(5, 8))),
    f = (s: any, o = 3): any => mx_fractal_noise_float(p.mul(s), o).mul(0.5).add(0.5),
    big = f(8, 4),
    fine = f(vec3(60, 14, 60), 2);
  let col: any = mix(vec3(0.02, 0.0028, 0.004), vec3(0.085, 0.0085, 0.011), big.mul(0.5).add(fine.mul(0.5))).mul(d.b.mul(0.8).add(0.5));
  col = mix(col, vec3(0.018, 0.009, 0.008), smoothstep(0.55, 1, t.y.add(big.mul(0.3)).sub(0.1)).mul(0.75));
  m.colorNode = col;
  m.roughnessNode = float(0.93);
  m.normalNode = bump(vec2(0.5), d.rg, float(0.8));
  // long tears from the hem up, frayed sides, a few holes
  const tear = mx_fractal_noise_float(vec2(t.x.mul(9), t.y.mul(1.1)), 2)
      .mul(0.42)
      .add(mx_fractal_noise_float(vec2(t.x.mul(46), t.y.mul(5)), 2).mul(0.08)),
    side = min(t.x, float(1).sub(t.x)).sub(
      mx_fractal_noise_float(vec2(t.y.mul(9), t.x.mul(3)), 2)
        .mul(0.035)
        .add(0.012),
    ),
    hole = f(vec3(13, 9, 13), 3).add(t.y.mul(0.09));
  return effects(m, u, t.y.add(tear).lessThan(0.93).and(side.greaterThan(0)).and(hole.lessThan(0.87)), p);
}
export function taceMaterials(u: BodyU, T: CharTextures, glare: any): (n: string) => any {
  const M: Record<string, any> = {
    Outfit: taceLeather(u, T),
    Cloth: woolMaterial(u, T, P, uv(), 0.45),
    Rag: ragMaterial(u, T),
    Skin: taceSkin(u, T),
    Eyes: taceEyes(u, T, glare),
    Brows: bodyMaterial(u, { color: 0x8d8b94, rough: 0.7 }),
    Hair: hairMaterial(u, T, P, (attribute('color', 'vec4') as any).x),
    Loose: hairMaterial(u, T, attribute('rest', 'vec3'), float(0)),
    Feather: featherMaterial(u, T, P),
    Plume: featherMaterial(u, T, attribute('rest', 'vec3')),
    Clasp: bodyMaterial(u, { color: 0x8d8574, rough: 0.42, metal: 1, grain: 60 }),
    Strap: strapMaterial(u, T, 2.1),
    Steel: bodyMaterial(u, { color: 0x9aa3ae, rough: 0.3, metal: 1, grain: 30 }),
    Brass: bodyMaterial(u, { color: 0x6b4a22, rough: 0.45, metal: 1 }),
    Grip: bodyMaterial(u, { color: 0x1a120e, rough: 0.85, grain: 90 }),
  };
  return n => {
    if (!M[n]) throw new Error('No material for Tace called ' + n);
    return M[n];
  };
}
export function thrallMaterials(u: BodyU, T: CharTextures): (n: string) => any {
  const M: Record<string, any> = {
    Outfit: thrallOutfit(u, T),
    Skin: thrallSkin(u, T),
    Maw: bodyMaterial(u, { color: 0x140403, rough: 0.35 }),
    Wrap: wrapMaterial(u, T, { a: [0.05, 0.042, 0.03], b: [0.17, 0.15, 0.112], blood: true, tile: 14 }),
    Iron: ironMaterial(u),
    [FLESH]: fleshMaterial(u),
  };
  return n => {
    if (!M[n]) throw new Error('No thrall material for ' + n);
    return M[n];
  };
}

type Col = [number, number, number];
/** What tells one of the living from another. Colours are linear. */
export interface Garb {
  shirt: Col;
  legs: Col;
  tabard?: Col;
  /** Painted on his chest: the eye of the Vigil */ eye?: boolean;
  coat?: Col;
  felt?: Col;
  beard?: Col;
  /** How weathered his face is, 0..1 */ skin?: number;
  /** Not skin any more */ hide?: Col;
}
export const GUARDS: Garb = { shirt: [0.055, 0.052, 0.055], legs: [0.05, 0.043, 0.036], tabard: [0.17, 0.017, 0.02], eye: true, skin: 0.3 };

/** What everybody else wears. Dark and dull, one colour each to tell them apart from above. */
export const GARBS = {
  beast: { shirt: [0.03, 0.026, 0.022], legs: [0.045, 0.021, 0.011], beard: [0.028, 0.024, 0.022], hide: [0.075, 0.066, 0.066], skin: 1 },
  keeper: {
    shirt: [0.05, 0.047, 0.04],
    legs: [0.04, 0.036, 0.03],
    tabard: [0.09, 0.08, 0.055],
    coat: [0.062, 0.054, 0.038],
    felt: [0.036, 0.03, 0.022],
    beard: [0.2, 0.19, 0.17],
    skin: 0.9,
  },
  hangman: { shirt: [0.045, 0.04, 0.04], legs: [0.035, 0.032, 0.03], tabard: [0.085, 0.045, 0.028], felt: [0.03, 0.026, 0.026], skin: 0.6 },
  inquisitor: {
    shirt: [0.03, 0.028, 0.03],
    legs: [0.028, 0.026, 0.026],
    coat: [0.13, 0.012, 0.016],
    felt: [0.022, 0.018, 0.02],
    skin: 0.35,
  },
  clerk: { shirt: [0.045, 0.05, 0.062], legs: [0.04, 0.04, 0.045], coat: [0.04, 0.046, 0.062], felt: [0.03, 0.034, 0.046], skin: 0.15 },
  lookout: { shirt: [0.09, 0.07, 0.042], legs: [0.05, 0.043, 0.034], tabard: [0.13, 0.065, 0.022], felt: [0.07, 0.05, 0.03], skin: 0.25 },
  oldwoman: {
    shirt: [0.1, 0.09, 0.08],
    legs: [0.05, 0.045, 0.04],
    coat: [0.055, 0.045, 0.052],
    tabard: [0.17, 0.155, 0.125],
    felt: [0.12, 0.11, 0.1],
    skin: 0.75,
  },
  locksmith: {
    shirt: [0.05, 0.06, 0.05],
    legs: [0.04, 0.04, 0.035],
    coat: [0.042, 0.058, 0.044],
    tabard: [0.085, 0.052, 0.03],
    felt: [0.12, 0.04, 0.025],
    skin: 0.3,
  },
  farmer: {
    shirt: [0.12, 0.1, 0.07],
    legs: [0.06, 0.05, 0.038],
    coat: [0.085, 0.07, 0.045],
    felt: [0.12, 0.095, 0.05],
    beard: [0.07, 0.045, 0.028],
    skin: 0.7,
  },
  pilgrim: { shirt: [0.08, 0.075, 0.065], legs: [0.05, 0.045, 0.04], coat: [0.1, 0.09, 0.072], felt: [0.085, 0.078, 0.066], skin: 0.5 },
  widow: { shirt: [0.03, 0.03, 0.034], legs: [0.03, 0.03, 0.03], coat: [0.026, 0.026, 0.03], felt: [0.028, 0.028, 0.032], skin: 0.35 },
} satisfies Record<string, Garb>;

/** Cloth somebody has worn for years. */
function wornCloth(u: BodyU, T: CharTextures, c: Col, o: { eye?: boolean; hem?: number; tile?: number } = {}) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    d = texture(T.cloth, vec2(P.x.add(P.z), P.y).mul(o.tile ?? 7)),
    big = fbm(5, 4),
    fine = fbm(31, 3);
  let col: any = vec3(...c)
    .mul(big.mul(0.7).add(0.55))
    .mul(d.b.mul(0.7).add(0.6));
  col = mix(col, vec3(c.reduce((a, b) => a + b) / 3).mul(1.5), smoothstep(0.55, 0.8, fine).mul(0.25)); // where it has faded
  if (o.eye) {
    const x = abs(P.x),
      y = abs(P.y.sub(1.285)),
      lid = x.mul(x).mul(7.2).add(y),
      ring = smoothstep(0.007, 0.003, abs(lid.sub(0.058))).add(smoothstep(0.024, 0.02, vec2(P.x, P.y.sub(1.285)).length()));
    const rays = smoothstep(0.004, 0.002, abs(x.sub(y.sub(0.062).mul(0.55)))).mul(band(y, 0.075, 0.1, 0.003));
    const mark = clamp(ring.add(rays), 0, 1)
      .mul(smoothstep(0.02, 0.05, P.z))
      .mul(smoothstep(0.25, 0.5, big.mul(0.6).add(fine.mul(0.5))));
    col = mix(col, vec3(0.42, 0.38, 0.28), mark.mul(0.85));
  }
  col = mix(col, vec3(0.034, 0.027, 0.02), smoothstep((o.hem ?? 0.7) + 0.2, o.hem ?? 0.7, P.y.add(big.sub(0.5).mul(0.25))).mul(0.6));
  m.colorNode = col;
  m.roughnessNode = float(0.93);
  m.normalNode = bump(vec2(0.5), d.rg, float(0.8));
  return effects(m, u);
}
function folkOutfit(u: BodyU, T: CharTextures, shirt: Col, legs: Col) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    t = uv(),
    c = texture(T.peasant.color, t).rgb,
    nrw = texture(T.peasant.nrw, t),
    metal = smoothstep(0.3, 0.7, texture(T.peasant.orm, t).b),
    L = c.dot(vec3(0.3, 0.6, 0.1)),
    wear = nrw.b.mul(2).sub(1),
    dc = texture(T.cloth, t.mul(9)),
    dl = texture(T.leather, t.mul(8)),
    big = fbm(5, 4),
    boots = smoothstep(0.47, 0.45, P.y)
      .add(band(P.y, 1.0, 1.06, 0.004))
      .min(1),
    trousers = band(P.y, 0.46, 1.0, 0.012);
  let col: any = mix(vec3(...shirt), vec3(...legs), trousers)
    .mul(dc.b.mul(0.7).add(0.6))
    .mul(big.mul(0.6).add(0.7));
  col = mix(col, vec3(0.045, 0.029, 0.018).mul(dl.b.mul(0.8).add(0.5)), boots);
  col = col.mul(L.mul(1.4).add(0.6)).mul(mix(float(1), float(0.42), smoothstep(-0.05, -0.7, wear)));
  col = mix(col, vec3(0.05, 0.04, 0.028), smoothstep(0.35, 0.02, P.y.add(big.mul(0.2))).mul(0.7));
  m.colorNode = mix(col, vec3(0.16, 0.13, 0.09), metal);
  m.metalnessNode = metal.mul(0.8);
  m.roughnessNode = mix(float(0.9), float(0.5), metal);
  m.normalNode = bump(nrw.rg, mix(dc.rg, dl.rg, boots), float(0.7));
  return effects(m, u);
}
function folkSkin(u: BodyU, T: CharTextures, worn: number, hide?: Col) {
  const m = new MeshStandardNodeMaterial(),
    t = uv(),
    c = texture(T.skin_m.color, t).rgb,
    nrw = texture(T.skin_m.nrw, t),
    big = fbm(7, 3),
    fine = fbm(60, 2),
    beard = smoothstep(1.668, 1.64, P.y)
      .mul(smoothstep(0.012, 0.035, P.z))
      .mul(smoothstep(1.55, 1.575, P.y)),
    red = smoothstep(0.03, 0.0, vec2(abs(P.x).sub(0.036), P.y.sub(1.665)).length()).add(
      smoothstep(0.02, 0, vec2(P.x, P.y.sub(1.665)).length()),
    );
  let col: any = c.mul(mix(vec3(0.72, 0.66, 0.62), vec3(0.6, 0.47, 0.4), worn)).mul(big.mul(0.4).add(0.8));
  col = mix(col, vec3(0.32, 0.12, 0.09), red.mul(0.28));
  col = mix(col, vec3(0.06, 0.048, 0.042), beard.mul(fine.mul(0.5).add(0.2)));
  if (hide) {
    // grey and scarred, dark around the muzzle
    const muzzle = smoothstep(0.06, 0.13, P.z).mul(smoothstep(1.55, 1.6, P.y));
    col = mix(vec3(...hide), vec3(0.16, 0.06, 0.055), smoothstep(0.58, 0.68, big).mul(0.5))
      .mul(c.dot(vec3(0.3, 0.6, 0.1)).mul(1.2).add(0.45))
      .mul(fine.mul(0.8).add(0.5));
    col = mix(col, vec3(0.012, 0.01, 0.01), muzzle.mul(0.85));
  }
  m.colorNode = col;
  m.roughnessNode = float(0.6);
  m.normalNode = bump(nrw.rg, vec2(0.5), 0);
  return effects(m, u);
}
/** Rings of iron, too small to see one by one. */
function mailMaterial(u: BodyU) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }),
    s = vec2(P.x.add(P.z).mul(620), P.y.mul(620)),
    ring = s.x.sin().mul(s.y.add(s.x.mul(0.5)).sin()),
    n = fbm(24, 3);
  m.colorNode = mix(vec3(0.02, 0.02, 0.022), vec3(0.19, 0.19, 0.2), smoothstep(-0.2, 0.7, ring)).mul(n.mul(0.7).add(0.5));
  m.metalnessNode = float(0.75);
  m.roughnessNode = float(0.52).add(n.mul(0.2));
  return effects(m, u);
}
/** Everybody who breathes. */
export function livingMaterials(u: BodyU, T: CharTextures, g: Garb): (n: string) => any {
  const M: Record<string, any> = {
    Outfit: folkOutfit(u, T, g.shirt, g.legs),
    Skin: folkSkin(u, T, g.skin ?? 0.5, g.hide),
    Eyes: eyeMaterial(u, T),
    Brows: bodyMaterial(u, { color: 0x1a120d, rough: 0.9, cloth: true }),
    Mail: mailMaterial(u),
    Iron: ironMaterial(u),
    Strap: strapMaterial(u, T),
    Tabard: wornCloth(u, T, g.tabard ?? [0.2, 0.18, 0.15], { eye: g.eye }),
    Coat: wornCloth(u, T, g.coat ?? [0.05, 0.045, 0.04], { hem: 0.5 }),
    Gown: wornCloth(u, T, g.coat ?? [0.05, 0.045, 0.04], { hem: 0.5 }),
    Felt: wornCloth(u, T, g.felt ?? [0.03, 0.027, 0.025], { hem: 0, tile: 12 }),
    Beard: bodyMaterial(u, { color: 0x000000, rough: 0.95, grain: 90, cloth: true }),
    Horn: bodyMaterial(u, { color: 0x2b241c, rough: 0.45 }),
    [FLESH]: fleshMaterial(u),
  };
  if (g.hide) M.Outfit = wrapMaterial(u, T, { a: g.legs, b: g.legs.map(x => x * 2.2) as Col, tile: 14 });
  if (g.hide) M.Eyes.emissiveNode = M.Eyes.emissiveNode.add(vec3(1.1, 0.75, 0.2).mul(smoothstep(0.02, 0.12, texture(T.eye, uv()).rgb.g)));
  M.Beard.side = DoubleSide;
  const [r, gr, b] = g.beard ?? [0.05, 0.035, 0.025],
    hair = fbm(vec3(150, 22, 90), 2);
  M.Beard.colorNode = vec3(r, gr, b).mul(hair.mul(1.5).add(0.3));
  return n => {
    if (!M[n]) throw new Error('No material for ' + n);
    return M[n];
  };
}
