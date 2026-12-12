// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useExerciseRecorder, weakPointId } from './useExerciseRecorder';
import { useProgress, addDays } from './useProgress';

const read = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');

beforeEach(() => {
  localStorage.clear();
});

describe('weakPointId', () => {
  it('joins type, setId and key', () => {
    expect(weakPointId('part3', 'c1', 2)).toBe('part3:c1:2');
  });
});

describe('useExerciseRecorder', () => {
  it('recordComplete writes analytics and accuracy and calls saveScore', () => {
    const saveScore = vi.fn();
    const { result } = renderHook(() =>
      useExerciseRecorder({
        accuracyType: 'fill-in-blank',
        setId: 'fib-1',
        level: 'beginner',
        event: { type: 'quiz_complete', category: 'toeic' },
        saveScore,
      }),
    );
    act(() => result.current.recordComplete({ correct: 2, total: 3 }));

    expect(saveScore).toHaveBeenCalledWith(67);
    const events = read('english-learn-analytics');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'quiz_complete', category: 'toeic', score: 67 });
    expect('lessonId' in events[0]).toBe(false);
    const results = read('english-learn-accuracy');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      type: 'fill-in-blank', setId: 'fib-1', score: 67, total: 3, correct: 2, level: 'beginner',
    });
  });

  it('includes lessonId and skips accuracy when accuracyType is absent', () => {
    const { result } = renderHook(() =>
      useExerciseRecorder({
        setId: 'l1',
        event: { type: 'flashcard_complete', category: 'phrases', lessonId: 'l1' },
      }),
    );
    act(() => result.current.recordComplete({ correct: 1, total: 1 }));
    expect(read('english-learn-analytics')[0]).toMatchObject({ lessonId: 'l1', category: 'phrases', score: 100 });
    expect(read('english-learn-accuracy')).toBeNull();
  });

  it('records nothing when total is 0', () => {
    const saveScore = vi.fn();
    const { result } = renderHook(() =>
      useExerciseRecorder({
        accuracyType: 'reorder', setId: 's', event: { type: 'quiz_complete' }, saveScore,
      }),
    );
    act(() => result.current.recordComplete({ correct: 0, total: 0 }));
    expect(saveScore).not.toHaveBeenCalled();
    expect(read('english-learn-analytics')).toBeNull();
    expect(read('english-learn-accuracy')).toBeNull();
  });

  it.each([
    { correct: NaN, total: 1 },
    { correct: Infinity, total: 1 },
    { correct: 1, total: Infinity },
    { correct: 0, total: 0 },
  ])('records nothing for invalid input %o', (input) => {
    const saveScore = vi.fn();
    const { result } = renderHook(() =>
      useExerciseRecorder({
        accuracyType: 'reorder', setId: 's', event: { type: 'quiz_complete' }, saveScore,
      }),
    );
    act(() => result.current.recordComplete(input));
    expect(saveScore).not.toHaveBeenCalled();
    expect(localStorage.getItem('english-learn-analytics')).toBeNull();
    expect(localStorage.getItem('english-learn-accuracy')).toBeNull();
    expect(localStorage.getItem('english-learn-progress')).toBeNull();
  });

  it('clamps correct into 0..total', () => {
    const saveScore = vi.fn();
    const { result } = renderHook(() =>
      useExerciseRecorder({ accuracyType: 'reorder', setId: 's', event: { type: 'quiz_complete' }, saveScore }),
    );
    act(() => result.current.recordComplete({ correct: 5, total: 3 }));
    act(() => result.current.recordComplete({ correct: -2, total: 3 }));
    expect(saveScore.mock.calls).toEqual([[100], [0]]);
    expect(read('english-learn-accuracy')).toEqual([
      expect.objectContaining({ correct: 3, total: 3, score: 100 }),
      expect.objectContaining({ correct: 0, total: 3, score: 0 }),
    ]);
  });

  it('uses finite scorePct clamped to 0..100, else falls back to correct/total', () => {
    const saveScore = vi.fn();
    const { result } = renderHook(() =>
      useExerciseRecorder({ accuracyType: 'dictation', setId: 'd', event: { type: 'dictation_complete' }, saveScore }),
    );
    act(() => result.current.recordComplete({ correct: 1, total: 2, scorePct: 95 }));
    act(() => result.current.recordComplete({ correct: 1, total: 2, scorePct: 150 }));
    act(() => result.current.recordComplete({ correct: 1, total: 2, scorePct: -10 }));
    act(() => result.current.recordComplete({ correct: 1, total: 2, scorePct: NaN }));
    expect(saveScore.mock.calls).toEqual([[95], [100], [0], [50]]);
    expect(read('english-learn-analytics').map((e: { score: number }) => e.score)).toEqual([95, 100, 0, 50]);
    expect(read('english-learn-accuracy').map((r: { score: number }) => r.score)).toEqual([95, 100, 0, 50]);
  });

  it('records the study day even without saveScore, idempotently within a day', () => {
    const { result } = renderHook(() =>
      useExerciseRecorder({ accuracyType: 'part1', setId: 'p', event: { type: 'quiz_complete' } }),
    );
    act(() => result.current.recordComplete({ correct: 1, total: 2 }));
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(read('english-learn-progress')).toMatchObject({ lastStudyDate: today, streak: 1 });
    act(() => result.current.recordComplete({ correct: 2, total: 2 }));
    expect(read('english-learn-progress')).toMatchObject({ lastStudyDate: today, streak: 1 });
  });

  it('does not clobber a page useProgress instance: score kept and streak incremented once', () => {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem(
      'english-learn-progress',
      JSON.stringify({ lessons: {}, fillInBlankScores: {}, readingScores: {}, totalStudyTime: 0, streak: 3, lastStudyDate: addDays(today, -1), freezeTokens: 0 }),
    );
    const { result } = renderHook(() => {
      const { saveQuizScore } = useProgress();
      return useExerciseRecorder({
        setId: 'l1', event: { type: 'quiz_complete' }, saveScore: (pct) => saveQuizScore('l1', pct),
      });
    });
    act(() => result.current.recordComplete({ correct: 4, total: 5 }));
    expect(read('english-learn-progress')).toMatchObject({
      streak: 4,
      lastStudyDate: today,
      lessons: { l1: expect.objectContaining({ quizScore: 80 }) },
    });
  });

  it('recordMiss upserts the same id into one weak point and callbacks are stable', () => {
    const { result, rerender } = renderHook(() =>
      useExerciseRecorder({ accuracyType: 'part3', setId: 'c', event: { type: 'quiz_complete' } }),
    );
    const first = result.current;
    const wp = {
      id: weakPointId('part3', 'c', 0),
      type: 'part3' as const,
      question: { question: 'Where?' },
      wrongAnswer: 'A',
      correctAnswer: 'B',
    };
    act(() => result.current.recordMiss(wp));
    act(() => result.current.recordMiss({ ...wp, wrongAnswer: 'C' }));
    rerender();

    const stored = read('english-learn-weak-points');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ id: 'part3:c:0', wrongAnswer: 'C' });
    expect(result.current.recordComplete).toBe(first.recordComplete);
    expect(result.current.recordMiss).toBe(first.recordMiss);
  });
});
