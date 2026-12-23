import { cleanSettings, type Settings } from './settings';

export interface HighScore {
  runs: number;
  difficulty: string;
  /** ISO date, such as 2026-12-23. */
  date: string;
}

const MAX_SCORES = 5;
const SETTINGS_KEY = 'dinger-alley.settings';
const SCORES_KEY = 'dinger-alley.scores';

// Storage can be missing or blocked; the game then simply doesn't remember.
function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* not saved */
  }
}

export const loadSettings = () => cleanSettings(read(SETTINGS_KEY));
export const saveSettings = (s: Settings) => write(SETTINGS_KEY, s);

export function cleanScores(saved: unknown): HighScore[] {
  if (!Array.isArray(saved)) return [];
  return saved
    .filter((s) => s && Number.isInteger(s.runs) && s.runs > 0 && typeof s.difficulty === 'string' && typeof s.date === 'string')
    .sort((a, b) => b.runs - a.runs)
    .slice(0, MAX_SCORES);
}

/** Adds a score if it makes the list. `place` is its position from 0, or -1. */
export function addScore(scores: HighScore[], score: HighScore): { scores: HighScore[]; place: number } {
  const next = cleanScores([...scores, score]);
  return { scores: next, place: next.indexOf(score) };
}

export const loadScores = () => cleanScores(read(SCORES_KEY));
export const saveScores = (s: HighScore[]) => write(SCORES_KEY, s);
