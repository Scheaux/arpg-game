// Cuts, levels and packs the sounds. node tools/build-sounds.mjs   (needs ffmpeg)
//   assets-src/sounds/<author>/   the originals, all CC0, listed in SOURCES
//   public/assets/sound/*.ogg     Opus, mono, 48 kHz: one file for every version of a sound
//   src/sound/files.json          which versions there are, how long each is and when it is loudest
// How loud and how high each one is played, and at what, is not decided here but in src/sound/sounds.ts.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const IN = 'assets-src/sounds/',
  OUT = 'public/assets/sound/',
  RATE = 48000,
  WINDOW = RATE / 500;

const used = new Set();
/** Where everything is from. A folder that is not in here, or not CC0, stops the script. */
const SOURCES = {
  qubodup: { by: 'qubodup', page: 'https://opengameart.org/content/impact', licence: 'CC0' },
  independent: { by: 'Independent.nu', page: 'https://opengameart.org/content/2-wooden-squish-splatter-sequences', licence: 'CC0' },
  ezduzziteh: { by: 'EZduzziteh', page: 'https://opengameart.org/content/squish-sounds-effects', licence: 'CC0' },
  rubberduck: {
    by: 'rubberduck',
    page: 'https://opengameart.org/content/80-cc0-rpg-sfx and https://opengameart.org/content/100-cc0-sfx (100_...)',
    licence: 'CC0',
  },
  kenney: { by: 'Kenney', page: 'https://opengameart.org/content/50-rpg-sound-effects', licence: 'CC0' },
  artisticdude: { by: 'artisticdude', page: 'https://opengameart.org/content/zombies-sound-pack', licence: 'CC0' },
  fantozzi: { by: 'Fantozzi', page: 'https://opengameart.org/content/fantozzis-footsteps-grasssand-stone', licence: 'CC0' },
  wind: { by: 'Luke.RUSTLTD', page: 'https://opengameart.org/content/wind1 (20 and 27 s of it)', licence: 'CC0' },
  fire: {
    by: 'PagDev and AntumDeluge',
    page: 'https://opengameart.org/content/fireplace-sound-loop (14 s of it) and https://opengameart.org/content/fire-crackling',
    licence: 'CC0',
  },
  chain: { by: 'bart', page: 'https://opengameart.org/content/chain-winch-sounds', licence: 'CC0' },
  crows: {
    by: 'fvcalderan and zeroisnotnull',
    page: 'https://opengameart.org/content/crow and https://opengameart.org/content/crow-caw',
    licence: 'CC0',
  },
  thebardofblasphemy: { by: 'thebardofblasphemy', page: 'https://opengameart.org/content/grunts-male-death-and-pain', licence: 'CC0' },
  darsycho: { by: 'Darsycho', page: 'https://opengameart.org/content/monster-snarls', licence: 'CC0' },
  starninjas: {
    by: 'StarNinjas',
    page: 'https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes and https://opengameart.org/content/crowd-shoutingspeaking-ambience',
    licence: 'CC0',
  },
  cicifyre: { by: 'cicifyre', page: 'https://opengameart.org/content/female-rpg-voice-starter-pack (type 3)', licence: 'CC0' },
};
/** Recorded sounds: file, and from where to where in seconds. */
const TAKEN = {
  // a blade through cloth
  slice: [
    ['rubberduck/blade_01.ogg', 0, 0.2],
    ['rubberduck/blade_03.ogg', 0.04, 0.26],
    ['kenney/knifeSlice.ogg', 0.2, 0.42],
    ['kenney/knifeSlice2.ogg', 0.21, 0.42],
    ['kenney/drawKnife1.ogg', 0.08, 0.27],
  ],
  // and into what is under it
  meat: [
    ['qubodup/qubodupImpactMeat01.flac', 0.05, 0.3],
    ['qubodup/qubodupImpactMeat01.flac', 0.145, 0.38],
    ['qubodup/qubodupImpactMeat02.flac', 0, 0.26],
    ['qubodup/qubodupImpactMeat02.flac', 0.075, 0.32],
    ['rubberduck/100_slam_05.ogg', 0.01, 0.28],
    ['kenney/chop.ogg', 0.04, 0.23],
  ],
  wet: [
    ['ezduzziteh/squish_01_0.mp3', 0, 0.4],
    ['ezduzziteh/squish_02.mp3', 0, 0.4],
    ['ezduzziteh/squish_03.mp3', 0, 0.4],
    ['ezduzziteh/squish_04.mp3', 0, 0.4],
    ['ezduzziteh/squish_05.mp3', 0.01, 0.34],
  ],
  // bones: the hard starts of long recordings
  crack: [
    ['independent/crack12.mp3.flac', 0.15, 0.6],
    ['independent/crack12.mp3.flac', 0.88, 1.2],
    ['independent/crack12.mp3.flac', 1.54, 2.05],
    ['independent/crack12.mp3.flac', 4.42, 4.9],
    ['independent/crack12.mp3.flac', 5.71, 6.06],
    ['independent/crack11.mp3.flac', 1.8, 2.24],
    ['independent/crack11.mp3.flac', 4.68, 5.15],
  ],
  // metal on stone
  clink: [
    ['rubberduck/metal_01.ogg', 0.2, 0.56],
    ['rubberduck/100_metal_02.ogg', 0, 0.29],
    ['rubberduck/100_metal_11.ogg', 0.05, 0.4],
    ['qubodup/qubodupImpactMetal.flac', 0, 0.4],
    ['rubberduck/item_stone_02.ogg', 0.01, 0.28],
  ],
  // something dull on leather
  thud: [
    ['rubberduck/100_hit_02.ogg', 0.02, 0.3],
    ['rubberduck/100_hit_03.ogg', 0, 0.34],
    ['rubberduck/100_hit_04.ogg', 0.055, 0.4],
    ['rubberduck/100_slam_04.ogg', 0.015, 0.29],
    ['kenney/dropLeather.ogg', 0.06, 0.34],
  ],
  // her breath when something hits her
  breath: [
    ['cicifyre/damaged1.wav', 0, 0.46],
    ['cicifyre/damaged2.wav', 0, 0.38],
    ['cicifyre/damaged3.wav', 0, 0.38],
    ['cicifyre/attack1.wav', 0, 0.29],
  ],
  // feet: her soft soles on stone and on earth, and somebody heavy without shoes
  stone: ['L1', 'R1', 'L2', 'R2', 'L3', 'R3'].map(n => [`fantozzi/Fantozzi-Stone${n}.flac`, 0, 0.3]),
  earth: ['L1', 'R1', 'L2', 'R2', 'L3', 'R3'].map(n => [`fantozzi/Fantozzi-Sand${n}.flac`, 0, 0.4]),
  sole: ['00', '01', '02', '03', '07', '08'].map(n => [`kenney/footstep${n}.ogg`, 0, 0.25]),
  // a thrall's voice: before he comes, before he strikes, when he is hit, and the last time
  groan: [16, 17, 18, 19, 1].map(n => [`artisticdude/zombie-${n}.flac`, 0, 1.6]),
  rasp: [9, 10, 12, 13].map(n => [`artisticdude/zombie-${n}.flac`, 0, 0.62]),
  grunt: [3, 5, 7, 11, 24].map(n => [`artisticdude/zombie-${n}.flac`, 0, 0.38]),
  die: [4, 8, 15, 20, 21].map(n => [`artisticdude/zombie-${n}.flac`, 0, 1.1]),
  cloth: [1, 2, 3, 4].map(n => [`kenney/cloth${n}.ogg`, 0, 0.5]),
  // somebody who is alive: before he strikes, when he is hit, and the last time
  huff: [
    [38.84, 39.35],
    [40.42, 41],
    [42.87, 43.35],
    [17.47, 18],
  ].map(([a, b]) => ['thebardofblasphemy/grunts.flac', a, b]),
  ugh: [
    [6.94, 7.36],
    [8.35, 8.95],
    [29.85, 30.3],
    [31.52, 32.1],
    [20.35, 20.9],
    [27.58, 28.2],
  ].map(([a, b]) => ['thebardofblasphemy/grunts.flac', a, b]),
  yell: [
    [0.49, 1.85],
    [3.95, 5.7],
    [14.45, 16.1],
    [23.87, 25.6],
    [35.97, 37.3],
    [47.38, 48.8],
  ].map(([a, b]) => ['thebardofblasphemy/grunts.flac', a, b]),
  // steel on steel
  clash: [1, 2, 3, 4, 5, 6].map(n => [`starninjas/sword_clash.${n}.ogg`, 0, 0.75]),
  // a beast: when it comes or is hit, before it strikes, and the last time
  snarl: [
    [0.06, 0.9],
    [1.62, 2.5],
    [6.74, 7.5],
    [12.61, 13.5],
  ].map(([a, b]) => ['darsycho/attack.ogg', a, b]),
  bark: [
    [3.4, 4.1],
    [5.18, 5.9],
    [8.76, 9.4],
    [10.57, 11.2],
  ].map(([a, b]) => ['darsycho/attack.ogg', a, b]),
  howl: [
    [0.15, 2.4],
    [4.94, 7.2],
    [9.72, 11.9],
  ].map(([a, b]) => ['darsycho/snarls.ogg', a, b]),
  // a skull on stone
  knock: [1, 2, 3].map(n => [`rubberduck/wood_0${n}.ogg`, 0, 0.3]),
  // far away
  crow: [
    ['crows/crow_0.ogg', 0, 0.6],
    ['crows/crow_0.ogg', 0, 0.29],
    ['crows/crow_caw.flac', 0, 0.55],
  ],
  chain: [
    ['chain/winch7.flac', 0, 1.2],
    ['chain/winch7.flac', 0.72, 1.83],
    ['chain/winch8.flac', 0.4, 2],
    ['chain/winch8.flac', 1.35, 2.55],
  ],
  door: [
    ['kenney/doorClose_4.ogg', 0, 0.6],
    ['kenney/doorOpen_1.ogg', 0, 0.92],
    ['kenney/doorOpen_2.ogg', 0, 1.41],
    ['kenney/creak1.ogg', 0, 0.66],
  ],
  rubble: [1, 2, 3].map(n => [`rubberduck/stones_0${n}.ogg`, 0, 1.2]),
};

