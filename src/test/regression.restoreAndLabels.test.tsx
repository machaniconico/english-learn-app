import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { applyBackup, summarizeBackup, type BackupFile } from '../utils/backup';
import { useBookmarks, type BookmarkedItem } from '../hooks/useBookmarks';
import { useSpacedRepetition } from '../hooks/useSpacedRepetition';
import { useStudyTimer } from '../hooks/useStudyTimer';
import { useProgress } from '../hooks/useProgress';
import { useFontScale } from '../hooks/useFontScale';
import { useReminder } from '../hooks/useReminder';
import { useDarkMode } from '../hooks/useDarkMode';
import { useDrillMistakes } from '../hooks/useDrillMistakes';
import { useLastActivity } from '../hooks/useLastActivity';
import { onStorageRestored, type StorageRestoredDetail } from '../utils/storageRestore';

function backup(entries: Record<string, unknown>): BackupFile {
  const data = Object.fromEntries(
    Object.entries(entries).map(([key, value]) => [
      `english-learn-${key}`,
      typeof value === 'string' ? value : JSON.stringify(value),
    ]),
  );
  return { app: 'english-learn-app', version: 1, exportedAt: 0, data };
}

const restore = (entries: Record<string, unknown>) =>
  act(() => {
    applyBackup(backup(entries), 'replace');
  });

const stored = (key: string) => localStorage.getItem(`english-learn-${key}`);

const bookmark = (id: string): BookmarkedItem => ({
  id,
  english: id,
  japanese: id,
  pronunciation: id,
  source: 'test',
  addedAt: 1,
});

beforeEach(() => {
  localStorage.clear();
});

describe('#10 置き換え復元後のメモリ同期', () => {
  it('ブックマーク: 復元値に同期し、次の更新で古いデータを書き戻さない', () => {
    const { result } = renderHook(() => useBookmarks());
    act(() => result.current.addBookmark(bookmark('old')));

    restore({ bookmarks: [bookmark('restored')] });
    expect(result.current.bookmarks.map((b) => b.id)).toEqual(['restored']);

    act(() => result.current.addBookmark(bookmark('new')));
    expect(stored('bookmarks')).not.toContain('"old"');
    expect(stored('bookmarks')).toContain('"restored"');
  });

  it('SRS: 復元値に同期する', () => {
    const { result } = renderHook(() => useSpacedRepetition());
    act(() => result.current.addCard(bookmark('old')));

    restore({});
    expect(result.current.cards).toEqual([]);

    act(() => result.current.addCard(bookmark('new')));
    expect(stored('srs')).not.toContain('"old"');
  });

  it('学習時間: 計測中でも復元値に差し替わり、消えたキーは作り直さない', () => {
    const { result } = renderHook(() => useStudyTimer());
    act(() => result.current.startTimer('before-restore'));
    expect(result.current.isTracking).toBe(true);

    restore({});

    expect(result.current.isTracking).toBe(false);
    expect(stored('study-time')).toBeNull();
    act(() => result.current.stopTimer());
    expect(stored('study-time')).toBeNull();
  });

  it('進捗: 復元値に同期し、次の更新で古いデータを書き戻さない', () => {
    const { result } = renderHook(() => useProgress());
    act(() => result.current.saveFillInBlankScore('old-set', 90));

    restore({ progress: { lessons: {}, fillInBlankScores: { restored: 50 } } });
    expect(result.current.progress.fillInBlankScores).toEqual({ restored: 50 });

    act(() => result.current.saveFillInBlankScore('new-set', 10));
    expect(stored('progress')).not.toContain('old-set');
    expect(stored('progress')).toContain('restored');
  });

  it('進捗: 置き換え元に無ければキーを作り直さない', () => {
    renderHook(() => useProgress());
    restore({});
    expect(stored('progress')).toBeNull();
  });

  it('文字サイズ・テーマ・リマインダーを即時適用する', () => {
    const font = renderHook(() => useFontScale());
    const dark = renderHook(() => useDarkMode());
    const reminder = renderHook(() => useReminder());

    restore({
      'font-scale': 'small',
      theme: 'dark',
      reminder: { enabled: true, time: '07:30' },
    });

    expect(font.result.current.scale).toBe('small');
    expect(document.documentElement.style.fontSize).toBe('14px');
    expect(dark.result.current.mode).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(reminder.result.current.settings).toEqual({ enabled: true, time: '07:30' });

    restore({ theme: 'light' });
  });

  it('ドリル間違い: 復元値に同期する', () => {
    const { result } = renderHook(() => useDrillMistakes());
    act(() =>
      result.current.addMistake({
        id: 'q1',
        genre: 'vocabulary',
        difficulty: 'beginner',
        prompt: 'p',
        options: ['a', 'b', 'c', 'd'],
        correctIndex: 0,
        explanation: 'e',
      } as Parameters<typeof result.current.addMistake>[0]),
    );

    restore({});

    expect(result.current.mistakes).toEqual([]);
  });
});

