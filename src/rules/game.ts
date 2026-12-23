import type { Config } from '../config';

export type Hit = 1 | 2 | 3 | 4;
/** What a finished pitch means: a strike, an out, or a hit worth that many bases. */
export type Play = 'strike' | 'out' | Hit;

export type GameEvent =
  | { type: 'strike'; strikes: number }
  | { type: 'out'; struckOut: boolean }
  /** Bases are 0 = batter at home, 1 to 3, and 4 = scored. */
  | { type: 'hit'; bases: Hit; runs: number; moves: { from: number; to: number }[] }
  | { type: 'grandSlam'; count: number }
  | { type: 'bonusInning' }
  | { type: 'replay'; atRuns: number }
  | { type: 'sideOver'; player: number; inning: number }
  | { type: 'gameOver'; winner: number | null };

export interface PlayerScore {
  runs: number;
  /** Runs in each inning so far. */
  line: number[];
  grandSlams: number;
}

/** The rules of the game. Knows nothing about physics, graphics, or time. */
export class Game {
  inning = 1;
  batter = 0;
  outs = 0;
  strikes = 0;
  /** Runners on first, second, third. */
  bases: [boolean, boolean, boolean] = [false, false, false];
  /** Innings scheduled; a bonus inning or a tie adds to it. */
  innings: number;
  over = false;
  replays = 0;
  readonly players: PlayerScore[];

  constructor(private rules: Config['rules'], playerCount: 1 | 2 = 1) {
    this.innings = rules.innings;
    this.players = Array.from({ length: playerCount }, () => ({ runs: 0, line: [0], grandSlams: 0 }));
  }

  play(p: Play): GameEvent[] {
    if (this.over) return [];
    if (p === 'strike') {
      this.strikes++;
      const events: GameEvent[] = [{ type: 'strike', strikes: this.strikes }];
      return this.strikes < this.rules.strikes ? events : [...events, ...this.out(true)];
    }
    return p === 'out' ? this.out(false) : this.hit(p);
  }

  private hit(bases: Hit): GameEvent[] {
    const me = this.players[this.batter];
    const loaded = this.bases.every(Boolean);
    const from = [3, 2, 1].filter((b) => this.bases[b - 1]);
    const moves = [...from, 0].map((b) => ({ from: b, to: Math.min(4, b + bases) }));
    this.bases = [false, false, false];
    let runs = 0;
    for (const { to } of moves) {
      if (to === 4) runs++;
      else this.bases[to - 1] = true;
    }
    const before = me.runs;
    me.runs += runs;
    me.line[this.inning - 1] += runs;
    this.strikes = 0;

    const events: GameEvent[] = [{ type: 'hit', bases, runs, moves }];
    const solo = this.players.length === 1;
    if (bases === 4 && loaded) {
      events.push({ type: 'grandSlam', count: ++me.grandSlams });
      if (solo && me.grandSlams === this.rules.grandSlamsForBonusInning) {
        this.innings++;
        events.push({ type: 'bonusInning' });
      }
    }
    if (solo)
      for (const at of this.rules.replayRuns)
        if (before < at && me.runs >= at) {
          this.replays++;
          events.push({ type: 'replay', atRuns: at });
        }
    return events;
  }

  private out(struckOut: boolean): GameEvent[] {
    const events: GameEvent[] = [{ type: 'out', struckOut }];
    this.strikes = 0;
    this.outs++;
    if (this.outs < this.rules.outs) return events;

    events.push({ type: 'sideOver', player: this.batter, inning: this.inning });
    this.bases = [false, false, false];
    if (this.batter < this.players.length - 1) {
      this.batter++;
    } else {
      if (this.inning >= this.innings) {
        const [a, b] = this.players;
        if (!b || a.runs !== b.runs) {
          this.over = true;
          events.push({ type: 'gameOver', winner: b ? (a.runs > b.runs ? 0 : 1) : null });
          return events; // keep the final outs and inning on the scoreboard
        }
        this.innings++; // tied: play another full inning
      }
      this.batter = 0;
      this.inning++;
      for (const p of this.players) p.line.push(0);
    }
    this.outs = 0;
    return events;
  }
}
