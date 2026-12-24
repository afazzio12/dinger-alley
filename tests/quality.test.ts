import { beforeAll, describe, expect, it, vi } from 'vitest';

let Auto: typeof import('../src/render/quality').AutoResolution;
beforeAll(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('devicePixelRatio', 3);
  vi.stubGlobal('navigator', { maxTouchPoints: 5 });
  vi.stubGlobal('screen', { width: 390, height: 844 });
  ({ AutoResolution: Auto } = await import('../src/render/quality'));
});

/** Runs 20 seconds of frames, where `cost` gives the frame time at a resolution. */
function play(cost: (ratio: number) => number) {
  const used: number[] = [];
  const auto = new Auto((r) => used.push(r));
  for (let t = 0; t < 20000; ) {
    const ms = cost(auto.ratio);
    auto.frame(ms);
    t += ms;
  }
  return { used, final: auto.ratio };
}

describe('automatic resolution', () => {
  it('stays sharp on a phone that keeps up', () => {
    expect(play(() => 16.7)).toEqual({ used: [], final: 1.6 });
    expect(play(() => 8.3)).toEqual({ used: [], final: 1.6 });
  });
  it('drops only as far as it needs to', () => {
    expect(play((r) => Math.max(16.7, 10 * r * r)).final).toBe(1.3);
  });
  it('goes back up when a lower resolution does not help, as with a battery saver', () => {
    expect(play(() => 33.3)).toEqual({ used: [1.3, 1.6], final: 1.6 });
  });
});
