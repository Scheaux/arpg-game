import { choice, gpuName, tierName, weak } from './quality';

/** What can be chosen, in words. The first one is taken when nothing has been */
const CHOICES = {
  quality: { name: 'Graphics', all: { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High' } },
  dialogue: { name: 'Dialogue', all: { wait: 'Waits for Continue', go: 'Goes on by itself' } },
  gore: { name: 'Gore', all: { full: 'Full', blood: 'Blood only', off: 'Off' } },
};
type Key = keyof typeof CHOICES;
const KEYS: [keys: string[], text: string][] = [
  [['W', 'A', 'S', 'D'], 'Run'],
  [['Left click'], 'Attack. Hold it to go on, or to run up to whoever is further away'],
  [['Right click'], 'Throw knives'],
  [['Space'], 'Roll through shadow'],
  [['Q'], 'Impale'],
  [['R'], 'Thousand Cuts'],
  [['E'], 'Whatever is written above her skills, and Continue'],
  [['M'], 'Sound on and off'],
  [['Esc'], 'Menu'],
];
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

/** What the player has set. The browser remembers it. */
export class Settings {
  /** Something is different now */ onChange = () => {};
  /** Graphics are different, and only a new page can show it */ onQuality = () => {};
  mute = localStorage.getItem('mute') === '1';
  private loud = +(localStorage.getItem('volume') ?? 0.7);
  private now = {} as Record<Key, string>;
  constructor(box: HTMLElement) {
    for (const [key, { name, all }] of Object.entries(CHOICES) as [Key, (typeof CHOICES)[Key]][]) {
      const kept = key === 'quality' ? choice : localStorage.getItem(key);
      this.now[key] = kept && kept in all ? kept : Object.keys(all)[0];
      const set = make('div', '', 'set');
      set.id = key;
      set.append(make('span', name));
      for (const [id, text] of Object.entries(all)) {
        const b = make('button', text);
        b.dataset.v = id;
        b.onclick = () => {
          this.now[key] = id;
          localStorage.setItem(key, id);
          mark();
          if (key === 'quality') {
            note.hidden = false;
            this.onQuality();
          } else this.onChange();
        };
        set.append(b);
      }
      const mark = () => set.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === this.now[key])));
      mark();
      box.append(set);
      if (key !== 'quality') continue;
      const note = make('p', 'You will see it from the next place on.', 'note');
      note.hidden = true;
      box.append(note);
      set.querySelector<HTMLElement>('[data-v=auto]')!.title = `Now using ${tierName}`;
    }
    this.sound(box);
    box.append(make('h2', 'Controls'));
    const list = make('dl');
    for (const [keys, text] of KEYS) {
      const dt = make('dt');
      dt.append(...keys.flatMap(k => [make('kbd', k), ' ']));
      list.append(dt, make('dd', text));
    }
    box.append(list);
    if (weak) {
      const slow = document.getElementById('slow')!;
      slow.hidden = false;
      // npm start is no help to somebody who plays it on the web
      if (!import.meta.env.DEV)
        slow.textContent =
          'This browser uses a slow graphics chip. If the computer has a faster one, the game looks and runs better on that.';
      slow.title = gpuName;
    }
  }
  /** Volume, and M turns it off and on */
  private sound(box: HTMLElement) {
    const set = make('div', '', 'set'),
      button = make('button', 'On'),
      slider = make('input');
    set.id = 'volume';
    button.id = 'mute';
    button.title = 'M';
    Object.assign(slider, { id: 'loud', type: 'range', min: '0', max: '1', step: '0.01', value: String(this.loud) });
    slider.setAttribute('aria-label', 'Volume');
    set.append(make('span', 'Sound'), button, slider);
    box.append(set);
    const mark = () => {
      button.setAttribute('aria-pressed', String(this.volume > 0));
      button.textContent = this.volume > 0 ? 'On' : 'Off';
      this.onChange();
    };
    slider.oninput = () => {
      this.mute = false;
      this.loud = +slider.value;
      localStorage.setItem('volume', slider.value);
      localStorage.setItem('mute', '0');
      mark();
    };
    button.onclick = () => {
      this.mute = !this.mute;
      localStorage.setItem('mute', this.mute ? '1' : '0');
      mark();
    };
    addEventListener('keydown', e => {
      if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) button.click();
    });
    mark();
  }
  get volume() {
    return this.mute ? 0 : this.loud;
  }
  /** How much of a body comes apart: 0 nothing, 1 only blood, 2 all of it */
  get gore() {
    return { off: 0, blood: 1, full: 2 }[this.now.gore] as 0 | 1 | 2;
  }
  /** Whoever speaks waits until the player goes on. */
  get waits() {
    return this.now.dialogue === 'wait';
  }
}
