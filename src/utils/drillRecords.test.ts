import { beforeEach, describe, expect, it } from 'vitest';
import {
  DRILL_HISTORY_LIMIT,
  DRILL_RECORDS_KEY,
  createEmptyDrillRecords,
  formatElapsedMs,
  getBestTimeAttackCorrect,
  loadDrillRecords,
  recordDrillSession,
  saveDrillRecords,
  updateDrillBestCombo,
  type DrillSessionHistoryEntry,
} from './drillRecords';

function makeEntry(overrides: Partial<DrillSessionHistoryEntry> = {}): DrillSessionHistoryEntry {
  return {
    mode: 'quick-5',
    answered: 5,
    correct: 4,
    accuracy: 80,
    maxCombo: 3,
    elapsedMs: 30_000,
    genre: 'random',
    difficulty: 'beginner',
    timestamp: 1_700_000_000_000,
    ...overrides,
  };
}

describe('drillRecords', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('creates an empty records object', () => {
    expect(createEmptyDrillRecords()).toEqual({
      bestCombo: 0,
      quickBests: {},
      timeAttackBests: {},
      quickPerfectCount: 0,
      history: [],
    });
  });

  it('records first quick session as new best and updates combo', () => {
    const empty = createEmptyDrillRecords();
    const res = recordDrillSession(empty, makeEntry({ accuracy: 80, elapsedMs: 35_000, maxCombo: 3 }));

    expect(res.isNewBest).toBe(true);
    expect(res.isNewComboBest).toBe(true);
    expect(res.next.bestCombo).toBe(3);
    expect(res.next.quickBests['5']).toEqual({
      accuracy: 80,
      elapsedMs: 35_000,
      achievedAt: 1_700_000_000_000,
    });
    expect(res.next.quickPerfectCount).toBe(0);
    expect(res.next.history).toHaveLength(1);
  });

  it('updates quick best on higher accuracy or faster elapsed time at same accuracy', () => {
    const first = recordDrillSession(
      createEmptyDrillRecords(),
      makeEntry({ accuracy: 80, elapsedMs: 35_000, maxCombo: 3 }),
    ).next;

    // Lower accuracy -> not a new best
    const worse = recordDrillSession(first, makeEntry({ accuracy: 60, elapsedMs: 10_000, maxCombo: 2 }));
    expect(worse.isNewBest).toBe(false);
    expect(worse.next.quickBests['5']?.accuracy).toBe(80);

    // Same accuracy, slower -> not a new best
    const slower = recordDrillSession(worse.next, makeEntry({ accuracy: 80, elapsedMs: 40_000 }));
    expect(slower.isNewBest).toBe(false);

    // Same accuracy, faster -> new best!
    const faster = recordDrillSession(slower.next, makeEntry({ accuracy: 80, elapsedMs: 22_000 }));
    expect(faster.isNewBest).toBe(true);
    expect(faster.next.quickBests['5']?.elapsedMs).toBe(22_000);

    // Higher accuracy (100%) -> new best + increments quickPerfectCount
    const perfect = recordDrillSession(
      faster.next,
      makeEntry({ correct: 5, accuracy: 100, elapsedMs: 50_000, maxCombo: 5 }),
    );
    expect(perfect.isNewBest).toBe(true);
    expect(perfect.isNewComboBest).toBe(true);
    expect(perfect.next.quickBests['5']?.accuracy).toBe(100);
    expect(perfect.next.quickPerfectCount).toBe(1);
  });

  it('updates time attack best on higher correct count or higher accuracy on tie', () => {
    const first = recordDrillSession(
      createEmptyDrillRecords(),
      makeEntry({ mode: 'ta-60', answered: 15, correct: 12, accuracy: 80, elapsedMs: 60_000 }),
    );
    expect(first.isNewBest).toBe(true);
    expect(first.next.timeAttackBests['60']?.correct).toBe(12);

    // Tie on correct count, higher accuracy -> new best
    const tieBetter = recordDrillSession(
      first.next,
      makeEntry({ mode: 'ta-60', answered: 13, correct: 12, accuracy: 92, elapsedMs: 60_000 }),
    );
    expect(tieBetter.isNewBest).toBe(true);
    expect(tieBetter.next.timeAttackBests['60']?.accuracy).toBe(92);

    // Higher correct count -> new best
    const moreCorrect = recordDrillSession(
      tieBetter.next,
      makeEntry({ mode: 'ta-60', answered: 20, correct: 16, accuracy: 80, elapsedMs: 60_000 }),
    );
    expect(moreCorrect.isNewBest).toBe(true);
    expect(getBestTimeAttackCorrect(moreCorrect.next)).toBe(16);
  });

  it('caps history length at DRILL_HISTORY_LIMIT keeping newest entries first', () => {
    let state = createEmptyDrillRecords();
    for (let i = 0; i < DRILL_HISTORY_LIMIT + 5; i++) {
      state = recordDrillSession(state, makeEntry({ timestamp: 1000 + i })).next;
    }
    expect(state.history).toHaveLength(DRILL_HISTORY_LIMIT);
    expect(state.history[0].timestamp).toBe(1000 + DRILL_HISTORY_LIMIT + 4);
  });

  it('updates best combo directly without mutating when not exceeded', () => {
    const initial = createEmptyDrillRecords();
    const updated = updateDrillBestCombo(initial, 7);
    expect(updated.bestCombo).toBe(7);
    expect(updateDrillBestCombo(updated, 5)).toBe(updated);
  });

  it('persists and recovers safely from corrupted localStorage', () => {
    const saved = recordDrillSession(createEmptyDrillRecords(), makeEntry()).next;
    saveDrillRecords(saved);
    expect(loadDrillRecords()).toEqual(saved);

    localStorage.setItem(DRILL_RECORDS_KEY, '{broken');
    expect(loadDrillRecords()).toEqual(createEmptyDrillRecords());
  });

  it('formats elapsed milliseconds cleanly', () => {
    expect(formatElapsedMs(0)).toBe('0秒');
    expect(formatElapsedMs(42_400)).toBe('42秒');
    expect(formatElapsedMs(60_000)).toBe('1分');
    expect(formatElapsedMs(75_000)).toBe('1分15秒');
  });

  it.each(['quick-5', 'ta-60', 'ta-120'] as const)(
    '%s の全問不正解は初回でも自己ベストにしない',
    (mode) => {
      const zero = recordDrillSession(
        createEmptyDrillRecords(),
        makeEntry({ mode, correct: 0, accuracy: 0, maxCombo: 0 }),
      );
      expect(zero.isNewBest).toBe(false);
      expect(zero.isNewComboBest).toBe(false);
      expect(zero.next.quickBests).toEqual({});
      expect(zero.next.timeAttackBests).toEqual({});
      expect(zero.next.history).toHaveLength(1);
    },
  );
});
