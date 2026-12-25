// What is said to her cannot be missed: it stays until the player goes on, she hears it out, and the camera comes closer to whoever speaks. Without waiting everything goes on by itself.
export const page = '&chapter=night&q=low';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    s = lab.stage,
    man = lab.enemies[0],
    V = h.pos.constructor,
    called = [];
  W.onSay = id => called.push(id);
  const start = waits => {
      s.waits = waits;
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      called.length = 0;
    },
    until = (f, most) => {
      let i = 0;
      for (; i < most * 120 && !f(); i++) lab.step(1);
      return i / 120;
    };
  // One line after the other, and every one of them stays
  const play = () => {
    start(true);
    const lines = [];
    let jump = 0,
      was;
    for (let k = 0; k < 12; k++) {
      if (until(() => s.open, 12) >= 12) break;
      const { id } = s.open;
      s.more(); // too early: that press was meant for something else
      const early = s.open?.id === id;
      was = undefined;
      for (let i = 0; i < 360; i++) {
        lab.step(1);
        const at = lab.camera.position.clone();
        if (was) jump = Math.max(jump, was.distanceTo(at));
        was = at;
      }
      const head = s.open?.who.rig.pos('Head', new V()).project(lab.camera);
      lines.push([id, early, s.open?.id === id, head && [head.x, head.y], lab.camera.position.distanceTo(man.pos)]);
      s.more();
      if (s.open) lines.push(['still there']);
    }
    return { lines, jump, called: called.length, armed: !W.bare, shot: !!W.shot, far: lab.camera.position.distanceTo(h.pos) };
  };
  o.whole = play();
  lab.step(400);
  o.back = [!!W.shot, lab.camera.position.distanceTo(h.pos)];
  o.home = until(() => h.pos.set(7, 0, 5.2) && W.offer(), 12) < 12 && W.offer().text;
  o.again = play();
  // Somebody who dies in the middle of a word is done talking
  start(true);
  until(() => s.open, 12);
  man.hit({ dir: new V(1, 0, 0), damage: 999, knock: 0, bend: 0, clip: 'Hit_Chest' });
  lab.step(30);
  o.dead = [man.alive, !!s.open, s.talks];
  // The scene starts again with nobody talking
  start(true);
  until(() => s.open, 12);
  start(true);
  o.fresh = [!!s.open, !!W.shot?.soft];
  // By itself
  start(false);
  o.alone = [until(() => called.includes('home'), 40), called.slice(), !!s.open];
  s.waits = false;
  return o;
};
export const judge = (o, ok) => {
  const w = o.whole,
    S = JSON.stringify;
  ok(
    'the hangman says it all, line by line',
    w.lines.map(l => l[0]).join() === 'dead,loose,tied,sun,knives,home',
    w.lines.map(l => l[0]).join(),
  );
  ok(
    'a line stays until the player goes on',
    w.lines.every(l => l[2]),
  );
  ok(
    'a press in the same moment does not put it away',
    w.lines.every(l => l[1]),
  );
  ok('it is not called out as well', w.called === 0, String(w.called));
  ok(
    'he can be seen while he speaks, above the words',
    w.lines.every(l => Math.abs(l[3][0]) < 0.5 && l[3][1] > 0.1 && l[3][1] < 0.85 && l[4] < 5),
    S(w.lines.map(l => [...l[3], l[4]].map(x => +x.toFixed(2)))),
  );
  ok('the camera glides', w.jump < 0.09, `${w.jump.toFixed(3)} m in one step`);
  ok('and goes back where it belongs', !o.back[0] && o.back[1] > 10, `${o.back[1].toFixed(1)} m`);
  ok('she has her knives, and can go home', w.armed && o.home === 'Go home with the hangman', String(o.home));
  ok('the same every time', S(o.again) === S(w));
  ok('whoever is dead says nothing more', !o.dead[0] && !o.dead[1] && !o.dead[2], S(o.dead));
  ok('nobody talks when the scene begins again', !o.fresh[0] && !o.fresh[1]);
  ok(
    'or it goes on by itself, with time to read',
    o.alone[0] > 12 && o.alone[0] < 32 && !o.alone[2],
    `${o.alone[0].toFixed(1)} s, ${o.alone[1]}`,
  );
};
