import type * as THREE from 'three';
import { canvas, DISPLAY, PAINT, texture } from './art';
import { lite } from './quality';

export interface BoardState {
  /** Two score windows. The second shows the best score in a one-player game. */
  windows: [{ label: string; value: number; lit: boolean }, { label: string; value: number; lit: boolean }];
  inning: number;
  innings: number;
  strikes: number;
  outs: number;
  /** null hides the replay counter. */
  replays: number | null;
  message: string;
}

const W = 1536;
const H = 520;

/** The lit back glass: score reels, lamps, and messages, redrawn only when something changes. */
export class Scoreboard {
  readonly texture: THREE.CanvasTexture;
  readonly aspect = W / H;
  /** Called each time a score reel clicks round by one. */
  onReelClick: () => void = () => {};
  private g: CanvasRenderingContext2D;
  private state: BoardState | null = null;
  /** What each reel shows now; it rolls toward the real value. */
  private shown = [0, 0];
  private celebrate = 0;
  private blink = false;
  private dirty = true;

  constructor() {
    // Half size is still sharp on a phone, and four times quicker to redraw as a pitch is thrown.
    const scale = lite ? 0.5 : 1;
    const [cv, g] = canvas(W * scale, H * scale);
    g.scale(scale, scale);
    this.g = g;
    this.texture = texture(cv);
  }

  set(state: BoardState) {
    // A lower number means a new game or a new label, so jump there without rolling.
    state.windows.forEach((w, i) => {
      if (w.value < this.shown[i] || w.label !== this.state?.windows[i].label) this.shown[i] = w.value;
    });
    this.state = state;
    this.dirty = true;
  }

  say(message: string) {
    if (this.state) this.state.message = message;
    this.dirty = true;
  }

  celebrateFor(seconds: number) {
    this.celebrate = seconds;
  }

  update(dt: number) {
    if (!this.state) return;
    this.state.windows.forEach((w, i) => {
      if (this.shown[i] >= w.value) return;
      const before = Math.floor(this.shown[i]);
      this.shown[i] = Math.min(w.value, this.shown[i] + dt * 5);
      if (Math.floor(this.shown[i]) > before) this.onReelClick();
      this.dirty = true;
    });
    if (this.celebrate > 0) {
      this.celebrate -= dt;
      const blink = this.celebrate > 0 && Math.floor(this.celebrate * 4) % 2 === 0; // two flashes a second
      if (blink !== this.blink) this.dirty = true;
      this.blink = blink;
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.draw(this.state);
    this.texture.needsUpdate = true;
  }

  private draw(s: BoardState) {
    const g = this.g;
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0f5e8c');
    sky.addColorStop(0.62, '#2d9c8a');
    sky.addColorStop(1, '#0b6a4f');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    // Sunburst behind the title.
    g.fillStyle = this.blink ? 'rgba(255,214,70,0.75)' : 'rgba(255,214,70,0.22)';
    for (let i = 0; i < 24; i++) {
      g.beginPath();
      g.moveTo(W / 2, 330);
      g.arc(W / 2, 330, 1100, (i / 24) * Math.PI * 2, ((i + 0.5) / 24) * Math.PI * 2);
      g.fill();
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.font = `italic 800 124px ${DISPLAY}`;
    g.lineWidth = 22;
    g.strokeStyle = PAINT.ink;
    g.strokeText('DINGER ALLEY', W / 2, 84);
    g.fillStyle = PAINT.dirt;
    g.fillText('DINGER ALLEY', W / 2, 84);

    // Message panel.
    g.fillStyle = '#15110c';
    g.strokeStyle = PAINT.cream;
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(388, 168, W - 776, 112, 16);
    g.fill();
    g.stroke();
    g.fillStyle = this.blink ? '#ffffff' : '#ffcf4d';
    g.font = `700 66px ${DISPLAY}`;
    g.fillText(s.message, W / 2, 227, W - 820);

    s.windows.forEach((w, i) => this.reels(i ? W - 200 : 200, w.label, this.shown[i], w.lit));

    this.lamps(W / 2 - 250, 'STRIKES', s.strikes, 3);
    this.lamps(W / 2 + 250, 'OUTS', s.outs, 3);
    this.caption('INNING', W / 2, 330);
    g.fillStyle = PAINT.cream;
    g.font = `800 92px ${DISPLAY}`;
    g.fillText(`${s.inning}`, W / 2 - 34, 410);
    g.font = `600 44px ${DISPLAY}`;
    g.fillText(`of ${s.innings}`, W / 2 + 40, 420);
    if (s.replays !== null) this.caption(`REPLAYS  ${s.replays}`, W / 2, 486);
  }

  private caption(text: string, x: number, y: number, color = PAINT.cream) {
    this.g.font = `700 42px ${DISPLAY}`;
    this.g.fillStyle = color;
    this.g.fillText(text, x, y);
  }

  private lamps(x: number, label: string, lit: number, count: number) {
    const g = this.g;
    this.caption(label, x, 330);
    for (let i = 0; i < count; i++) {
      const cx = x + (i - 1) * 68;
      const on = i < lit;
      if (on) {
        const glow = g.createRadialGradient(cx, 408, 8, cx, 408, 56);
        glow.addColorStop(0, 'rgba(255,190,70,0.9)');
        glow.addColorStop(1, 'rgba(255,190,70,0)');
        g.fillStyle = glow;
        g.fillRect(cx - 56, 352, 112, 112);
      }
      g.beginPath();
      g.arc(cx, 408, 25, 0, 7);
      g.fillStyle = on ? '#fff0b8' : '#4a2c17';
      g.fill();
      g.lineWidth = 5;
      g.strokeStyle = PAINT.ink;
      g.stroke();
    }
  }

  /** Two number reels in a window, rolling like a mechanical counter. */
  private reels(x: number, label: string, value: number, lit: boolean) {
    const g = this.g;
    this.caption(label, x, 196, lit ? '#ffe27a' : PAINT.cream);
    const [w, h, top] = [118, 182, 232];
    const whole = Math.floor(value);
    const part = value - whole;
    for (const place of [1, 0]) {
      const cx = x + (place ? -w / 2 - 4 : w / 2 + 4);
      const digit = Math.floor(whole / 10 ** place) % 10;
      const roll = place === 0 || whole % 10 === 9 ? part : 0;
      g.save();
      g.beginPath();
      g.roundRect(cx - w / 2, top, w, h, 10);
      g.fillStyle = '#f7f1df';
      g.fill();
      g.clip();
      g.fillStyle = PAINT.ink;
      g.font = `800 168px ${DISPLAY}`;
      g.fillText(String(digit), cx, top + h / 2 + 8 - roll * h);
      g.fillText(String((digit + 1) % 10), cx, top + h / 2 + 8 + (1 - roll) * h);
      const shade = g.createLinearGradient(0, top, 0, top + h);
      shade.addColorStop(0, 'rgba(0,0,0,0.5)');
      shade.addColorStop(0.28, 'rgba(0,0,0,0)');
      shade.addColorStop(0.72, 'rgba(0,0,0,0)');
      shade.addColorStop(1, 'rgba(0,0,0,0.5)');
      g.fillStyle = shade;
      g.fillRect(cx - w / 2, top, w, h);
      g.restore();
      g.lineWidth = lit ? 9 : 6;
      g.strokeStyle = lit ? '#ffcf4d' : PAINT.ink;
      g.beginPath();
      g.roundRect(cx - w / 2, top, w, h, 10);
      g.stroke();
    }
  }
}
