// npm start: runs the dev server and opens the game in Firefox, on the fastest graphics chip. An address can follow: npm start -- '?look=castle'
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
const url = 'http://localhost:5173/' + (process.argv[2] ?? ''), read = f => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return ''; } }, up = () => fetch('http://localhost:5173/').then(r => r.ok, () => false), has = (c, a) => spawnSync(c, a, { stdio: 'ignore' }).status === 0;
// Laptops with two chips: browsers take the slow one unless told otherwise. Firefox reads DRI_PRIME when it starts. (Chromium browsers draw a scrambled picture with it.)
const cards = fs.existsSync('/sys/class/drm') ? fs.readdirSync('/sys/class/drm').filter(c => /^card\d+$/.test(c)).map(c => { const d = `/sys/class/drm/${c}/device`; return { at: fs.realpathSync(d).split('/').pop(), vram: +read(d + '/mem_info_vram_total') || 0 }; }).sort((a, b) => b.vram - a.vram) : [];
const chip = cards.length > 1 && cards[0].vram ? 'pci-' + cards[0].at.replace(/[:.]/g, '_') : '';
const run = has('which', ['flatpak']) && has('flatpak', ['info', 'org.mozilla.firefox']) ? ['flatpak', ['run', ...(chip ? ['--env=DRI_PRIME=' + chip] : []), 'org.mozilla.firefox']] : has('which', ['firefox']) ? ['firefox', []] : null;
let server; if (!await up()) { server = spawn('npx', ['vite'], { stdio: 'inherit' }); server.on('exit', c => process.exit(c ?? 0)); for (let i = 0; i < 60 && !await up(); i++) await new Promise(r => setTimeout(r, 250)); }
if (!run) console.log('Firefox was not found. Open ' + url + ' yourself.');
else spawn(run[0], [...run[1], '--new-window', url], { stdio: 'ignore', detached: true, env: { ...process.env, ...(chip ? { DRI_PRIME: chip } : {}) } }).unref();
console.log(server ? 'Press Ctrl+C here to stop the server.' : 'The server was already running.');
