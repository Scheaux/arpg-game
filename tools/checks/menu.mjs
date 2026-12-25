// The main menu, and the one behind Esc: where they lead, that settings stay, and that the game stands still behind them.
import { PATIENCE } from '../browser.mjs';
export const drive = async ({ open, ok }) => {
  const p = await open('?q=low&blind', 900, 600),
    ready = f => p.waitForFunction(f, null, { timeout: PATIENCE }),
    names = () => p.evaluate(() => [...document.querySelectorAll('#menu nav button')].map(b => b.textContent)),
    on = () => p.evaluate(() => document.activeElement?.textContent),
    pick = async name => {
      for (let i = 0; i < 6 && (await on()) !== name; i++) await p.keyboard.press('ArrowDown');
      await p.keyboard.press('Enter');
    },
    see = () =>
      p.evaluate(() => ({
        menu: !document.querySelector('#menu').hidden,
        bench: !!document.querySelector('#panel').offsetParent,
        skills: !!document.querySelector('#skills').offsetParent,
        time: lab.world.time,
        q: location.search,
        history: history.length,
      })),
    kept = () => p.evaluate(() => [localStorage.getItem('chapter'), localStorage.getItem('dialogue'), localStorage.getItem('gore')]);
  const first = await see();
  ok('the plain address is the main menu, and nothing but that', first.menu && !first.bench && !first.skills);
  ok(
    'it offers the story, the test room, settings and the way out',
    (await names()).join() === 'Start the story,Test room,Settings,Exit',
    (await names()).join(),
  );
  await p.waitForTimeout(600);
  ok('she breathes behind it', (await see()).time > first.time);
  await p.keyboard.press('Escape');
  ok('there is nothing behind it to go back to', (await see()).menu);
  // Settings, with the mouse
  await pick('Settings');
  ok(
    'graphics, dialogue, gore, sound and the keys are in the settings',
    await p.evaluate(
      () =>
        ['quality', 'dialogue', 'gore', 'volume'].every(id => document.getElementById(id).offsetParent) &&
        document.querySelectorAll('#settings dt').length >= 8,
    ),
  );
  await p.click('#dialogue [data-v=go]');
  await p.click('#gore [data-v=blood]');
  ok('what is set there counts at once', await p.evaluate(() => lab.world.gore === 1 && !lab.stage.waits));
  await p.keyboard.press('Escape');
  ok(
    'Esc puts the settings away and leaves the menu',
    await p.evaluate(() => document.querySelector('#settings').hidden && !document.querySelector('#menu').hidden),
  );
  // The test room: two places, one heroine, no moon to turn
  await pick('Test room');
  await ready(() => location.search.includes('look=room') && window.ready);
  const room = await see();
  ok(
    'the test room is ready to play',
    !room.menu && room.bench && room.skills && (await p.evaluate(() => lab.ui.mode === 'play')) && room.q.includes('q=low'),
    room.q,
  );
  ok(
    'it has two places, and one of them is where she is',
    await p.evaluate(
      () =>
        [...document.querySelectorAll('#look button')]
          .map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '!' : ''))
          .join() === 'Church,Test room!',
    ),
  );
  ok('neither heroines nor moonlight are for choosing', await p.evaluate(() => !document.querySelector('#hero, #mood, #moon, #dark')));
  ok('settings go along', (await p.evaluate(() => lab.world.gore === 1)) && (await kept())[1] === 'go', (await kept()).join());
  await p.keyboard.press('Escape');
  const at = (await see()).time;
  await p.keyboard.down('KeyD');
  await p.waitForTimeout(400);
  const still = await see();
  await p.keyboard.up('KeyD');
  ok(
    'Esc stops the game and brings its menu',
    still.menu && still.time === at && (await names()).join() === 'Go on,Settings,Main menu,Exit',
    (await names()).join(),
  );
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  const goes = await see();
  ok('Esc again goes on', !goes.menu && goes.time > at);
  await p.keyboard.press('Escape');
  await pick('Main menu');
  await ready(() => !location.search.includes('look') && window.ready);
  // The story
  await pick('Start the story');
  await ready(() => location.search.includes('chapter=noon') && window.ready);
  ok('the story begins at noon, without the workbench', (await kept())[0] === 'noon' && !(await see()).bench);
  await p.keyboard.press('Escape');
  await pick('Main menu');
  await ready(() => !location.search.includes('chapter') && window.ready);
  ok('and can be continued from the menu', (await names()).slice(0, 2).join() === 'Continue,New story', (await names()).join());
  await pick('New story');
  const asks = await on();
  await p.keyboard.press('ArrowUp');
  ok(
    'a new one asks before it forgets the old one',
    /Forget/.test(asks) && (await kept())[0] === 'noon' && (await names())[1] === 'New story',
    asks,
  );
  const end = await see();
  ok(
    'no page is left behind on the way, or the game could not close its window',
    end.history === first.history,
    `${first.history}, ${end.history}`,
  );
  // Out: the window closes, or says that it may be closed
  await pick('Exit');
  const over = await Promise.race([
    p.waitForEvent('close', { timeout: PATIENCE }).then(() => 'closed'),
    p.waitForFunction(() => !document.querySelector('#bye').hidden, null, { timeout: PATIENCE }).then(() => 'says so'),
  ]).catch(e => e.message);
  let quiet = true;
  if (over === 'says so')
    quiet = await p.evaluate(async () => {
      const t = lab.world.time;
      await new Promise(r => setTimeout(r, 300));
      return lab.world.time === t;
    });
  ok('Exit ends it', ['closed', 'says so'].includes(over) && quiet, over);
};
