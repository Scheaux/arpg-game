// Frame sheets from the running game. node tools/shots.mjs '[{"out":"a","view":"close","t":[0,.1],"cols":4,"w":480,"h":300}]'
// Each job: out (file in .shots/), t (seconds after Q is pressed), view (game, close, side, back), q (more of the address, like "&look=castle"), js (runs on the page after each seek: how to show anything that is not on the timeline)
import fs from 'node:fs'; import { PATIENCE, base, launch, serve, soft } from './browser.mjs';
const jobs = JSON.parse(process.argv[2]), url = process.env.URL ?? base + (soft ? '?test&q=low' : '?test'); fs.mkdirSync('.shots', { recursive: true });
await serve(); const b = await launch(), todo = [...jobs];
const draw = async j => {
  const w = j.w ?? 480, h = j.h ?? 300, p = await b.newPage({ viewport: { width: w, height: h } }), seen = new Set();
  const log = m => { if (!seen.has(m) && seen.size < 12) { seen.add(m); console.log(`[${j.out}]`, m.slice(0, 700)); } };
  p.on('console', m => ['error', 'warning'].includes(m.type()) && log(m.text())); p.on('pageerror', e => log('PAGEERROR ' + e.stack));
  const broken = new Promise((_, no) => { p.on('pageerror', e => no(new Error('page failed: ' + e.message))); p.on('response', r => r.status() >= 400 && no(new Error(r.status() + ' ' + r.url()))); }); broken.catch(() => {}); // stop at once instead of waiting out the timeout
  await p.goto(url + (j.q ?? '')); await Promise.race([p.waitForFunction('window.ready', null, { timeout: PATIENCE }), broken]);
  if (!j.ui) await p.addStyleTag({ content: '#panel,#top{display:none}' });
  const imgs = [];
  for (const t of j.t) { await p.evaluate(async ([t, v, js]) => { lab.ui.view = v; lab.seek(t); if (js) new Function(js)(); for (let i = 0; i < 2; i++) { lab.draw(); await new Promise(requestAnimationFrame); } lab.ui.update(60, lab.enemies[0]); }, [t, j.view ?? 'close', j.js]); imgs.push((await p.screenshot()).toString('base64')); }
  const cols = Math.min(j.cols ?? 4, imgs.length), s = await b.newPage({ viewport: { width: cols * w, height: Math.ceil(imgs.length / cols) * h } });
  await s.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px)">` + imgs.map((x, i) => `<div style="position:relative;height:${h}px"><img src="data:image/png;base64,${x}"><b style="position:absolute;left:6px;top:4px;font:13px monospace;color:#fd8">${j.plain ? '' : j.t[i].toFixed(3)}</b></div>`).join('')); await s.screenshot({ path: `.shots/${j.out}.png` }); await p.close(); await s.close(); console.log(`.shots/${j.out}.png`);
};
await Promise.all(Array.from({ length: soft ? 2 : jobs.length }, async () => { while (todo.length) await draw(todo.shift()); })); await b.close(); process.exit(0); // the processor draws two sheets at a time

