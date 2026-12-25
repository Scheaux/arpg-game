import { Color, type PerspectiveCamera, RenderPipeline, type Scene, Vector2, Vector3, type WebGPURenderer } from 'three/webgpu';
import {
  Fn,
  builtinAOContext,
  float,
  max,
  min,
  mix,
  mrt,
  normalView,
  pass,
  screenUV,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bilateralBlur } from 'three/addons/tsl/display/BilateralBlurNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { denoise } from 'three/addons/tsl/display/DenoiseNode.js';
import { godrays } from 'three/addons/tsl/display/GodraysNode.js';
import { Q } from '../quality';
import type { Scenery } from '../looks/Scenery';
import type { Grade, Look } from '../looks/looks';
import { Outline } from './Outline';

/** How the plain test room is graded */
const PLAIN: Omit<Grade, 'exposure'> = {
    sat: 0.9,
    shadow: [0.9, 0.97, 1.12],
    high: [1.06, 1, 0.93],
    bloom: 0.5,
    vignette: 0.8,
    contrast: 1,
  },
  /** What the shafts of moonlight are made of */ MOON = [0.571, 0.506, 0.845] as const,
  luma = (c: any): any => c.dot(vec3(0.2126, 0.7152, 0.0722));

/**
 * What happens to the picture after the scene is drawn: occlusion that only darkens indirect light, light shafts, a cold and warm grade, bloom,
 * a vignette and the outline. One for the whole session: a place only brings its numbers.
 */
export class Picture {
  /** It reddens at the edges: 0..1 */ readonly pulse = uniform(0);
  readonly outline = new Outline();
  private pipe: RenderPipeline;
  /** The passes everything in the scene is drawn in */ readonly passes: ReturnType<typeof pass>[];
  private glow: ReturnType<typeof bloom>;
  private step = uniform(new Vector2(1 / 400, 1 / 300));
  private sat = uniform(1);
  private shadow = uniform(new Vector3(1, 1, 1));
  private high = uniform(new Vector3(1, 1, 1));
  private contrast = uniform(1);
  private vignette = uniform(0);
  private rays = uniform(new Vector3());
  private shafts = false;
  private density?: { value: number };
  constructor(
    renderer: WebGPURenderer,
    private scene: Scene,
    private camera: PerspectiveCamera,
    private place: Scenery,
  ) {
    const { sun } = place;
    const pre = pass(scene, camera);
    pre.transparent = false;
    pre.setMRT(mrt({ output: normalView }));
    const depth = pre.getTextureNode('depth'),
      normal = pre.getTextureNode(),
      dark = ao(depth, normal, camera);
    dark.resolutionScale = 0.5;
    dark.radius.value = 0.45; // the depth pre-pass only runs if occlusion or light shafts use it
    const main = pass(scene, camera, { samples: Q.msaa }),
      clear = denoise(dark.getTextureNode(), { depth, normal, camera }) as any,
      clean = clear.getTextureNode();
    // Every surface wants the occlusion to be there before it is drawn. When its shader is only being built nothing is drawn, and this would be work for nothing
    for (const n of [clear, dark, pre] as { updateBefore(f: any): any }[]) {
      const go = n.updateBefore.bind(n);
      n.updateBefore = f => ((renderer as any)._precompilationState ? false : go(f));
    }
    if (Q.ao) main.contextNode = builtinAOContext(clean.sample(screenUV).r);
    this.passes = Q.ao || Q.rays ? [pre, main] : [main];
    const col = main.getTextureNode();
    let lit: any = col.rgb;
    if (Q.rays) {
      const R = godrays(depth as any, camera, sun as any),
        soft = bilateralBlur(R.getTextureNode() as any) as any;
      R.raymarchSteps.value = 32;
      R.maxDensity.value = 0.8;
      R.distanceAttenuation.value = 1.2;
      this.density = R.density;
      // Most places have none: then they are not worked out either
      for (const n of [R, soft] as { updateBefore(f: any): any }[]) {
        const go = n.updateBefore.bind(n);
        n.updateBefore = f => (this.shafts ? go(f) : undefined);
      }
      lit = lit.add(soft.r.mul(this.rays));
    }
    lit = lit.div(0.18).max(1e-5).pow(this.contrast).mul(0.18);
    const grey = luma(lit),
      graded = mix(vec3(grey), lit, this.sat).mul(mix(this.shadow as any, this.high as any, smoothstep(0, 0.5, grey))),
      vig = smoothstep(1.05, 0.3, screenUV.sub(0.5).length().mul(1.25)).mul(this.vignette).add(float(1).sub(this.vignette));
    /** What glows: the average around each place, and the brighter one point is the less it counts. Otherwise a glint on wet stone that is one pixel wide lights up half the screen in one frame and is gone in the next. */
    const bright = Fn(() => {
      const sum = vec3(0).toVar(),
        all = float(0).toVar();
      for (const x of [-1, 0, 1])
        for (const y of [-1, 0, 1]) {
          const c: any = min(max((col as any).sample(uv().add(this.step.mul(vec2(x, y)))).rgb, 0), 3), // the moon in a puddle is hundreds of times brighter than white and would fog the whole screen
            w = float(1).div(luma(c).mul(2).add(1));
          sum.addAssign(c.mul(w));
          all.addAssign(w);
        }
      return vec4(sum.div(all), 1);
    });
    this.glow = bloom(bright() as any, 1, 0.55, 0.7);
    this.glow.smoothWidth.value = 0.5; // it fades in: nothing begins to glow from one frame to the next
    this.pipe = new RenderPipeline(renderer);
    this.pipe.outputNode = this.outline.over(
      graded
        .add((this.glow as any).rgb)
        .mul(vig)
        .add(vec3(0.3, 0.01, 0.006).mul(this.pulse).mul(float(1).sub(vig))),
    );
  }
  /** Builds the shaders for everything that can be seen, the way it will be drawn. */
  async prepare(renderer: WebGPURenderer, reflected = !!this.place.look) {
    for (const p of this.passes) await p.compileAsync(renderer);
    if (Q.mirror && reflected) await renderer.compileAsync(this.scene, this.camera); // the reflection does without the occlusion
  }
  /** As this place wants it. */
  enter(look?: Look) {
    const g = look?.grade ?? PLAIN,
      rays = look?.rays ?? 0;
    this.sat.value = g.sat;
    this.shadow.value.set(...g.shadow);
    this.high.value.set(...g.high);
    this.contrast.value = g.contrast;
    this.vignette.value = g.vignette;
    this.glow.strength.value = g.bloom * 1.25;
    this.shafts = !!rays;
    if (this.density) this.density.value = 7 * rays;
    const c = new Color(look?.key.color);
    this.rays.value.set(...(look?.moonlit ? MOON : ([c.r, c.g, c.b] as const))).multiplyScalar(0.16 * rays);
  }
  /** The glow is as wide and as fine as ever, however many points the picture has got at the moment. px: how many per point of the screen, top: at most */
  halo(px: number, top: number) {
    const k = (0.5 * top) / px;
    this.glow.setResolutionScale(k);
    this.step.value.set(1 / (innerWidth * px * k), 1 / (innerHeight * px * k));
  }
  render() {
    this.pipe.render();
  }
}
