import { rng, type Rng } from '../looks/kit';
import { POSTER } from './lines';

/** x, y and how thick, in heights of whoever it is. y goes up from the ground */
type Dot = [number, number, number];
type Pen = CanvasRenderingContext2D;
const sheet = (w: number, h: number) => {
  const e = document.createElement('canvas');
  e.width = w;
  e.height = h;
  return e.getContext('2d')!;
};
/** A smooth way through the dots */
function along(p: Dot[], step = 0.006) {
  const out: (Dot & { length: 3 })[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[i],
      c = p[i + 1],
      d = p[Math.min(p.length - 1, i + 2)],
      n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(
        [0, 1, 2].map(j => {
          const m = (c[j] - a[j]) / 2,
            q = (d[j] - b[j]) / 2,
            e = c[j] - b[j];
          return b[j] + m * t + (3 * e - 2 * m - q) * t * t + (m + q - 2 * e) * t * t * t;
        }) as Dot,
      );
    }
  }
  out.push(p[p.length - 1]);
  return out;
}
/** One cut of the knife, or one hair: thick at the root, nothing at the tip */
function hair(c: Pen, x: number, y: number, dx: number, dy: number, w: number, bend = 0) {
  const l = Math.hypot(dx, dy) || 1,
    nx = -dy / l,
    ny = dx / l,
    bx = nx * bend * l,
    by = ny * bend * l;
  c.beginPath();
  c.moveTo(x + nx * w, y + ny * w);
  c.quadraticCurveTo(x + dx * 0.5 + bx + nx * w * 0.7, y + dy * 0.5 + by + ny * w * 0.7, x + dx, y + dy);
  c.quadraticCurveTo(x + dx * 0.5 + bx - nx * w * 0.7, y + dy * 0.5 + by - ny * w * 0.7, x - nx * w, y - ny * w);
  c.fill();
}
/** Black, with light cut into it from the upper left. A white edge against whatever is behind comes in after the first dot, where it grows out of the body. shag: how long its hair is. ends: false if it grows into something at its other end too */
function limb(c: Pen, r: Rng, dots: Dot[], shag: number, light = 1, ends = true) {
  const p = along(dots),
    dirs = p.map((_, i) => {
      const a = p[Math.max(0, i - 3)],
        b = p[Math.min(p.length - 1, i + 3)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    });
  const blob = (more: number) =>
    p.forEach(([x, y, w], i) => {
      c.beginPath();
      c.arc(x, y, Math.max(0, w + more * Math.min(1, (i / p.length) * 5 - 1, ends ? 1 : 2.5 - (i / p.length) * 4)), 0, 7);
      c.fill();
    });
  const fur = () =>
    p.forEach(([x, y, w], i) => {
      const [dx, dy] = dirs[i];
      for (const s of [-1, 1]) {
        if (r() > 0.62) continue;
        const nx = -dy * s,
          ny = dx * s,
          l = shag * (0.5 + r()) * (0.5 + w * 5);
        // it lies along the limb and hangs down
        hair(c, x + nx * w * 0.82, y + ny * w * 0.82, (nx * 0.75 + dx * 0.8) * l, (ny * 0.75 + dy * 0.8 - 0.35) * l, 0.006, r.s(0.12));
      }
    });
  c.globalCompositeOperation = 'destination-out';
  blob(0.011);
  c.globalCompositeOperation = 'source-over';
  blob(0);
  if (shag) fur();
  c.globalCompositeOperation = 'destination-out';
  p.forEach(([x, y, w], i) => {
    const [dx, dy] = dirs[i];
    for (let k = 0; k < 1 + w * 16; k++) {
      const o = r.s(0.93),
        nx = -dy * o,
        ny = dx * o,
        lit = (-nx * 0.6 + ny * 0.8) * light + r.s(0.22);
      if (lit < 0.34) continue;
      const l = (shag ? 0.035 : 0.05) * (0.6 + r()) * (0.6 + w * 4);
      hair(
        c,
        x + nx * w,
        y + ny * w,
        dx * l + nx * 0.012,
        dy * l + ny * 0.012 - (shag ? 0.008 : 0),
        0.0016 + 0.0042 * Math.min(1, lit),
        r.s(0.08),
      );
    }
  });
  c.globalCompositeOperation = 'source-over';
}
function claws(c: Pen, x: number, y: number, to: number, spread: number, long: number, n = 5) {
  for (const more of [0.007, 0]) {
    c.globalCompositeOperation = more ? 'destination-out' : 'source-over';
    for (let i = 0; i < n; i++) {
      const a = to + (i / (n - 1) - 0.5) * spread,
        l = long * (1 - 0.35 * Math.abs(i / (n - 1) - 0.42));
      hair(c, x + Math.cos(a) * 0.012, y + Math.sin(a) * 0.012, Math.cos(a) * l, Math.sin(a) * l, 0.0105 + more, -0.14);
    }
  }
}
/** What they say she is. k: how far the story has grown, 0..1. At first it is somebody lean with claws, in the end nothing anybody has ever seen */
function beast(c: Pen, k: number) {
  const r = rng(77),
    f = 0.72 + 0.42 * k,
    shag = 0.55 + 0.4 * k,
    d = (x: number, y: number, w: number): Dot => [x * (0.94 + 0.1 * k), y, w * f],
    L = (...p: Dot[]) => limb(c, r, p, shag * 0.075);
  // the far leg and the far arm
  L(d(0.1, 0.44, 0.115), d(0.21, 0.27, 0.085), d(0.31, 0.15, 0.045), d(0.24, 0.035, 0.04), d(0.16, 0.022, 0.03));
  claws(c, 0.17, 0.028, 3.3, 0.5, 0.07, 3);
  L(d(0.14, 0.8, 0.1), d(0.36, 0.72, 0.07), d(0.44, 0.52, 0.055), d(0.41, 0.42, 0.042));
  claws(c, 0.41, 0.4, 4.35, 1.1, 0.13 + 0.05 * k);
  // the body from the hump down, and the near leg over it
  limb(c, r, [d(0.04, 0.86, 0.13), d(0.01, 0.72, 0.185), d(0.01, 0.57, 0.14), d(0.03, 0.44, 0.12)], shag * 0.075, 1, false);
  limb(c, r, [d(-0.08, 0.93, 0.06), d(0.05, 0.93, 0.075), d(0.17, 0.85, 0.08), d(0.19, 0.74, 0.05)], shag * 0.09, 1, false);
  L(d(-0.03, 0.46, 0.11), d(-0.15, 0.28, 0.09), d(-0.04, 0.14, 0.046), d(-0.12, 0.036, 0.042), d(-0.2, 0.022, 0.032));
  claws(c, -0.2, 0.028, 3.3, 0.5, 0.08, 3);
  // the arm that reaches for somebody
  L(d(-0.1, 0.8, 0.1), d(-0.3, 0.9, 0.07), d(-0.5, 0.8, 0.055), d(-0.56, 0.71, 0.044));
  claws(c, -0.565, 0.69, 4.1, 1.2, 0.15 + 0.06 * k);
  head(c, r, k, shag);
}
function head(c: Pen, r: Rng, k: number, shag: number) {
  const s = 0.86 + 0.3 * k;
  c.save();
  c.translate(-0.1, 0.86);
  c.scale(s, s);
  for (const [x, y, a, l] of [
    [0.06, 0.07, 1.15, 0.13],
    [-0.005, 0.085, 1.75, 0.13],
  ]) {
    c.globalCompositeOperation = 'destination-out';
    hair(c, x, y, Math.cos(a) * (l + 0.02), Math.sin(a) * (l + 0.02), 0.042, 0.1);
    c.globalCompositeOperation = 'source-over';
    hair(c, x, y, Math.cos(a) * l, Math.sin(a) * l, 0.032, 0.1);
  }
  // horns: nobody who really saw her has mentioned any
  if (k > 0.3)
    for (const [x, a] of [
      [0.085, 0.3],
      [-0.03, 2.55],
    ]) {
      const l = 0.1 + 0.17 * k;
      c.globalCompositeOperation = 'destination-out';
      hair(c, x, 0.06, Math.cos(a) * (l + 0.02), Math.sin(a) * (l + 0.02), 0.036, a < 1.5 ? -0.34 : 0.34);
      c.globalCompositeOperation = 'source-over';
      hair(c, x, 0.06, Math.cos(a) * l, Math.sin(a) * l, 0.026, a < 1.5 ? -0.34 : 0.34);
    }
  // lower jaw, skull with muzzle
  limb(
    c,
    r,
    [
      [0.05, -0.03, 0.06],
      [-0.05, -0.1, 0.034],
      [-0.15, -0.155, 0.018],
    ],
    shag * 0.05,
    0.6,
  );
  limb(
    c,
    r,
    [
      [0.09, -0.01, 0.075],
      [0.02, 0.03, 0.085],
      [-0.09, 0.012, 0.048],
      [-0.185, -0.012, 0.03],
    ],
    shag * 0.055,
  );
  c.globalCompositeOperation = 'destination-out';
  // teeth stand in the open mouth
  const row = (x0: number, y0: number, x1: number, y1: number, n: number, up: number) => {
    for (let i = 0; i < n; i++) {
      const t = (i + 0.3) / n,
        l = up * (i === 1 ? 0.055 : 0.03 - 0.008 * t);
      hair(c, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 0.004, l, 0.0085);
    }
  };
  c.globalCompositeOperation = 'source-over';
  c.beginPath();
  c.moveTo(-0.2, -0.03);
  c.lineTo(0.03, -0.03);
  c.lineTo(0, -0.09);
  c.lineTo(-0.15, -0.15);
  c.fill();
  c.globalCompositeOperation = 'destination-out';
  row(-0.2, -0.03, -0.01, -0.028, 7, -1);
  row(-0.152, -0.143, -0.02, -0.078, 6, 1);
  // the eye and the nostril
  c.beginPath();
  c.ellipse(-0.045, 0.048, 0.026, 0.0135, 0.42, 0, 7);
  c.fill();
  c.beginPath();
  c.ellipse(-0.2, 0.0, 0.007, 0.004, 0.6, 0, 7);
  c.fill();
  c.globalCompositeOperation = 'source-over';
  c.beginPath();
  c.arc(-0.05, 0.046, 0.0062, 0, 7);
  c.fill();
  c.restore();
}
/** Somebody in a hat who runs for his life, and looks back */
function man(c: Pen) {
  const r = rng(5),
    L = (...p: Dot[]) => limb(c, r, p, 0, 1.1);
  L([0.03, 0.46, 0.07], [0.17, 0.33, 0.055], [0.33, 0.3, 0.035], [0.37, 0.24, 0.035]);
  L([0.02, 0.74, 0.05], [0.16, 0.82, 0.034], [0.2, 0.96, 0.024], [0.22, 1.0, 0.026]);
  L([-0.02, 0.46, 0.075], [-0.17, 0.36, 0.06], [-0.15, 0.17, 0.04], [-0.17, 0.05, 0.034], [-0.26, 0.035, 0.028]);
  // coat
  L([-0.03, 0.76, 0.07], [-0.03, 0.68, 0.088], [0, 0.55, 0.085], [0.04, 0.47, 0.095]);
  for (let i = 0; i < 9; i++) hair(c, -0.045 + i * 0.024, 0.45, 0.02 + i * 0.012, -0.1 + i * 0.004, 0.016);
  L([-0.05, 0.75, 0.05], [-0.2, 0.8, 0.036], [-0.3, 0.92, 0.026], [-0.32, 0.97, 0.026]);
  L([-0.03, 0.84, 0.035], [-0.035, 0.9, 0.058]);
  // open mouth, two eyes, all turned back
  c.globalCompositeOperation = 'destination-out';
  c.beginPath();
  c.ellipse(-0.016, 0.893, 0.04, 0.05, 0, 0, 7);
  c.fill();
  c.globalCompositeOperation = 'source-over';
  for (const [x, y, w, h] of [
    [-0.024, 0.912, 0.007, 0.009],
    [0.008, 0.912, 0.007, 0.009],
    [-0.006, 0.872, 0.011, 0.017],
  ]) {
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, 7);
    c.fill();
  }
  c.beginPath();
  c.ellipse(-0.04, 0.952, 0.135, 0.022, 0.2, 0, 7);
  c.fill();
  L([-0.045, 0.965, 0.05], [-0.055, 1.02, 0.04]);
}
/** The picture beside the gallows. The town prints what those say who got away from her. n: how many have */
export function poster(n: number) {
  const W = 1024,
    H = 840,
    k = Math.min(1, n / 9),
    r = rng(31),
    c = sheet(W, H),
    ink = sheet(W, H),
    INK = '#130d09',
    floor = 690;
  // paper that has hung in the rain
  c.fillStyle = '#a3906a';
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) {
    const x = r() * W,
      y = r() * H,
      s = 30 + r() * 150,
      g = c.createRadialGradient(x, y, 0, x, y, s);
    g.addColorStop(0, r() < 0.5 ? 'rgba(58,38,18,.075)' : 'rgba(214,196,150,.07)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(x - s, y - s, s * 2, s * 2);
  }
  for (const [x0, y0, x1, y1] of [
    [0, 0, 90, 0],
    [W, 0, W - 90, 0],
    [0, 0, 0, 80],
    [0, H, 0, H - 110],
  ]) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(40,24,10,.55)');
    g.addColorStop(1, 'rgba(40,24,10,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }
  ink.fillStyle = ink.strokeStyle = INK;
  ink.textAlign = 'center';
  // the moon, and a sky of long cuts around it
  const mx = 560,
    my = 330,
    mr = 168;
  for (let y = 178; y < floor - 60; y += 9) {
    const d = Math.abs(y - my) < mr + 16 ? Math.sqrt((mr + 16) ** 2 - (y - my) ** 2) : 0,
      fade = 1 - (y - 178) / (floor - 200);
    for (const [a, b] of [
      [52, mx - d],
      [W - 52, mx + d],
    ]) {
      const l = (b - a) * (d && y < my + mr ? 0.98 - 0.2 * r() * (1 - fade) : 0.5 + 0.45 * r());
      hair(ink, a, y + r.s(1.5), l, 0, 1 + 2.4 * fade);
    }
  }
  ink.lineWidth = 3;
  ink.beginPath();
  ink.arc(mx, my, mr, 0, 7);
  ink.stroke();
  // the ground
  for (let i = 0; i < 90; i++) {
    const y = floor + 2 + 34 * (i / 90),
      x = 60 + r() * (W - 260);
    hair(ink, x, y, 60 + r() * 150, r.s(2), 1.2 + r() * 1.8);
  }
  const put = (x: number, tall: number, draw: (c: Pen) => void) => {
    const l = sheet(W, H);
    l.fillStyle = INK;
    // clear paper around everybody
    l.translate(x, floor + 8);
    l.scale(tall, -tall);
    draw(l);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.2832;
      ink.globalCompositeOperation = 'destination-out';
      ink.drawImage(l.canvas, Math.cos(a) * 6, Math.sin(a) * 6);
    }
    ink.globalCompositeOperation = 'source-over';
    ink.drawImage(l.canvas, 0, 0);
  };
  put(630, 445 + 35 * k, l => beast(l, k));
  put(205 - 20 * k, 330 - 190 * k, man);
  const text = (s: string, y: number, size: number, max: number) => {
    ink.font = `900 ${size}px Georgia, "Times New Roman", serif`;
    const w = ink.measureText(s).width;
    if (w > max) ink.font = `900 ${Math.floor((size * max) / w)}px Georgia, "Times New Roman", serif`;
    ink.fillText(s, W / 2, y);
  };
  text(POSTER.head.toUpperCase(), 136, 112, W - 130);
  const [a, b] = POSTER.foot(n);
  text(`${a} ${b}`, 778, 52, W - 140);
  ink.lineWidth = 5;
  ink.strokeRect(36, 34, W - 72, H - 68);
  ink.lineWidth = 2;
  ink.strokeRect(46, 44, W - 92, H - 88);
  // where the block did not touch the paper
  ink.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 1500; i++) {
    ink.beginPath();
    ink.arc(r() * W, r() * H, 0.4 + r() * r() * 2.2, 0, 7);
    ink.fill();
  }
  c.globalAlpha = 0.93;
  c.drawImage(ink.canvas, 0, 0);
  c.globalAlpha = 1;
  // nails
  for (const [x, y] of [
    [20, 20],
    [W - 20, 20],
    [20, H - 20],
    [W - 20, H - 20],
  ]) {
    c.fillStyle = '#1c1712';
    c.beginPath();
    c.arc(x, y, 9, 0, 7);
    c.fill();
    c.fillStyle = 'rgba(150,140,120,.6)';
    c.beginPath();
    c.arc(x - 2, y - 3, 3, 0, 7);
    c.fill();
  }
  return c.canvas;
}
