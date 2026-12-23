import { PITCH_TYPES, type Config, type PitchType } from './config';

type Random = () => number;

/** The computer pitcher. Chance only decides which pitch is thrown, never what a hit is worth. */
export class ComputerPitcher {
  private last: PitchType | null = null;

  constructor(private random: Random = Math.random) {}

  next(c: Config): { type: PitchType; hold: number } {
    const { variety, windupSeconds, extraHoldSeconds } = c.pitch;
    // At full variety every pitch is equally likely; lower variety leans on the fastball.
    const weight = (t: PitchType) => (t === 'fastball' ? 1 : variety) * (t === this.last ? 1 - 0.6 * variety : 1);
    let roll = this.random() * PITCH_TYPES.reduce((sum, t) => sum + weight(t), 0);
    let type: PitchType = 'fastball';
    for (const t of PITCH_TYPES) {
      const w = weight(t);
      if (roll < w) {
        type = t;
        break;
      }
      roll -= w;
    }
    this.last = type;
    return { type, hold: windupSeconds + this.random() * extraHoldSeconds * variety };
  }
}

/** A short unpredictable wait after the pitcher's key press, so the batter can't time the click. */
export function humanHold(c: Config, random: Random = Math.random): number {
  const [min, max] = c.pitch.humanDelaySeconds;
  return min + random() * (max - min);
}
