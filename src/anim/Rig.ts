import { Bone, Matrix4, Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three/webgpu';
import { ClipBank, Pose } from './pose';

const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), v5 = new Vector3(), q1 = new Quaternion(), q2 = new Quaternion();

/** Applies poses to a skeleton and solves IK on top. */
export class Rig {
  bones: Bone[]; map: Record<string, Bone> = {}; rest = new Map<string, Matrix4>(); meshes: SkinnedMesh[] = [];
  constructor(public root: Object3D, bank: ClipBank) {
    root.traverse(o => { if ((o as Bone).isBone) this.map[o.name] = o as Bone; if ((o as SkinnedMesh).isSkinnedMesh) this.meshes.push(o as SkinnedMesh); });
    this.bones = bank.bones.map(n => { const b = this.map[n]; if (!b) throw new Error('Rig lacks bone ' + n); return b; });
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    for (const b of this.bones) this.rest.set(b.name, inv.clone().multiply(b.matrixWorld));
  }
  apply(p: Pose) { for (let i = 0; i < p.n; i++) this.bones[i].quaternion.fromArray(p.q, i * 4); this.map.pelvis.position.copy(p.p); this.root.updateMatrixWorld(true); }
  pos(bone: string, out: Vector3) { return out.setFromMatrixPosition(this.map[bone].matrixWorld); }
  /** Attaches an object modelled in rest-pose space so it follows one bone rigidly. */
  attachRest(o: Object3D, bone: string) { this.map[bone].add(o); o.matrixAutoUpdate = false; o.matrix.copy(this.rest.get(bone)!).invert(); }
  /** Rotates a bone by a world-space rotation. */
  rotateWorld(bone: string, r: Quaternion) {
    const b = this.map[bone]; b.parent!.getWorldQuaternion(q1); q2.copy(q1).invert(); b.quaternion.premultiply(q2.multiply(r).multiply(q1)); b.updateMatrixWorld(true);
  }
  /** Two-bone IK: moves the end joint to target, keeping the current bend plane. side: the axis the joint bends about where it is almost straight and has no plane of its own */
  ik(a: string, b: string, c: string, target: Vector3, w: number, keepEnd = true, side?: Vector3) {
    if (w <= 0) return;
    const A = this.pos(a, v1), B = this.pos(b, v2), C = this.pos(c, v3), endRot = this.map[c].getWorldQuaternion(new Quaternion());
    const T = v4.lerpVectors(C, target, w), l1 = A.distanceTo(B), l2 = B.distanceTo(C);
    const d = Math.min(l1 + l2 - .004, Math.max(Math.abs(l1 - l2) + .01, A.distanceTo(T)));
    const axis = new Vector3().crossVectors(v5.subVectors(B, A), new Vector3().subVectors(C, B)); if (side) axis.addScaledVector(side, .15 * l1 * l2); if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0); axis.normalize();
    const ang = (x: number, y: number, z: number) => Math.acos(Math.min(1, Math.max(-1, (x * x + y * y - z * z) / (2 * x * y))));
    const cur = ang(l1, l2, A.distanceTo(C)), want = ang(l1, l2, d);
    this.rotateWorld(b, new Quaternion().setFromAxisAngle(axis, cur - want));
    this.pos(c, v3); this.rotateWorld(a, new Quaternion().setFromUnitVectors(v5.subVectors(v3, A).normalize(), new Vector3().subVectors(T, A).normalize()));
    if (keepEnd) { const e = this.map[c]; e.parent!.getWorldQuaternion(q1).invert(); e.quaternion.copy(q1.multiply(endRot)); e.updateMatrixWorld(true); }
  }
}
