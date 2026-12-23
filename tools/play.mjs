// Opens the game in its own browser window on the fastest graphics chip. On laptops with two chips the browser usually sits on the slow one.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
const url = 'http://localhost:5173/' + (process.argv[2] ?? ''), read = f => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return ''; } }, up = () => fetch('http://localhost:5173/').then(r => r.ok, () => false);
const cards = fs.existsSync('/sys/class/drm') ? fs.readdirSync('/sys/class/drm').filter(c => /^card\d+$/.test(c)).map(c => { const d = `/sys/class/drm/${c}/device/`; return { id: `${read(d + 'vendor').slice(2)}:${read(d + 'device').slice(2)}`, vram: +read(d + 'mem_info_vram_total') || 0, node: fs.existsSync(d + 'drm') && fs.readdirSync(d + 'drm').find(n => n.startsWith('renderD')) }; }).sort((a, b) => b.vram - a.vram) : [];
// Drawing and picture memory must be on the same chip, or the picture comes out scrambled. DRI_PRIME must stay unset: it swaps the chips a second time.
const two = cards.length > 1 && cards[0].vram > 0, env = two ? { MESA_VK_DEVICE_SELECT: cards[0].id + '!' } : {}; delete process.env.DRI_PRIME;
// Chromium's own Vulkan mode does not support Wayland, and X11 needs it for WebGPU
const flags = [...(two && cards[0].node ? ['--render-node-override=/dev/dri/' + cards[0].node] : []), ...(process.env.WAYLAND_DISPLAY ? [] : ['--enable-features=Vulkan', '--use-angle=vulkan']), '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--no-first-run', '--no-default-browser-check', '--window-size=1600,900', '--app=' + url, ...process.argv.slice(3)];
const has = (c, a) => spawnSync(c, a, { stdio: 'ignore' }).status === 0; let run;
for (const id of ['com.brave.Browser', 'org.chromium.Chromium', 'com.google.Chrome']) if (!run && has('flatpak', ['info', id])) run = ['flatpak', ['run', ...Object.entries(env).map(([k, v]) => `--env=${k}=${v}`), id, `--user-data-dir=${os.homedir()}/.var/app/${id}/data/arpg-play`, ...flags]];
for (const c of ['brave', 'brave-browser', 'chromium', 'chromium-browser', 'google-chrome']) if (!run && has('which', [c])) run = [c, [`--user-data-dir=${os.homedir()}/.cache/arpg-play`, ...flags]];
if (!run) { console.error('No Chromium-based browser found. Open ' + url + ' yourself.'); process.exit(1); }
let server; if (!await up()) { console.log('Starting the dev server...'); server = spawn('npx', ['vite'], { stdio: 'inherit' }); for (let i = 0; i < 60 && !await up(); i++) await new Promise(r => setTimeout(r, 250)); }
console.log(env.MESA_VK_DEVICE_SELECT ? `Opening on graphics chip ${cards[0].id} (${Math.round(cards[0].vram / 2 ** 30)} GB)` : 'Opening on the default graphics chip'); console.log('Close the game window to finish.');
const b = spawn(run[0], run[1], { stdio: 'ignore', env: { ...process.env, ...env } }); b.on('exit', c => { server?.kill(); process.exit(c ?? 0); });
