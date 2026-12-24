// The story as it is played: real keys, one place leads to the next, and what has happened is still so after the page has changed.
import { PATIENCE } from '../browser.mjs';
export const early = true;
export const drive = async ({ open, ok }) => {
  const p = await open('?chapter=noon&q=low&blind', 640, 400),
    at = c => p.waitForFunction(c => location.search.includes('chapter=' + c) && window.ready, c, { timeout: PATIENCE }),
    see = () =>
      p.evaluate(() => ({
        dark: +document.querySelector('#veil').style.opacity,
        read: document.querySelector('#veil').textContent,
        mode: document.body.dataset.mode,
        sets: [...document.querySelectorAll('#panel .set')].filter(s => s.offsetParent).map(s => s.id),
        left: localStorage.getItem('chapter'),
        tale: JSON.parse(localStorage.getItem('tale')),
        q: location.search,
      }));
  // Noon, and E
  await p.waitForFunction(() => +document.querySelector('#veil').style.opacity === 0, null, { timeout: PATIENCE });
  const noon = await see();
  ok(
    'the story is played from the start, without the workbench',
    noon.mode === 'play' && noon.sets.join() === 'story,quality,gore,volume',
    noon.sets.join(),
  );
  await p.waitForFunction(() => !document.querySelector('#use').hidden, null, { timeout: PATIENCE });
  await p.keyboard.press('KeyE');
  await at('night');
  const night = await see();
  ok(
    'noon leads to the night, and that is remembered',
    night.left === 'night' && night.tale.jobs === 0 && night.q.includes('q=low'),
    night.q,
  );
  // Home on foot
  await p.waitForFunction(() => !lab.world.bare, null, { timeout: PATIENCE });
  await p.evaluate(() => lab.hero.pos.set(5.5, 0, 4.2));
  await p.keyboard.down('KeyD');
  await p.keyboard.down('KeyS');
  await p.waitForFunction(() => document.querySelector('#use').textContent.includes('Go home'), null, { timeout: PATIENCE });
  await p.keyboard.up('KeyD');
  await p.keyboard.up('KeyS');
  await p.keyboard.press('KeyE');
  await at('den');
  // Straight out again, without the cup
  await p.waitForFunction(() => document.querySelector('#use').textContent.includes('Go out'), null, { timeout: PATIENCE });
  await p.keyboard.press('KeyE');
  await p.waitForFunction(() => location.search.includes('chapter=grave'), null, { timeout: PATIENCE });
  await p.waitForFunction(() => document.querySelector('#veil')?.children.length === 2, null, { timeout: PATIENCE });
  const slip = await see();
  ok('on the way out she reads the slip on black', slip.dark === 1 && slip.read.includes('beast'), slip.read);
  await at('grave');
  await p.waitForFunction(() => +document.querySelector('#veil').style.opacity === 0, null, { timeout: PATIENCE });
  const grave = await see();
  ok('she has gone out once, and hungry', grave.tale.jobs === 1 && grave.tale.fed === 0 && !grave.read, JSON.stringify(grave.tale));
  await p.evaluate(() => [...document.querySelectorAll('#story button')].find(b => b.textContent === 'Free play').click());
  await p.waitForFunction(() => !location.search.includes('chapter') && window.ready, null, { timeout: PATIENCE });
  ok(
    'from free play it goes on where it was left',
    await p.evaluate(
      () => !document.body.dataset.story && [...document.querySelectorAll('#story button')].some(b => b.textContent === 'Go on'),
    ),
  );
};
