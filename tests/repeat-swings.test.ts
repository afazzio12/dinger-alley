import { describe, expect, it } from 'vitest';
import { CONFIG, PITCH_TYPES, type PitchType } from '../src/config';
import { Sim, type SimEvent } from '../src/physics/sim';

/** Plays one pitch, calling `swing` whenever `when` says so. */
async function play(pitch: PitchType, when: (sim: Sim, t: number) => boolean) {
  const sim = await Sim.create(CONFIG);
  sim.pitching = true;
  sim.choosePitch(pitch, 0);
  const events: SimEvent[] = [];
  let t = 0;
  let escaped = false;
  while (t < 40 && !events.some((e) => e.type === 'ballOver')) {
    if (sim.phase === 'live') {
      t += sim.dt;
      if (when(sim, t)) sim.swing();
    }
    sim.step();
    if (sim.phase === 'live' && !sim.inBounds()) escaped = true;
    events.push(...sim.drainEvents());
  }
  return { events, escaped };
}

describe('repeat swings', () => {
  it('a ball that comes back can be hit again', async () => {
    let again = 0;
    for (let ms = 300; ms <= 560; ms += 4) {
      let first = false;
      const { events } = await play('fastball', (sim, t) => {
        if (!first && t >= ms / 1000) return (first = true);
        // Later swings: whenever the ball is rolling back into reach.
        return first && t > ms / 1000 + 0.35 && sim.velocity.z > 0 && sim.pos.z > 2.5 && Math.abs(sim.pos.x) < 0.7;
      });
      if (events.filter((e) => e.type === 'hit').length > 1) again++;
    }
    expect(again).toBeGreaterThan(0);
  });

  it('mashing the key never breaks the table, sticks the ball, or scores twice', async () => {
    for (const pitch of PITCH_TYPES)
      for (let gap = 0.06; gap < 0.7; gap += 0.08) {
        let next = 0;
        const { events, escaped } = await play(pitch, (_, t) => t >= next && ((next = t + gap), true));
        const label = `${pitch}, every ${gap.toFixed(2)} s`;
        expect(escaped, label).toBe(false);
        expect(events.filter((e) => e.type === 'ballOver').length, label).toBe(1);
        expect(events.filter((e) => e.type === 'flap' || e.type === 'homeRun').length, label).toBeLessThanOrEqual(1);
      }
  });
});
