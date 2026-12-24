import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { ClipBank, Pose } from './pose';
import type { Rig } from './Rig';

/** Degrees: turned to her left, bent forward, tipped to her right */
type Turn = [number, number, number];
type P3 = [number, number, number];
type Pair<T> = { l: T; r: T };
/** How she stands, in words for people. Metres and degrees, seen from her: x to her left, y up, z ahead. */
export interface Stand {
  hips: P3;
  /** Each of them against the world, not against what is below it */ pelvis: Turn;
  chest: Turn;
  head: Turn;
  /** How high her shoulders are drawn, degrees */ shrug: number;
  /** Where the ball of a foot is, x and z, where it points, and how far its heel is off the ground */ feet: Pair<[number, number, number, number]>;
  /** Where a wrist is, from its shoulder; where the elbow points; and the blade */ hands: Pair<{ at: P3; elbow: P3; blade: P3 }>;
}

const DEG = Math.PI / 180,
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1),
  /** How far a wrist gives to point a blade, rad. What twists it is shared with the forearm */ WRIST = 1.15,
  turned = ([yaw, bend, tip]: Turn) =>
    new Quaternion()
      .setFromAxisAngle(Y, yaw * DEG)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), bend * DEG))
      .multiply(new Quaternion().setFromAxisAngle(Z, tip * DEG)),
  /** A frame that lies along d, bent about h */
  frame = (d: Vector3, h: Vector3) => {
    const x = d.clone().normalize(),
      z = h.clone().addScaledVector(x, -h.dot(x)).normalize();
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z));
  };

/** Puts her into a stance. blades: which way the blade lies in each hand, in rest pose */
export function strike(rig: Rig, s: Stand, blades: Pair<Vector3>) {
  const home = new Map<string, { p: Vector3; q: Quaternion }>(),
    rest = (b: string) => {
      let h = home.get(b);
      if (!h) {
        h = { p: new Vector3(), q: new Quaternion() };
        rig.rest.get(b)!.decompose(h.p, h.q, new Vector3());
        home.set(b, h);
      }
      return h;
    },
    up = new Quaternion(),
    /** Turns a bone so that it is turned by r since the rest pose, against the world */
    set = (b: string, r: Quaternion) => {
      const o = rig.map[b];
      o.parent!.getWorldQuaternion(up);
      o.quaternion.copy(up.invert()).multiply(r).multiply(rest(b).q);
      o.updateMatrixWorld(true);
    },
    at = (b: string) => rig.pos(b, new Vector3()),
    /** Two bones and what hangs on them: from where the first one is to a place, bent towards pole. fold: which way they bend in rest pose */
    limb = (a: string, b: string, c: string, to: Vector3, pole: Vector3, fold: Vector3) => {
      const A = at(a),
        l1 = rest(a).p.distanceTo(rest(b).p),
        l2 = rest(b).p.distanceTo(rest(c).p),
        d = to.clone().sub(A),
        l = Math.min(d.length(), (l1 + l2) * 0.9985),
        n = d.normalize(),
        side = pole.clone().addScaledVector(n, -pole.dot(n)).normalize(),
        x = (l1 * l1 - l2 * l2 + l * l) / (2 * l),
        mid = A.clone()
          .addScaledVector(n, x)
          .addScaledVector(side, Math.sqrt(Math.max(0, l1 * l1 - x * x))),
        end = A.clone().addScaledVector(n, l),
        d1 = mid.clone().sub(A),
        d2 = end.clone().sub(mid),
        hinge = new Vector3().crossVectors(d1, d2),
        turn = (p: string, q: string, now: Vector3) => {
          const was = rest(q).p.clone().sub(rest(p).p),
            r = frame(now, hinge).multiply(frame(was, new Vector3().crossVectors(was, fold)).invert());
          set(p, r);
          return r;
        };
      turn(a, b, d1);
      return turn(b, c, d2);
    };
  const pelvis = turned(s.pelvis),
    chest = turned(s.chest),
    head = turned(s.head),
    hip = rig.map.pelvis;
  hip.position.copy(hip.parent!.worldToLocal(new Vector3(...s.hips)));
  set('pelvis', pelvis);
  set('spine_01', pelvis.clone().slerp(chest, 0.3));
  set('spine_02', pelvis.clone().slerp(chest, 0.7));
  set('spine_03', chest);
  set('neck_01', chest.clone().slerp(head, 0.55));
  set('Head', head);
  for (const k of ['l', 'r'] as const) {
    const o = k === 'l' ? 1 : -1,
      [x, z, yaw, heel] = s.feet[k],
      flat = turned([yaw, 0, 0]),
      foot = turned([yaw, heel, 0]),
      ankle = rest('foot_' + k)
        .p.clone()
        .sub(rest('ball_' + k).p)
        .applyQuaternion(foot)
        .add(new Vector3(x, 0.012, z)),
      point = Z.clone().applyQuaternion(flat);
    limb('thigh_' + k, 'calf_' + k, 'foot_' + k, ankle, point, Z.clone().negate());
    set('foot_' + k, foot);
    set('ball_' + k, flat);

    set('clavicle_' + k, chest.clone().multiply(turned([0, 0, o * s.shrug])));
    const h = s.hands[k],
      arm = limb(
        'upperarm_' + k,
        'lowerarm_' + k,
        'hand_' + k,
        at('upperarm_' + k).add(new Vector3(...h.at)),
        new Vector3(...h.elbow),
        Z,
      ),
      by = new Quaternion().setFromUnitVectors(blades[k].clone().normalize().applyQuaternion(arm), new Vector3(...h.blade).normalize()),
      a = 2 * Math.acos(Math.min(1, by.w));
    if (a > WRIST) by.slerp(new Quaternion(), 1 - WRIST / a);
    // the part of it about the forearm itself
    const along = at('hand_' + k)
        .sub(at('lowerarm_' + k))
        .normalize(),
      twist = 2 * Math.atan2(along.x * by.x + along.y * by.y + along.z * by.z, by.w);
    set('lowerarm_' + k, new Quaternion().setFromAxisAngle(along, twist * 0.5).multiply(arm));
    set('hand_' + k, by.multiply(arm));
  }
}

/** Makes a clip out of a stance that changes with time. base: a clip for whatever the stance says nothing about, like fingers */
export function clip(
  bank: ClipBank,
  rig: Rig,
  name: string,
  dur: number,
  base: string,
  blades: Pair<Vector3>,
  f: (t: number) => Stand,
  fps = 30,
) {
  const n = bank.bones.length,
    frames = Math.round(dur * fps) + 1,
    q = new Float32Array(frames * n * 4),
    p = new Float32Array(frames * 3),
    pose = new Pose(n);
  for (let i = 0; i < frames; i++) {
    const t = (i / (frames - 1)) * dur;
    rig.apply(bank.sample(base, t, true, pose));
    strike(rig, f(t), blades);
    for (let b = 0; b < n; b++) {
      const o = (i * n + b) * 4;
      rig.bones[b].quaternion.toArray(q, o);
      if (i) {
        const l = o - n * 4;
        if (q[o] * q[l] + q[o + 1] * q[l + 1] + q[o + 2] * q[l + 2] + q[o + 3] * q[l + 3] < 0) for (let k = 0; k < 4; k++) q[o + k] *= -1;
      }
    }
    rig.map.pelvis.position.toArray(p, i * 3);
  }
  bank.clips.set(name, { name, dur, frames, q, p });
}