/** How fast these die away, s. Long recordings cut short would otherwise be a block of noise with no hit in it. */
const DIES = { slice: 0.09, meat: 0.12, crack: 0.085, wet: 0.16 };

/** The same numbers every time. */
const random = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
/**
 * A blade through the air: noise through a filter that opens as the blade gets faster. The packs only had hums and scraping metal.
 * peak: s until it is loudest, after: s it takes to die down, low and high: Hz the filter moves between, body: how much deeper noise is under it
 */
const whoosh = (peak, after, low, high, body) => i => {
  const r = random(1000 + i * 77 + Math.round(high)),
    k = 1 + (i - 1.5) * 0.07,
    n = Math.round((peak + after * 3.2) * RATE),
    a = new Float32Array(n),
    shape = new Float32Array(n);
  let [l1, b1, l2, b2] = [0, 0, 0, 0];
  for (let j = 0; j < n; j++) {
    const t = j / RATE,
      x = t < peak ? (t - peak) / (peak * 0.42) : (t - peak) / (after * 1.15),
      fast = Math.exp(-0.5 * x * x),
      f = low + (high * k - low) * fast ** 1.4,
      noise = r() * 2 - 1;
    // two filters in a row, the second takes what the first lets through
    const c = 2 * Math.sin((Math.PI * f) / RATE);
    l1 += c * b1;
    b1 += c * (noise - l1 - 0.9 * b1);
    l2 += c * b2;
    b2 += c * (b1 - l2 - 0.9 * b2);
    a[j] = b2 + l2 * body;
    shape[j] = Math.exp(-Math.abs(x) * 1.15); // to a point and down again
  }
  // Noise is louder now and then by chance. Evened out first, it is loudest where the blade is fastest and nowhere else
  const w = Math.round(RATE * 0.02);
  let sum = a.slice(0, w).reduce((q, x) => q + x * x, 0);
  const even = a.map((_, j) => {
    sum += (a[j + w] ?? 0) ** 2 - (a[j - w - 1] ?? 0) ** 2;
    return Math.sqrt(Math.max(sum, 0) / (2 * w)) + 1e-5;
  });
  return a.map((x, j) => (x / even[j]) * shape[j]);
};
/** Weight: a tone that falls from one pitch to another within a moment, pushed until it can be heard on small speakers as well. */
const thump = (from, to, fall, last, drive) => i => {
  const r = random(500 + i),
    k = 1 + (i - 1) * 0.08,
    n = Math.round(last * 5 * RATE),
    a = new Float32Array(n);
  let p = 0,
    low = 0;
  for (let j = 0; j < n; j++) {
    const t = j / RATE;
    p += (2 * Math.PI * (to + (from - to) * Math.exp(-t / fall)) * k) / RATE;
    low += 0.08 * (r() * 2 - 1 - low);
    a[j] = Math.tanh(drive * Math.sin(p) * Math.exp(-t / last)) * 0.8 + low * Math.exp(-t / 0.018) * 5;
  }
  return a;
};
/** Sounds made here: how many versions, and how. */
const MADE = {
  quick: [4, whoosh(0.085, 0.045, 500, 2300, 0.2)], // the rising cut
  flat: [4, whoosh(0.1, 0.06, 380, 1700, 0.35)],
  heavy: [4, whoosh(0.17, 0.085, 220, 1100, 0.6)], // the leaping one
  arm: [4, whoosh(0.13, 0.09, 130, 420, 0.8)], // a thrall's arm
  thump: [3, thump(210, 84, 0.02, 0.055, 5)],
  boom: [3, thump(170, 52, 0.045, 0.13, 6)],
  // a church bell, far off: what it is made of does not fit together, which is why it sounds like a bell
  bell: [
    3,
    i => {
      const n = Math.round(3.4 * RATE),
        a = new Float32Array(n);
      for (const [f, k, last] of [
        [0.5, 0.5, 2.6],
        [1, 0.9, 1.7],
        [1.19, 0.7, 1.3],
        [1.5, 0.35, 0.9],
        [2, 0.8, 0.8],
        [2.74, 0.3, 0.4],
        [3.76, 0.2, 0.25],
      ])
        for (let j = 0; j < n; j++) a[j] += k * Math.sin((2 * Math.PI * 214 * (1 - i * 0.06) * f * j) / RATE) * Math.exp(-j / RATE / last);
      return a;
    },
  ],
  // her heart: two beats
  heart: [
    3,
    i => {
      const a = thump(88, 58, 0.03, 0.05, 2.5)(i),
        b = thump(76, 52, 0.03, 0.06, 2.5)(i),
        out = new Float32Array(Math.round(0.26 * RATE) + b.length);
      a.forEach((x, j) => (out[j] += x));
      b.forEach((x, j) => (out[j + Math.round(0.26 * RATE)] += x * 0.7));
      return out;
    },
  ],
};
/** What goes on without an end. s each of them lasts: different, so that they never line up. */
const LOOPS = {
  crowd: [[21, () => read('starninjas/crowd_shouting.ogg')]],
  wind: [
    [19, () => read('wind/wind1_5s.flac')],
    [26, () => read('wind/wind2_28s.flac')],
  ],
  fire: [
    [
      13,
      // the steady one has hardly any crackling, the short one would repeat every three seconds: bits of it are strewn over the other
      () => {
        const a = read('fire/fire_0s.flac'),
          c = read('fire/fire-1.ogg'),
          r = random(77);
        let low = 0;
        const bits = c.map(x => x - (low += 0.06 * (x - low)));
        const k = 0.05 / loud(a);
        for (let i = 0; i < a.length; i++) a[i] *= k;
        const g = 0.045 / loud(bits);
        for (let n = 0; n < 34; n++) {
          const l = Math.round((0.12 + r() * 0.3) * RATE),
            from = Math.floor(r() * (bits.length - l)),
            to = Math.floor(r() * (a.length - l)),
            v = g * (0.35 + r());
          for (let i = 0; i < l; i++) a[to + i] += bits[from + i] * v * Math.sin((Math.PI * i) / l) ** 0.5;
        }
        return a;
      },
    ],
  ],
};
/** s of the loop that are there twice, before its beginning and after its end: what the packing does to the ends of a file is never heard. Sound.ts has the same number. */
const SPARE = 0.1;

