/** What is inside a thrall, in the rest pose (metres): bones, chest and belly, skull and brain. Only used to paint wounds; nothing here is ever drawn as a mesh. */

/** kind 0: bone, 1: chest and belly, 2: skull (an ellipsoid shell around the brain; a is its middle, b its radii). r2: thickness at b. */
export interface Organ {
  bone: string;
  kind: 0 | 1 | 2;
  a: V3;
  b: V3;
  r: number;
  r2: number;
}
type V3 = [number, number, number];

const list: Organ[] = [],
  mirror = (p: V3, s: number): V3 => [p[0] * s, p[1], p[2]];
const add = (bone: string, a: V3, b: V3, r: number, r2 = r, kind: 0 | 1 = 0) => {
  list.push({ bone, kind, a, b, r, r2 });
};
/** The same on both sides. _s in the bone name becomes _l and _r. */
const both = (bone: string, a: V3, b: V3, r: number, r2 = r, kind: 0 | 1 = 0) => {
  add(bone.replace('_s', '_l'), a, b, r, r2, kind);
  add(bone.replace('_s', '_r'), mirror(a, -1), mirror(b, -1), r, r2, kind);
};

// Spine, from the tailbone to the skull. It lies towards the back.
const column: [string, V3, number][] = [
  ['pelvis', [0, 0.9, -0.07], 0.017],
  ['pelvis', [0, 1, -0.082], 0.026],
  ['spine_01', [0, 1.08, -0.048], 0.023],
  ['spine_02', [0, 1.18, -0.052], 0.022],
  ['spine_03', [0, 1.28, -0.086], 0.02],
  ['spine_03', [0, 1.39, -0.1], 0.018],
  ['neck_01', [0, 1.48, -0.082], 0.016],
  ['neck_01', [0, 1.55, -0.052], 0.015],
  ['Head', [0, 1.61, -0.03], 0.015],
];
for (let i = 1; i < column.length; i++) add(column[i - 1][0], column[i - 1][1], column[i][1], column[i - 1][2], column[i][2]);
both('pelvis', [0.03, 0.99, -0.085], [0.108, 1.03, -0.045], 0.009);
both('pelvis', [0.108, 1.03, -0.045], [0.112, 1.01, 0.035], 0.008);
both('pelvis', [0.1, 0.97, -0.01], [0.018, 0.915, 0.05], 0.012);
both('pelvis', [0.085, 0.96, -0.04], [0.05, 0.88, -0.045], 0.014);

// Ribs follow the measured chest: height, half width, back, front.
const chest = [
  [1.1, 0.125, -0.078, 0.079],
  [1.18, 0.118, -0.085, 0.071],
  [1.26, 0.133, -0.12, 0.077],
  [1.3, 0.155, -0.13, 0.08],
  [1.34, 0.168, -0.137, 0.082],
  [1.42, 0.15, -0.137, 0.079],
  [1.46, 0.11, -0.132, 0.05],
];
const at = (y: number) => {
  let i = 1;
  while (i < chest.length - 1 && chest[i][0] < y) i++;
  const a = chest[i - 1],
    b = chest[i],
    t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
  return a.map((x, k) => x + (b[k] - x) * t);
};
for (let i = 0; i < 9; i++) {
  const top = 1.445 - i * 0.031,
    end = i < 7 ? 1 : 0.72,
    pts: V3[] = []; // the last two do not reach the breastbone
  for (let k = 0; k <= 8; k++) {
    const f = (k / 8) * end,
      y = top - 0.05 * f,
      [, w, z0, z1] = at(y),
      a = Math.PI * f,
      m = (z0 + z1) / 2,
      d = (z1 - z0) / 2 - 0.02;
    pts.push([Math.sin(a) ** 0.8 * (w - 0.02), y, m - Math.cos(a) * d]);
  }
  for (let k = 1; k < pts.length; k++) both(i < 6 ? 'spine_03' : 'spine_02', pts[k - 1], pts[k], 0.0052);
}
both('spine_03', [0.008, 1.4, 0.055], [0.008, 1.22, 0.056], 0.0085);
both('clavicle_s', [0.015, 1.455, 0.04], [0.165, 1.455, -0.05], 0.0068);
both('spine_03', [0.06, 1.41, -0.12], [0.095, 1.27, -0.118], 0.006);
both('spine_03', [0.06, 1.41, -0.12], [0.165, 1.435, -0.075], 0.008);

// Arms and hands
both('upperarm_s', [0.186, 1.428, -0.055], [0.215, 1.425, -0.056], 0.021, 0.013);
both('upperarm_s', [0.215, 1.425, -0.056], [0.44, 1.425, -0.067], 0.0115);
both('upperarm_s', [0.44, 1.425, -0.067], [0.466, 1.425, -0.068], 0.013, 0.019);
both('lowerarm_s', [0.462, 1.427, -0.083], [0.735, 1.427, -0.05], 0.0095, 0.006);
both('lowerarm_s', [0.475, 1.423, -0.055], [0.735, 1.423, -0.024], 0.0065, 0.0095);
for (const z of [0.012, -0.006, -0.026, -0.044])
  both('hand_s', [0.75, 1.425, -0.037 + (z + 0.02) * 0.4], [0.832, 1.425, z - 0.012], 0.0055, 0.0045);

// Legs and feet
both('thigh_s', [0.082, 0.972, -0.003], [0.122, 0.945, -0.01], 0.023, 0.015);
both('thigh_s', [0.12, 0.945, -0.01], [0.09, 0.56, -0.018], 0.0165, 0.0155);
both('thigh_s', [0.09, 0.56, -0.018], [0.086, 0.505, -0.026], 0.018, 0.031);
both('calf_s', [0.082, 0.49, -0.022], [0.08, 0.42, -0.02], 0.03, 0.017);
both('calf_s', [0.08, 0.42, -0.02], [0.08, 0.075, -0.045], 0.0145, 0.0125);
both('calf_s', [0.108, 0.45, -0.045], [0.106, 0.07, -0.065], 0.0065);
both('foot_s', [0.082, 0.05, -0.06], [0.082, 0.03, -0.085], 0.024);
both('foot_s', [0.082, 0.05, -0.04], [0.082, 0.02, 0.06], 0.02, 0.01);

// Head
list.push({ bone: 'Head', kind: 2, a: [0, 1.7, -0.006], b: [0.074, 0.1, 0.085], r: 0.0036, r2: 0.0036 });
both('Head', [0.056, 1.635, -0.005], [0.045, 1.592, 0.03], 0.007);
both('Head', [0.045, 1.592, 0.03], [0.008, 1.578, 0.078], 0.008);
both('Head', [0.03, 1.64, 0.07], [0.055, 1.655, 0.03], 0.007);
add('Head', [-0.02, 1.615, 0.075], [0.02, 1.615, 0.075], 0.009);

// Soft parts
both('spine_03', [0.055, 1.41, -0.03], [0.075, 1.25, -0.022], 0.04, 0.058, 1);
both('spine_02', [0.045, 1.21, 0.0], [0.045, 1.12, 0.005], 0.058, 0.055, 1);
both('spine_01', [0.045, 1.12, 0.005], [0.05, 1.0, 0.01], 0.055, 0.062, 1);

export const ORGANS: readonly Organ[] = list;
