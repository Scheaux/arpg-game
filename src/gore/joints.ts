import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';

/** A stretch of him that does not bend, and how it hangs on the one before it. Degrees; x bends, y twists, z goes sideways. In the rest pose his arms are spread and he looks along z. */
export interface Segment {
  /** It begins and turns here */ bone: string;
  has: RegExp;
  /** Which segment it hangs on (itself: none) */ on: number;
  /** Ball: how far it swings from hanging straight down, and how much it turns about itself from the way it was when he died */ ball?: {
    x: [number, number];
    y: [number, number];
    z: [number, number];
  };
  /** Hinge: about which axis, from and to. It gives a little with all his weight on it, so it stops before it is straight */ hinge?: {
    axis: Vector3;
    from: number;
    to: number;
  };
  /** Where it points in the rest pose, away from the joint */ way: Vector3;
}
const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  LEFT = X, // his left
  RIGHT = new Vector3(-1, 0, 0),
  DOWN = new Vector3(0, -1, 0),
  both = (a: number): [number, number] => [-a, a],
  hand = (s: string) => new RegExp(`^(lowerarm|hand|index|middle|ring|pinky|thumb).*_${s}$`);
export const PELVIS = 0,
  HEAD = 1,
  CHEST = 12,
  SEGMENTS: Segment[] = [
    { bone: 'pelvis', has: /^(root|pelvis|spine_01)/, on: 0, way: Y },
    { bone: 'neck_01', has: /^(neck|Head)/, on: 12, way: Y, ball: { x: both(40), y: both(50), z: both(40) } },
    { bone: 'upperarm_l', has: /^upperarm_l/, on: 12, way: LEFT, ball: { x: [-130, 40], y: both(45), z: [-20, 100] } },
    { bone: 'upperarm_r', has: /^upperarm_r/, on: 12, way: RIGHT, ball: { x: [-130, 40], y: both(45), z: [-100, 20] } },
    { bone: 'lowerarm_l', has: hand('l'), on: 2, way: LEFT, hinge: { axis: DOWN, from: 20, to: 140 } },
    { bone: 'lowerarm_r', has: hand('r'), on: 3, way: RIGHT, hinge: { axis: Y, from: 20, to: 140 } },
    { bone: 'thigh_l', has: /^thigh_l/, on: 0, way: DOWN, ball: { x: [-110, 20], y: both(30), z: [-15, 40] } },
    { bone: 'thigh_r', has: /^thigh_r/, on: 0, way: DOWN, ball: { x: [-110, 20], y: both(30), z: [-40, 15] } },
    { bone: 'calf_l', has: /^calf_l/, on: 6, way: DOWN, hinge: { axis: X, from: 3, to: 135 } },
    { bone: 'calf_r', has: /^calf_r/, on: 7, way: DOWN, hinge: { axis: X, from: 3, to: 135 } },
    { bone: 'foot_l', has: /^(foot|ball).*_l$/, on: 8, way: DOWN, ball: { x: both(35), y: both(12), z: both(15) } },
    { bone: 'foot_r', has: /^(foot|ball).*_r$/, on: 9, way: DOWN, ball: { x: both(35), y: both(12), z: both(15) } },
    { bone: 'spine_02', has: /^(spine_02|spine_03|clavicle)/, on: 0, way: Y, ball: { x: [-20, 50], y: both(20), z: both(20) } },
  ];
export const RAD = Math.PI / 180;
const q = new Quaternion(),
  v = new Vector3(),
  w = new Vector3(),
  one = new Vector3();

/** The turn that takes a segment's rest pose to hanging straight down. */
const hang = (s: Segment) => new Quaternion().setFromUnitVectors(s.way, Math.abs(s.way.y) > 0.5 ? s.way : DOWN);
/** How far a hinge is bent. Q: how the segment is turned against the one it hangs on, both counted from the rest pose. */
export function bend(s: Segment, Q: Quaternion) {
  v.copy(s.way).applyQuaternion(Q);
  return Math.atan2(v.dot(w.crossVectors(s.hinge!.axis, s.way)), v.dot(s.way));
}
/** The axes on either side of a joint, so that both agree in the middle of what it can do. Rapier goes by the sine of half the angle: counted from
 * straight, a folded elbow would be close to the top of that curve, slip past half a turn and be thrown back the other way.
 * Whatever twist he dies with stays in the joint: the clips turn his forearms by up to a quarter turn. */
export function axes(s: Segment, Q: Quaternion): [Quaternion, Quaternion] {
  if (s.hinge) {
    const F = new Quaternion().setFromUnitVectors(X, s.hinge.axis),
      half = ((s.hinge.from + s.hinge.to) / 2) * RAD;
    return [
      F.clone().multiply(new Quaternion().setFromAxisAngle(X, half)),
      Q.clone()
        .invert()
        .multiply(q.setFromAxisAngle(s.hinge.axis, bend(s, Q)))
        .multiply(F),
    ];
  }
  const N = hang(s),
    T = Q.clone().multiply(q.copy(N).invert()),
    { x, z } = s.ball!;
  T.set(0, T.y, 0, T.w);
  if (T.lengthSq() < 1e-6) T.identity();
  return [
    new Quaternion().setFromAxisAngle(v.set(x[0] + x[1], 0, z[0] + z[1]).normalize(), (Math.hypot(x[0] + x[1], z[0] + z[1]) / 2) * RAD),
    T.normalize().multiply(N).invert(),
  ];
}
/** How far a joint is turned about each of its axes from the middle, the way Rapier counts. */
export function angles([a, b]: [Quaternion, Quaternion], Q: Quaternion) {
  q.copy(a).invert().multiply(Q).multiply(b);
  const s = q.w < 0 ? -2 : 2;
  return [q.x, q.y, q.z].map(x => s * Math.asin(Math.min(1, Math.max(-1, x))));
}
/** How far it may go about each axis to either side of the middle, in radians. */
export function limits(s: Segment): number[] {
  return s.hinge ? [((s.hinge.to - s.hinge.from) / 2) * RAD] : [s.ball!.x, s.ball!.y, s.ball!.z].map(([a, z]) => ((z - a) / 2) * RAD);
}
/** How it lies when nothing pulls at it, counted like angles: legs and back almost straight. Arms stay as they fall. */
export function ease(s: Segment): number[] | undefined {
  if (s.hinge) return s.bone.startsWith('calf') ? [(12 - (s.hinge.from + s.hinge.to) / 2) * RAD] : undefined;
  if (!/^(thigh|spine)/.test(s.bone)) return;
  const { x, z } = s.ball!;
  return [((-x[0] - x[1]) / 2) * RAD, 0, ((-z[0] - z[1]) / 2) * RAD];
}
/** Where a bone is and how it is turned against the rest pose. m: rest pose to where it is now; at: its place in the rest pose. */
export function frame(m: Matrix4, at: Vector3, p: Vector3, turn: Quaternion) {
  m.decompose(p, turn, one);
  p.copy(at).applyMatrix4(m);
}