const loud = a => Math.sqrt(a.reduce((q, x) => q + x * x, 0) / a.length);
const ff = (args, input) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 });
  if (r.error || r.status) throw new Error('ffmpeg: ' + (r.error?.message ?? r.stderr));
  return r.stdout;
};
/** Both sides are averaged and not added, which would push loud files over the limit. */
const read = f => {
  used.add(f);
  const b = ff(['-i', IN + f, '-ac', '2', '-ar', String(RATE), '-f', 'f32le', '-']),
    s = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  return Float32Array.from({ length: s.length / 2 }, (_, i) => (s[i * 2] + s[i * 2 + 1]) / 2);
};
/** Loudness in steps of 2 ms. */
const levels = a =>
  Array.from({ length: Math.ceil(a.length / WINDOW) }, (_, i) => {
    const s = a.subarray(i * WINDOW, (i + 1) * WINDOW);
    return Math.sqrt(s.reduce((q, x) => q + x * x, 0) / s.length);
  });
/** The loudest 50 ms: when their middle is, and how loud they are. */
const loudest = e =>
  e.reduce(
    (best, _, i) => {
      const w = e.slice(i, i + 25),
        x = Math.sqrt(w.reduce((q, y) => q + y * y, 0) / 25);
      return x > best.loud ? { loud: x, at: (i + w.length / 2) / 500 } : best;
    },
    { loud: 0, at: 0 },
  );
