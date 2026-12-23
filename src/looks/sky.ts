import { float, hash, max, mix, normalWorldGeometry, smoothstep, vec2, vec3 } from 'three/tsl';
import { cloud1 } from './kit';
import type { Mood } from './mood';

/** Night sky for the low cameras: haze at the horizon, thin cloud, a big moon and a few stars. The game camera never sees it. */
export function nightSky(m: Mood) {
  const d: any = normalWorldGeometry.normalize(), up = max(d.y, 0), moon = vec3(-.44, .3, -.85).normalize(), c = d.dot(moon), p = d.xz.div(up.add(.16)), veil = cloud1(p.mul(1.5)).mul(.65).add(cloud1(p.mul(4.2).add(3)).mul(.35));
  const face = smoothstep(.9972, .9976, c), marks = cloud1(vec2(d.x.sub(moon.x), d.y.sub(moon.y)).mul(34)).mul(.5).add(.55), halo = smoothstep(.86, 1, c).pow(3).mul(.35).add(smoothstep(.985, 1, c).mul(.35)), q = d.mul(170).floor(), s = hash(q.x.mul(157.1).add(q.y.mul(311.7)).add(q.z.mul(74.7))), star = smoothstep(.9972, 1, s).mul(smoothstep(.08, .5, up)).mul(float(1).sub(face));
  const cover = smoothstep(.42, .72, veil), base = mix(m.air.mul(3.2), m.sky.mul(.5), smoothstep(0, .55, up)); return base.add(m.sky.mul(cover).mul(smoothstep(0, .2, up)).mul(.55)).add(m.disc.mul(halo).mul(cover.mul(.9).add(.35)).mul(.3)).add(m.disc.mul(face).mul(marks).mul(mix(float(1), float(.45), cover))).add(vec3(star).mul(.5).mul(float(1).sub(cover)));
}
