// The killing blow only cuts what the blade gets to: from every side it goes through his trunk, and nothing beyond it comes off.
export const page = '';
export const run = () => {
  const W = lab.world,
    h = lab.hero,
    P = lab.pieces,
    e = lab.enemies[0],
    V = h.pos.constructor,
    cut = P.cut,
    o = { none: 0, kills: 0, far: 0, behind: 0, less: 0, trunk: 0 };
  P.cut = function (e, c, push) {
    if (e.alive) return cut.call(P, e, c, push); // a limb he goes on without: see limbs.mjs
    const endless = cut.call(P, e, { ...c, reach: undefined });
    P.restore(e);
    const n = cut.call(P, e, c, push),
      l = e.pos.clone().sub(h.pos).setY(0).length();
    o.kills++;
    if (!c.reach || !n) o.none++;
    if (n < endless) o.less++;
    let trunk = false;
    for (const x of e.loose)
      for (const w of x.wounds) {
        const d = new V(...w.center).sub(h.pos).setY(0);
        o.far = Math.max(o.far, d.length() - l);
        if (d.dot(h.forward(new V())) < 0) o.behind++;
        if (w.area > 0.015) trunk = true;
      }
    if (trunk) o.trunk++;
    return n;
  };
  for (let k = 0; k < 12; k++) {
    lab.ui.setMode('lab');
    lab.ui.setMode('play');
    const a = e.yaw + (k / 12) * 6.283;
    h.pos.copy(e.pos).add(new V(Math.sin(a) * 1.5, 0, Math.cos(a) * 1.5));
    lab.step(k * 17); // he sways, so every time finds him in another pose
    for (let n = 0; e.alive && n < 900; n++) {
      W.attack(e.pos);
      lab.step(1);
    }
    lab.step(12);
  }
  P.cut = cut;
  return o;
};
export const judge = (o, ok) => {
  ok('reach: every killing blow cuts through his trunk', o.kills === 12 && !o.none && o.trunk === 12, `${o.trunk} of ${o.kills}`);
  ok('reach: nothing beyond the blade comes off', o.far < 0.25 && !o.behind, `${(o.far * 100).toFixed(0)} cm past his middle at most`);
  ok('reach: an endless cut would have taken more', o.less > 0, `in ${o.less} of ${o.kills}`);
};