/** Starts at once, fades out, and is as loud as all others: -16 dB in its loudest 50 ms, no peak over -1 dB. */
function finish(a) {
  const top = a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  a = a.slice(Math.max(0, a.findIndex(x => Math.abs(x) > top * 0.02) - 24));
  const out = Math.min(a.length * 0.4, RATE * 0.09);
  for (let i = 0; i < 24; i++) a[i] *= i / 24;
  for (let i = 0; i < out; i++) a[a.length - 1 - i] *= (i / out) ** 1.5;
  const k = Math.min(10 ** (-16 / 20) / loudest(levels(a)).loud, 10 ** (-1 / 20) / top);
  return a.map(x => x * k);
}

for (const f of fs.readdirSync(IN, { withFileTypes: true }))
  if (f.isDirectory() && SOURCES[f.name]?.licence !== 'CC0') throw new Error(`${IN}${f.name} is not listed as CC0 in SOURCES`);
fs.mkdirSync(OUT, { recursive: true });
const files = {};
let total = 0;
const pack = (name, i, a, whole = false) => {
  if (!whole) a = finish(a);
  const e = levels(a),
    f = `${name}${i + 1}.ogg`;
  ff(
    [
      '-f',
      'f32le',
      '-ar',
      String(RATE),
      '-ac',
      '1',
      '-i',
      '-',
      '-c:a',
      'libopus',
      '-b:a',
      '64k',
      '-fflags',
      '+bitexact',
      '-flags',
      '+bitexact',
      OUT + f,
    ],
    Buffer.from(a.buffer),
  );
  (files[name] ??= []).push({ file: f, long: +(a.length / RATE).toFixed(3), peak: +loudest(e).at.toFixed(3) });
  total += fs.statSync(OUT + f).size;
};
for (const [name, list] of Object.entries(TAKEN))
  list.forEach(([f, from, to], i) => {
    const a = read(f).slice(from * RATE, to * RATE);
    if (DIES[name]) for (let j = 0; j < a.length; j++) a[j] *= Math.exp(-j / RATE / DIES[name]);
    pack(name, i, a);
  });
