import { CONFIG, PITCH_TYPES, PRESETS, SLIDERS, VOLUMES, type Config, type PitchType } from './config';

export type SliderName = keyof typeof SLIDERS;
export type Levels = Record<SliderName, number>;
export type PresetName = keyof typeof PRESETS;
export type Action = 'swing' | 'pause' | PitchType;
export type Keys = Record<Action, string>;

export interface Settings {
  levels: Levels;
  volumes: typeof VOLUMES;
  keys: Keys;
}

export const SLIDER_NAMES = Object.keys(SLIDERS) as SliderName[];
export const PRESET_NAMES = Object.keys(PRESETS) as PresetName[];
export const ACTIONS: Action[] = ['swing', 'pause', ...PITCH_TYPES];

export const ACTION_LABELS: Record<Action, string> = {
  swing: 'Swing the bat',
  pause: 'Pause',
  fastball: 'Fastball',
  slowball: 'Slow ball',
  changeup: 'Changeup',
  leftCurve: 'Left curve',
  rightCurve: 'Right curve',
};

export const DEFAULT_KEYS: Keys = {
  swing: 'Space',
  pause: 'KeyP',
  fastball: 'Digit1',
  slowball: 'Digit2',
  changeup: 'Digit3',
  leftCurve: 'Digit4',
  rightCurve: 'Digit5',
};

export const defaultSettings = (): Settings => ({ levels: { ...PRESETS.Normal }, volumes: { ...VOLUMES }, keys: { ...DEFAULT_KEYS } });

/** Rebuilds settings from saved data, replacing anything missing or out of range. */
export function cleanSettings(saved: unknown): Settings {
  const s = defaultSettings();
  const data = (saved ?? {}) as { levels?: Record<string, unknown>; volumes?: Record<string, unknown>; keys?: Record<string, unknown> };
  for (const n of SLIDER_NAMES) {
    const v = data.levels?.[n];
    if (typeof v === 'number' && Number.isFinite(v)) s.levels[n] = Math.min(SLIDERS[n].max, Math.max(SLIDERS[n].min, v));
  }
  for (const n of ['machine', 'crowd'] as const) {
    const v = data.volumes?.[n];
    if (typeof v === 'number' && Number.isFinite(v)) s.volumes[n] = Math.min(100, Math.max(0, v));
  }
  const keys = ACTIONS.map((a) => data.keys?.[a]);
  if (keys.every((k) => typeof k === 'string' && k) && new Set(keys).size === keys.length)
    ACTIONS.forEach((a, i) => (s.keys[a] = keys[i] as string));
  return s;
}

/** Writes slider levels into the config the simulation is using. Only call this between pitches. */
export function applyLevels(levels: Levels, live: Config) {
  live.pitch.speedScale = levels.pitchSpeed / 100;
  live.pitch.curveScale = levels.curve / 100;
  live.pitch.variety = levels.variety / 100;
  live.bat.swingSpeed = (CONFIG.bat.swingSpeed * levels.batPower) / 100;
  live.assist.timingForgiveness = levels.forgiveness / 100;
}

export function presetOf(levels: Levels): PresetName | 'Custom' {
  return PRESET_NAMES.find((p) => SLIDER_NAMES.every((n) => PRESETS[p][n] === levels[n])) ?? 'Custom';
}

/** Gives an action a key. If another action had it, the two swap, so no key ever does two things. */
export function bindKey(keys: Keys, action: Action, code: string) {
  const other = ACTIONS.find((a) => keys[a] === code);
  if (other) keys[other] = keys[action];
  keys[action] = code;
}

export function keyLabel(code: string): string {
  const arrows: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
  return arrows[code] ?? code.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
}
