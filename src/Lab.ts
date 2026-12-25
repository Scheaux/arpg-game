import type { World } from './game/World';
import type { Enemy } from './game/Enemy';

export type Mode = 'lab' | 'play' | 'cut';
interface Host {
  seek(t: number): void;
  setView(): void;
  reset(): void;
  mode(m: Mode): void;
  combo(): void;
  /** Which one the Timeline shows */ skill(id: string): void;
  world: World;
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** Test room controls: timeline, slow motion, frame stepping and camera views. */
export class Lab {
  mode: Mode = 'lab';
  view = 'game';
  playing = true;
  speed = 1;
  loop = true;
  mantle = true;
  vfx = true;
  skeleton = false;
  /** Timeline: the basic attack follows the skill */ combo = true;
  length = 2.3;
  private named = '';
  constructor(private h: Host) {
    $('skill').append(
      ...h.world.skills.map(s => {
        const b = document.createElement('button');
        b.dataset.v = s.id;
        b.textContent = s.name;
        return b;
      }),
    );
    this.group('skill', v => {
      this.setMode('lab');
      this.playing = true;
      h.skill(v);
    });
    this.mark('skill', document.body.dataset.skill!);
    $('marks').onclick = e => {
      const b = (e.target as HTMLElement).closest('button');
      if (b) {
        this.setMode('lab');
        this.pause();
        h.seek(+b.dataset.t! + 0.009);
      }
    };
    const bar = $<HTMLInputElement>('bar');
    bar.oninput = () => {
      this.setMode('lab');
      this.pause();
      h.seek(+bar.value);
    };
    $('play').onclick = () => {
      this.toggle();
      $('play').blur();
    };
    $('back').onclick = () => this.nudge(-1);
    $('fwd').onclick = () => this.nudge(1);
    this.group('speed', v => (this.speed = +v));
    this.group('view', v => {
      this.view = v;
      h.setView();
    });
    this.group('mode', v => this.setMode(v as Mode));
    for (const k of ['mantle', 'vfx', 'skeleton', 'loop', 'combo'] as const) {
      const b = $<HTMLInputElement>(k);
      b.checked = this[k];
      b.onchange = () => {
        this[k] = b.checked;
        if (k === 'combo') h.combo();
      };
    }
    addEventListener('keydown', e => {
      if (e.code === 'Space') e.preventDefault();
      if (document.body.dataset.story) return; // the story only goes forward
      if (!e.repeat && (e.code === 'KeyP' || (e.code === 'Space' && this.mode !== 'play'))) this.toggle(); // in Free play Space is hers
      if (e.code === 'Comma') this.nudge(-1);
      if (e.code === 'Period') this.nudge(1);
      const v = ['game', 'close', 'side', 'back'][+e.key - 1];
      if (v) document.querySelector<HTMLElement>(`#view [data-v=${v}]`)!.click();
    });
  }
  /** Names and times of what happens, and how long to go on after it. */
  marks(all: [string, number][], length: number) {
    this.length = length;
    $<HTMLInputElement>('bar').max = String(length);
    $('marks').innerHTML = all
      .map(([n, t], i) => `<button data-t="${t}" class="${i % 2 ? 'low' : ''}" style="left:${(t / length) * 100}%"><i></i>${n}</button>`)
      .join('');
  }
  private group(id: string, f: (v: string) => void) {
    $(id).onclick = e => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      f(b.dataset.v!);
      b.blur();
      this.mark(id, b.dataset.v!);
    };
  }
  private mark(id: string, v: string) {
    $(id)
      .querySelectorAll('button')
      .forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === v)));
  }
  /** As it is when the page is opened: what somebody has set to look at one place says nothing about the next */
  fresh() {
    this.view = 'game';
    this.speed = 1;
    this.playing = this.vfx = this.mantle = this.loop = true;
    this.skeleton = false;
    this.mode = 'lab';
    this.mark('view', this.view);
    this.mark('speed', '1');
    this.mark('mode', this.mode);
    document.body.dataset.mode = this.mode;
    for (const k of ['mantle', 'vfx', 'skeleton', 'loop'] as const) $<HTMLInputElement>(k).checked = this[k];
  }
  /** again: even if it is on already */
  setMode(m: Mode, again = false) {
    if (m === this.mode && !again) return;
    this.mode = m;
    this.mark('mode', m);
    document.body.dataset.mode = m;
    this.playing = m !== 'cut';
    if (m === 'lab') this.h.seek(0);
    else this.h.reset();
    this.h.mode(m);
  }
  pause() {
    this.playing = false;
  }
  toggle() {
    if (!this.playing && this.mode === 'lab' && this.h.world.time >= this.length) this.h.seek(0);
    this.playing = !this.playing;
  }
  nudge(d: number) {
    this.pause();
    if (this.mode !== 'lab') return;
    this.h.seek(Math.max(0, Math.round(this.h.world.time * 60 + d) / 60));
  }
  update(fps: number, e: Enemy, res = '') {
    const t = this.h.world.time;
    if (this.mode === 'lab') {
      $<HTMLInputElement>('bar').value = String(t);
      $('time').textContent = `${Math.min(t, this.length).toFixed(3)} s · frame ${Math.round(Math.min(t, this.length) * 60)}`;
    }
    $('play').textContent = this.playing ? 'Pause' : 'Play';
    $('fps').textContent = `${Math.round(fps)} fps${res && ' · ' + res}`;
    $('hp').style.transform = `scaleX(${Math.max(0, e.hp / e.maxHp)})`;
    if (this.named !== e.kind.name) document.querySelector('#top b')!.textContent = this.named = e.kind.name;
    const d = $('debuff');
    d.hidden = e.debuff <= 0 || !e.alive;
    d.textContent = `Exposed Wound · ${e.debuff.toFixed(1)} s`;
  }
}
