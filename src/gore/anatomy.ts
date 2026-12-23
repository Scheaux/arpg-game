/** What is inside a thrall, in the rest pose (metres): bones, chest and belly, skull and brain. Only used to paint wounds; nothing here is ever drawn as a mesh. */

/** kind 0: bone, 1: chest and belly, 2: skull (an ellipsoid shell around the brain; a is its middle, b its radii). r2: thickness at b. */
export interface Organ { bone: string; kind: 0 | 1 | 2; a: V3; b: V3; r: number; r2: number }
type V3 = [number, number, number];

const list: Organ[] = [], mirror = (p: V3, s: number): V3 => [p[0] * s, p[1], p[2]];
const add = (bone: string, a: V3, b: V3, r: number, r2 = r, kind: 0 | 1 = 0) => { list.push({ bone, kind, a, b, r, r2 }); };
/** The same on both sides. _s in the bone name becomes _l and _r. */
const both = (bone: string, a: V3, b: V3, r: number, r2 = r, kind: 0 | 1 = 0) => { add(bone.replace('_s', '_l'), a, b, r, r2, kind); add(bone.replace('_s', '_r'), mirror(a, -1), mirror(b, -1), r, r2, kind); };

// Spine, from the tailbone to the skull. It lies towards the back.
const column: [string, V3, number][] = [['pelvis', [0, .9, -.07], .017], ['pelvis', [0, 1, -.082], .026], ['spine_01', [0, 1.08, -.048], .023], ['spine_02', [0, 1.18, -.052], .022], ['spine_03', [0, 1.28, -.086], .02], ['spine_03', [0, 1.39, -.1], .018], ['neck_01', [0, 1.48, -.082], .016], ['neck_01', [0, 1.55, -.052], .015], ['Head', [0, 1.61, -.03], .015]];
for (let i = 1; i < column.length; i++) add(column[i - 1][0], column[i - 1][1], column[i][1], column[i - 1][2], column[i][2]);
both('pelvis', [.03, .99, -.085], [.108, 1.03, -.045], .009); both('pelvis', [.108, 1.03, -.045], [.112, 1.01, .035], .008); both('pelvis', [.1, .97, -.01], [.018, .915, .05], .012); both('pelvis', [.085, .96, -.04], [.05, .88, -.045], .014);

// Ribs follow the measured chest: height, half width, back, front.
const chest = [[1.1, .125, -.078, .079], [1.18, .118, -.085, .071], [1.26, .133, -.12, .077], [1.3, .155, -.13, .08], [1.34, .168, -.137, .082], [1.42, .15, -.137, .079], [1.46, .11, -.132, .05]];
const at = (y: number) => { let i = 1; while (i < chest.length - 1 && chest[i][0] < y) i++; const a = chest[i - 1], b = chest[i], t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0]))); return a.map((x, k) => x + (b[k] - x) * t); };
for (let i = 0; i < 9; i++) {
  const top = 1.445 - i * .031, end = i < 7 ? 1 : .72, pts: V3[] = []; // the last two do not reach the breastbone
  for (let k = 0; k <= 8; k++) { const f = k / 8 * end, y = top - .05 * f, [, w, z0, z1] = at(y), a = Math.PI * f, m = (z0 + z1) / 2, d = (z1 - z0) / 2 - .02; pts.push([Math.sin(a) ** .8 * (w - .02), y, m - Math.cos(a) * d]); }
  for (let k = 1; k < pts.length; k++) both(i < 6 ? 'spine_03' : 'spine_02', pts[k - 1], pts[k], .0052);
}
both('spine_03', [.008, 1.4, .055], [.008, 1.22, .056], .0085); both('clavicle_s', [.015, 1.455, .04], [.165, 1.455, -.05], .0068); both('spine_03', [.06, 1.41, -.12], [.095, 1.27, -.118], .006); both('spine_03', [.06, 1.41, -.12], [.165, 1.435, -.075], .008);

// Arms and hands
both('upperarm_s', [.186, 1.428, -.055], [.215, 1.425, -.056], .021, .013); both('upperarm_s', [.215, 1.425, -.056], [.44, 1.425, -.067], .0115); both('upperarm_s', [.44, 1.425, -.067], [.466, 1.425, -.068], .013, .019);
both('lowerarm_s', [.462, 1.427, -.083], [.735, 1.427, -.05], .0095, .006); both('lowerarm_s', [.475, 1.423, -.055], [.735, 1.423, -.024], .0065, .0095);
for (const z of [.012, -.006, -.026, -.044]) both('hand_s', [.75, 1.425, -.037 + (z + .02) * .4], [.832, 1.425, z - .012], .0055, .0045);

// Legs and feet
both('thigh_s', [.082, .972, -.003], [.122, .945, -.01], .023, .015); both('thigh_s', [.12, .945, -.01], [.09, .56, -.018], .0165, .0155); both('thigh_s', [.09, .56, -.018], [.086, .505, -.026], .018, .031);
both('calf_s', [.082, .49, -.022], [.08, .42, -.02], .03, .017); both('calf_s', [.08, .42, -.02], [.08, .075, -.045], .0145, .0125); both('calf_s', [.108, .45, -.045], [.106, .07, -.065], .0065);
both('foot_s', [.082, .05, -.06], [.082, .03, -.085], .024); both('foot_s', [.082, .05, -.04], [.082, .02, .06], .02, .01);

// Head
list.push({ bone: 'Head', kind: 2, a: [0, 1.7, -.006], b: [.074, .1, .085], r: .0036, r2: .0036 });
both('Head', [.056, 1.635, -.005], [.045, 1.592, .03], .007); both('Head', [.045, 1.592, .03], [.008, 1.578, .078], .008); both('Head', [.03, 1.64, .07], [.055, 1.655, .03], .007); add('Head', [-.02, 1.615, .075], [.02, 1.615, .075], .009);

// Soft parts
both('spine_03', [.055, 1.41, -.03], [.075, 1.25, -.022], .04, .058, 1); both('spine_02', [.045, 1.21, .0], [.045, 1.12, .005], .058, .055, 1); both('spine_01', [.045, 1.12, .005], [.05, 1.0, .01], .055, .062, 1);

export const ORGANS: readonly Organ[] = list;
