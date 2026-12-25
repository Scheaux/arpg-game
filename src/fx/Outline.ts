import {
  DoubleSide,
  Material,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  PerspectiveCamera,
  RenderTarget,
  RGFormat,
  Scene,
  Vector2,
  Vector3,
  Vector4,
  WebGPURenderer,
} from 'three/webgpu';
import { Fn, If, float, max, mix, screenUV, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';

const flat = (r: number, g: number) => {
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  m.fog = false;
  m.toneMapped = false;
  m.colorNode = vec3(r, g, 0);
  return m;
};
/** Whoever is after her, and whoever leaves her alone */
export const RED = new Vector3(1.15, 0.028, 0.016),
  YELLOW = new Vector3(1.1, 0.68, 0.035);
const v = new Vector3(),
  size = new Vector2();
/** A line around one character, red or yellow, always equally thin on screen. His silhouette is drawn into a picture of its own; the line is wherever that is close by but not there. Costs nothing without a target. */
export class Outline {
  private mask = new RenderTarget(16, 16, { format: RGFormat });
  private scene = new Scene();
  private him = flat(1, 0);
  private front = flat(0, 1);
  private on = uniform(0);
  /** What colour it has right now */ readonly tone = uniform(RED.clone());
  private px = uniform(new Vector2());
  private box = uniform(new Vector4());
  private of: Object3D | null = null;
  constructor() {
    this.scene.matrixWorldAutoUpdate = false;
  }
  /** Nobody is marked, at once. */
  clear() {
    this.on.value = 0;
    this.of = null;
  }
  /** Lays the line over a finished picture. */
  over(picture: any): any {
    const edge = Fn(() => {
      const e = float(0).toVar(),
        p = screenUV,
        B = this.box as any;
      If(
        (this.on as any).greaterThan(0).and(p.x.greaterThan(B.x)).and(p.x.lessThan(B.z)).and(p.y.greaterThan(B.y)).and(p.y.lessThan(B.w)),
        () => {
          // only around him
          const at = (q: any): any => (texture(this.mask.texture, q) as any).level(0),
            c = at(p),
            ring = (n: number, r: number, f: (x: any) => void) => {
              for (let i = 0; i < n; i++) {
                const a = ((i + (r > 1.5 ? 0.5 : 0)) / n) * Math.PI * 2;
                f(at(p.add(vec2(Math.cos(a) * r, Math.sin(a) * r).mul(this.px as any))).r);
              }
            };
          const line = float(0).toVar(),
            glow = float(0).toVar();
          ring(12, 1, x => line.assign(max(line, x)));
          ring(10, 3, x => glow.addAssign(x.mul(0.1)));
          ring(8, 2, x => glow.addAssign(x.mul(0.05)));
          e.assign(
            max(smoothstep(0.15, 0.7, line), glow.mul(0.55))
              .mul(float(1).sub(c.r))
              .mul(float(1).sub(c.g))
              .mul(this.on as any),
          );
        },
      );
      return e;
    })() as any;
    return mix(picture, this.tone as any, edge);
  }
  /** who: the character to mark, or null. tone: the colour it is to have. others: may stand in front of him and then hide the line. Call before the picture is drawn. */
  sync(r: WebGPURenderer, camera: PerspectiveCamera, dt: number, who: Object3D | null, others: Object3D[], tone = RED) {
    const now = this.tone.value as Vector3;
    if (who && who !== this.of) {
      this.of = who;
      this.on.value = 0;
      now.copy(tone);
    } else if (who) now.lerp(tone, 1 - Math.exp(-14 * dt)); // he changes his mind
    this.on.value = Math.min(1, Math.max(0, (this.on.value as number) + (who ? dt / 0.07 : -dt / 0.1)));
    const him = this.of;
    if (!him || !this.on.value) {
      if (!who) this.of = null;
      return;
    }
    const spot = him.position,
      d = v
        .copy(spot)
        .setY(spot.y + 0.95)
        .distanceTo(camera.position);
    v.project(camera);
    const h = 1.5 / d / Math.tan((camera.fov * Math.PI) / 360),
      w = h / camera.aspect,
      x = v.x / 2 + 0.5,
      y = 0.5 - v.y / 2;
    this.box.value.set(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
    r.getDrawingBufferSize(size);
    if (this.mask.width !== size.x || this.mask.height !== size.y) this.mask.setSize(size.x, size.y);
    const thick = Math.max(1.4, size.y / 520);
    this.px.value.set(thick / size.x, thick / size.y);
    const back: [Mesh, Material | Material[]][] = [],
      put = (o: Object3D, m: Material) =>
        o.traverse(q => {
          const x = q as Mesh;
          if (x.isMesh) {
            back.push([x, x.material]);
            x.material = m;
          }
        });
    put(him, this.him);
    const all = [him];
    for (const o of others)
      if (o.visible && spot.distanceTo(camera.position) > v.setFromMatrixPosition(others[0].matrixWorld).distanceTo(camera.position)) {
        put(o, this.front);
        all.push(o);
      }
    this.scene.children = all;
    const was = r.getRenderTarget(),
      shadows = r.shadowMap.enabled;
    r.shadowMap.enabled = false;
    r.setClearColor(0, 0);
    r.setRenderTarget(this.mask);
    r.render(this.scene, camera);
    r.setRenderTarget(was);
    r.shadowMap.enabled = shadows;
    this.scene.children = [];
    for (const [x, m] of back) x.material = m;
  }
}
