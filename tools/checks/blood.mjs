// Blood in the castle: stains, pools, wall splashes, the gore setting.
export const page = '&look=castle&q=low';
export const run = async () => {
  // blood in the castle
  const o = {},
    W = lab.world,
    h = lab.hero,
    E = lab.enemies,
    e = E[0],
    V = h.pos.constructor,
    T = lab.stains,
    B = lab.pieces.bleed,
    R = lab.renderer;
  let spots = [];
  const put = T.spot.bind(T),
    wall = T.splash.bind(T);
  let walls = [];
  T.spot = s => {
    spots.push(s);
    put(s);
  };
  T.splash = (p, n, ...a) => {
    walls.push([...p.toArray(), ...n.toArray()]);
    wall(p, n, ...a);
  };
  const paint = async () => {
    lab.draw();
    await new Promise(requestAnimationFrame);
    const M = T.mask,
      px = await R.readRenderTargetPixelsAsync(M, 0, 0, M.width, M.height),
      row = px.length / M.height,
      [x0, x1, z0, z1] = T.box,
      half = v => {
        const x = (v >> 10) & 31,
          m = v & 1023;
        return x ? 2 ** (x - 15) * (1 + m / 1024) : m / 2 ** 24;
      };
    let n = 0;
    for (let i = 0; i < px.length; i += 2) if (px[i]) n++;
    return {
      n,
      at: (x, z) =>
        half(
          px[
            (R.backend.isWebGPUBackend
              ? Math.floor(((z - z0) / (z1 - z0)) * M.height)
              : M.height - 1 - Math.floor(((z - z0) / (z1 - z0)) * M.height)) /* WebGL reads from the bottom up */ *
              row +
              Math.floor(((x - x0) / (x1 - x0)) * M.width) * 2
          ],
        ),
    };
  };
  const kill = (e, after = 600) => {
    lab.ui.setMode('lab');
    lab.ui.setMode('play');
    spots = [];
    walls = [];
    h.pos.copy(e.pos).add(new V(-1.5, 0, 0.5));
    let n = 0;
    while (e.alive && n++ < 900) {
      W.attack(e.pos);
      lab.step(1);
    }
    lab.step(after);
  };
  kill(e);
  const a = JSON.stringify([spots, walls]);
  kill(e);
  o.same = a === JSON.stringify([spots, walls]);
  o.n = spots.length;
  const last = {};
  for (const s of spots) if (s[5] === 1) last[s[6]] = s;
  const pools = Object.values(last);
  o.pools = pools.length;
  let p = await paint();
  o.pool = Math.min(...pools.map(s => p.at(s[0], s[1])));
  o.wet = p.n / (T.mask.width / (T.box[1] - T.box[0])) ** 2;
  o.clear = p.at(h.pos.x + 4, h.pos.z + 3);
  W.reset();
  p = await paint();
  o.wiped = p.n === 0 && !T.walls.count;
  kill(E[1], 60);
  o.walls = walls.length;
  o.onwall = walls.every(w => Math.abs(w[4]) < 0.51);
  const uncut = () => e.loose.length === 1 && e.loose[0].body === lab.pieces.whole; // he lies there in one piece
  W.gore = 1;
  kill(e, 200);
  o.only = spots.length > 5 && uncut();
  W.gore = 0;
  kill(e, 200);
  o.off = !spots.length && !walls.length && uncut() && !W.blood.list.length;
  W.gore = 2;
  lab.ui.setMode('cut');
  document.querySelector('#drop [data-v=fall]').click();
  spots = [];
  const q = e.rig.pos('spine_02', new V());
  lab.pieces.cut(e, lab.plane(q, new V(0.1, 1, 0)));
  for (let i = 0; i < 180; i++) lab.cutter.frame(1 / 60);
  o.cutmode = spots.length;
  document.getElementById('mend').click();
  p = await paint();
  o.mended = p.n === 0;
  lab.ui.setMode('lab');
  window.many = () => {
    const time = () => {
      const t = [];
      for (let i = 0; i < 90; i++) {
        const x = performance.now();
        lab.pieces.step(1 / 120);
        W.blood.step(1 / 120);
        t.push(performance.now() - x);
      }
      return t.sort((a, b) => a - b)[45];
    };
    lab.ui.setMode('play');
    W.reset();
    const q = new V(),
      go = i => {
        const e = E[i % E.length];
        lab.pieces.restore(e, true);
        e.rig.pos(['spine_02', 'spine_01', 'neck_01'][i % 3], q);
        lab.pieces.cut(e, lab.within(lab.plane(q, new V(0.2, 1, 0.1)), q, new V(1, 0, 0), 0.35, 0.3), new V(1, 0, 0.4));
        for (let k = 0; k < 12; k++) {
          lab.pieces.step(1 / 120);
          W.blood.step(1 / 120);
        }
      };
    go(0);
    const one = time();
    for (let i = 1; i < 200; i++) go(i);
    const open = B.open.length,
      all = time(),
      parts = lab.pieces.parts().length;
    W.reset();
    return { one, all, open, parts, walls: T.walls.instanceMatrix.count };
  };
  return o;
};
/** Once every other page is done: these numbers are times. */
export const alone = () => many();
export const judge = (o, ok, fast, t) => {
  ok('blood: replaying gives the same stains', o.same, `${o.n} drops and smears`);
  ok(
    'blood: pools are painted where the parts lie, and nowhere else',
    o.pools > 0 && o.pool > 0.8 && o.clear === 0,
    `${o.pools} pools, ${o.wet.toFixed(2)} m² stained`,
  );
  ok('blood: starting over wipes it', o.wiped && o.mended);
  ok('blood: walls are splashed', o.walls > 0 && o.onwall, `${o.walls} splashes`);
  ok('blood: setting', o.only && o.off, 'blood only, off');
  ok('blood: also in Cut mode', o.cutmode > 20);
  fast(
    'blood: 200 kills cost no more than one',
    t.all < t.one + 0.5 && t.open <= 24,
    `${t.one.toFixed(2)} ms a step after one, ${t.all.toFixed(2)} ms after 200, ${t.open} open wounds, ${t.parts} parts`,
  );
};
