// Behaviour checks against the running game: every file in tools/checks/ is one subject on a page of its own.
//   node tools/check.mjs                 all of them
//   node tools/check.mjs slash blood     only these
// Starts the dev server if none is running. Without a graphics card (see browser.mjs) the pages run without drawing, one page draws,
// and what depends on speed is printed but not judged.
//
// A file in tools/checks/ exports either
//   page    more of the address: '' is the plain test room, '&look=castle&q=low' the castle
//   run     runs on that page, where window.lab is the game (see the end of src/main.ts), and returns what it measured
//   judge   (o, ok, fast, t, say) with o from run: ok(name, passed, detail) for each check, fast(...) for one that depends on speed,
//           say(...) for a line that is only information
//   alone   optional: runs on the same page once all other pages are done, to measure time. Its result is t
// or, to work the page from outside (real mouse and keys, pictures)
//   drive   ({ open, ok, fast, say, soft }) after everything else, or beside it with early = true
import fs from 'node:fs';
import os from 'node:os';
import { PATIENCE, base, launch, serve, soft } from './browser.mjs';

const dir = new URL('checks/', import.meta.url), all = fs.readdirSync(dir).filter(f => f.endsWith('.mjs')).map(f => f.slice(0, -4)).sort(), only = process.argv.slice(2);
const unknown = only.filter(n => !all.includes(n)); if (unknown.length) { console.log(`There is no ${unknown.join(', ')}. Checks: ${all.join(', ')}`); process.exit(1); }
const T0 = Date.now(), groups = await Promise.all(all.filter(n => !only.length || only.includes(n)).map(async name => ({ name, lines: [], pages: [], ...await import(new URL(name + '.mjs', dir)) })));
await serve();
const b = await launch(...(soft ? [] : ['--disable-gpu-vsync', '--disable-frame-rate-limit'])); let bad = 0, good = 0, skipped = 0;

const tools = g => {
  const say = (...x) => g.lines.push(x.join(' ')), ok = (n, c, d = '') => { say(c ? 'PASS' : 'FAIL', n, d); if (c) good++; else bad++; };
  const fast = (n, c, d = '') => { if (!soft) return ok(n, c, d); skipped++; say('SKIP', n, '(no graphics card)', d); };
  const open = async (q, w = 1920, h = 1080) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; g.pages.push(p);
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text()));
    await p.goto(base + q); await p.waitForFunction('window.ready', null, { timeout: PATIENCE }); return p;
  };
  return { ok, fast, open, say, soft };
};
/** Runs f for one subject. Whatever goes wrong in it is a failed check, not the end of the others. */
const guard = async (g, f) => { const t = Date.now(); g.t ??= tools(g); try { await f(g.t); } catch (e) { g.t.ok(g.name + ' ran to the end', false, e.message.slice(0, 400)); } g.ms = (g.ms ?? 0) + Date.now() - t; };
const finish = async g => {
  const errs = g.pages.flatMap(p => p.errs); g.t.ok(`${g.name}: no errors on the page`, !errs.length, errs.slice(0, 2).join(' | ')); for (const p of g.pages) await p.close();
  console.log(`\n${g.name} (${(g.ms / 1000).toFixed(0)} s)\n` + g.lines.join('\n'));
};

// Side by side first, as many as the machine can take, the longest first; then whatever needs it quiet, one at a time
const beside = groups.filter(g => g.run || g.early), wait = [...beside.filter(g => g.early), ...beside.filter(g => !g.early)], width = Math.max(2, Math.min(9, os.availableParallelism()));
await Promise.all(Array.from({ length: width }, async () => {
  while (wait.length) { const g = wait.shift(); await guard(g, async t => { if (g.early) return g.drive(t); const p = await t.open('?test' + g.page + (soft ? '&blind' : ''), 640, 400); g.o = await p.evaluate(g.run); if (!g.alone) g.judge(g.o, t.ok, t.fast, null, t.say); }); if (!g.alone) await finish(g); }
}));
for (const g of groups.filter(g => g.alone)) { if (g.o) await guard(g, async t => g.judge(g.o, t.ok, t.fast, await g.pages[0].evaluate(g.alone), t.say)); await finish(g); }
for (const g of groups.filter(g => g.drive && !g.early)) { await guard(g, t => g.drive(t)); await finish(g); }

console.log(`\n${good} passed, ${bad} failed${skipped ? `, ${skipped} skipped` : ''} in ${((Date.now() - T0) / 1000).toFixed(0)} s, ${soft ? 'without a graphics card' : 'on the graphics card'}`);
await b.close(); process.exit(bad ? 1 : 0);
