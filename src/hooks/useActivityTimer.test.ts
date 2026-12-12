// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useActivityTimer } from './useActivityTimer';

const KEY = 'english-learn-study-time';
const read = () => JSON.parse(localStorage.getItem(KEY) ?? '{}');

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T10:00:00'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useActivityTimer', () => {
  it('sets currentActivity while mounted and records a session on unmount', () => {
    const { unmount } = renderHook(() => useActivityTimer('reading'));
    expect(read().currentActivity).toBe('reading');

    vi.setSystemTime(new Date('2026-12-01T10:00:05'));
    unmount();

    const state = read();
    expect(state.currentActivity).toBeNull();
    expect(state.sessions).toHaveLength(1);
    expect(state.sessions[0].activity).toBe('reading');
    expect(state.sessions[0].duration).toBe(5);
  });

  it('does not start when disabled and stops when it becomes disabled', () => {
    const { rerender } = renderHook(({ on }) => useActivityTimer('drill', on), {
      initialProps: { on: false },
    });
    expect(read().currentActivity ?? null).toBeNull();

    rerender({ on: true });
    expect(read().currentActivity).toBe('drill');

    vi.setSystemTime(new Date('2026-12-01T10:00:03'));
    rerender({ on: false });
    expect(read().currentActivity).toBeNull();
    expect(read().sessions).toHaveLength(1);
  });
});
