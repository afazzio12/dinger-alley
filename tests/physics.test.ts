import { describe, expect, it } from 'vitest';
import { find, playBall, sweep } from './play';

describe('physics', () => {
  it('an ignored pitch drains and counts as taken', async () => {
    const r = await playBall(null);
    expect(find(r, 'ballOver')?.outcome).toBe('taken');
    expect(r.seconds).toBeLessThan(3);
  });

  it('a far too early swing misses', async () => {
    expect(find(await playBall(0.02), 'ballOver')?.outcome).toBe('missed');
  });

  it('the same timing always gives the same result', async () => {
    expect((await playBall(0.4)).events).toEqual((await playBall(0.4)).events);
  });

  it('every swing time ends cleanly, inside the table', async () => {
    const all = await sweep(4);
    for (const { ms, r } of all) {
        const h = find(r, 'hit');
        const b = find(r, 'homeRun') ? 'HR' : find(r, 'flap')?.index;
        console.log(ms, 'late', find(r, 'timing')?.lateMs.toFixed(0), 'speed', h?.speed.toFixed(1), 'dir', h?.directionDeg.toFixed(1), 'target', b, find(r, 'ballOver')?.outcome, r.seconds.toFixed(1), r.events.filter((e) => e.type === 'nudge').length || '');
      }
    for (const { ms, r } of all) {
      expect(r.escaped, `escaped at ${ms} ms`).toBe(false);
      expect(find(r, 'ballOver'), `never ended at ${ms} ms`).toBeDefined();
      expect(find(r, 'nudge'), `stuck at ${ms} ms`).toBeUndefined();
    }
  });
});
