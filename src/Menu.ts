export interface Entry {
  name: string;
  go(): void;
  /** What it says when it wants to hear it a second time */ sure?: string;
}

/** A few words to choose from, with the mouse or with the arrow keys, and the settings beside them. The main menu, and the one behind Esc. */
export class Menu {
  open = false;
  onOpen = (_: boolean) => {};
  private box = document.getElementById('menu')!;
  private nav = this.box.querySelector('nav')!;
  private settings = document.getElementById('settings')!;
  private more!: HTMLButtonElement;
  private stays = false;
  /** Nothing is open and nothing opens: she is on her way */ shut = false;
  constructor() {
    // Before anybody else hears of it: while the menu is there, no key reaches the game
    addEventListener('keydown', e => this.key(e), true);
  }
  /** What there is to choose. stays: it cannot be closed, there is nothing behind it */
  fill(title: string, entries: Entry[], stays: boolean) {
    this.stays = stays;
    this.box.querySelector('h1')!.textContent = title;
    this.box.classList.toggle('pause', !stays);
    this.nav.replaceChildren();
    this.more = entries.map(e => this.entry(e))[entries.findIndex(e => e.name === 'Settings')];
    this.more.setAttribute('aria-expanded', 'false');
  }
  private entry({ name, go, sure }: Entry) {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => {
      if (sure && !b.classList.contains('sure')) {
        b.textContent = sure;
        b.classList.add('sure');
        return;
      }
      go();
    };
    b.onblur = () => {
      b.textContent = name;
      b.classList.remove('sure');
    };
    this.nav.append(b);
    return b;
  }
  /** Shows the settings, or puts them away again. */
  toggle(on = this.settings.hidden) {
    this.settings.hidden = !on;
    this.more.setAttribute('aria-expanded', String(on));
  }
  show() {
    if (this.open || this.shut) return;
    this.open = true;
    this.box.hidden = false;
    this.toggle(false);
    (this.nav.firstElementChild as HTMLElement).focus();
    this.onOpen(true);
  }
  /** away: even if there is nothing behind it, because something is about to be */
  hide(away = false) {
    if (!this.open || (this.stays && !away)) return;
    this.open = false;
    this.box.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur();
    this.onOpen(false);
  }
  private key(e: KeyboardEvent) {
    if (!this.open) {
      if (e.code !== 'Escape' || e.repeat) return;
      this.show();
    } else {
      if (e.code === 'KeyM') return;
      if (e.code === 'Escape' && !e.repeat) {
        if (this.settings.hidden) this.hide();
        else {
          this.toggle(false);
          this.more.focus();
        }
      }
      const step = { ArrowUp: -1, KeyW: -1, ArrowDown: 1, KeyS: 1 }[e.code],
        all = [...this.nav.children] as HTMLElement[];
      if (step && !this.settings.contains(document.activeElement)) {
        e.preventDefault();
        const at = all.indexOf(document.activeElement as HTMLElement);
        all[at < 0 ? 0 : (at + step + all.length) % all.length].focus();
      }
    }
    e.stopImmediatePropagation();
  }
}

/** Ends the game. A browser only lets a page close its window while nothing else has been opened in it, so there may be a word left to say. */
export function exit(back: () => void) {
  window.close();
  setTimeout(() => {
    const bye = document.getElementById('bye')!;
    bye.hidden = false;
    bye.querySelector('button')!.onclick = back;
    bye.querySelector('button')!.focus();
  }, 250);
}
