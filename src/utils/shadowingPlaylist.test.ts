import { describe, expect, it } from 'vitest';
import type { Section } from '../data/types';
import type { WeakPoint } from '../hooks/useWeakPoints';
import { buildShadowingSteps, buildWeakPointTracks, extractSectionTracks } from './shadowingPlaylist';

const track = { id: 'hello', english: 'Hello.', japanese: 'こんにちは。' };
const en = { kind: 'en', lang: 'en', text: track.english };
const ja = { kind: 'ja', lang: 'ja', text: track.japanese };
const pause = { kind: 'pause' };

describe('buildShadowingSteps', () => {
  it('builds the four playback patterns in order', () => {
    expect(buildShadowingSteps(track, 'en-pause-ja-en', 3, 1)).toEqual([en, pause, ja, en]);
    expect(buildShadowingSteps(track, 'en-pause', 1.5, 1)).toEqual([en, pause]);
    expect(buildShadowingSteps(track, 'ja-pause-en', 5, 1)).toEqual([ja, pause, en]);
    expect(buildShadowingSteps(track, 'en-only', 5, 1)).toEqual([en]);
  });

  it('repeats the whole pattern, skips non-positive pauses, and clamps repetitions', () => {
    expect(buildShadowingSteps(track, 'ja-pause-en', 0, 2)).toEqual([ja, en, ja, en]);
    expect(buildShadowingSteps(track, 'en-pause', -1, 0)).toEqual([en]);
    expect(buildShadowingSteps(track, 'en-only', 0, 10)).toEqual([en, en, en]);
  });
});

describe('extractSectionTracks', () => {
  it('keeps bilingual phrases in order and filters explanation categories', () => {
    const lesson = {
      id: 'lesson', title: '', titleJa: '', description: '',
      items: [{ ...track, pronunciation: '' }, { id: 'missing', english: '', japanese: '日本語', pronunciation: '' }],
    };
    const section = {
      id: 'toeic', title: '', titleJa: '', description: '', icon: '', color: '',
      categories: ['toeic-p5g', 'business', 'toeic-lst'].map((id) => ({
        id, title: '', titleJa: 'ビジネス', description: '', icon: '', color: '', lessons: [lesson],
      })),
    } satisfies Section;
    const sections = [section, { ...section, id: 'grammar' }];

    expect(extractSectionTracks(sections, 'toeic')).toEqual([{ ...track, category: 'ビジネス' }]);
    expect(extractSectionTracks(sections, 'grammar')).toEqual([]);
    expect(extractSectionTracks(sections, 'unknown')).toEqual([]);
  });
});

describe('buildWeakPointTracks', () => {
  function weak(id: string, type: WeakPoint['type'], question: unknown): WeakPoint {
    return { id, type, question, correctAnswer: 'Answer', wrongAnswer: '', timestamp: 0, reviewCount: 0, lastCorrect: false };
  }

  it('extracts bilingual saved questions and skips incomplete or malformed records', () => {
    expect(buildWeakPointTracks([
      weak('quiz', 'listening-quiz', { english: 'Hi.', japanese: 'やあ。' }),
      weak('dictation', 'dictation', { sentence: 'Thank you.', japanese: 'ありがとう。' }),
      weak('part1', 'part1', { scenarioEn: 'A room.', scenario: '部屋。' }),
      weak('part2', 'part2', { question: 'Ready?', questionJa: '準備はいい？' }),
      weak('reorder', 'reorder', { words: ['I', 'am', 'ready.'], japanese: '準備できました。' }),
      weak('blank', 'fill-in-blank', { sentence: 'I _____ ready.', explanation: '解説' }),
      weak('bad', 'reorder', { words: ['Hi', 2], japanese: 'やあ。' }),
      weak('old', 'dictation', null),
    ])).toEqual([
      { id: 'quiz', english: 'Hi.', japanese: 'やあ。' },
      { id: 'dictation', english: 'Thank you.', japanese: 'ありがとう。' },
      { id: 'part1', english: 'A room.', japanese: '部屋。' },
      { id: 'part2', english: 'Ready?', japanese: '準備はいい？' },
      { id: 'reorder', english: 'I am ready.', japanese: '準備できました。' },
    ]);
  });
});
