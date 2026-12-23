import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { find, sweep } from './play';

describe('targets', () => {
  it('early swings pull left and late swings go right', async () => {
    const dirs = (await sweep(2)).flatMap(({ r }) => find(r, 'hit')?.directionDeg ?? []);
    expect(dirs.length).toBeGreaterThan(50);
    for (let i = 1; i < dirs.length; i++) expect(dirs[i]).toBeGreaterThan(dirs[i - 1] - 0.5);
  });

  it('every flap and the home run hole can be reached by timing alone', async () => {
    const all = await sweep(2);
    const flaps = new Set(all.map(({ r }) => find(r, 'flap')?.index));
    for (let i = 0; i < CONFIG.flaps.values.length; i++) expect(flaps, `flap ${i}`).toContain(i);
    expect(all.filter(({ r }) => find(r, 'homeRun')).length).toBeGreaterThan(3);
  });

  it('no pitch scores twice', async () => {
    for (const { r } of await sweep(2)) {
      const n = r.events.filter((e) => e.type === 'flap' || e.type === 'homeRun').length;
      expect(n).toBeLessThanOrEqual(1);
      expect(find(r, 'ballOver')?.outcome === 'scored').toBe(n === 1);
    }
  });

  it('a flap swallows the ball instead of bouncing it back', async () => {
    const limit = 0.25; // seconds from touching the flap to being out of play
    for (const { ms, r } of await sweep(2)) {
      const flap = r.times.flap;
      if (flap !== undefined) expect(r.times.ballOver! - flap, `swing at ${ms} ms`).toBeLessThan(limit);
    }
  });
});
