import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { find, sweep } from './play';

describe('power', () => {
  // Straight hits only, at a given bat strength (17 is normal).
  const straightHits = async (swingSpeed: number) => {
    const c = structuredClone(CONFIG);
    c.bat.swingSpeed = swingSpeed;
    const hits = (await sweep(3, c)).map(({ r }) => r).filter((r) => Math.abs(find(r, 'hit')?.directionDeg ?? 99) < 1);
    expect(hits.length).toBeGreaterThan(0);
    return hits;
  };

  it('a weak straight hit rolls back down the ramp', async () => {
    for (const r of await straightHits(9)) expect(find(r, 'ballOver')?.outcome).toBe('returned');
  });

  it('a medium straight hit falls short of the hole, onto the center flap', async () => {
    const center = (CONFIG.flaps.values.length - 1) / 2;
    for (const r of await straightHits(15)) expect(find(r, 'flap')?.index).toBe(center);
  });

  it('stays inside the table with extreme bat power', async () => {
    const c = structuredClone(CONFIG);
    c.bat.swingSpeed = 35;
    for (const { ms, r } of await sweep(8, c)) expect(r.escaped, `escaped at ${ms} ms`).toBe(false);
  });
});
