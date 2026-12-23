// Records the skill as a GIF, frame by frame, so it is perfectly smooth. node tools/gif.mjs [view] [speed] [out]   (dev server must run)
import { chromium } from 'playwright'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const [view = 'close', speed = '1', out = `media/impale-${view}.gif`] = process.argv.slice(2), W = +(process.env.W ?? 800), H = Math.round(W * 9 / 16), DELAY = 3, dir = `.shots/gif-${view}-${speed}-${process.pid}`; // GIF delays are whole 1/100 s: 3 = 33 fps
fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync('media', { recursive: true });
const b = await chromium.launch({ channel: 'chromium', headless: true, env: { ...process.env, MESA_VK_DEVICE_SELECT: process.env.GPU ?? '1002:73df!' }, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5 }); await p.goto('http://localhost:5173/?test'); await p.waitForFunction('window.ready', null, { timeout: 40000 }); await p.addStyleTag({ content: '#panel{display:none}' });
  const from = +(process.env.FROM ?? 0), to = +(process.env.TO ?? 2.75), n = Math.round((to - from) / (+speed * DELAY / 100));
  await p.evaluate(([v, t]) => { lab.ui.view = v; lab.seek(t); }, [view, from]); let done = 0;
  for (let i = 0; i < n; i++) { const steps = Math.round(i * +speed * DELAY / 100 * 120) - done; done += steps; await p.evaluate(async s => { if (s) lab.step(s); lab.draw(); lab.ui.update(60, lab.enemies[0]); await new Promise(requestAnimationFrame); lab.draw(); await new Promise(requestAnimationFrame); }, steps); await p.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.png` }); }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(100 / DELAY), '-i', `${dir}/%04d.png`, '-filter_complex', `scale=${W}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`, '-loop', '0', out]);
  console.log(out, n, 'frames', (n * DELAY / 100).toFixed(2) + ' s', (fs.statSync(out).size / 1048576).toFixed(1) + ' MB');
} finally { await b.close(); fs.rmSync(dir, { recursive: true, force: true }); }
