// Everything that is said lies in src/story/lines.ts, is short, is used, and stays out of the way.
import fs from 'node:fs';

const files = dir =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? files(`${dir}/${f.name}`) : [`${dir}/${f.name}`])),
  src = new URL('../../src', import.meta.url).pathname;
export const page = '&foes=guards';
export const run = async () => {
  const { LINES } = await import('/src/story/lines.ts'),
    { Caption } = await import('/src/Caption.ts'),
    at = document.querySelector('#say'),
    c = new Caption(at),
    ids = Object.keys(LINES),
    most = [];
  for (const id of ids) {
    c.show(id);
    most.push(at.children.length);
  }
  const twice = at.children.length;
  c.show(ids.at(-1));
  const same = at.children.length === twice,
    clicks = getComputedStyle(at).pointerEvents;
  for (let i = 0; i < 200; i++) c.step(0.1);
  const gone = at.children.length;
  return { lines: LINES, most: Math.max(...most), same, clicks, gone };
};
export const judge = (o, ok) => {
  const all = Object.entries(o.lines),
    long = all.filter(([, l]) => l.text.split(/\s+/).length > 12).map(([id]) => id),
    code = files(src)
      .filter(f => f.endsWith('.ts') && !f.endsWith('lines.ts'))
      .map(f => fs.readFileSync(f, 'utf8'))
      .join('\n'),
    unused = all.filter(([id]) => !new RegExp(`['"]${id}['"]`).test(code)).map(([id]) => id),
    copied = all.filter(([, l]) => code.includes(l.text)).map(([id]) => id);
  ok('no line has more than twelve words', !long.length, long.join());
  ok('every line is said somewhere', !unused.length, unused.join());
  ok('no line is written anywhere else', !copied.length, copied.join());
  ok('nobody says a word about her eyes', !all.some(([, l]) => /\beyes?\b/i.test(l.text)));
  ok('two lines at a time, and never the same one twice', o.most === 2 && o.same, String(o.most));
  ok('they do not catch a click and go by themselves', o.clicks === 'none' && o.gone === 0, `${o.clicks} ${o.gone}`);
};
