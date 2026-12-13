import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PINNED_IDS,
  HOME_FEATURE_CATALOG,
  HOME_GOAL_VIEWS,
  MAX_PINNED_FEATURES,
  loadGoalView,
  loadPinnedIds,
  parsePinnedIds,
  saveGoalView,
  savePinnedIds,
} from './homeShortcuts';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, v),
    removeItem: (k) => void store.delete(k),
    clear: () => store.clear(),
  };
}

const throwingStorage = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
} as unknown as Storage;

describe('HOME_FEATURE_CATALOG', () => {
  it('id と path が一意で、主要な機能を含む', () => {
    const ids = HOME_FEATURE_CATALOG.map((f) => f.id);
    const paths = HOME_FEATURE_CATALOG.map((f) => f.path);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/daily-course', '/shadowing', '/instant-composition', '/toeic-mock', '/drill', '/srs',
        '/weak-points', '/daily', '/daily-quiz', '/part1-listening', '/part2-listening',
        '/part3-listening', '/part4-listening', '/toeic-practice', '/reading-practice',
        '/pronunciation', '/dictation', '/typing', '/decks', '/score',
      ]),
    );
  });

  it('all 以外の各ビューに該当する機能がある', () => {
    for (const view of HOME_GOAL_VIEWS.filter((v) => v.id !== 'all')) {
      expect(HOME_FEATURE_CATALOG.some((f) => f.goals.includes(view.id))).toBe(true);
    }
  });
});

describe('parsePinnedIds', () => {
  it.each([null, '{broken', '{"a":1}', '"drill"', 'null', '["unknown", 3]'])(
    '%s は初期設定に戻す',
    (raw) => {
      expect(parsePinnedIds(raw)).toEqual(DEFAULT_PINNED_IDS);
    },
  );

  it('空配列は全解除として尊重する', () => {
    expect(parsePinnedIds('[]')).toEqual([]);
  });

  it('未知ID・重複を除き、上限で切り詰める', () => {
    const raw = JSON.stringify(['srs', 'unknown', 'srs', 'drill', 'daily', 'decks', 'typing', 'score', 'review']);
    const ids = parsePinnedIds(raw);
    expect(ids).toEqual(['srs', 'drill', 'daily', 'decks', 'typing', 'score']);
    expect(ids).toHaveLength(MAX_PINNED_FEATURES);
  });
});

describe('永続化ヘルパー', () => {
  it('保存した値を読み戻せる', () => {
    const s = memoryStorage();
    expect(savePinnedIds(['decks', 'unknown', 'srs'], s)).toBe(true);
    expect(saveGoalView('vocab', s)).toBe(true);
    expect(loadPinnedIds(s)).toEqual(['decks', 'srs']);
    expect(loadGoalView(s)).toBe('vocab');
  });

  it('未知の目的は all にする', () => {
    expect(loadGoalView(memoryStorage({ 'english-learn-home-goal': 'xxx' }))).toBe('all');
  });

  it('storage が例外を投げても落ちない', () => {
    expect(loadPinnedIds(throwingStorage)).toEqual(DEFAULT_PINNED_IDS);
    expect(loadGoalView(throwingStorage)).toBe('all');
    expect(savePinnedIds(['srs'], throwingStorage)).toBe(false);
    expect(saveGoalView('toeic', throwingStorage)).toBe(false);
  });
});
