// Night: she lies between the dead, gets up, the hangman lets go of his lantern and gives her knives back.
export const page = '&chapter=night&q=low';
export const run = () => {
  const o = {},
    W = lab.world,
    h = lab.hero,
    s = lab.stage,
    man = lab.enemies[0],
    V = h.pos.constructor,
    said = [];
  W.onSay = id => said.push(id);
  const start = () => {
      lab.ui.setMode('lab');
      lab.ui.setMode('play');
      said.length = 0;
    },
    joints = ['Head', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'pelvis'];
  const play = f => {
    start();
    const r = { up: h.pos.y, jump: 0, rises: -1, down: -1, armed: -1, near: 9, low: 9 };
    let was, went;
    for (let i = 0; i < 1500; i++) {
      f?.(i);
      lab.step(1);
      const at = joints.map(j => h.rig.pos(j, new V()));
      // a jump is a sudden change of how fast something goes
      const go = was && at.map((p, k) => p.clone().sub(was[k]));
      if (went) r.jump = Math.max(r.jump, ...go.map((v, k) => v.distanceTo(went[k])));
      was = at;
      went = go;
      if (r.rises < 0 && at[0].y > r.up + 0.45) r.rises = W.time;
      if (r.down < 0 && h.pos.y === 0) r.down = W.time;
      if (r.down >= 0) r.low = Math.min(r.low, h.pos.y);
      if (r.armed < 0 && !W.bare) {
        r.armed = W.time;
        r.gap = man.pos.distanceTo(h.pos);
      }
      if (r.down >= 0 && man.alive) r.near = Math.min(r.near, man.pos.distanceTo(h.pos));
    }
    r.lamp = man.held.lantern.lies;
    r.free = !h.act;
    return r;
  };
  o.still = play();
  o.said = said.slice();
  o.shown = [h.right.visible, h.left.visible];
  o.hungry = W.hunger.on;
  o.again = play();
  o.soon = play(i => h.wish.set(i > 100 && i < 200 ? 1 : 0, 0, 0));
  h.pos.set(7, 0, 5.2);
  h.vel.set(0, 0, 0);
  lab.step(2);
  const x = W.offer();
  o.offer = x?.text;
  x?.go();
  lab.step(120);
  o.next = s.next;
  o.dead = play(i => i === 900 && man.hit({ dir: new V(0, 0, 1), damage: 999, knock: 1, bend: 1, clip: 'Hit_Chest' }));
  o.gone = s.tale.dead.join();
  return o;
};
export const judge = (o, ok) => {
  const r = o.still;
  ok('she lies on the cart and gets up by herself', r.up > 0.7 && r.rises > 3 && r.rises < 5.5, `${r.rises.toFixed(1)} s`);
  ok('sooner if somebody wants her to', o.soon.rises < r.rises - 1, `${o.soon.rises.toFixed(1)} s`);
  ok('she comes down to the ground and stays there', r.down > 0 && r.low === 0 && r.free, `${r.down.toFixed(1)} s`);
  ok('no joint of hers jumps', r.jump < 0.045, `${r.jump.toFixed(3)} m`);
  ok('the hangman drops his lantern', r.lamp);
  ok('he comes up to her, and not into her', r.near > 0.85 && r.near < 1.6, `${r.near.toFixed(2)} m`);
  ok(
    'he gives her the knives and says one line',
    r.armed > r.down && o.said.join() === 'tied' && o.shown.every(x => x),
    `${r.armed.toFixed(1)} s`,
  );
  ok('the same every time', JSON.stringify(o.again) === JSON.stringify(r));
  ok('the way home leads to the den', o.offer === 'Go home' && o.next === 'den', `${o.offer} ${o.next}`);
  ok('if she kills him she has them all the same, and he is gone from the den', o.dead.armed > 0 && o.gone === 'hangman', o.gone);
};
