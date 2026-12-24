import { Vector3 } from 'three/webgpu';
import { plane, within, type Pieces } from '../gore/Pieces';
import type { Cut } from '../gore/slice';
import type { Enemy } from './Enemy';

/** What he can lose and live on, for a while. */
export const LIMBS = [
  { name: 'left arm', bones: ['upperarm_l', 'lowerarm_l', 'hand_l'], leg: false },
  { name: 'right arm', bones: ['upperarm_r', 'lowerarm_r', 'hand_r'], leg: false },
  { name: 'left leg', bones: ['thigh_l', 'calf_l', 'foot_l'], leg: true },
  { name: 'right leg', bones: ['thigh_r', 'calf_r', 'foot_r'], leg: true },
] as const;
/** How much damage an arm or a leg takes before it comes off. It adds up blow by blow, beside his health. */
export const HOLDS = { arm: 100, leg: 110 };
export const holds = (i: number) => (LIMBS[i].leg ? HOLDS.leg : HOLDS.arm);

const v = new Vector3(),
  w = new Vector3(),
  /** Half the size of the cut, m: enough for the limb, too little for the rest of him */ WIDE = [0.09, 0.105],
  /** How flat the blade may cross a limb, as the cosine to its length */ FLAT = 0.8;

/** Which limb a blow meets, or -1. way: how the blade moves. It comes in through the arm on that side; one that comes down goes out through the leg on the other. */
export function met(e: Enemy, way: Vector3) {
  const left = v.set(Math.cos(e.yaw), 0, -Math.sin(e.yaw)).dot(way) > 0; // towards his left
  if (e.crawls) return e.lost[left ? 1 : 0] ? -1 : left ? 1 : 0;
  const i = way.y < -0.2 ? (left ? 2 : 3) : left ? 1 : 0;
  return e.lost[i] ? -1 : i;
}
/** The leg somebody who rolls through him cuts: the one that has already been hit, otherwise the closer one. */
export function leg(e: Enemy, from: Vector3) {
  if (e.crawls) return -1;
  if (e.wear[2] !== e.wear[3]) return e.wear[2] > e.wear[3] ? 2 : 3;
  return v
    .copy(from)
    .sub(e.pos)
    .dot(w.set(Math.cos(e.yaw), 0, -Math.sin(e.yaw))) > 0
    ? 2
    : 3;
}
/** Takes limb i off where the plane (at, n) crosses it, or as close to that as looks right. True if it came off. */
export function sever(parts: Pieces, e: Enemy, i: number, at: Vector3, n: Vector3, push: Vector3) {
  const { bones, leg } = LIMBS[i],
    [a, b, c] = bones.map(x => e.rig.pos(x, new Vector3())),
    d = n.dot(at),
    // from here to there along the limb, 1 is the knee or the elbow. Not through the rim of a boot: that leaves crumbs
    [from, to] = leg ? [0.55, 0.65] : [0.45, 1.5],
    place = (k: number, out: Vector3) => (k < 1 ? out.lerpVectors(a, b, k) : out.lerpVectors(b, c, k - 1));
  const wide = WIDE[+leg] * (e.kind.thick ?? 1);
  let k = 0.7,
    best = 1e9;
  for (let x = from; x <= to + 1e-6; x += 0.05) {
    const off = Math.abs(n.dot(place(x, v)) - d) + Math.abs(x - 0.7) * 0.02;
    if (off < best) {
      best = off;
      k = x;
    }
  }
  const near = k > (from + to) / 2 ? k - 0.1 : k + 0.1;
  // the way the blade went; if that does not go through or takes a finger or a strap along, straight across, and then a little
  // further along. Only if nothing is clean, whatever goes through
  for (const [x, straight, most] of [
    [k, false, 2],
    [k, true, 2],
    [near, false, 2],
    [near, true, 2],
    [k, false, 9],
    [k, true, 9],
  ] as const) {
    const p = place(x, new Vector3()),
      along = (x < 1 ? w.subVectors(b, a) : w.subVectors(c, b)).normalize().clone(),
      N = straight ? along.clone() : n.clone().normalize();
    if (N.dot(along) < 0) N.negate();
    // a blade that runs along the limb would only peel it
    for (let t = 0; t < 8 && N.dot(along) < FLAT; t++) N.addScaledVector(along, 0.25).normalize();
    const side = new Vector3().crossVectors(N, Math.abs(N.y) < 0.9 ? v.set(0, 1, 0) : v.set(1, 0, 0)).normalize(),
      cut: Cut = within(plane(p, N), p, side, wide, wide);
    if (!e.kind.mortal) e.crawls ||= leg; // before he is cut: whoever has lost a foot would fall down dead otherwise
    if (parts.cut(e, cut, push, most)) {
      e.lost[i] = true;
      return true;
    }
    e.crawls = !e.kind.mortal && (e.lost[2] || e.lost[3]);
  }
  return false;
}