for (const [name, [n, make]] of Object.entries(MADE)) for (let i = 0; i < n; i++) pack(name, i, make(i));
for (const [name, list] of Object.entries(LOOPS))
  list.forEach(([last, make], i) => {
    const a = make(),
      n = last * RATE,
      over = Math.min(a.length - n, RATE),
      out = new Float32Array(n + 2 * SPARE * RATE),
      ring = new Float32Array(n);
    // what comes after the end fades out over the beginning
    for (let j = 0; j < n; j++) {
      const k = Math.min(1, j / over) * (Math.PI / 2);
      ring[j] = a[j] * Math.sin(k) + (j < over ? a[n + j] * Math.cos(k) : 0);
    }
    const g = Math.min(10 ** (-22 / 20) / loud(ring), 0.89 / ring.reduce((m, x) => Math.max(m, Math.abs(x)), 0));
    for (let j = 0; j < out.length; j++) out[j] = ring[(j - SPARE * RATE + n) % n] * g;
    pack(name, i, out, true);
  });
for (const d of Object.keys(SOURCES))
  for (const f of fs.readdirSync(IN + d)) if (!used.has(`${d}/${f}`)) console.log(`not used: ${d}/${f}`);

// Not emptied beforehand: a dev server that is running would lose sight of the files
for (const f of fs.readdirSync(OUT))
  if (
    !Object.values(files)
      .flat()
      .some(x => x.file === f)
  )
    fs.rmSync(OUT + f);
const line = x => `    { "file": "${x.file}", "long": ${x.long}, "peak": ${x.peak} }`,
  lines = Object.entries(files).map(([n, l]) => `  "${n}": [\n${l.map(line).join(',\n')}\n  ]`);
fs.writeFileSync('src/sound/files.json', `{\n${lines.join(',\n')}\n}\n`);
fs.writeFileSync(
  IN + 'SOURCES.md',
  '# Where the sounds are from\n\nWritten by `tools/build-sounds.mjs`. All of them are CC0: free to use, change and pass on, without having to name anybody. Thank you anyway.\n\n| Folder | By | Page |\n|---|---|---|\n' +
    Object.entries(SOURCES)
      .map(([d, s]) => `| \`${d}\` | ${s.by} | ${s.page} |\n`)
      .join('') +
    `\nMade by the script itself: ${Object.keys(MADE).join(', ')}.\n`,
);
for (const [n, l] of Object.entries(files))
  console.log(n.padEnd(8), l.map(x => `${x.long.toFixed(2)} s, loudest at ${(x.peak * 1000).toFixed(0)} ms`).join(' | '));
console.log(`${Object.values(files).flat().length} files, ${(total / 1024).toFixed(0)} kB`);
