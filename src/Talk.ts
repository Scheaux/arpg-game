import { LINES, type Line, type LineId } from './story/lines';

/** What somebody says to her. It stays until the player goes on. */
export class Talk {
  private now?: LineId;
  private box = document.getElementById('talk')!;
  constructor(more: () => void) {
    this.box.onmousedown = e => {
      e.preventDefault(); // the button must not take the keys away from the game
      if (e.button === 0) more();
    };
  }
  /** What is being said right now, or nothing. Called for every picture, and the page is only touched when it is something else */
  show(id?: LineId) {
    if (id === this.now) return;
    this.now = id;
    if (id) {
      const { who, text }: Line = LINES[id];
      this.box.querySelector('b')!.textContent = who ?? '';
      const words = document.createElement('span'); // a new one each time, so that every line comes in by itself
      words.textContent = text;
      this.box.querySelector('p')!.replaceChildren(words);
      document.body.dataset.talk = id;
    } else delete document.body.dataset.talk;
    this.box.hidden = !id;
  }
}
