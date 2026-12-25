// Nothing on the screen flickers: the lights of the level, the resolution, and what glows.
export const early = true;
export const drive = async ({ open, ok }) => {
  await Promise.all([steady(open, ok), twinkle(open, ok)]);
};
const steady = async (open, ok) => {
  const p = await open('?test&look=castle&q=low&blind', 640, 400);
  // through the whole level with the fewest lights there are
  const o = await p.evaluate(() => {
    const H = lab.hero,
      L = [];
    let top = H.group,
      was;
    while (top.parent) top = top.parent;
    top.traverse(l => l.isPointLight && L.push(l));
    lab.ui.setMode('lab');
    lab.ui.setMode('play');
    lab.world.fight.on = false;
    H.pos.set(-5, 0, 2);
    lab.step(60);
    const o = { most: 0, at: '', frames: 0, lit: 0 };
    for (const [x, z] of [
      [5, 2],
      [8, 0],
      [14, 0],
      [24, 0],
      [31, -1],
      [36, -3],
      [44, 0],
    ])
      for (let i = 0; i < 900 && Math.hypot(H.pos.x - x, H.pos.z - z) > 0.3; i++) {
        H.wish.set(x - H.pos.x, 0, z - H.pos.z).setLength(4);
        lab.step(2);
        lab.draw();
        o.frames++;
        const now = new Map();
        for (const l of L) {
          if (Math.hypot(l.position.x - H.pos.x, l.position.z - H.pos.z) < 2 && l.position.y > 2.5) continue; // her own
          now.set(l.position.toArray().join(), l.intensity);
        }
        o.lit = Math.max(o.lit, ...now.values());
        if (was)
          for (const k of new Set([...now.keys(), ...was.keys()])) {
            const d = Math.abs((now.get(k) ?? 0) - (was.get(k) ?? 0));
            if (d > o.most) [o.most, o.at] = [d, k];
          }
        was = now;
      }
    o.x = H.pos.x;
    return o;
  });
  ok(
    'no light of the level goes on or off at once',
    o.x > 43 && o.lit > 15 && o.most < 3,
    `${o.most.toFixed(2)} at most in one frame, the brightest has ${o.lit.toFixed(0)}, ${o.frames} frames`,
  );
  const s = await p.evaluate(async () => {
    const { Scaler } = await import('/src/quality.ts'),
      set = [],
      o = { early: 0 };
    const S = new Scaler(px => set.push(px), 1);
    set.length = 0;
    // a card that is too slow for the full resolution and has plenty of time one step below
    let t = 0;
    for (; t < 600;) {
      const n = set.length,
        ms = S.px > 0.7 ? 24 : 8;
      S.frame(ms);
      o.early += set.length - n;
      S.before?.();
      t += ms / 1000;
    }
    return { ...o, times: set.length, px: S.px };
  });
  ok('the resolution only changes right before a picture is drawn', s.early === 0 && s.times > 0);
  ok('and does not go up and down all the time', s.times < 16, `${s.times} times in ten minutes at the edge`);
};
const twinkle = async (open, ok) => {
  const p = await open('?test&look=castle&q=low', 640, 400);
  // slowly past a lantern on wet ground: how much a tenth of the finished picture leaves its trend from one frame to the next, 0 to 255
  const o = await p.evaluate(async () => {
    const H = lab.hero,
      X = Object.assign(document.createElement('canvas'), { width: 320, height: 200 }).getContext('2d', { willReadFrequently: true }),
      seen = [];
    lab.ui.setMode('lab');
    lab.ui.setMode('play');
    lab.world.fight.on = false;
    H.pos.set(38.4, 0, 1);
    lab.step(120);
    for (let i = 0; i < 22; i++) {
      H.pos.set(38.4 + i * 0.04, 0, 1);
      lab.step(2);
      await new Promise(requestAnimationFrame);
      lab.draw();
      X.drawImage(lab.renderer.domElement, 0, 0, 320, 200);
      const d = X.getImageData(0, 0, 320, 200).data,
        g = new Float64Array(60);
      for (let k = 0; k < 64000; k++)
        g[Math.floor((k % 320) / 32) + 10 * Math.floor(Math.floor(k / 320) / 33.4)] +=
          (d[k * 4] * 0.2126 + d[k * 4 + 1] * 0.7152 + d[k * 4 + 2] * 0.0722) / 1066;
      seen.push(g);
    }
    let sum = 0;
    for (let i = 2; i < seen.length; i++) for (let k = 0; k < 60; k++) sum += Math.abs(seen[i][k] - 2 * seen[i - 1][k] + seen[i - 2][k]);
    return { shimmer: sum / 60 / (seen.length - 2), bright: seen.flatMap(g => [...g]).reduce((a, b) => a + b) / 60 / seen.length };
  });
  ok(
    'wet stone in the moonlight does not make the glow flicker',
    o.bright > 40 && o.shimmer < 0.55,
    `${o.shimmer.toFixed(2)}, the picture is ${o.bright.toFixed(0)} bright`,
  );
};
