// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useHomePreferences } from './useHomePreferences';
import { DEFAULT_PINNED_IDS } from '../utils/homeShortcuts';
import { notifyStorageRestored } from '../utils/storageRestore';

beforeEach(() => {
  localStorage.clear();
  // 保存失敗時のメモリ上の値をテスト間で持ち越さない。
  notifyStorageRestored();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const render = () => renderHook(() => useHomePreferences());

describe('useHomePreferences', () => {
  it('初期値を返す', () => {
    const { result } = render();
    expect(result.current.pinnedIds).toEqual(DEFAULT_PINNED_IDS);
    expect(result.current.pinnedFeatures.map((f) => f.id)).toEqual(DEFAULT_PINNED_IDS);
    expect(result.current.goalView).toBe('all');
    expect(result.current.isPinned('drill')).toBe(true);
    expect(result.current.isFull).toBe(false);
  });

  it('連続して追加しても取りこぼさず、上限と未知IDを拒否する', () => {
    const { result } = render();
    act(() => {
      result.current.togglePin('decks');
      result.current.togglePin('typing');
      result.current.togglePin('score');
      result.current.togglePin('unknown');
    });
    expect(result.current.pinnedIds).toEqual([...DEFAULT_PINNED_IDS, 'decks', 'typing']);
    expect(result.current.isFull).toBe(true);

    act(() => result.current.togglePin('decks'));
    expect(result.current.isPinned('decks')).toBe(false);
  });

  it('左右に移動し、端では何もしない', () => {
    const { result } = render();
    act(() => result.current.movePin('daily-course', 'left'));
    expect(result.current.pinnedIds).toEqual(DEFAULT_PINNED_IDS);
    act(() => result.current.movePin('toeic-mock', 'right'));
    expect(result.current.pinnedIds).toEqual(DEFAULT_PINNED_IDS);
    act(() => result.current.movePin('srs', 'left'));
    expect(result.current.pinnedIds).toEqual(['daily-course', 'srs', 'drill', 'toeic-mock']);
    act(() => result.current.resetPins());
    expect(result.current.pinnedIds).toEqual(DEFAULT_PINNED_IDS);
  });

  it('目的と全解除を保存して読み戻す', () => {
    const first = render();
    act(() => {
      first.result.current.setGoalView('toeic');
      DEFAULT_PINNED_IDS.forEach((id) => first.result.current.togglePin(id));
    });
    first.unmount();

    const { result } = render();
    expect(result.current.goalView).toBe('toeic');
    expect(result.current.pinnedIds).toEqual([]);
  });

  it('保存に失敗してもこのタブでは操作結果を保つ', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const { result } = render();
    act(() => {
      result.current.togglePin('decks');
      result.current.setGoalView('vocab');
    });
    expect(result.current.isPinned('decks')).toBe(true);
    expect(result.current.goalView).toBe('vocab');
  });

  it('バックアップ復元と別タブの変更を反映する', () => {
    const { result } = render();
    act(() => {
      localStorage.setItem('english-learn-home-pins', '["decks"]');
      notifyStorageRestored({ mode: 'merge', keys: ['english-learn-home-pins'] });
    });
    expect(result.current.pinnedIds).toEqual(['decks']);

    act(() => {
      localStorage.setItem('english-learn-home-goal', 'speaking');
      window.dispatchEvent(new StorageEvent('storage', { key: 'english-learn-home-goal' }));
    });
    expect(result.current.goalView).toBe('speaking');
  });
});
