import { DRILL_DIFFICULTIES, DRILL_GENRES } from './drillTypes';
import type { DrillDifficulty, DrillGenre, DrillGenreSelection } from './drillTypes';

export const DRILL_RECORDS_KEY = 'english-learn-drill-records';
export const DRILL_HISTORY_LIMIT = 30;

export type DrillSessionMode = 'endless' | 'quick-5' | 'quick-10' | 'quick-20' | 'ta-60' | 'ta-120';
export type QuickSizeKey = '5' | '10' | '20';
export type TimeAttackKey = '60' | '120';

export interface QuickBestRecord {
  accuracy: number;
  elapsedMs: number;
  achievedAt: number;
}

export interface TimeAttackBestRecord {
  correct: number;
  answered: number;
  accuracy: number;
  achievedAt: number;
}

export interface DrillSessionHistoryEntry {
  mode: DrillSessionMode;
  answered: number;
  correct: number;
  accuracy: number;
  maxCombo: number;
  elapsedMs: number;
  genre: DrillGenreSelection;
  difficulty: DrillDifficulty;
  timestamp: number;
}

export interface DrillRecordsData {
  bestCombo: number;
  quickBests: Partial<Record<QuickSizeKey, QuickBestRecord>>;
  timeAttackBests: Partial<Record<TimeAttackKey, TimeAttackBestRecord>>;
  quickPerfectCount: number;
  history: DrillSessionHistoryEntry[];
}

export interface RecordDrillSessionResult {
  next: DrillRecordsData;
  isNewBest: boolean;
  isNewComboBest: boolean;
}

const VALID_MODES: readonly DrillSessionMode[] = [
  'endless',
  'quick-5',
  'quick-10',
  'quick-20',
  'ta-60',
  'ta-120',
];
const QUICK_SIZE_KEYS: readonly QuickSizeKey[] = ['5', '10', '20'];
const TIME_ATTACK_KEYS: readonly TimeAttackKey[] = ['60', '120'];
const DRILL_GENRE_VALUES: readonly DrillGenre[] = DRILL_GENRES.map((g) => g.value);
const DRILL_DIFFICULTY_VALUES: readonly DrillDifficulty[] = DRILL_DIFFICULTIES.map((d) => d.value);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isValidMode(value: unknown): value is DrillSessionMode {
  return VALID_MODES.includes(value as DrillSessionMode);
}

function isValidGenreSelection(value: unknown): value is DrillGenreSelection {
  return value === 'random' || value === 'weak' || DRILL_GENRE_VALUES.includes(value as DrillGenre);
}

function isValidDifficulty(value: unknown): value is DrillDifficulty {
  return DRILL_DIFFICULTY_VALUES.includes(value as DrillDifficulty);
}

function isQuickBestRecord(value: unknown): value is QuickBestRecord {
  if (!isRecord(value)) return false;
  return (
    isNonNegativeNumber(value.accuracy) &&
    value.accuracy <= 100 &&
    isNonNegativeNumber(value.elapsedMs) &&
    isNonNegativeNumber(value.achievedAt)
  );
}

function isTimeAttackBestRecord(value: unknown): value is TimeAttackBestRecord {
  if (!isRecord(value)) return false;
  return (
    isNonNegativeInt(value.correct) &&
    isNonNegativeInt(value.answered) &&
    value.correct <= value.answered &&
    isNonNegativeNumber(value.accuracy) &&
    value.accuracy <= 100 &&
    isNonNegativeNumber(value.achievedAt)
  );
}

function isHistoryEntry(value: unknown): value is DrillSessionHistoryEntry {
  if (!isRecord(value)) return false;
  return (
    isValidMode(value.mode) &&
    isNonNegativeInt(value.answered) &&
    isNonNegativeInt(value.correct) &&
    value.correct <= value.answered &&
    isNonNegativeNumber(value.accuracy) &&
    value.accuracy <= 100 &&
    isNonNegativeInt(value.maxCombo) &&
    isNonNegativeNumber(value.elapsedMs) &&
    isValidGenreSelection(value.genre) &&
    isValidDifficulty(value.difficulty) &&
    isNonNegativeNumber(value.timestamp)
  );
}

export function createEmptyDrillRecords(): DrillRecordsData {
  return {
    bestCombo: 0,
    quickBests: {},
    timeAttackBests: {},
    quickPerfectCount: 0,
    history: [],
  };
}

function quickSizeFromMode(mode: DrillSessionMode): QuickSizeKey | null {
  if (mode === 'quick-5') return '5';
  if (mode === 'quick-10') return '10';
  if (mode === 'quick-20') return '20';
  return null;
}

function timeAttackKeyFromMode(mode: DrillSessionMode): TimeAttackKey | null {
  if (mode === 'ta-60') return '60';
  if (mode === 'ta-120') return '120';
  return null;
}

function isBetterQuickBest(
  candidate: { correct: number; accuracy: number; elapsedMs: number },
  current: QuickBestRecord | undefined,
): boolean {
  // 全問不正解は初回でも自己ベストにしない。
  if (candidate.correct <= 0) return false;
  if (!current) return true;
  if (candidate.accuracy !== current.accuracy) {
    return candidate.accuracy > current.accuracy;
  }
  return candidate.elapsedMs < current.elapsedMs;
}

