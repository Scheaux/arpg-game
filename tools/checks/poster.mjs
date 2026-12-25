// The poster beside the gallows: it says what it is about, and what it shows grows with everybody who got away from her.
export const page = '&chapter=deal&q=low&tale=' + encodeURIComponent('{"escaped":7}');
export const run = async () => {
  const { poster } = await import('/src/story/poster.ts'),
    { POSTER } = await import('/src/story/lines.ts'),
    N = [0, 1, 3, 5, 7, 9, 40],
    W = 1024,
    H = 840,
    all = N.map(n => {
      const t = performance.now(),
        c = poster(n);
      return { ms: performance.now() - t, d: c.getContext('2d').getImageData(0, 0, W, H).data, size: [c.width, c.height] };
    }),
    dark = (d, x0, y0, x1, y1) => {
      let k = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (d[(y * W + x) * 4] < 60) k++;
      return k / ((x1 - x0) * (y1 - y0));
    },
    same = (a, b) => a.d.every((x, i) => x === b.d[i]);
  let sign;
  lab.hero.group.parent.traverse(x => x.name === 'drawing' && (sign = x));
  const map = sign?.material.map.image;
  return {
    size: all[0].size,
    ms: Math.max(...all.map(a => a.ms)),
    // the half in which the beast stands, and the corner of the man
    beast: all.map(a => dark(a.d, 400, 170, 960, 690)),
    man: all.map(a => dark(a.d, 70, 340, 320, 520)),
    head: dark(all[0].d, 70, 60, 954, 145),
    // between the text and the frame there is only paper
    air: all.map(a =>
      Math.max(dark(a.d, 50, 60, 64, 160), dark(a.d, 960, 60, 974, 160), dark(a.d, 50, 730, 66, 790), dark(a.d, 958, 730, 974, 790)),
    ),
    again: same(all[4], { d: poster(7).getContext('2d').getImageData(0, 0, W, H).data }),
    most: same(all[5], all[6]),
    hangs: !!map && same(all[4], { d: map.getContext('2d').getImageData(0, 0, W, H).data }),
    text: [POSTER.head, ...N.flatMap(n => POSTER.foot(n))],
    foot: [POSTER.foot(0)[1], POSTER.foot(7)[1]],
  };
};
export const judge = (o, ok, fast) => {
  const f = a => a.map(x => (x * 100).toFixed(1)).join(' '),
    grows = o.beast.slice(0, 6).every((x, i, a) => !i || x > a[i - 1]);
  ok(
    'it says what it is about, in letters that can be read',
    o.text[0].includes('Beast') && o.head > 0.25,
    `${(o.head * 100).toFixed(0)} % ink`,
  );
  ok('no line of it is long', !o.text.some(t => t.split(/\s+/).length > 12));
  ok('it counts those who got away', !/\d/.test(o.foot[0]) && o.foot[1].includes('7'), o.foot.join(' / '));
  ok('the beast grows with every one of them', grows, f(o.beast));
  ok('and whoever runs from it gets smaller', o.man[0] > o.man[3] && o.man[3] > o.man[5] * 0.9, f(o.man));
  ok('the text keeps clear of the frame', Math.max(...o.air) < 0.02, f(o.air));
  ok('the same number gives the same picture', o.again);
  ok('the one beside the gallows shows this tale', o.hangs);
  fast('it is drawn in no time', o.ms < 150, `${o.ms.toFixed(0)} ms`);
};
