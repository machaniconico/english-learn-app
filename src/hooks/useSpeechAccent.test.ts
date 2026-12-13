// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { notifyStorageRestored } from '../utils/storageRestore';
import { useSpeechAccent } from './useSpeechAccent';

const KEY = 'english-learn-speech-accent';

describe('useSpeechAccent', () => {
  it('defaults to US for missing or invalid values and reads a valid saved accent', () => {
    const { result, rerender } = renderHook(() => useSpeechAccent());
    expect(result.current.accent).toBe('en-US');
    localStorage.setItem(KEY, 'fr-FR');
    rerender();
    expect(result.current.accent).toBe('en-US');
    localStorage.setItem(KEY, 'en-AU');
    rerender();
    expect(result.current.accent).toBe('en-AU');
  });

  it('persists a change and immediately updates all mounted consumers', () => {
    const first = renderHook(() => useSpeechAccent());
    const second = renderHook(() => useSpeechAccent());

    act(() => first.result.current.setAccent('mixed'));

    expect(first.result.current.accent).toBe('mixed');
    expect(second.result.current.accent).toBe('mixed');
    expect(localStorage.getItem(KEY)).toBe('mixed');
    expect(renderHook(() => useSpeechAccent()).result.current.accent).toBe('mixed');
  });

  it('refreshes on cross-tab changes and backup restore', () => {
    const { result } = renderHook(() => useSpeechAccent());

    act(() => {
      localStorage.setItem(KEY, 'en-GB');
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    });
    expect(result.current.accent).toBe('en-GB');

    act(() => {
      localStorage.removeItem(KEY);
      notifyStorageRestored({ mode: 'replace' });
    });
    expect(result.current.accent).toBe('en-US');
  });

  it('shares changes even when localStorage writes fail', () => {
    const first = renderHook(() => useSpeechAccent());
    const second = renderHook(() => useSpeechAccent());
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage is unavailable');
    });
    try {
      act(() => first.result.current.setAccent('en-GB'));
      expect(second.result.current.accent).toBe('en-GB');
      expect(localStorage.getItem(KEY)).toBeNull();
    } finally {
      setItem.mockRestore();
      act(() => notifyStorageRestored());
    }
  });
});
