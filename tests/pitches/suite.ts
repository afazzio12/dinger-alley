import { describe, expect, it } from 'vitest';
import { CONFIG, PRESETS, type PitchType } from '../../src/config';
import { applyLevels, type PresetName } from '../../src/settings';
import { find, playBall, summary, sweep } from '../play';

/** Checks one pitch at one difficulty. Each has its own small file so they run in parallel. */
export function pitchSuite(preset: PresetName, pitch: PitchType) {
  const config = structuredClone(CONFIG);
  applyLevels(PRESETS[preset], config);
  describe(`${preset} ${pitch}`, () => {
      it(`is safe, crosses the plate, and can be hit for a home run`, async () => {
        const taken = await playBall(null, config, pitch);
        expect(find(taken, 'ballOver')?.outcome).toBe('taken');
        const all = await sweep(2, config, pitch);
        if (process.env.PRINT) console.log(`${preset} ${pitch}: ${summary(all)}`);
        for (const { ms, r } of all) {
          expect(r.escaped, `escaped at ${ms} ms`).toBe(false);
          expect(find(r, 'ballOver'), `never ended at ${ms} ms`).toBeDefined();
        }
        expect(all.filter(({ r }) => find(r, 'homeRun')).length).toBeGreaterThan(0);
        expect(new Set(all.map(({ r }) => find(r, 'flap')?.bases)).size).toBeGreaterThan(4); // all four kinds, plus none
      });
  });
}
