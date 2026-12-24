/** Phones and tablets get a lighter picture: same table, less work per frame. */
export const lite = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900);

const STEPS = [1.6, 1.3, 1];
const SAMPLE = 45;
/** Slower than this on average, in ms, means frames are being missed at 60 a second. */
const SLOW = 18.5;

/**
 * Lowers the drawing resolution when a device can't keep up. If a step down
 * doesn't help, the cause is something else (such as a battery saver that caps
 * the frame rate), so it goes back up and stops trying.
 */
export class AutoResolution {
  private step = 0;
  private total = 0;
  private count = 0;
  private before = 0;
  private settled = false;

  constructor(private apply: (pixelRatio: number) => void) {}

  get ratio() {
    return Math.min(devicePixelRatio, STEPS[this.step]);
  }

  /** Call for each frame of play with the time since the last one. */
  frame(ms: number) {
    if (this.settled || ms > 250) return; // a long gap is a switch of apps, not a slow frame
    this.total += ms;
    if (++this.count < SAMPLE) return;
    const average = this.total / this.count;
    this.total = this.count = 0;
    if (this.before && average > this.before * 0.93) {
      this.settled = true;
      this.step--;
      this.apply(this.ratio);
      return;
    }
    this.before = 0;
    if (average < SLOW) return;
    if (this.step === STEPS.length - 1) {
      this.settled = true;
      return;
    }
    this.before = average;
    this.step++;
    this.apply(this.ratio);
  }
}
