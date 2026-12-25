// No loading screens: the page starts once, and while somebody looks at the menu or plays, the places to come are made ready beside it.
import { PATIENCE } from '../browser.mjs';
export const drive = async ({ open, ok, fast, say, soft }) => {
  // Whoever clicks before the game is there does not wait for what is behind the menu
  const q = await open('?q=low&blind', 640, 400);
  let clicked;
  const click = new Promise(r => (clicked = r));
  await q.route('**/tace.glb', async r => (await click, r.continue()));
  await q.reload({ waitUntil: 'commit' });
  await q.click('#menu nav button:nth-child(1)', { timeout: PATIENCE });
  const sign = await q.evaluate(() => !!document.querySelector('#wait') && document.querySelector('#menu').hidden);
  clicked();
  await q.waitForFunction(() => window.ready, null, { timeout: PATIENCE });
  const early = await q.evaluate(() => ({ q: location.search, at: lab.scenery.id, trips: lab.trips.length }));
  ok(
    'a click before the game is there leads straight to it',
    sign && early.q.includes('chapter=noon') && early.at === 'gallows' && !early.trips,
    JSON.stringify(early),
  );
  if (soft) return say('SKIP', 'places are ready before she comes', '(no graphics card)');

  const p = await open('?q=low&webgl', 1280, 720),
    ways = ['noon', 'night', 'den', 'grave', 'deal', undefined, 'noon'],
    shaders = () => p.evaluate(() => Object.values(lab.renderer._pipelines.programs).reduce((n, m) => n + m.size, 0));
  await p.evaluate(() => {
    window.mine = true;
    window.signs = 0;
    new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => n.id === 'wait' && signs++))).observe(document.body, {
      childList: true,
    });
    window.slow = [];
    let last = performance.now();
    const f = () => {
      const now = performance.now();
      slow.push(now - last);
      last = now;
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await p.waitForFunction(() => lab.ahead.on && !lab.ahead.queue.length && !lab.ahead.loop, null, { timeout: PATIENCE });
  const beside = await p.evaluate(() => slow.splice(0).sort((a, b) => b - a));
  fast(
    'nobody notices that the next places are made ready',
    beside[0] < 120 && beside[9] < 60,
    `longest ${beside.slice(0, 3).map(Math.round)} ms`,
  );
  const before = await shaders(),
    late = [],
    fight = [];
  let most = 0;
  for (const to of ways) {
    const name = to ?? 'menu';
    await p.evaluate(to => void lab.go(to ?? undefined), to ?? null);
    await p.waitForFunction(() => window.ready, null, { timeout: PATIENCE });
    most = Math.max(most, await p.evaluate(() => lab.trips.at(-1).ms));
    if (await p.evaluate(() => !!document.querySelector('#veil .more'))) await p.keyboard.press('KeyE');
    await p.waitForTimeout(300);
    const come = await shaders();
    if (come !== before) late.push(`${name}: ${come - before}`);
    if (!to) continue;
    // Everything she can do, and one of everybody there in pieces
    await p.evaluate(async () => {
      const { world, enemies, pieces } = lab,
        wait = ms => new Promise(r => setTimeout(r, ms));
      for (const { id } of world.skills) {
        world.press(id, { at: enemies[0].pos, who: enemies[0] });
        await wait(250);
      }
      const seen = new Set();
      for (const e of enemies) {
        if (seen.has(e.kind.id) || !e.alive) continue;
        seen.add(e.kind.id);
        const at = e.pos.clone().setY(1.1);
        pieces.cut(e, lab.plane(at, at.clone().set(0.2, 1, 0.1)));
        await wait(60);
      }
      await wait(200);
    });
    const now = await shaders();
    if (now !== come) fight.push(`${name}: ${now - come}`);
  }
  ok('every shader is there before she is', !late.length, late.join(', ') || `${before} shaders`);
  ok('and none is missing in the middle of a fight', !fight.length, fight.join(', '));
  fast('it is dark for less than a second between two places', most < 1000, `${Math.round(most)} ms at most`);
  const end = await p.evaluate(() => ({ mine: window.mine, signs, trips: lab.trips.length, q: location.search }));
  ok('all of it happens in one page', end.mine && end.trips === ways.length, `${end.trips} journeys`);
  ok('and nobody has seen a loading sign', !end.signs, end.signs || '');
  ok('the address says where she is, for a page that is loaded again', end.q.includes('chapter=noon') && end.q.includes('q=low'), end.q);
};
