// The one place where checks and pictures get their browser and dev server.
// With a graphics card the game runs on it. Without one (cloud machines) the processor draws: WebGL only, and seconds per picture.
//   SOFT=1       draw with the processor although there is a graphics card, as a cloud machine would
//   CHROME_PATH  use this Chrome instead of the one from "npx playwright install chromium"
//   GPU          which graphics card, vendor:device! (default: the fast one of the laptop this was made on)
//   PORT         of the dev server, 5173 unless set. Started when nobody answers there
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url)), port = process.env.PORT ?? '5173';
const card = process.platform !== 'linux' || fs.existsSync('/dev/dri') && fs.readdirSync('/dev/dri').some(f => f.startsWith('renderD'));
export const soft = process.env.SOFT ? process.env.SOFT !== '0' : !card;
export const base = `http://localhost:${port}/`;
/** How long a page may take to get ready, in ms. */
export const PATIENCE = soft ? 240000 : 40000;

export function launch(...more) {
  const own = process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH) ? { executablePath: process.env.CHROME_PATH } : { channel: 'chromium' };
  if (soft) return chromium.launch({ ...own, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...more] });
  // Only the fast card is shown to the browser: with two of them headless Chromium scrambles captured frames
  return chromium.launch({ ...own, headless: true, env: { ...process.env, MESA_VK_DEVICE_SELECT: process.env.GPU ?? '1002:73df!' }, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist', ...more] });
}

const up = () => fetch(base).then(r => r.ok, () => false);
/** Uses the dev server that is running, or starts one that ends with this program. */
export async function serve() {
  if (await up()) return;
  const s = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', port, '--strictPort'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  s.unref(); process.on('exit', () => s.kill()); for (const n of ['SIGINT', 'SIGTERM']) process.on(n, () => process.exit(1));
  for (let i = 0; i < 120; i++) { if (await up()) return; if (s.exitCode !== null) break; await new Promise(r => setTimeout(r, 250)); }
  throw new Error('the dev server did not start');
}
