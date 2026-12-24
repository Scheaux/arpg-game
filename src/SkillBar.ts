import type { World } from './game/World';
import type { Slot } from './game/skills/slot';

const KEYS: Record<string, string> = { Mouse2: 'RMB', Space: 'Space' };
const make = (cls: string, tag = 'div') => {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
};
/** Her health, and the skills of Free play: key, recharge and charges. The page is only touched when something has changed. */
export class SkillBar {
  private all: { slot: Slot; box: HTMLElement; wait: HTMLElement; dots: HTMLElement[]; k: number; left: number; off?: boolean }[];
  private life = document.getElementById('life')!;
  private hp = -1;
  private hungry = false;
  /** What E does right now */ private prompt = document.getElementById('use')!;
  private use = '';
  constructor(
    at: HTMLElement,
    private world: World,
  ) {
    this.all = world.skills.map(slot => {
      const box = make('slot'),
        wait = make('wait'),
        key = make('', 'b'),
        row = make('dots'),
        dots = slot.pool.most > 1 ? Array.from({ length: slot.pool.most }, () => make('on', 'i')) : [];
      box.innerHTML = `<svg viewBox="0 0 24 24">${slot.icon}</svg>`;
      key.textContent = KEYS[slot.key] ?? slot.key.replace(/^Key/, '');
      row.append(...dots);
      box.append(wait, key, row);
      at.append(box);
      return { slot, box, wait, dots, k: -1, left: slot.pool.most };
    });
  }
  update() {
    const hp = Math.ceil(this.world.hero.hp);
    if (hp !== this.hp) {
      this.life.style.setProperty('--k', (this.hp = hp) + '%');
      this.life.title = `${hp}`;
    }
    const { hungry } = this.world.hunger;
    if (hungry !== this.hungry) {
      this.life.classList.toggle('hungry', (this.hungry = hungry));
      this.life.title = hungry ? `${hp}, hungry` : `${hp}`;
    }
    const use = this.world.offer()?.text ?? '';
    if (use !== this.use) {
      this.prompt.hidden = !(this.use = use);
      this.prompt.lastChild!.textContent = use;
    }
    for (const s of this.all) {
      const { left, fill } = s.slot.pool,
        k = Math.round(fill * 100),
        off = !left || !s.slot.can(this.world);
      if (k !== s.k) s.wait.style.setProperty('--k', (s.k = k) + '%');
      if (left !== s.left) {
        s.left = left;
        s.dots.forEach((d, i) => d.classList.toggle('on', i < left));
      }
      if (off !== s.off) s.box.dataset.off = String((s.off = off));
    }
  }
}
