import { afterEach, describe, expect, it, vi } from 'vitest';
import { readingPassages } from '../data/toeic/reading-passages';
import { buildMockExam, gradeMockExam, loadMockHistory, MOCK_COURSES, MOCK_PARTS, saveMockHistory } from './toeicMockExam';
import type { MockHistoryEntry } from './toeicMockExam';

const HISTORY_KEY = 'english-learn-toeic-mock-history';
const entry: MockHistoryEntry = {
  course: 'short', completedAt: 1_800_000_000_000, correct: 12, total: 18, totalScore: 670,
};

afterEach(() => vi.restoreAllMocks());

describe('buildMockExam', () => {
  it.each([['short', 18, 900], ['standard', 36, 1800]] as const)(
    'builds the %s course in order from whole source groups',
    (course, total, seconds) => {
      const { multiplier } = MOCK_COURSES[course];
      expect(MOCK_COURSES[course].seconds).toBe(seconds);
      expect(MOCK_PARTS.reduce((sum, part) => sum + part.minutes, 0) * multiplier * 60).toBe(seconds);
      for (const rand of [() => 0, () => 0.999]) {
        const questions = buildMockExam(course, rand);
        expect(questions).toHaveLength(total);
        expect(new Set(questions.map(({ id }) => id)).size).toBe(total);
        expect(questions.map(({ part }) => part)).toEqual(questions.map(({ part }) => part).sort((a, b) => a - b));
        for (const { part, min, max } of MOCK_PARTS) {
          const items = questions.filter((q) => q.part === part);
          expect(items.length).toBeGreaterThanOrEqual(min * multiplier);
          expect(items.length).toBeLessThanOrEqual(max * multiplier);
          expect(items.every((q) => q.options.length === (part === 2 ? 3 : 4) && q.options[q.correctIndex])).toBe(true);
          if (part === 3 || part === 4 || part === 7) {
            const groups = [...new Set(items.map(({ sourceId }) => sourceId))];
            expect(groups).toHaveLength(multiplier);
            for (const sourceId of groups) {
              const group = items.filter((q) => q.sourceId === sourceId);
              expect(items.slice(items.indexOf(group[0]), items.indexOf(group[0]) + group.length)).toEqual(group);
              const expectedKeys = part === 7
                ? readingPassages.find((passage) => passage.id === sourceId)?.questions.map((q) => q.id)
                : [0, 1, 2];
              expect(group.map(({ questionKey }) => questionKey)).toEqual(expectedKeys);
            }
          }
        }
        expect(questions).toEqual(buildMockExam(course, rand));
      }
      expect(buildMockExam(course, () => 0)).not.toEqual(buildMockExam(course, () => 0.999));
    },
  );
});

describe('gradeMockExam', () => {
  const questions = buildMockExam('short', () => 0);
  const allCorrect = Object.fromEntries(questions.map(({ id, correctIndex }) => [id, correctIndex]));

  it('returns section scores in five-point increments and counts wrong and missing answers', () => {
    const [first, second, third] = questions;
    const answers = {
      ...allCorrect,
      [first.id]: (first.correctIndex + 1) % first.options.length,
      [second.id]: null,
    };
    delete answers[third.id];
    const grade = gradeMockExam(questions, answers);
    expect(grade).toMatchObject({
      correct: 15,
      total: 18,
      listening: { correct: 8, total: 11, score: 360 },
      reading: { correct: 7, total: 7, accuracy: 100, score: 495 },
      totalScore: 855,
      byPart: { 1: { correct: 0, total: 2, accuracy: 0 }, 2: { correct: 2, total: 3 } },
    });
    expect(grade.accuracy).toBeCloseTo(83.33);
    expect(grade.listening.accuracy).toBeCloseTo(72.73);
  });

  it('returns the score bounds for full marks and zero correct, including an empty exam', () => {
    expect(gradeMockExam(questions, allCorrect).totalScore).toBe(990);
    expect(gradeMockExam(questions, {}).totalScore).toBe(10);
    const empty = gradeMockExam([], {});
    expect(empty).toMatchObject({ correct: 0, total: 0, accuracy: 0, totalScore: 10 });
    expect(empty.listening.score).toBe(5);
    expect(empty.reading.score).toBe(5);
    expect(Object.values(empty.byPart).every((part) => part.accuracy === 0)).toBe(true);
  });
});

describe('mock history', () => {
  it('retains the 30 newest entries in order', () => {
    const entries = Array.from({ length: 32 }, (_, index) => ({ ...entry, completedAt: entry.completedAt - index }));
    saveMockHistory(entries);
    expect(loadMockHistory()).toEqual(entries.slice(0, 30));
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]')).toHaveLength(30);
  });

  it('recovers from malformed JSON, malformed entries and storage errors', () => {
    localStorage.setItem(HISTORY_KEY, '{');
    expect(loadMockHistory()).toEqual([]);
    localStorage.setItem(HISTORY_KEY, JSON.stringify([null, { ...entry, totalScore: 999 }, entry]));
    expect(loadMockHistory()).toEqual([entry]);
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error('Unavailable'); });
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded'); });
    expect(loadMockHistory()).toEqual([]);
    expect(() => saveMockHistory([entry])).not.toThrow();
  });
});
