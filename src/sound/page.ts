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
  fall: 'Her health is gone: she hits the ground',
  rise: 'She gets up',
  cloth: 'She starts or stops running',
  heart: 'Little health left',
  'step stone': 'Her step in the chapel and on the bridge',
  'step earth': 'Her step in the graveyard',
  'sole stone': "A thrall's good foot, on stone",
  'sole earth': "A thrall's good foot, on earth",
  'drag stone': 'and the one he drags',
  'drag earth': 'and the one he drags',
  scrape: 'He crawls: a leg is gone',
  groan: 'He has noticed her, or just stands there',
  rasp: 'He is about to strike',
  grunt: 'Something hits him',
  die: 'It kills him',
  huff: 'A guard is about to strike',
  ugh: 'Something hits somebody who is alive',
  yell: 'It kills him',
  snarl: 'A beast has noticed her, or something hits it',
  bark: 'It is about to strike',
  howl: 'It dies',
  block: 'A guard catches her blade',
  sword: 'His sword comes at her',
  clatter: 'What he held falls',
  drop: 'His trunk falls',
  slap: 'An arm or a leg falls',
  knock: 'A head falls',
  bite: 'she has him by the neck',
  drink: 'one swallow',
  bell: 'Far away, by day',
  crow: 'Far away, now and then',
  chain: 'Far away, now and then',
  door: 'Far away, now and then',
  rubble: 'Far away, now and then',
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
  'She runs over stone, then over earth': [
    ['cloth', 0],
    ...[0, 1, 2, 3, 4].map(i => ['step stone', 0.2 + i * 0.56] as [string, number]),
    ...[0, 1, 2, 3, 4].map(i => ['step earth', 3 + i * 0.56] as [string, number]),
    ['cloth', 5.8],
  ],
  'One of them notices her, comes and strikes': [
    ['groan', 0],
    ...[0, 1, 2].flatMap(
      i =>
        [
          ['sole earth', 1.2 + i * 1.2],
          ['drag earth', 1.45 + i * 1.2],
        ] as [string, number][],
    ),
    ['rasp', 4.6],
    ['swipe', 5.04, 0.16],
    ['hurt', 5.2],
  ],
  'He dies and falls': [
    ['slash', 0],
    ['die', 0],
    ['sever', 0.01],
    ['slap', 0.42],
    ['knock', 0.64],
    ['drop', 0.66],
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
{
  // What goes on without an end, and where all of it is heard
  const on = new Set<string>(),
    where = el('select'),
    keep = () => {
      for (const [id, of, n, loud] of [
        ['wind0', 'wind', 0, -26],
        ['wind1', 'wind', 1, -27],
        ['fire', 'fire', 0, -19],
      ] as const)
        mixer.loop(id, of, n, on.has(of) ? loud : -99, id === 'wind0' ? -0.45 : id === 'wind1' ? 0.45 : 0);
      if (where.value !== 'dry') mixer.echo(where.value === 'chapel' ? 1 : 0, -13);
      else mixer.echo(0, -99);
    },
    toggle = (of: string) =>
      button(of, () => {
        mixer.start();
        if (!on.delete(of)) on.add(of);
        keep();
      });
  for (const x of ['chapel', 'graveyard', 'dry']) where.add(new Option(x, x));
  where.setAttribute('aria-label', 'Where');
  where.onchange = keep;
  section(
    'The place',
    'Wind and fire go on until you click again. The echo is for everything on this page',
    toggle('wind'),
    toggle('fire'),
    where,
  );
  addEventListener('click', keep);
}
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