describe('#18 バックアップ項目の日本語ラベル', () => {
  it('既知キーと日付つきキーを日本語にする', () => {
    const keys = [
      'weekly-goal',
      'font-scale',
      'reminder',
      'reminder-last-notified',
      'word-notes',
      'recent-words',
      'search-history',
      'last-activity',
      'category-history',
      'daily-quiz-prefs',
      'practice-quiz-prefs',
      'typing-records',
    ];
    const entries = summarizeBackup(backup(Object.fromEntries(keys.map((k) => [k, 'x']))));
    for (const entry of entries) {
      expect(entry.label).not.toMatch(/^[a-z-]+$/);
    }

    const dated = summarizeBackup(
      backup({ 'daily-challenge-2026-06-01': 'x', 'daily-quiz-2026-06-02': 'x' }),
    ).map((e) => e.label);
    expect(dated).toContain('日替わりチャレンジ (2026-06-01)');
    expect(dated).toContain('日替わりクイズ (2026-06-02)');
  });
});

describe('復元データに残った進行中タイマー', () => {
  const past = { date: '2026-01-01', startTime: Date.now() - 1000, endTime: Date.now(), duration: 1, activity: 'past' };
  const inProgress = () => ({
    sessions: [past],
    currentActivity: 'stale',
    currentStart: Date.now() - 86_400_000,
    lastInteraction: Date.now(),
  });
  const cleared = { currentActivity: null, currentStart: null, lastInteraction: null };

  it.each(['replace', 'merge'] as const)('%s 復元では sessions だけを戻し、計測は再開しない', (mode) => {
    const { result } = renderHook(() => useStudyTimer());

    act(() => {
      applyBackup(backup({ 'study-time': inProgress() }), mode);
    });

    expect(result.current.isTracking).toBe(false);
    expect(JSON.parse(stored('study-time')!)).toEqual({ sessions: [past], ...cleared });
    act(() => result.current.stopTimer());
    expect(result.current.getSessions(1)).toEqual([past]);
  });

  it.each([
    ['lastInteraction が無い', { lastInteraction: null }],
    [
      'アイドル上限超過で記録できる長さが無い',
      { currentStart: Date.now() - 3_600_000, lastInteraction: Date.now() - 3_600_000 },
    ],
  ])('読み込み時: %s 場合は進行中扱いにしない', (_name, override) => {
    localStorage.setItem('english-learn-study-time', JSON.stringify({ ...inProgress(), ...override }));

    const { result } = renderHook(() => useStudyTimer());

    expect(result.current.isTracking).toBe(false);
    act(() => result.current.stopTimer());
    expect(result.current.getSessions(1)).toEqual([past]);
  });
});

describe('直近の学習: 復元後の同期', () => {
  const before = { path: '/before', label: '復元前' };
  const restored = { path: '/restored', label: '復元後' };

  it('全インスタンスが復元値を読み直し、復元前と同じパスも保存し直す', () => {
    const writer = renderHook(() => useLastActivity());
    const reader = renderHook(() => useLastActivity());
    act(() => writer.result.current.record(before));

    restore({ 'last-activity': restored });
    expect(writer.result.current.last).toEqual(restored);
    expect(reader.result.current.last).toEqual(restored);

    act(() => writer.result.current.record(before));
    expect(JSON.parse(stored('last-activity')!)).toEqual(before);
  });

  it('置き換え元に無ければ null になり、キーを作り直さない', () => {
    const { result } = renderHook(() => useLastActivity());
    act(() => result.current.record(before));

    restore({});

    expect(result.current.last).toBeNull();
    expect(stored('last-activity')).toBeNull();
  });
});

describe('Object の継承プロパティ名を持つキー', () => {
  it('そのままの名前をラベルにして並べ替えできる', () => {
    const keys = ['__proto__', 'constructor', 'toString', 'hasOwnProperty'];
    const entries = summarizeBackup(backup(Object.fromEntries(keys.map((k) => [k, 'x']))));

    expect(entries.map((e) => e.label).sort()).toEqual([...keys].sort());
  });
});

describe('merge 復元と進行中の学習タイマー', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const tenMinutes = () => {
    const { result } = renderHook(() => useStudyTimer());
    act(() => result.current.startTimer('merge-keep'));
    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000);
    });
    return result;
  };

  it('STORAGE_KEY を含まない merge 復元では計測が維持され、停止後に約10分の記録が残る', () => {
    const result = tenMinutes();

    act(() => {
      applyBackup(backup({ theme: 'dark' }), 'merge');
    });

    expect(result.current.isTracking).toBe(true);
    act(() => result.current.stopTimer());
    const sessions = result.current.getSessions(1);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].activity).toBe('merge-keep');
    expect(sessions[0].duration).toBeGreaterThanOrEqual(590);
  });

  it.each([
    ['replace', { theme: 'dark' }],
    ['merge', { 'study-time': { sessions: [] } }],
  ] as const)('%s で STORAGE_KEY が対象なら従来通り計測をリセットする', (mode, entries) => {
    const result = tenMinutes();

    act(() => {
      applyBackup(backup(entries), mode);
    });

    expect(result.current.isTracking).toBe(false);
  });
});

