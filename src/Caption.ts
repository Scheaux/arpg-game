import { LINES, type Line, type LineId } from './story/lines';

/** What is said, at the lower edge of the picture: two lines at most, and never in the way of a click. */
export class Caption {
  private now: { line: Line; left: number; box: HTMLElement }[] = [];
  constructor(private at: HTMLElement) {}
  /** s a line stays: long enough to read it in the middle of a fight */
  static last(text: string) {
    return 1.5 + 0.32 * text.split(' ').length;
  }
  show(id: LineId) {
    const line: Line = LINES[id];
    if (this.now.some(n => n.line === line)) return;
    const box = document.createElement('p');
    if (line.who) {
      const b = document.createElement('b');
      b.textContent = line.who;
      box.append(b);
    } else box.className = 'written';
    box.append(line.text);
    this.at.append(box);
    this.now.push({ line, left: Caption.last(line.text), box });
    while (this.now.length > 2) this.now.shift()!.box.remove();
  }
  /** dt: s the game has gone on */
  step(dt: number) {
    for (const n of this.now) {
      n.left -= dt;
      if (n.left < 0.35) n.box.classList.add('gone');
      if (n.left < 0) n.box.remove();
    }
    this.now = this.now.filter(n => n.left >= 0);
  }
  clear() {
    for (const n of this.now) n.box.remove();
    this.now = [];
  }
}
