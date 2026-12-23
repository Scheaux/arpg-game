import type { World } from './game/World';
import type { Enemy } from './game/Enemy';
import type { Skill } from './game/skill';

export type Mode = 'lab' | 'play' | 'cut';
interface Host { seek(t: number): void; setView(): void; reset(): void; mode(m: Mode): void; world: World }
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** Test room controls: timeline, slow motion, frame stepping and camera views. */
export class Lab {
  mode: Mode = 'lab'; view = 'game'; playing = true; speed = 1; loop = true; cloak = true; vfx = true; skeleton = false; length = 2.3;
  constructor(readonly skill: Skill, private h: Host) {
    this.drawMarks();
    $('marks').onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (b) { this.setMode('lab'); this.pause(); h.seek(+b.dataset.t! + .009); } };
    const bar = $<HTMLInputElement>('bar'); bar.oninput = () => { this.setMode('lab'); this.pause(); h.seek(+bar.value); };
    $('play').onclick = () => this.toggle(); $('back').onclick = () => this.nudge(-1); $('fwd').onclick = () => this.nudge(1);
    this.group('speed', v => this.speed = +v); this.group('view', v => { this.view = v; h.setView(); }); this.group('mode', v => this.setMode(v as Mode));
    for (const k of ['cloak', 'vfx', 'skeleton', 'loop'] as const) { const b = $<HTMLInputElement>(k); b.checked = this[k]; b.onchange = () => { this[k] = b.checked; }; }
    addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); this.toggle(); } if (e.code === 'Comma') this.nudge(-1); if (e.code === 'Period') this.nudge(1); const v = ['game', 'close', 'side', 'back'][+e.key - 1]; if (v) document.querySelector<HTMLElement>(`#view [data-v=${v}]`)!.click(); });
  }
  /** Event markers sit at real time, so every hit-stop before an event pushes it later. */
  private drawMarks() {
    const S = this.skill, E = S.events, hits: [number, number][] = [[E.release + S.flight, S.hitstop.dagger], [E.contact + (S.hitstop.sink ?? 0), S.hitstop.contact], [E.twist ?? 99, S.hitstop.twist ?? 0]]; this.length = S.length; $<HTMLInputElement>('bar').max = String(S.length);
    const all: [string, number | undefined][] = [['Release', E.release], ['Vanish', E.vanish], ['Dagger hits', E.release + S.flight], ['Teleport', E.teleport], ['Backstab', E.contact], ['Twist', E.twist], ['Pull out', E.rip], ['Can cancel', E.cancel]];
    const marks = all.filter((m): m is [string, number] => m[1] !== undefined).map(([n, t]) => [n, t + hits.reduce((a, [at, d]) => a + (at < t - 1e-6 ? d : 0), 0)] as const).sort((a, b) => a[1] - b[1]);
    $('marks').innerHTML = marks.map(([n, t], i) => `<button data-t="${t}" class="${i % 2 ? 'low' : ''}" style="left:${t / this.length * 100}%"><i></i>${n}</button>`).join('');
  }
  private group(id: string, f: (v: string) => void) { $(id).onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; f(b.dataset.v!); b.blur(); this.mark(id, b.dataset.v!); }; }
  private mark(id: string, v: string) { $(id).querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === v))); }
  setMode(m: Mode) { if (m === this.mode) return; this.mode = m; this.mark('mode', m); document.body.dataset.mode = m; this.playing = m !== 'cut'; if (m === 'lab') this.h.seek(0); else this.h.reset(); this.h.mode(m); }
  pause() { this.playing = false; } toggle() { if (!this.playing && this.mode === 'lab' && this.h.world.time >= this.length) this.h.seek(0); this.playing = !this.playing; }
  nudge(d: number) { this.pause(); if (this.mode !== 'lab') return; this.h.seek(Math.max(0, Math.round(this.h.world.time * 60 + d) / 60)); }
  update(fps: number, e: Enemy, res = '') {
    const t = this.h.world.time; if (this.mode === 'lab') { $<HTMLInputElement>('bar').value = String(t); $('time').textContent = `${Math.min(t, this.length).toFixed(3)} s · frame ${Math.round(Math.min(t, this.length) * 60)}`; }
    $('play').textContent = this.playing ? 'Pause' : 'Play'; $('fps').textContent = `${Math.round(fps)} fps${res && ' · ' + res}`;
    $('hp').style.transform = `scaleX(${Math.max(0, e.hp / e.maxHp)})`; const d = $('debuff'); d.hidden = e.debuff <= 0 || !e.alive; d.textContent = `Exposed Wound · ${e.debuff.toFixed(1)} s`;
  }
}
