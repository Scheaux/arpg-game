import { Color, HemisphereLight, DirectionalLight, Scene, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { RGB } from './kit';

/** Moonlight presets, and the live controls that blend them. */
export interface Moon { name: string; key: number; fill: number; air: number; shadow: RGB; high: RGB; sat: number }
export const MOONS: Record<string, Moon> = {
  silver: { name: 'Silver', key: 0xe2e8f2, fill: 0x7e8ba4, air: 0x0b0e14, shadow: [.93, .98, 1.1], high: [1, 1, 1.02], sat: .6 },
  blue: { name: 'Cold blue', key: 0xa9c8ff, fill: 0x5a7db4, air: 0x08101b, shadow: [.84, .97, 1.2], high: [.96, 1, 1.05], sat: .62 },
  violet: { name: 'Violet', key: 0xc9b9ff, fill: 0x6f68a2, air: 0x0d0b16, shadow: [.95, .9, 1.22], high: [1.02, .97, 1.06], sat: .74 },
  amethyst: { name: 'Amethyst', key: 0xb58aff, fill: 0x6440a8, air: 0x150a24, shadow: [1.02, .82, 1.3], high: [1.05, .93, 1.1], sat: .86 },
  rose: { name: 'Rose', key: 0xf2b4dc, fill: 0x7d5690, air: 0x190c18, shadow: [1.04, .88, 1.16], high: [1.06, .96, 1.02], sat: .76 },
};
export const START = { moon: 'violet', dark: .5, tint: .4 };

export class Mood {
  moon: string; dark: number; tint: number; air = uniform(new Color()); haze = uniform(new Color()); shadow = uniform(new Vector3()); high = uniform(new Vector3()); sat = uniform(1); sky = uniform(new Color()); disc = uniform(new Color());
  constructor(private o: { scene: Scene; key: DirectionalLight; rim: DirectionalLight; hemi: HemisphereLight; base: { key: number; rim: number; hemi: number; env: number; exposure: number }; expose: (e: number) => void; env: (sky: number, mid: number) => void }) {
    const q = new URLSearchParams(location.search), saved = JSON.parse(localStorage.getItem('moon') ?? '{}'), get = (k: 'dark' | 'tint') => { const v = parseFloat(q.get(k) ?? saved[k]); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : START[k]; };
    const m = q.get('moon') ?? saved.moon; this.moon = m in MOONS ? m : START.moon; this.dark = get('dark'); this.tint = get('tint'); this.apply(true);
  }
  set(c: Partial<{ moon: string; dark: number; tint: number }>) { const env = !!c.moon || c.tint !== undefined; Object.assign(this, c); this.apply(env); localStorage.setItem('moon', JSON.stringify({ moon: this.moon, dark: this.dark, tint: this.tint })); }
  /** tint: 0 is a neutral moon, .6 the preset as designed, 1 pushes past it. dark: ambient light falls away faster than the moon does, so shadows deepen first. */
  private apply(env: boolean) {
    const M = MOONS[this.moon], k = this.tint / .6, o = this.o, B = o.base, mixc = (c: number) => { const a = new Color(c), g = a.r * .3 + a.g * .6 + a.b * .1; return new Color(...([a.r, a.g, a.b].map(v => Math.max(0, g + (v - g) * k)) as RGB)); }, one = (v: RGB) => v.map(x => 1 + (x - 1) * k) as RGB, d = this.dark * 2 - 1, amb = Math.pow(3.2, -d);
    o.key.color.copy(mixc(M.key)); o.key.intensity = B.key * Math.pow(1.35, -d); o.rim.color.copy(mixc(M.key)); o.rim.intensity = B.rim * Math.pow(1.7, -d); o.hemi.color.copy(mixc(M.fill)); o.hemi.intensity = B.hemi * amb; o.scene.environmentIntensity = B.env * amb; o.expose(B.exposure * Math.pow(1.25, -d));
    const air = mixc(M.air).multiplyScalar(Math.pow(1.9, -d)); (this.air.value as Color).copy(air); (this.haze.value as Color).copy(mixc(M.fill)).multiplyScalar(.27 * Math.pow(1.7, -d)); (this.sky.value as Color).copy(mixc(M.fill)).multiplyScalar(.2 * Math.pow(1.7, -d)); (this.disc.value as Color).copy(mixc(M.key)).multiplyScalar(2.6);
    (this.shadow.value as Vector3).set(...one(M.shadow)); (this.high.value as Vector3).set(...one(M.high)); this.sat.value = Math.min(1, .5 + (M.sat - .5) * k); if (env) o.env(mixc(M.fill).getHex(), mixc(M.fill).multiplyScalar(.3).getHex());
  }
  panel(root: HTMLElement) {
    root.innerHTML = `<div class="set" id="moon"><span>Moonlight</span>${Object.entries(MOONS).map(([k, m]) => `<button data-v="${k}" aria-pressed="${k === this.moon}"><i style="background:#${m.key.toString(16).padStart(6, '0')}"></i>${m.name}</button>`).join('')}</div><label>Darkness <input type="range" id="dark" min="0" max="1" step=".01" value="${this.dark}"></label><label>Color strength <input type="range" id="tint" min="0" max="1" step=".01" value="${this.tint}"></label>`; root.hidden = false;
    const moon = root.querySelector<HTMLElement>('#moon')!; moon.onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; this.set({ moon: b.dataset.v! }); moon.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); b.blur(); };
    for (const k of ['dark', 'tint'] as const) root.querySelector<HTMLInputElement>('#' + k)!.oninput = e => this.set({ [k]: +(e.target as HTMLInputElement).value });
  }
}
