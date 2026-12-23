import { CustomBlending, DoubleSide, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LinearFilter, Matrix4, MaxEquation, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, OneFactor, PerspectiveCamera, PlaneGeometry, Quaternion, RenderTarget, RGFormat, Scene, Vector3, Vector4, WebGPURenderer } from 'three/webgpu';
import { Fn, If, attribute, clamp, float, mix, mx_noise_float, normalWorldGeometry, positionWorld, select, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Q } from '../quality';

/** The level seen from above: how much blood lies where, and since when. Painted once per drop and only read afterwards, so old blood is free. */
const mask = new RenderTarget(16, 16, { type: HalfFloatType, format: RGFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
const area = uniform(new Vector4(-10, -10, .05, .05)), now = uniform(0), DRY = 40, BATCH = 256, UPRIGHT = new Vector3(0, 0, 1);
const wetness = (since: any) => clamp(now.sub(since).div(DRY), 0, 1), fresh = (thick: any, dry: any) => mix(mix(vec3(.088, .0016, .001), vec3(.034, .0008, .0006), thick), vec3(.024, .0028, .0016), dry);
/** Puts the blood on a surface. grain: any fine noise around .5, it frays the edges. Gives colour, roughness, how much of it is under a film of blood, and how much of the surroundings it still mirrors. */
export function bloody(c: any, r: any, grain: any): { c: any; r: any; wet: any; ao: any } {
  const top = smoothstep(.5, .8, normalWorldGeometry.y).mul(smoothstep(.75, .45, positionWorld.y)).mul(smoothstep(-.6, -.3, positionWorld.y)).toVar();
  const s = Fn(() => { const s = vec2(0).toVar(); If(top.greaterThan(0), () => { s.assign((texture(mask.texture, positionWorld.xz.sub((area as any).xy).mul((area as any).zw)) as any).level(0).rg); }); return s; })() as any; // walls and ceilings need no look at the picture
  const f = s.r.add(grain.sub(.5).mul(.5).mul(smoothstep(0, .12, s.r))).mul(top), wet = smoothstep(.3, .42, f), thick = smoothstep(.5, .85, f), dry = wetness(s.g);
  return { c: mix(c, fresh(thick, dry), wet.mul(mix(float(.88), float(.985), thick))), r: mix(r, mix(mix(float(.46), float(.27), thick), float(.72), dry), wet.mul(.95)), wet: wet.mul(thick), ao: float(1).sub(wet.mul(.7)) };
}

/** x, z, half length, half width, direction, how much, shape. */
export type Spot = [x: number, z: number, long: number, wide: number, turn: number, much: number, seed: number];
export class Stains {
  /** The picture itself, for the checks. */ readonly mask = mask;
  private scene = new Scene(); private cam = new PerspectiveCamera(); private A: InstancedBufferAttribute; private B: InstancedBufferAttribute; private g = new InstancedBufferGeometry(); private queue: [...Spot, number][] = []; private wipe = true; time = 0;
  /** Splashes on walls. The oldest makes way. */ walls: InstancedMesh; private W: InstancedBufferAttribute; private next = 0;
  constructor(private box: [x0: number, x1: number, z0: number, z1: number]) {
    const [x0, x1, z0, z1] = box, w = x1 - x0, d = z1 - z0, px = Math.min(4096 / Math.max(w, d), Q.stain); mask.setSize(Math.round(w * px), Math.round(d * px)); area.value.set(x0, z0, 1 / w, 1 / d);
    const q = new PlaneGeometry(2, 2), g = this.g; g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); this.A = new InstancedBufferAttribute(new Float32Array(BATCH * 4), 4); this.B = new InstancedBufferAttribute(new Float32Array(BATCH * 4), 4); g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); g.instanceCount = 0;
    const a = attribute('iA', 'vec4') as any, b = attribute('iB', 'vec4') as any, p = attribute('position', 'vec3') as any, t = b.x, l = p.x.mul(a.z), s = p.y.mul(a.w), at = vec2(a.x.add(l.mul(t.cos())).sub(s.mul(t.sin())), a.y.add(l.mul(t.sin())).add(s.mul(t.cos()))).sub((area as any).xy).mul((area as any).zw);
    const m = new MeshBasicNodeMaterial({ side: DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor }); m.fog = false; m.toneMapped = false; // the largest amount and the latest time win, so the order of painting does not matter
    const e = uv().sub(.5).mul(2), much = (select as any)(b.y.greaterThan(.99), puddle(e, b.z), blot(e, b.z)).mul(b.y); m.vertexNode = vec4(at.x.mul(2).sub(1), float(1).sub(at.y.mul(2)), 0, 1); m.maskNode = much.greaterThan(.02); m.fragmentNode = vec4(much, b.w, 0, 1); const x = new Mesh(g, m); x.frustumCulled = false; this.scene.add(x);
    const v = new PlaneGeometry(1, 1); this.W = new InstancedBufferAttribute(new Float32Array(Q.splashes * 2), 2); v.setAttribute('iS', this.W); const S = attribute('iS', 'vec2') as any, o = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), y = uv().sub(.5).mul(2);
    const run = smoothstep(.12, .5, mx_noise_float(vec2(y.x.mul(6).add(S.x), S.x))).mul(smoothstep(-.95, -.2, y.y)).mul(smoothstep(.35, .1, y.y)).mul(smoothstep(.75, .35, y.x.abs())), f = blot(vec2(y.x.mul(1.15), y.y.sub(.22).mul(1.45)), S.x).max(run.mul(.62)).add(mx_noise_float(vec3(y.mul(9), S.x)).mul(.16)), dry = wetness(S.y);
    o.colorNode = fresh(smoothstep(.45, .8, f), dry); o.roughnessNode = mix(float(.24), float(.65), dry); o.opacityNode = smoothstep(.24, .36, f).mul(.93); this.walls = new InstancedMesh(v, o, Q.splashes); this.walls.count = 0; this.walls.frustumCulled = false; this.walls.receiveShadow = true; this.walls.renderOrder = 1;
  }
  inside(x: number, z: number) { const [a, b, c, d] = this.box; return x > a && x < b && z > c && z < d; }
  spot(s: Spot) { if (this.inside(s[0], s[1])) this.queue.push([...s, this.time]); }
  /** A splash on a wall: n points out of it. */
  splash(p: Vector3, n: Vector3, size: number, seed: number) {
    const i = this.next++ % Q.splashes; this.walls.setMatrixAt(i, new Matrix4().compose(p.clone().addScaledVector(n, .006), new Quaternion().setFromUnitVectors(UPRIGHT, n.clone().setY(0).normalize()), new Vector3(size, size * 1.35, 1))); this.W.setXY(i, seed, this.time); this.walls.count = Math.min(this.next, Q.splashes); this.walls.instanceMatrix.needsUpdate = this.W.needsUpdate = true;
  }
  clear() { this.queue = []; this.wipe = true; this.time = 0; this.next = this.walls.count = 0; }
  /** Call before drawing: paints what has landed since. */
  sync(r: WebGPURenderer) {
    now.value = this.time; if (!this.wipe && !this.queue.length) return; const was = r.getRenderTarget(), auto = r.autoClear; r.autoClear = false; r.setRenderTarget(mask); if (this.wipe) { r.setClearColor(0, 0); r.clear(); this.wipe = false; }
    while (this.queue.length) { const L = this.queue.splice(0, BATCH); L.forEach(([x, z, l, w, t, much, seed, since], i) => { this.A.setXYZW(i, x, z, l, w); this.B.setXYZW(i, t, much, seed, since); }); this.g.instanceCount = L.length; this.A.needsUpdate = this.B.needsUpdate = true; r.render(this.scene, this.cam); }
    r.setRenderTarget(was); r.autoClear = auto;
  }
}
/** A splat: 1 in the middle, 0 at the rim, with uneven rays and a few specks thrown past it. */
const blot = (p: any, seed: any): any => { const l = p.length().max(.001), d = p.div(l), ray = mx_noise_float(vec3(d.mul(2.6), seed)).mul(.34).add(mx_noise_float(vec3(d.mul(6), seed.add(5))).mul(.22)), R = float(.56).add(ray), specks = smoothstep(.34, .5, mx_noise_float(vec3(p.mul(4.6), seed.add(9)))).mul(smoothstep(.98, .8, l)).mul(.8); return smoothstep(R.add(.08), R.mul(.35), l).max(specks); };
/** A pool: almost round, soft bulges. */
const puddle = (p: any, seed: any): any => { const l = p.length().max(.001), R = float(.8).add(mx_noise_float(vec3(p.div(l).mul(1.1), seed)).mul(.3)).min(.98); return smoothstep(R, R.mul(.72), l); };
