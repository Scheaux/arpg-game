import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three/webgpu';

/** What people carry. All of it is modelled as her knives are: the handle around the origin, the other end along +Y, flat side +Z, m. */
const steel = new MeshStandardMaterial({ name: 'Steel', color: 0x9aa0a6, metalness: 1, roughness: 0.32, envMapIntensity: 5 }),
  iron = new MeshStandardMaterial({ name: 'Iron', color: 0x4a4642, metalness: 0.9, roughness: 0.55, envMapIntensity: 3 }),
  wood = new MeshStandardMaterial({ name: 'Wood', color: 0x3b2718, roughness: 0.85 }),
  dark = new MeshStandardMaterial({ name: 'Grip', color: 0x1c130d, roughness: 0.8 }),
  char = new MeshStandardMaterial({ name: 'Char', color: 0x0b0908, roughness: 1 }),
  glow = new MeshBasicMaterial({ name: 'Glow', color: 0xffb45a });
const make = () => {
  const o = new Object3D(),
    add = (g: BufferGeometry, m: MeshStandardMaterial | MeshBasicMaterial, x = 0, y = 0, z = 0) => {
      const k = new Mesh(g, m);
      k.position.set(x, y, z);
      k.castShadow = m !== glow;
      o.add(k);
      return k;
    };
  return { o, add };
};
/** A blade with two edges: long, broad and thick, from y on. */
function blade(y: number, long: number, wide: number, thick: number) {
  const s = new Shape(),
    w = wide / 2;
  s.moveTo(-w, y);
  s.lineTo(-w * 0.86, y + long * 0.86);
  s.lineTo(0, y + long);
  s.lineTo(w * 0.86, y + long * 0.86);
  s.lineTo(w, y);
  s.closePath();
  const g = new ExtrudeGeometry(s, {
    depth: thick * 0.2,
    bevelEnabled: true,
    bevelThickness: thick * 0.4,
    bevelSize: w * 0.7,
    bevelOffset: -w * 0.7,
    bevelSegments: 1,
  });
  g.translate(0, 0, -thick * 0.1);
  return g;
}
export function sword() {
  const { o, add } = make();
  add(blade(0.075, 0.78, 0.045, 0.009), steel);
  add(new BoxGeometry(0.17, 0.018, 0.022), iron, 0, 0.066);
  add(new CylinderGeometry(0.0135, 0.0115, 0.13, 8), dark, 0, -0.005);
  add(new SphereGeometry(0.022, 10, 8), iron, 0, -0.085).scale.y = 0.8;
  return o;
}
/** It burns at y = .52. The flame is not here: see main.ts */
export function torch() {
  const { o, add } = make();
  add(new CylinderGeometry(0.017, 0.013, 0.6, 7), wood, 0, 0.14);
  add(new CylinderGeometry(0.036, 0.024, 0.13, 9), char, 0, 0.46);
  add(new TorusGeometry(0.03, 0.005, 5, 12).rotateX(Math.PI / 2), iron, 0, 0.41);
  o.userData.burns = 0.53;
  return o;
}
/** Held in the middle: the blade is at the far end. */
export function spade() {
  const { o, add } = make(),
    s = new Shape();
  add(new CylinderGeometry(0.016, 0.018, 1.25, 8), wood, 0, 0.1);
  add(new CylinderGeometry(0.014, 0.014, 0.13, 7).rotateZ(Math.PI / 2), wood, 0, -0.53);
  s.moveTo(-0.095, 0.7);
  s.lineTo(-0.1, 0.92);
  s.quadraticCurveTo(-0.08, 1.02, 0, 1.06);
  s.quadraticCurveTo(0.08, 1.02, 0.1, 0.92);
  s.lineTo(0.095, 0.7);
  s.closePath();
  add(
    new ExtrudeGeometry(s, { depth: 0.005, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 }),
    iron,
    0,
    0,
    -0.004,
  );
  add(new CylinderGeometry(0.024, 0.022, 0.16, 8), iron, 0, 0.68);
  o.userData.burns = 0.92;
  return o;
}
/** Hangs down from the hand: its handle is at the origin, the rest of it along -Y. */
export function lantern() {
  const { o, add } = make();
  add(new TorusGeometry(0.05, 0.004, 5, 14, Math.PI), iron, 0, -0.05);
  add(new CylinderGeometry(0.02, 0.062, 0.05, 6), iron, 0, -0.085);
  add(new CylinderGeometry(0.066, 0.066, 0.012, 6), iron, 0, -0.265);
  for (let i = 0; i < 6; i++)
    add(
      new CylinderGeometry(0.004, 0.004, 0.155, 4),
      iron,
      Math.sin((i * Math.PI) / 3) * 0.058,
      -0.185,
      Math.cos((i * Math.PI) / 3) * 0.058,
    );
  add(new SphereGeometry(0.02, 8, 6), glow, 0, -0.2).scale.y = 1.6;
  o.userData.burns = -0.2;
  return o;
}
/** Wood, with two bands of iron. */
export function cup() {
  const { o, add } = make();
  add(
    new LatheGeometry(
      [
        [0, -0.04],
        [0.032, -0.04],
        [0.036, 0.05],
        [0.032, 0.05],
        [0.028, -0.03],
        [0, -0.03],
      ].map(([x, y]) => new Vector2(x, y)),
      14,
    ),
    wood,
  );
  for (const y of [-0.02, 0.035]) add(new TorusGeometry(0.036, 0.003, 5, 14).rotateX(Math.PI / 2), iron, 0, y);
  return o;
}
/** For cutting the hanged down. */
export function cleaver() {
  const { o, add } = make();
  add(blade(0.08, 1.02, 0.075, 0.012), steel);
  add(new BoxGeometry(0.2, 0.022, 0.028), iron, 0, 0.07);
  add(new CylinderGeometry(0.015, 0.013, 0.26, 8), dark, 0, -0.07);
  add(new SphereGeometry(0.026, 10, 8), iron, 0, -0.21).scale.y = 0.7;
  return o;
}