function isBetterTimeAttackBest(
  candidate: { correct: number; accuracy: number },
  current: TimeAttackBestRecord | undefined,
): boolean {
  if (candidate.correct <= 0) return false;
  if (!current) return true;
  if (candidate.correct !== current.correct) {
    return candidate.correct > current.correct;
  }
  return candidate.accuracy > current.accuracy;
}

/** セッション完了記録を反映し、自己ベスト更新フラグと共に新しいレコードを返す。 */
export function recordDrillSession(
  prev: DrillRecordsData,
  entry: DrillSessionHistoryEntry,
): RecordDrillSessionResult {
  const isNewComboBest = entry.maxCombo > 0 && entry.maxCombo > prev.bestCombo;
  const bestCombo = Math.max(prev.bestCombo, entry.maxCombo);

  let isNewBest = false;
  const quickBests = { ...prev.quickBests };
  const timeAttackBests = { ...prev.timeAttackBests };
  let quickPerfectCount = prev.quickPerfectCount;

  const quickSize = quickSizeFromMode(entry.mode);
  if (quickSize && entry.answered > 0) {
    if (isBetterQuickBest(entry, prev.quickBests[quickSize])) {
      isNewBest = true;
      quickBests[quickSize] = {
        accuracy: entry.accuracy,
        elapsedMs: entry.elapsedMs,
        achievedAt: entry.timestamp,
      };
    }
    if (entry.accuracy === 100 && entry.correct === entry.answered) {
      quickPerfectCount += 1;
    }
  }

  const taKey = timeAttackKeyFromMode(entry.mode);
  if (taKey && entry.answered > 0) {
    if (isBetterTimeAttackBest(entry, prev.timeAttackBests[taKey])) {
      isNewBest = true;
      timeAttackBests[taKey] = {
        correct: entry.correct,
        answered: entry.answered,
        accuracy: entry.accuracy,
        achievedAt: entry.timestamp,
      };
    }
  }

  const history = [entry, ...prev.history].slice(0, DRILL_HISTORY_LIMIT);

  return {
    next: {
      bestCombo,
      quickBests,
      timeAttackBests,
      quickPerfectCount,
      history,
    },
    isNewBest,
    isNewComboBest,
  };
}

/** エンドレス等の途中で最大コンボだけを更新する。 */
export function updateDrillBestCombo(
  prev: DrillRecordsData,
  combo: number,
): DrillRecordsData {
  if (combo <= prev.bestCombo) return prev;
  return {
    ...prev,
    bestCombo: combo,
  };
}

/** タイムアタック全サイズの中での最高正解数を返す。 */
export function getBestTimeAttackCorrect(records: DrillRecordsData): number {
  let best = 0;
  for (const key of TIME_ATTACK_KEYS) {
    const rec = records.timeAttackBests[key];
    if (rec && rec.correct > best) {
      best = rec.correct;
    }
  }
  return best;
}

/** ミリ秒を日本語の経過時間表示に変換する（例: 42秒 / 1分15秒）。 */
export function formatElapsedMs(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.round(elapsedMs / 1000));
  if (totalSeconds < 60) return `${totalSeconds}秒`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds > 0 ? `${minutes}分${seconds}秒` : `${minutes}分`;
}

export function loadDrillRecords(): DrillRecordsData {
  try {
    if (typeof localStorage === 'undefined') return createEmptyDrillRecords();
    const raw = localStorage.getItem(DRILL_RECORDS_KEY);
    if (!raw) return createEmptyDrillRecords();

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return createEmptyDrillRecords();

    const bestCombo = isNonNegativeInt(parsed.bestCombo) ? parsed.bestCombo : 0;
    const quickPerfectCount = isNonNegativeInt(parsed.quickPerfectCount)
      ? parsed.quickPerfectCount
      : 0;

    const quickBests: Partial<Record<QuickSizeKey, QuickBestRecord>> = {};
    if (isRecord(parsed.quickBests)) {
      for (const key of QUICK_SIZE_KEYS) {
        const val = parsed.quickBests[key];
        if (isQuickBestRecord(val)) {
          quickBests[key] = { ...val };
        }
      }
    }

    const timeAttackBests: Partial<Record<TimeAttackKey, TimeAttackBestRecord>> = {};
    if (isRecord(parsed.timeAttackBests)) {
      for (const key of TIME_ATTACK_KEYS) {
        const val = parsed.timeAttackBests[key];
        if (isTimeAttackBestRecord(val)) {
          timeAttackBests[key] = { ...val };
        }
      }
    }

    const history: DrillSessionHistoryEntry[] = Array.isArray(parsed.history)
      ? parsed.history.filter(isHistoryEntry).slice(0, DRILL_HISTORY_LIMIT)
      : [];

    return {
      bestCombo,
      quickBests,
      timeAttackBests,
      quickPerfectCount,
      history,
    };
  } catch {
    return createEmptyDrillRecords();
  }
}

export function saveDrillRecords(records: DrillRecordsData): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(DRILL_RECORDS_KEY, JSON.stringify(records));
  } catch {
    // 永続化失敗時もドリル進行は継続する。
  }
}
