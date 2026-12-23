// sounds.html: listen to every sound without playing the game, and say which ones to throw out.
import FILES from './files.json';
import { Mixer } from './Sound';
import { SOUNDS } from './sounds';

/** What happens in the game when it is heard. */
const WHEN: Record<string, string> = {
  rising: 'First blow, through the air',
  flat: 'Second blow, through the air',
  leaping: 'Third blow, through the air: the heavy one',
  dash: 'Out of the teleport of Impale',
  slash: 'A blow hits, and he lives',
  sever: 'The killing blow goes through him',
  limb: 'An arm or a leg comes off',
  clink: 'A knife hits stone',
  swipe: "A thrall's arm comes at her",
  hurt: 'It hits her',
};
/** Blows as they follow each other: what, and when, in s */
const COMBOS: Record<string, [string, number, number?][]> = {
  'Three blows, the last one kills': [
    ['rising', 0, 0.155],
    ['slash', 0.155],
    ['flat', 0.31, 0.175],
    ['slash', 0.485],
    ['leaping', 0.67, 0.482],
    ['slash', 1.152],
    ['sever', 1.16],
  ],
  'The same, but he is not there': [
    ['rising', 0, 0.155],
    ['flat', 0.27, 0.175],
    ['leaping', 0.58, 0.482],
  ],
  'He hits her': [
    ['swipe', 0, 0.16],
    ['hurt', 0.16],
  ],
};
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', ...inside: Node[]) => {
    const e = document.createElement(tag);
    e.textContent = text;
    e.append(...inside);
    return e;
  },
  button = (text: string, f: () => void) => {
    const b = el('button', text);
    b.onclick = f;
    return b;
  },
  mixer = new Mixer(),
  main = document.querySelector('main')!,
  out = document.getElementById('out') as HTMLTextAreaElement,
  context = new AudioContext(),
  bad = new Set<string>();
mixer.volume = 0.85;
/** Plays a list of sounds at their times. */
function run(list: [string, number, number?][]) {
  mixer.start();
  for (const [name, at, until] of list) setTimeout(() => mixer.play(name, { until }), at * 1000 + 60);
}
const section = (name: string, text: string, ...buttons: Node[]) => {
  const s = el('section', '', el('header', '', el('h2', name), el('span', text), ...buttons));
  main.append(s);
  return s;
};
for (const [name, list] of Object.entries(COMBOS))
  section(
    'Together',
    name,
    button('Play', () => run(list)),
  );
await mixer.load();
for (const [name, s] of Object.entries(SOUNDS)) {
  if (!s.layers.length) continue;
  const box = section(
    name,
    WHEN[name] ?? '',
    button('Play', () => run([[name, 0]])),
    button('10 times', () => run(Array.from({ length: 10 }, (_, i) => [name, i * 0.45]))),
  );
  for (const l of s.layers) {
    const takes = el('div');
    takes.className = 'takes';
    for (const { file } of (FILES as Record<string, { file: string }[]>)[l.of]) takes.append(await take(file, l.loud, l.pitch ?? 1));
    const row = el('div', '', el('div', `${l.of}, ${l.loud} dB${l.pitch ? `, pitch ${l.pitch}` : ''}`), takes);
    row.className = 'layer';
    box.append(row);
  }
}
/** One recording: its shape, to click on, and a tick. */
async function take(file: string, loud: number, pitch: number) {
  const data = await context.decodeAudioData(await (await fetch('assets/sound/' + file)).arrayBuffer()),
    c = el('canvas'),
    d = data.getChannelData(0),
    tick = el('input'),
    play = button('', () => {
      void context.resume();
      const g = new GainNode(context, { gain: 10 ** ((loud + 6) / 20) });
      const src = new AudioBufferSourceNode(context, { buffer: data, playbackRate: pitch });
      src.connect(g).connect(context.destination);
      src.start();
    });
  c.width = 208;
  c.height = 60;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c9a567';
  for (let x = 0; x < c.width; x++) {
    let m = 0;
    for (let i = Math.floor((x / c.width) * d.length); i < ((x + 1) / c.width) * d.length; i++) m = Math.max(m, Math.abs(d[i]));
    g.fillRect(x, 30 - m * 29, 1, Math.max(1, m * 58));
  }
  play.append(c);
  play.title = file;
  tick.type = 'checkbox';
  tick.dataset.file = file;
  tick.onchange = () => {
    if (tick.checked) bad.add(file);
    else bad.delete(file);
    for (const t of document.querySelectorAll<HTMLInputElement>(`[data-file="${file}"]`)) t.checked = tick.checked; // some are used twice
    const own = out.value.replace(/^Not these: .*\n?/, '');
    out.value = (bad.size ? `Not these: ${[...bad].join(', ')}\n` : '') + own;
  };
  const box = el('div', '', play, el('label', '', tick, document.createTextNode('not ' + file.replace('.ogg', ''))));
  box.className = 'take';
  return box;
}
document.getElementById('copy')!.onclick = () => {
  out.select();
  void navigator.clipboard.writeText(out.value);
};
