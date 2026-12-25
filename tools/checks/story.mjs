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
  // Noon, with the first line on the screen
  const says = () => p.waitForFunction(() => document.body.dataset.talk, null, { timeout: PATIENCE }),
    line = () => p.evaluate(() => (document.querySelector('#talk').hidden ? '' : document.querySelector('#talk').innerText)),
    /** Goes on until nobody has anything more to say */
    hear = async key => {
      const all = [];
      for (let id; (id = await p.evaluate(() => document.body.dataset.talk));) {
        all.push(id);
        await p.waitForFunction(() => lab.stage.open?.t > 0.3, null, { timeout: PATIENCE });
        await p.keyboard.press(key);
        await p.waitForFunction(id => document.body.dataset.talk !== id, id, { timeout: PATIENCE });
        await p.waitForTimeout(60);
      }
      return all;
    };
  await p.waitForFunction(() => +document.querySelector('#veil').style.opacity === 0, null, { timeout: PATIENCE });
  const noon = await see();
  ok('the story is played from the start, without the workbench', noon.mode === 'play' && !noon.sets.length, noon.sets.join());
  await says();
  const first = await line();
  await p.waitForTimeout(700);
  ok(
    'what is said stays, with a name and a button to go on',
    first === (await line()) && /Tace/.test(first) && /Inquisitor/i.test(first) && /Continue/i.test(first),
    first.replace(/\n+/g, ' / '),
  );
  await p.click('#talk .more');
  await p.waitForFunction(() => document.body.dataset.talk === 'bread', null, { timeout: PATIENCE });
  ok('a click goes on to the next line', true);
  await p.keyboard.press('KeyX');
  await at('night');
  const night = await see();
  ok(
    'noon can be skipped, leads to the night, and that is remembered',
    night.left === 'night' && night.tale.jobs === 0 && night.q.includes('q=low'),
    night.q,
  );
  // The hangman, and home on foot
  await says();
  await p.keyboard.down('KeyD');
  await p.waitForTimeout(500);
  const held = await p.evaluate(() => [lab.hero.wish.length(), getComputedStyle(document.querySelector('#skills')).display]);
  await p.keyboard.up('KeyD');
  ok('while he speaks she stays, and her skills are out of the way', held[0] === 0 && held[1] === 'none', held.join());
  const heard = await hear('KeyE');
  await says();
  heard.push(...(await hear('Enter')));
  ok('E and Enter go on', heard.join() === 'dead,loose,tied,sun,knives,home', heard.join());
  await p.waitForFunction(() => !lab.world.bare, null, { timeout: PATIENCE });
  await p.evaluate(() => lab.hero.pos.set(5.5, 0, 4.2));
  await p.keyboard.down('KeyD');
  await p.keyboard.down('KeyS');
  await p.waitForFunction(() => document.querySelector('#use').textContent.includes('Go home'), null, { timeout: PATIENCE });
  await p.keyboard.up('KeyD');
  await p.keyboard.up('KeyS');
  await p.keyboard.press('KeyE');
  await at('den');
  // Written on black: it waits as well
  const house = await see();
  await p.waitForTimeout(400);
  ok(
    'what is written on black waits too',
    house.dark === 1 && /hangman/.test(house.read) && /Continue/.test(house.read) && (await see()).dark === 1,
    house.read,
  );
  await p.keyboard.press('KeyE');
  await says();
  ok('they tell her what there is to do', (await hear('Space')).join() === 'lives,job,beast,cup');
  // Straight out again, without the cup
  await p.waitForFunction(() => document.querySelector('#use').textContent.includes('Go out'), null, { timeout: PATIENCE });
  await p.keyboard.press('KeyE');
  await at('grave');
  const slip = await see();
  ok('on the way out she reads the slip on black', slip.dark === 1 && slip.read.includes('beast'), slip.read);
  await p.keyboard.press('KeyE');
  await p.waitForFunction(() => +document.querySelector('#veil').style.opacity === 0, null, { timeout: PATIENCE });
  const grave = await see();
  ok('she has gone out once, and hungry', grave.tale.jobs === 1 && grave.tale.fed === 0 && !grave.read, JSON.stringify(grave.tale));
  // Back to the menu, and on from there
  await p.keyboard.press('Escape');
  await p.click('#menu nav button:nth-child(3)');
  await p.waitForFunction(() => !location.search.includes('chapter') && window.ready, null, { timeout: PATIENCE });
  await p.click('#menu nav button:nth-child(1)');
  await at('grave');
  ok('it goes on where it was left', (await see()).tale.jobs === 1);
};
