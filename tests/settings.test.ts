import { describe, expect, it } from 'vitest';
import { CONFIG, PITCH_TYPES, PRESETS } from '../src/config';
import { ComputerPitcher, humanHold } from '../src/pitcher';
import { applyLevels, bindKey, cleanSettings, DEFAULT_KEYS, defaultSettings, keyLabel, presetOf } from '../src/settings';
import { addScore, cleanScores, type HighScore } from '../src/storage';

describe('settings', () => {
  it('Normal is exactly the tuned config', () => {
    const live = structuredClone(CONFIG);
    applyLevels(PRESETS.Normal, live);
    expect(live).toEqual(CONFIG);
  });

  it('survive a save and load', () => {
    const s = defaultSettings();
    s.levels.batPower = 93;
    s.volumes.crowd = 0;
    bindKey(s.keys, 'swing', 'KeyB');
    expect(cleanSettings(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it('repair damaged saves', () => {
    for (const bad of [null, 5, 'x', {}, { levels: { batPower: 'high' }, keys: { swing: 3 } }]) expect(cleanSettings(bad)).toEqual(defaultSettings());
    expect(cleanSettings({ levels: { batPower: 9999 } }).levels.batPower).toBe(120);
    expect(cleanSettings({ volumes: { machine: -5, crowd: 'loud' } }).volumes).toEqual({ machine: 0, crowd: 70 });
    expect(cleanSettings({ keys: { ...DEFAULT_KEYS, pause: 'Space' } }).keys).toEqual(DEFAULT_KEYS);
  });

  it('name the preset, or Custom once a slider moves', () => {
    expect(presetOf(PRESETS.Hard)).toBe('Hard');
    expect(presetOf({ ...PRESETS.Hard, curve: 5 })).toBe('Custom');
  });

  it('swap keys rather than sharing one', () => {
    const keys = { ...DEFAULT_KEYS };
    bindKey(keys, 'swing', 'KeyP');
    expect([keys.swing, keys.pause]).toEqual(['KeyP', 'Space']);
    bindKey(keys, 'swing', 'KeyP');
    expect([keys.swing, keys.pause]).toEqual(['KeyP', 'Space']);
  });

  it('show readable key names', () => {
    expect(['KeyQ', 'Digit4', 'Space', 'ArrowLeft', 'ShiftRight'].map(keyLabel)).toEqual(['Q', '4', 'Space', '←', 'Shift Right']);
  });
});

describe('computer pitcher', () => {
  // A small repeatable random source, so this test can't fail by luck.
  const seeded = (a: number) => () => {
    a = (a * 1664525 + 1013904223) % 4294967296;
    return a / 4294967296;
  };
  const count = (variety: number) => {
    const c = structuredClone(CONFIG);
    c.pitch.variety = variety;
    const pitcher = new ComputerPitcher(seeded(7));
    const n = Object.fromEntries(PITCH_TYPES.map((t) => [t, 0]));
    for (let i = 0; i < 2000; i++) n[pitcher.next(c).type]++;
    return n;
  };

  it('throws only fastballs at zero variety', () => expect(count(0).fastball).toBe(2000));

  it('mixes all five evenly at full variety', () => {
    for (const n of Object.values(count(1))) expect(Math.abs(n - 400)).toBeLessThan(80);
  });

  it('leans on the fastball in between', () => {
    const n = count(0.4);
    for (const t of PITCH_TYPES) if (t !== 'fastball') expect(n.fastball).toBeGreaterThan(n[t]);
  });

  it('human pitches leave after a wait inside the configured range', () => {
    expect([humanHold(CONFIG, () => 0), humanHold(CONFIG, () => 1)]).toEqual(CONFIG.pitch.humanDelaySeconds);
  });
});

describe('high scores', () => {
  const score = (runs: number): HighScore => ({ runs, difficulty: 'Normal', date: '2026-12-23' });

  it('keep the best five, in order, and report the new place', () => {
    let scores: HighScore[] = [];
    for (const r of [4, 9, 2, 7, 5]) ({ scores } = addScore(scores, score(r)));
    const added = addScore(scores, score(8));
    expect(added.scores.map((s) => s.runs)).toEqual([9, 8, 7, 5, 4]);
    expect(added.place).toBe(1);
    expect(addScore(added.scores, score(1)).place).toBe(-1);
  });

  it('ignore scoreless games and damaged saves', () => {
    expect(addScore([], score(0))).toEqual({ scores: [], place: -1 });
    expect(cleanScores([null, { runs: 'x' }, score(3)])).toEqual([score(3)]);
    expect(cleanScores('junk')).toEqual([]);
  });
});
