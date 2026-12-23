import type { World } from './game/World';
import type { Slot } from './game/skills/slot';

const KEYS: Record<string, string> = { Mouse2: 'RMB', Space: 'Space' };
const make = (cls: string, tag = 'div') => {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
};
/** The skills of Free play: key, recharge and charges. The page is only touched when something has changed. */
export class SkillBar {
  private all: { slot: Slot; box: HTMLElement; wait: HTMLElement; dots: HTMLElement[]; k: number; left: number; off?: boolean }[];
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
