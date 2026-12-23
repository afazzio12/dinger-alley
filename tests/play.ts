import { CONFIG, type Config, type PitchType } from '../src/config';
import { Sim, type SimEvent } from '../src/physics/sim';

export interface Result {
  events: SimEvent[];
  escaped: boolean;
  seconds: number;
  /** Seconds after release that each kind of event first happened. */
  times: Partial<Record<SimEvent['type'], number>>;
}

/** Plays one pitch, swinging `swingAt` seconds after release (or never). */
export async function playBall(swingAt: number | null, config: Config = CONFIG, pitch: PitchType = 'fastball'): Promise<Result> {
  const sim = await Sim.create(config);
  sim.pitching = true;
  sim.choosePitch(pitch, 0);
  const events: SimEvent[] = [];
  const times: Result['times'] = {};
  let t = 0;
  let escaped = false;
  let swung = false;
  while (t < 30) {
    if (sim.phase === 'live') {
      t += sim.dt;
      if (swingAt !== null && !swung && t >= swingAt) {
        sim.swing();
        swung = true;
      }
    }
    sim.step();
    if (sim.phase === 'live' && !sim.inBounds()) escaped = true;
    for (const e of sim.drainEvents()) {
      events.push(e);
      times[e.type] ??= t;
    }
    if (events.some((e) => e.type === 'ballOver')) break;
  }
  return { events, escaped, seconds: t, times };
}

export const find = <T extends SimEvent['type']>(r: Result, type: T) =>
  r.events.find((e) => e.type === type) as Extract<SimEvent, { type: T }> | undefined;

/** Swing times, in ms after release, that cover everything from a clear early miss to a clear late one. */
const SWINGS: Record<PitchType, [number, number]> = {
  fastball: [220, 620],
  slowball: [400, 860],
  changeup: [300, 800],
  leftCurve: [300, 760],
  rightCurve: [300, 760],
};

const cache = new Map<string, Promise<{ ms: number; r: Result }[]>>();
/** Tries swings across the whole pitch. Results never vary, so each sweep of the normal config is run once per file. */
export function sweep(stepMs: number, config = CONFIG, pitch: PitchType = 'fastball') {
  const run = async () => {
    const out: { ms: number; r: Result }[] = [];
    const [from, to] = SWINGS[pitch];
    for (let ms = from; ms <= to; ms += stepMs) out.push({ ms, r: await playBall(ms / 1000, config, pitch) });
    return out;
  };
  if (config !== CONFIG) return run();
  const key = `${pitch} ${stepMs}`;
  if (!cache.has(key)) cache.set(key, run());
  return cache.get(key)!;
}

/** One line showing what each swing time hits, for tuning. */
export const summary = (all: { ms: number; r: Result }[]) =>
  all.map(({ ms, r }) => `${ms}:${find(r, 'homeRun') ? 'HR' : (find(r, 'flap')?.index ?? (find(r, 'hit') ? 'back' : '-'))}`).join(' ');
