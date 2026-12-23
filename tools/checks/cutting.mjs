// Cutting thralls apart, on the timeline, in a fight and in Cut mode.
export const page = '';
export const run = async () => {
  // cutting thralls apart
  const o = {},
    W = lab.world,
    h = lab.hero,
    [e, e2] = lab.enemies,
    V = h.pos.constructor,
    waist = x => {
      const p = x.rig.pos('spine_02', new V());
      return lab.within(lab.plane(p, new V(0.2, 1, 0.1)), p, new V(1, 0, 0), 0.35, 0.3);
    },
    groups = () => W.scene.children.length,
    frame = async () => {
      lab.draw();
      await new Promise(requestAnimationFrame);
    },
    draws = x => {
      let n = 0;
      x.group.traverse(q => {
        if (q.isMesh && q.visible) n++;
      });
      return n;
    };
  lab.seek(0);
  const g0 = groups(),
    d0 = draws(e);
  o.cut = lab.pieces.cut(e, waist(e));
  await frame();
  o.loose = e.loose.length;
  o.added = groups() - g0;
  o.shown = draws(e);
  o.others = draws(e2) === d0;
  const still = e.loose[0].body.pos.slice(),
    arm = e.rig.pos('upperarm_l', new V());
  o.again = lab.pieces.cut(
    e,
    lab.within(
      lab.plane(e.rig.pos('thigh_l', new V()).lerp(e.rig.pos('calf_l', new V()), 0.5), new V(0.1, 1, 0)),
      e.rig.pos('thigh_l', new V()).lerp(e.rig.pos('calf_l', new V()), 0.5),
      new V(1, 0, 0),
      0.16,
      0.16,
    ),
  );
  await frame();
  o.second = e.loose.length;
  lab.seek(0.4);
  await frame();
  o.clean = !e.main && !e.loose.length && groups() === g0 && draws(e) === d0;
  const snap = () => JSON.stringify([...h.pose.q, ...e.pose.q]),
    s = snap();
  lab.pieces.cut(e, waist(e));
  lab.seek(0.4);
  o.same = s === snap();
  // dying and dissolving belongs to one thrall only, and the cut parts go with him
  lab.ui.setMode('play');
  W.cast(e, lab.IMPALE);
  while (e.alive) {
    if (!h.casting) W.attack(e.pos);
    lab.step(1);
  }
  lab.step(6);
  lab.pieces.cut(e, waist(e));
  lab.step(380);
  await frame();
  let mine = 0,
    all = 0;
  for (const l of [e.main, ...e.loose.map(l => l.group)])
    l.traverse(q => {
      if (q.isMesh) {
        all++;
        if (q.userData.body === e.u) mine++;
      }
    });
  o.mine = mine > 0 && mine < all;
  o.dissolve = e.u.dissolve.value;
  o.other = e2.u.dissolve.value;
  o.dry = e.u.dry.value;
  lab.step(200);
  o.back = e.alive && !e.main && !e.loose.length && groups() === g0 + lab.pieces.litter.length;
  o.stay = lab.pieces.litter.length;
  for (const l of lab.pieces.litter) l.age = 59.9;
  lab.step(60);
  const u = lab.pieces.litter[0]?.u.dissolve.value;
  lab.step(120);
  o.fade = u > 0.1 && !lab.pieces.litter.length && groups() === g0;
  const t = [];
  for (let i = 0; i < 30; i++) {
    lab.pieces.restore(e);
    lab.pieces.cut(e, waist(e));
    const l = lab.pieces.last;
    t.push(l.slice + l.paint + l.build);
  }
  lab.pieces.restore(e);
  o.ms = t.slice(8).sort((a, b) => a - b)[11];
  // Cut mode: any line over a thrall splits him, from every camera, and lines over loose parts split those
  const C = lab.cutter,
    cam = lab.camera,
    hit = () => {
      for (let i = 0; i < 60; i++) C.frame(1 / 60);
    },
    names = [
      'spine_01',
      'spine_03',
      'neck_01',
      'Head',
      'upperarm_l',
      'upperarm_r',
      'lowerarm_l',
      'lowerarm_r',
      'thigh_l',
      'thigh_r',
      'calf_l',
      'calf_r',
    ],
    at = p => {
      p.project(cam);
      return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight];
    };
  let seed = 5;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  lab.ui.setMode('cut');
  document.querySelector('#drop [data-v=hang]').click();
  o.lines = o.split = o.parts = o.partSplit = 0;
  o.missed = [];
  const V2 = class {
    constructor(x, y) {
      this.x = x;
      this.y = y;
    }
  };
  for (const v of ['game', 'close', 'side', 'back'])
    for (let i = 0; i < 24; i++) {
      document.querySelector(`#view [data-v=${v}]`).click();
      C.aim();
      for (const x of lab.enemies) lab.pieces.restore(x);
      const n = names[i % names.length],
        [x, y] = at(e.rig.pos(n, new V()).lerp(e.rig.pos('spine_02', new V()), rnd() * 0.3)),
        a = rnd() * 6.283,
        dx = Math.cos(a) * 900,
        dy = Math.sin(a) * 900;
      C.slash(new V2(x - dx, y - dy), new V2(x + dx, y + dy));
      hit();
      o.lines++;
      if (e.loose.length) o.split++;
      else o.missed.push(`${v} ${n} ${(a * 57.3).toFixed(0)}°`);
      if (i % 4 === 0 && e.loose.length) {
        const l = [...e.loose].sort((a, b) => b.body.mat.length - a.body.mat.length)[0],
          m = new V();
        let k = 0;
        const B = l.bones,
          b = l.body;
        for (let q = 0; q < b.weld.length; q += 40) {
          const j = b.joint[q * 4] * 16,
            X = b.pos[q * 3],
            Y = b.pos[q * 3 + 1],
            Z = b.pos[q * 3 + 2];
          m.x += B[j] * X + B[j + 4] * Y + B[j + 8] * Z + B[j + 12];
          m.y += B[j + 1] * X + B[j + 5] * Y + B[j + 9] * Z + B[j + 13];
          m.z += B[j + 2] * X + B[j + 6] * Y + B[j + 10] * Z + B[j + 14];
          k++;
        }
        m.multiplyScalar(1 / k).add(l.group.position);
        const [x, y] = at(m),
          before = e.loose.length;
        C.slash(new V2(x - dy, y + dx), new V2(x + dy, y - dx));
        hit();
        o.parts++;
        if (!e.loose.includes(l) && e.loose.length > before) o.partSplit++;
      }
    }
  for (const x of lab.enemies) lab.pieces.restore(x);
  C.slash(new V2(2, 2), new V2(20, 6));
  hit();
  o.air = lab.enemies.every(x => !x.main);
  await frame();
  lab.ui.setMode('lab');
  o.left = !C.active && h.group.visible && !cam.view?.enabled;
  return o;
};
export const judge = (o, ok, fast, t, say) => {
  ok(
    'a thrall can be cut, and cut again',
    o.cut && o.loose >= 1 && o.added === o.loose && o.again && o.second > o.loose && o.others,
    `${o.loose} then ${o.second} loose pieces`,
  );
  ok('scrubbing puts him back together', o.clean && o.same);
  ok(
    'he dissolves and comes back whole, his parts stay and fade later',
    o.stay > 0 && o.fade && o.mine && o.dissolve > 0.3 && o.other === 0 && o.dry > 0.1 && o.back,
    `dissolved ${(o.dissolve * 100).toFixed(0)}%, others ${o.other}`,
  );
  ok(
    'Cut mode: any line across him splits him',
    o.lines === 96 && o.split === o.lines,
    `${o.split} of ${o.lines} from four cameras${o.missed.length ? ', missed ' + o.missed.slice(0, 6).join('; ') : ''}`,
  );
  ok('Cut mode: loose parts can be cut again', o.parts > 15 && o.partSplit === o.parts, `${o.partSplit} of ${o.parts}`);
  ok('Cut mode: a line past everyone does nothing, and leaving puts everything back', o.air && o.left);
  say('INFO a waist cut takes', o.ms.toFixed(1), 'ms in the browser, with the other pages running');
};
