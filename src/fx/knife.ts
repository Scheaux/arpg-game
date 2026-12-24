import { CylinderGeometry, ExtrudeGeometry, Mesh, MeshStandardMaterial, Object3D, Shape } from 'three/webgpu';

/** A kitchen knife, as long and held the same way as the dagger: handle around the origin, blade along +Y, flat side +Z, m. */
export function kitchenKnife() {
  const o = new Object3D(),
    add = (g: any, m: MeshStandardMaterial) => {
      const x = new Mesh(g, m);
      x.castShadow = true;
      o.add(x);
      return x;
    },
    steel = new MeshStandardMaterial({ name: 'Steel', color: 0xaab0b6, metalness: 1, roughness: 0.27, envMapIntensity: 6 }),
    wood = new MeshStandardMaterial({ name: 'Grip', color: 0x3a2112, roughness: 0.62 }),
    brass = new MeshStandardMaterial({ name: 'Brass', color: 0x8a6a34, metalness: 1, roughness: 0.4, envMapIntensity: 3 }),
    blade = new Shape(),
    grip = new Shape();
  o.name = 'Dagger';
  // straight back, belly towards the edge, a heel that stands out over the fingers
  blade.moveTo(-0.012, 0.055);
  blade.lineTo(-0.0145, 0.25);
  blade.quadraticCurveTo(-0.0135, 0.31, 0.002, 0.345);
  blade.quadraticCurveTo(0.021, 0.27, 0.0245, 0.19);
  blade.lineTo(0.026, 0.078);
  blade.lineTo(0.01, 0.07);
  blade.lineTo(0.01, 0.055);
  blade.closePath();
  const edge = new ExtrudeGeometry(blade, {
    depth: 0.0012,
    bevelEnabled: true,
    bevelThickness: 0.0011,
    bevelSize: 0.0028,
    bevelOffset: -0.0028,
    bevelSegments: 1,
    curveSegments: 7,
  });
  edge.translate(0, 0, -0.0006);
  add(edge, steel);
  grip.moveTo(-0.0115, 0.058);
  grip.quadraticCurveTo(-0.0085, 0.01, -0.0115, -0.05);
  grip.quadraticCurveTo(-0.006, -0.066, 0.013, -0.058);
  grip.quadraticCurveTo(0.008, -0.03, 0.0105, 0);
  grip.quadraticCurveTo(0.0125, 0.03, 0.01, 0.058);
  grip.closePath();
  const scales = new ExtrudeGeometry(grip, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.0035,
    bevelSize: 0.003,
    bevelOffset: -0.003,
    bevelSegments: 2,
    curveSegments: 6,
  });
  scales.translate(0, 0, -0.0055);
  add(scales, wood);
  for (const y of [-0.032, 0.003, 0.038]) {
    const r = add(new CylinderGeometry(0.0028, 0.0028, 0.0192, 8), brass);
    r.rotation.x = Math.PI / 2;
    r.position.set(0, y, 0);
  }
  return o;
}
