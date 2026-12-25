import { meanwhile } from './fx/meanwhile';
/** Picks how much to render. Weak graphics chips start low; everyone gets live resolution scaling on top (see Scaler). */
export interface Tier { px: number; min: number; msaa: number; ao: boolean; rays: boolean; mirror: boolean; shadow: number; grass: number; mist: number; lights: number; /** loose body parts, and seconds until they fade */ parts: number; fade: number; /** bodies going limp at once */ bodies: number; /** blood: points per metre of floor, and splashes on walls */ stain: number; splashes: number }
const TIERS: Record<string, Tier> = {
  high: { px: 1.5, min: .75, msaa: 4, ao: true, rays: true, mirror: true, shadow: 4096, grass: 1, mist: 3, lights: 6, parts: 24, fade: 60, bodies: 6, stain: 50, splashes: 96 },
  medium: { px: 1, min: .6, msaa: 4, ao: true, rays: false, mirror: false, shadow: 2048, grass: .7, mist: 2, lights: 4, parts: 14, fade: 40, bodies: 4, stain: 40, splashes: 48 },
  low: { px: .75, min: .45, msaa: 0, ao: false, rays: false, mirror: false, shadow: 1536, grass: .4, mist: 1, lights: 3, parts: 8, fade: 20, bodies: 2, stain: 28, splashes: 20 },
};
const params = new URLSearchParams(location.search), gpu = (navigator as any).gpu, adapter = params.has('webgl') ? null : await gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
const soft = !!adapter && (adapter.isFallbackAdapter || adapter.info?.isFallbackAdapter || /google|swiftshader/i.test(`${adapter.info?.vendor} ${adapter.info?.architecture}`)); // software WebGPU is far slower than hardware WebGL
export const useWebGL = !adapter || soft;
/** What the game is drawn on. It is opened here because only then the graphics card tells its name, and opening another one just to ask costs most of a second. */
export const canvas = document.createElement('canvas'), gl = useWebGL ? canvas.getContext('webgl2', { antialias: false, alpha: true, depth: true, stencil: false }) : null;
if (gl) meanwhile(gl);
function glName() { const g = gl ?? document.createElement('canvas').getContext('webgl2'), x = g?.getExtension('WEBGL_debug_renderer_info'), n = g ? String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : 'none'; if (g !== gl) g?.getExtension('WEBGL_lose_context')?.loseContext(); return n; }
export const gpuName = glName().replace(/^ANGLE \(|\)$/g, '');
/** Built-in or software graphics. */
export const weak = /intel|renoir|cezanne|lucienne|barcelo|vega \d|radeon graphics|\buhd\b|iris|llvmpipe|swiftshader|mali|adreno|powervr|hd 3200/i.test(gpuName) /* Firefox hides real names: this is what it calls built-in AMD chips */ || /^(gcn-5|gen-)/i.test(adapter?.info?.architecture ?? '');
export const choice = params.get('q') ?? localStorage.getItem('quality') ?? 'auto';
export const tierName = choice in TIERS ? choice : params.has('test') ? 'high' : weak ? 'low' : 'high';
export const Q = TIERS[tierName];

/** Lowers the render resolution when frames take too long and raises it again when there is room. */
export class Scaler {
  px: number; /** The most it goes up to */ readonly top: number; private sum = 0; private n = 0; private wait = 1.5; private calm = 0; private next = 0;
  /** s since it last went up, from where, and how many calm seconds it takes to try that again: three times as many every time it was too much */ private up = 1e9; private from = 0; private patience = 4;
  constructor(private apply: (px: number) => void, dpr: number) { this.top = Math.min(Q.px, Math.max(dpr, .75)); this.px = Math.min(Q.px, Math.max(dpr, Q.px < 1 ? Q.px : 1)); apply(this.px); }
  frame(ms: number) {
    if (ms > 400) return; // a hitch or a hidden tab says nothing about speed
    this.up += ms / 1000; if (this.wait > 0) { this.wait -= ms / 1000; return; } this.sum += ms; this.n++; if (this.sum < 900) return; const avg = this.sum / this.n; this.sum = this.n = 0;
    if (avg > 19.5 && this.px > Q.min) { if (this.up < 5) { this.patience = Math.min(180, this.patience * 3); this.up = 1e9; this.set(this.from); } else this.set(Math.max(Q.min, this.px * Math.max(.7, Math.sqrt(16 / avg)))); }
    else if (avg >= 11) this.calm = 0; else if (this.px < this.top - .01 && ++this.calm >= this.patience) { this.from = this.px; this.set(Math.min(this.top, this.px * 1.12)); this.up = 0; }
  }
  private set(px: number) { this.px = this.next = px; this.wait = .6; this.calm = 0; }
  /** Right before a picture is drawn, never after it: a canvas that changes its size is empty, and that would be on the screen for one frame. */
  before() { if (!this.next) return; this.apply(this.next); this.next = 0; }
}
