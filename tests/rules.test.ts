import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { Game, type Hit, type Play } from '../src/rules/game';

const game = (players: 1 | 2 = 1) => new Game(CONFIG.rules, players);
const run = (g: Game, ...plays: Play[]) => plays.flatMap((p) => g.play(p));
const types = (e: { type: string }[]) => e.map((x) => x.type);
const side = (g: Game) => run(g, 'out', 'out', 'out');
const slam = (g: Game) => run(g, 1, 1, 1, 4);

describe('strikes and outs', () => {
  it('three strikes make one out and reset the count', () => {
    const g = game();
    run(g, 'strike', 'strike');
    expect([g.strikes, g.outs]).toEqual([2, 0]);
    expect(run(g, 'strike')).toContainEqual({ type: 'out', struckOut: true });
    expect([g.strikes, g.outs]).toEqual([0, 1]);
  });

  it('a hit or an out flap clears the strikes', () => {
    const g = game();
    run(g, 'strike', 'strike', 1);
    expect(g.strikes).toBe(0);
    run(g, 'strike', 'out');
    expect([g.strikes, g.outs]).toEqual([0, 1]);
  });

  it('an out leaves runners where they are', () => {
    const g = game();
    run(g, 2, 'out');
    expect(g.bases).toEqual([false, true, false]);
  });

  it('three outs end the inning and clear the bases', () => {
    const g = game();
    run(g, 1, 2);
    side(g);
    expect([g.inning, g.outs, g.bases]).toEqual([2, 0, [false, false, false]]);
  });
});

describe('base running', () => {
  // Every combination of runners against every hit, checked against plain counting.
  for (let mask = 0; mask < 8; mask++)
    for (const hit of [1, 2, 3, 4] as Hit[])
      it(`runners ${mask.toString(2).padStart(3, '0')} (3rd,2nd,1st), hit worth ${hit}`, () => {
        const g = game();
        g.bases = [!!(mask & 1), !!(mask & 2), !!(mask & 4)];
        const landed = [0, ...[1, 2, 3].filter((b) => mask & (1 << (b - 1)))].map((b) => b + hit);
        g.play(hit);
        expect(g.players[0].runs).toBe(landed.filter((b) => b >= 4).length);
        expect(g.bases).toEqual([1, 2, 3].map((b) => landed.includes(b)));
      });

  it('reports each runner’s move, lead runner first', () => {
    const g = game();
    run(g, 1, 2); // runners on second and third
    expect(g.play(1)[0]).toEqual({
      type: 'hit', bases: 1, runs: 1, moves: [{ from: 3, to: 4 }, { from: 2, to: 3 }, { from: 0, to: 1 }],
    });
  });
});

describe('one-player game', () => {
  it('lasts three innings, then ignores further plays', () => {
    const g = game();
    side(g);
    side(g);
    expect(g.over).toBe(false);
    expect(side(g)).toContainEqual({ type: 'gameOver', winner: null });
    expect(run(g, 4)).toEqual([]);
    expect([g.players[0].runs, g.inning, g.outs]).toEqual([0, 3, 3]);
  });

  it('keeps runs by inning', () => {
    const g = game();
    run(g, 4);
    side(g);
    run(g, 1, 4);
    expect(g.players[0]).toMatchObject({ runs: 3, line: [1, 2] });
  });

  it('the 3rd, 7th and 12th home runs each add an inning, and no more after that', () => {
    const g = game();
    const at: number[] = [];
    for (let n = 1; n <= 30; n++) if (types(run(g, 4)).includes('bonusInning')) at.push(n);
    expect(at).toEqual([3, 7, 12]);
    expect(g.innings).toBe(6);
    for (let i = 0; i < 5; i++) side(g);
    expect(g.over).toBe(false);
    side(g);
    expect(g.over).toBe(true);
  });

  it('counts home runs across innings, and a bonus earned in the last inning keeps the game going', () => {
    const g = game();
    for (let i = 0; i < 2; i++) {
      run(g, 4);
      side(g);
    }
    run(g, 3, 4);
    side(g);
    expect([g.over, g.inning, g.innings]).toEqual([false, 4, 4]);
  });

  it('a home run without the bases loaded is not a grand slam', () => {
    const g = game();
    expect(types(run(g, 1, 1, 4))).not.toContain('grandSlam');
  });

  it('awards replays at 18 and 24 runs, once each, even when a hit jumps past the mark', () => {
    const g = game();
    const at: number[] = [];
    run(g, 4); // odd start so grand slams step over 18
    for (let i = 0; i < 7; i++) for (const e of slam(g)) if (e.type === 'replay') at.push(e.atRuns, g.players[0].runs);
    expect(at).toEqual([18, 21, 24, 25]);
    expect(g.replays).toBe(2);
  });
});

describe('two-player game', () => {
  it('players alternate, and the most runs wins', () => {
    const g = game(2);
    run(g, 4);
    side(g);
    expect([g.batter, g.inning]).toEqual([1, 1]);
    run(g, 4, 4);
    side(g);
    expect([g.batter, g.inning]).toEqual([0, 2]);
    for (let i = 0; i < 3; i++) side(g);
    expect(side(g)).toContainEqual({ type: 'gameOver', winner: 1 });
  });

  it('a tie goes to full extra innings until someone leads', () => {
    const g = game(2);
    for (let i = 0; i < 6; i++) side(g);
    expect([g.over, g.inning]).toEqual([false, 4]);
    run(g, 4);
    side(g);
    expect(g.over).toBe(false); // the other player still bats
    run(g, 4);
    side(g);
    expect([g.over, g.inning]).toEqual([false, 5]);
    run(g, 4);
    side(g);
    expect(side(g)).toContainEqual({ type: 'gameOver', winner: 0 });
  });

  it('has no bonus inning and no replays', () => {
    const g = game(2);
    const e = Array.from({ length: 12 }, () => slam(g)).flat();
    expect(types(e)).not.toContain('bonusInning');
    expect(types(e)).not.toContain('replay');
    expect(g.innings).toBe(3);
  });
});
