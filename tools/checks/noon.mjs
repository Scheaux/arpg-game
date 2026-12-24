// Noon: a rope, she under it, one line, the lever, and dark before there is anything to see. She can do nothing but shorten it.
export const page = '&chapter=noon&q=low';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    s = lab.stage,
    V = h.pos.constructor,
    said = [],
    ev = [];
  W.onSay = id => said.push([id, W.time]);
  W.onEvent = n => ev.push([n, W.time]);
  const start = () => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      said.length = ev.length = 0;
    },
    joints = ['Head', 'hand_l', 'hand_r', 'lowerarm_l', 'foot_l', 'foot_r', 'pelvis'];
  const play = (f = () => {}) => {
    start();
    let was,
      went,
      jump = 0,
      tied = 0,
      dark = -1,
      left = -1,
      most = 0;
    for (let i = 0; i < 1600 && left < 0; i++) {
      f(i);
      lab.step(1);
      const at = joints.map(j => h.rig.pos(j, new V()));
      // a jump is a sudden change of how fast something goes
      const go = was && at.map((p, k) => p.clone().sub(was[k]));
      if (went && s.dark < 1) jump = Math.max(jump, ...go.map((v, k) => v.distanceTo(went[k])));
      was = at;
      went = go;
      const back = h.forward(new V());
      if (s.dark < 1) most = Math.max(most, 1.4 - h.pos.y);
      if (i > 60 && at[1].clone().sub(at[6]).dot(back) < -0.08 && at[2].clone().sub(at[6]).dot(back) < -0.08) tied++;
      if (i > 60 && dark < 0 && s.dark >= 1) dark = W.time;
      if (s.next) left = W.time;
    }
    return { jump, tied: tied / Math.round(left * 120 - 61), dark, left, fell: most, next: s.next, hp: h.hp };
  };
  o.whole = play();
  o.said = said.map(x => x[0]);
  o.ev = ev.filter(x => ['lever', 'trap'].includes(x[0]));
  o.again = play();
  // She tries everything
  o.tried = play(i => {
    if (i % 40) return;
    const at = { at: new V(0, 0, 3), who: null };
    W.attack(at.at, null);
    for (const k of W.skills) W.press(k.id, at);
    h.wish.set(1, 0, 0);
  });
  o.away = Math.hypot(h.pos.x, h.pos.z + 1.9);
  o.short = play(i => i === 240 && W.offer()?.go());
  start();
  lab.step(200);
  const rope = [];
  lab.renderer && lab.world.scene.traverse(x => x.isMesh && x.material.name === 'Hemp' && rope.push(x));
  const neck = h.rig.pos('neck_01', new V()),
    noose = rope.map(m => m.getWorldPosition(new V())).sort((a, b) => a.distanceTo(neck) - b.distanceTo(neck))[0];
  o.neck = Math.hypot(noose.x - neck.x, noose.z - neck.z) + Math.abs(noose.y - neck.y);
  o.knives = [h.right.visible, h.left.visible];
  o.crowd = lab.enemies.length;
  return o;
};
export const judge = (o, ok) => {
  const w = o.whole;
  ok('the inquisitor reads one line', o.said.join() === 'theft', o.said.join());
  ok(
    'first the lever, then the trapdoor',
    o.ev.length === 2 && o.ev[0][0] === 'lever' && o.ev[1][1] - o.ev[0][1] < 0.5,
    JSON.stringify(o.ev),
  );
  ok(
    'it is dark before she hangs',
    w.dark - o.ev[1][1] < 0.2 && w.fell < 0.15,
    `${(w.dark - o.ev[1][1]).toFixed(2)} s, ${w.fell.toFixed(2)} m`,
  );
  ok('then it is night, within 13 s', w.next === 'night' && w.left < 13, `${w.left.toFixed(1)} s`);
  ok('her hands are tied behind her back', w.tied > 0.99, w.tied.toFixed(3));
  ok('no joint of hers jumps', w.jump < 0.045, `${w.jump.toFixed(3)} m`);
  ok('the rope is around her neck', o.neck < 0.06, o.neck.toFixed(3));
  ok(
    'she has no knives, and nothing she tries gets her away',
    !o.knives.some(x => x) && o.away < 0.01 && Math.abs(o.tried.left - w.left) < 0.02,
  );
  ok('E shortens it', o.short.left < 6, `${o.short.left.toFixed(1)} s`);
  ok('the same every time', JSON.stringify(o.again) === JSON.stringify(w));
  ok('people have come', o.crowd >= 10, String(o.crowd));
};
