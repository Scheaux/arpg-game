import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three/webgpu';
import { cup } from '../fx/arms';
import { NAMES } from './lines';
import { poster } from './poster';

/** Strands that wind around it */
const twist = () => {
  const e = document.createElement('canvas');
  e.width = e.height = 32;
  const c = e.getContext('2d')!;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, 32, 32);
  c.lineWidth = 7;
  c.strokeStyle = '#5a5046';
  for (let i = -1; i < 3; i++) {
    c.beginPath();
    c.moveTo(i * 16 - 8, 40);
    c.lineTo(i * 16 + 40, -8);
    c.stroke();
  }
  const t = new CanvasTexture(e);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(2, 22);
  return t;
};
const hemp = new MeshStandardMaterial({ name: 'Hemp', color: 0x5d4a2e, roughness: 1, map: twist() }),
  wood = new MeshStandardMaterial({ name: 'Boards', color: 0x1a120c, roughness: 0.95 }),
  blood = new MeshStandardMaterial({ name: 'Cup', color: 0x2a0202, roughness: 0.15 }),
  UP = new Vector3(0, 1, 0),
  v = new Vector3();
const lay = (g: BoxGeometry | CylinderGeometry | TorusGeometry | PlaneGeometry | CircleGeometry, m: MeshStandardMaterial) => {
  const x = new Mesh(g, m);
  x.castShadow = x.receiveShadow = true;
  return x;
};

/** One of everything here, for getting its shaders ready. What is written on is the same as rope with other words on it */
export const PROPS = () => [new Rope(v).root, new Trapdoor(0, 0).root, full()];
/** From the beam to a neck. */
export class Rope {
  readonly root = new Object3D();
  private line = lay(new CylinderGeometry(0.012, 0.012, 1, 8).translate(0, 0.5, 0), hemp);
  private noose = lay(new TorusGeometry(0.078, 0.012, 7, 26).rotateX(Math.PI / 2), hemp);
  private knot = lay(new CylinderGeometry(0.03, 0.026, 0.13, 8).translate(0, 0.07, 0), hemp);
  constructor(private from: Vector3) {
    const round = lay(new TorusGeometry(0.115, 0.022, 7, 18).rotateY(Math.PI / 2), hemp);
    round.position.copy(from).y += 0.1;
    this.root.add(this.line, this.noose, this.knot, round);
  }
  /** to: the middle of the neck. back: which way the knot is */
  set(to: Vector3, back: Vector3) {
    this.noose.position.copy(to);
    this.knot.position.copy(to).addScaledVector(back, 0.09);
    v.copy(this.from).sub(this.knot.position);
    this.line.position.copy(this.knot.position);
    this.line.scale.y = v.length();
    this.line.quaternion.setFromUnitVectors(UP, v.normalize());
    this.knot.quaternion.copy(this.line.quaternion);
  }
}
/** Two boards over the hole, hinged at the back, and the lever that holds them. open and pull: 0..1 */
export class Trapdoor {
  readonly root = new Object3D();
  private flap = new Object3D();
  private arm = new Object3D();
  constructor(up: number, z: number) {
    for (const x of [-0.16, 0.16]) {
      const b = lay(new BoxGeometry(0.31, 0.06, 0.83), wood);
      b.position.set(x, -0.035, 0.415);
      this.flap.add(b);
    }
    this.flap.position.set(0, up, z - 0.415);
    const s = lay(new CylinderGeometry(0.026, 0.034, 1.2, 8).translate(0, 0.6, 0), wood);
    this.arm.add(s);
    this.arm.name = 'lever';
    this.arm.position.set(1.02, up - 0.05, z + 0.28);
    this.root.add(this.flap, this.arm);
  }
  set(open: number, pull: number) {
    this.flap.rotation.x = open * 1.5;
    this.arm.rotation.z = 0.05 - pull * 0.55;
  }
  /** Where a hand holds the lever */
  grip(out: Vector3) {
    return this.arm.localToWorld(out.set(0.05, 1.12, 0.02));
  }
}
const canvas = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
  const e = document.createElement('canvas');
  e.width = w;
  e.height = h;
  draw(e.getContext('2d')!);
  return printed(e);
};
const printed = (e: HTMLCanvasElement) => {
  const t = new CanvasTexture(e);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  const m = new MeshStandardMaterial({ map: t, roughness: 0.95 });
  m.userData.own = true; // written on for this one place, and gone with it
  return m;
};
/** The poster beside the gallows. n: how many have got away from her */
export function drawing(n: number) {
  const x = lay(new PlaneGeometry(1.03, 0.845), printed(poster(n)));
  x.castShadow = false;
  x.position.set(-3.55, 1.56, -0.632);
  x.rotation.x = -0.12;
  x.name = 'drawing';
  return x;
}
/** Everybody he has buried, and a mark at each one he has seen in the fields since. */
export function board(x: number, z: number) {
  const o = new Object3D(),
    m = canvas(640, 512, c => {
      c.fillStyle = '#2b2018';
      c.fillRect(0, 0, 640, 512);
      c.strokeStyle = 'rgba(0,0,0,.5)';
      c.lineWidth = 4;
      for (const y of [128, 256, 384]) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(640, y);
        c.stroke();
      }
      c.font = '600 46px Georgia, serif';
      c.fillStyle = c.strokeStyle = '#cfc4a6';
      NAMES.forEach(([name, seen], i) => {
        const y = 58 + i * 58;
        c.fillText(name, 120, y);
        c.lineWidth = 6;
        c.strokeRect(46, y - 32, 32, 32);
        if (!seen) return;
        // somebody with a sheaf on his back
        c.beginPath();
        c.moveTo(52, y - 14);
        c.lineTo(62, y - 4);
        c.lineTo(88, y - 44);
        c.stroke();
      });
    }),
    face = lay(new BoxGeometry(1.3, 1.04, 0.05), wood),
    sheet = lay(new PlaneGeometry(1.24, 0.99), m);
  sheet.position.z = 0.027;
  face.add(sheet);
  face.position.y = 0.92;
  face.rotation.x = -0.32;
  o.add(face);
  for (const s of [-0.5, 0.5]) {
    const p = lay(new CylinderGeometry(0.035, 0.04, 1.3, 7), wood);
    p.position.set(s, 0.6, -0.1);
    o.add(p);
  }
  o.position.set(x, 0, z);
  o.name = 'names';
  return o;
}
/** With what everybody has let into it. */
export function full() {
  const c = cup(),
    b = lay(new CircleGeometry(0.029, 14).rotateX(-Math.PI / 2), blood);
  b.position.y = 0.036;
  b.name = 'blood';
  c.add(b);
  return c;
}
/** Across a door, from the other side of it. */
export function bar() {
  const b = lay(new BoxGeometry(0.09, 0.14, 1.35), wood);
  b.position.set(-4.62, 1.1, -1.56);
  return b;
}
