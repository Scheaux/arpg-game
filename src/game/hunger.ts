/** What blood is worth. */
export const HUNGER = {
  deals: 0.85, // hungry she does so much of her damage: three blows leave a thrall standing
  takes: 1.1, // and takes so much of theirs
  lasts: 150, // s until she is hungry again after a whole person
  strong: 1.06, // for everyone of the den she has drained: she does so much more, for good
};
/** Whether she has had blood, and what that does. Off: as if there were no such thing. */
export class Hunger {
  on = false;
  /** s until she is hungry. Infinity: never */ left = 0;
  /** What she begins with */ start = 0;
  /** How many of her own she has drained */ gain = 0;
  reset() {
    this.left = this.start;
  }
  step(dt: number) {
    if (this.on && this.left > 0) this.left = Math.max(0, this.left - dt);
  }
  get hungry() {
    return this.on && this.left <= 0;
  }
  get deals() {
    return (this.hungry ? HUNGER.deals : 1) * HUNGER.strong ** this.gain;
  }
  get takes() {
    return this.hungry ? HUNGER.takes : 1;
  }
  /** k: how much of somebody, 0..1 */
  feed(k: number) {
    this.left = Math.max(this.left, HUNGER.lasts * k);
  }
}
