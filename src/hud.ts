import { PITCH_TYPES, type PitchType } from './config';
import type { SimEvent } from './physics/sim';
import type { Scoreboard } from './render/scoreboard';
import type { Game, GameEvent } from './rules/game';
import { ACTION_LABELS, keyLabel, type Keys } from './settings';
import { input } from './touch';

const el = (id: string) => document.getElementById(id)!;
const HIT_NAMES = ['', 'Single', 'Double', 'Triple', 'Home run'];
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export class Hud {
  private pitch: PitchType = 'fastball';
  private timed = false;
  private frames = 0;
  private since = performance.now();
  private worst = 0;
  private last = this.since;

  private message = '';

  constructor(private board: Scoreboard) {}

  /** `best` is the high score, shown in place of a second player. */
  score(game: Game, best: number) {
    const two = game.players.length > 1;
    this.board.set({
      windows: [
        { label: two ? 'PLAYER 1' : 'RUNS', value: game.players[0].runs, lit: two && game.batter === 0 },
        two ? { label: 'PLAYER 2', value: game.players[1].runs, lit: game.batter === 1 } : { label: 'BEST', value: Math.max(best, game.players[0].runs), lit: false },
      ],
      inning: game.inning,
      innings: game.innings,
      strikes: game.strikes,
      outs: game.outs,
      replays: two ? null : game.replays,
      message: this.message,
    });
  }

  /** The two-player pitcher's keys, under the table. By touch they are buttons. */
  showPitchKeys(keys: Keys | null, choose: (p: PitchType) => void) {
    el('pitchkeys').hidden = !keys;
    if (!keys) return;
    el('pitchkeys').replaceChildren(
      ...PITCH_TYPES.map((p) => {
        if (input.touch) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = ACTION_LABELS[p];
          button.onclick = () => choose(p);
          return button;
        }
        const kbd = document.createElement('kbd');
        kbd.textContent = keyLabel(keys[p]);
        const span = document.createElement('span');
        span.append(kbd, ` ${ACTION_LABELS[p]}`);
        return span;
      }),
    );
  }

  say(text: string) {
    this.message = text;
    this.board.say(text);
    el('message').textContent = text; // for screen readers
  }

  /** `why` explains a strike: missed, no swing, or rolled back. */
  onRules(events: GameEvent[], why = '') {
    const parts: string[] = [];
    for (const e of events) {
      if (e.type === 'strike') parts.push(`${why}: strike ${e.strikes}`);
      if (e.type === 'out') {
        if (e.struckOut) parts.pop();
        parts.push(e.struckOut ? 'Strikeout' : 'Out');
      }
      if (e.type === 'hit') parts.push(e.runs ? `${HIT_NAMES[e.bases]}, ${plural(e.runs, 'run')}` : HIT_NAMES[e.bases]);
      if (e.type === 'grandSlam') parts.splice(0, 1, 'Grand slam, 4 runs');
      if (e.type === 'bonusInning') parts.push('bonus inning');
      if (e.type === 'replay') parts.push('replay earned');
      if (e.type === 'sideOver') parts.push('side retired');
    }
    if (parts.length) this.say(parts.join(', '));
  }

  /** The pitch is named only once it has been swung at or has gone by, so it stays secret until then. */
  onSim(e: SimEvent) {
    if (e.type === 'pitch') {
      this.pitch = e.pitch;
      this.timed = false;
      this.say('Pitch');
      el('timing').textContent = 'Timing';
      el('needle').hidden = true;
    } else if (e.type === 'timing') {
      this.timed = true;
      const ms = Math.round(e.lateMs);
      const when = Math.abs(ms) <= 8 ? 'perfect' : `${Math.abs(ms)} ms ${ms < 0 ? 'early' : 'late'}`;
      el('timing').textContent = `${ACTION_LABELS[this.pitch]}: ${when}`;
      el('needle').hidden = false;
      el('needle').style.left = `${Math.max(0, Math.min(100, 50 + ms / 3))}%`;
    } else if (e.type === 'ballOver' && !this.timed) {
      el('timing').textContent = `${ACTION_LABELS[this.pitch]}: ${e.outcome === 'taken' ? 'no swing' : 'too late'}`;
    }
  }

  countFrame() {
    const now = performance.now();
    this.frames++;
    this.worst = Math.max(this.worst, now - this.last);
    this.last = now;
    if (now - this.since < 1000) return;
    el('fps').textContent = `${Math.round((this.frames * 1000) / (now - this.since))} fps, slowest frame ${this.worst.toFixed(0)} ms`;
    this.frames = this.worst = 0;
    this.since = now;
  }
}
