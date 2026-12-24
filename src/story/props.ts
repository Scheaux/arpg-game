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
    const s = lay(new CylinderGeometry(0.028, 0.034, 1, 8).translate(0, 0.5, 0), wood);
    this.arm.add(s);
    this.arm.position.set(1.02, up - 0.05, z + 0.28);
    this.root.add(this.flap, this.arm);
  }
  set(open: number, pull: number) {
    this.flap.rotation.x = open * 1.5;
    this.arm.rotation.z = 0.32 - pull * 0.95;
  }
}
const canvas = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
  const e = document.createElement('canvas');
  e.width = w;
  e.height = h;
  draw(e.getContext('2d')!);
  const t = new CanvasTexture(e);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return new MeshStandardMaterial({ map: t, roughness: 0.95 });
};
/** What people say it looks like. Everybody who got away from her has made it bigger, and less like her. n: how many have */
export function drawing(n: number) {
  const k = Math.min(1, n / 9),
    size = 0.74 + 0.26 * k,
    m = canvas(512, 420, c => {
      c.fillStyle = '#6e6044';
      c.fillRect(0, 0, 512, 420);
      for (let i = 0; i < 60; i++) {
        c.fillStyle = `rgba(60,40,20,${0.03 + 0.05 * ((i * 0.618) % 1)})`;
        c.fillRect((i * 131) % 512, (i * 73) % 420, 60, 34);
      }
      c.translate(256, 400);
      c.scale(size, size);
      c.strokeStyle = c.fillStyle = '#17100c';
      c.lineCap = 'round';
      c.lineWidth = 9;
      const line = (...p: number[]) => {
        c.beginPath();
        c.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
        c.stroke();
      };
      // a body that goes from somebody slim to something as broad as a cart
      const w = 38 + 95 * k,
        t = -285;
      c.beginPath();
      c.moveTo(-w * 0.6, -110);
      c.quadraticCurveTo(-w * 1.5, -250, -w * 0.7, t);
      c.quadraticCurveTo(0, t - 40 - 40 * k, w * 0.7, t);
      c.quadraticCurveTo(w * 1.5, -250, w * 0.6, -110);
      c.fill();
      for (const s of [-1, 1]) {
        line(s * w * 0.4, -120, s * w * 0.75, -60, s * w * 0.55, 0);
        line(s * w * 0.9, -255, s * (w + 55), -190, s * (w + 40 + 50 * k), -120);
        for (let i = 0; i < 4; i++) line(s * (w + 40 + 50 * k), -120, s * (w + 28 + 50 * k + i * 13), -88 - 22 * k);
        // hair, or horns
        if (k > 0.3) line(s * 22, t - 60, s * (40 + 40 * k), t - 90 - 55 * k);
      }
      c.beginPath();
      c.ellipse(0, t - 38, 32 + 24 * k, 40 + 14 * k, 0, 0, 7);
      c.fill();
      if (k > 0.15) {
        c.fillStyle = '#6e6044';
        for (let i = -3; i < 4; i++) {
          c.beginPath();
          c.moveTo(i * 9 - 5, t - 26);
          c.lineTo(i * 9, t - 8 + 10 * k);
          c.lineTo(i * 9 + 5, t - 26);
          c.fill();
        }
      }
    }),
    x = lay(new PlaneGeometry(0.98, 0.8), m);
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