// setItem を差し替えられるメモリ上の Storage。
function fakeStorage(
  initial: Record<string, string>,
  failSetItem: (key: string, calls: number) => boolean,
): Storage {
  const map = new Map(Object.entries(initial));
  let calls = 0;
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      calls++;
      if (failSetItem(k, calls)) throw new Error('QuotaExceededError');
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  } as Storage;
}

function collectRestored() {
  const events: (StorageRestoredDetail | undefined)[] = [];
  const off = onStorageRestored((d) => events.push(d));
  return { events, off };
}

describe('復元の途中失敗と通知', () => {
  it('merge: 失敗より後ろの study-time は通知せず、書けたキーだけ通知する', () => {
    const { events, off } = collectRestored();
    const storage = fakeStorage({}, (k) => k === 'english-learn-progress');

    expect(() =>
      applyBackup(backup({ bookmarks: [], progress: {}, 'study-time': { sessions: [] } }), 'merge', storage),
    ).toThrow();
    off();

    expect(events).toHaveLength(1);
    expect(events[0]?.mode).toBe('merge');
    expect(events[0]?.keys).toEqual(['english-learn-bookmarks']);
    expect(events[0]?.keys).not.toContain('english-learn-study-time');
  });

  it('merge: 最初のキーで失敗して何も書けなければ通知しない', () => {
    const { events, off } = collectRestored();
    const storage = fakeStorage({}, () => true);

    expect(() => applyBackup(backup({ bookmarks: [] }), 'merge', storage)).toThrow();
    off();

    expect(events).toHaveLength(0);
  });

  it('replace: 途中失敗してもロールバックに成功すれば通知しない', () => {
    const { events, off } = collectRestored();
    const storage = fakeStorage({ 'english-learn-old': 'keep' }, (k) => k === 'english-learn-progress');

    expect(() => applyBackup(backup({ bookmarks: [], progress: {} }), 'replace', storage)).toThrow(
      /元の状態に戻しました/,
    );
    off();

    expect(events).toHaveLength(0);
    expect(storage.getItem('english-learn-old')).toBe('keep');
    expect(storage.getItem('english-learn-bookmarks')).toBeNull();
  });

  it('replace: ロールバックも失敗したら復元失敗のエラーを投げ、変わりうるキーを通知する', () => {
    const { events, off } = collectRestored();
    // 2 回目の setItem(progress) で失敗し、以降は全て失敗 = ロールバックも失敗。
    const storage = fakeStorage({ 'english-learn-old': 'keep' }, (_k, calls) => calls >= 2);

    let message = '';
    try {
      applyBackup(backup({ bookmarks: [], progress: {} }), 'replace', storage);
    } catch (error) {
      message = (error as Error).message;
    }
    off();

    expect(message).toMatch(/元の状態への復元にも失敗しました.*progress/);
    expect(message).not.toContain('元の状態に戻しました');
    expect(events).toHaveLength(1);
    expect(events[0]?.mode).toBe('replace');
    expect(events[0]?.keys).toEqual(
      expect.arrayContaining(['english-learn-old', 'english-learn-bookmarks', 'english-learn-progress']),
    );
  });
});

describe('学習時間: 壊れた sessions 要素', () => {
  const good = { date: '2026-01-01', startTime: Date.now() - 1000, endTime: Date.now(), duration: 1, activity: 'good' };
  const junk = [
    null,
    42,
    'x',
    [],
    {},
    { startTime: 'x' },
    { ...good, duration: 'x' },
    { ...good, startTime: null },
    { ...good, date: 5 },
    { ...good, activity: undefined },
  ];

  it('読み込み時に不正要素を捨て、正常なセッションだけ残る', () => {
    localStorage.setItem('english-learn-study-time', JSON.stringify({ sessions: [...junk, good] }));

    const { result } = renderHook(() => useStudyTimer());

    expect(result.current.getSessions(1)).toEqual([good]);
    expect(result.current.getStreak().longest).toBe(1);
  });

  it.each(['replace', 'merge'] as const)('%s 復元(storage restored 経路)でもクラッシュせず正常分だけ残る', (mode) => {
    const { result } = renderHook(() => useStudyTimer());

    act(() => {
      applyBackup(backup({ 'study-time': { sessions: [...junk, good] } }), mode);
    });

    expect(result.current.getSessions(1)).toEqual([good]);
  });
});
