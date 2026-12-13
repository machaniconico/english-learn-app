import { describe, expect, it } from 'vitest';
import { sections } from '../data/sections';
import type { WeakPoint } from '../hooks/useWeakPoints';
import {
  buildCompositionPool,
  getFirstWordsHint,
  ratingToSrsQuality,
  summarizeCompositionSession,
} from './instantComposition';

function weakPoint(id: string, type: WeakPoint['type'], question: unknown): WeakPoint {
  return {
    id, type, question, wrongAnswer: '', correctAnswer: '', timestamp: 1, reviewCount: 0, lastCorrect: false,
  };
}

describe('buildCompositionPool', () => {
  it('includes only drillable cards from the catalog and supplies examples when available', () => {
    const pool = buildCompositionPool(sections, 'all-phrases');
    const excludedIds = sections.filter(({ id }) => id === 'grammar' || id === 'toeic')
      .flatMap(({ id, categories }) => categories.filter((category) =>
        id === 'grammar' || ['toeic-p5g', 'toeic-lst'].includes(category.id),
      ))
      .flatMap(({ lessons }) => lessons.flatMap(({ items }) => items.map(({ id }) => id)));

    expect(pool.length).toBeGreaterThan(0);
    expect(pool.some(({ id }) => excludedIds.includes(id))).toBe(false);
    expect(pool.find(({ id }) => id === 'greetings-basic-1')).toEqual({
      id: 'greetings-basic-1', english: 'Hello', japanese: 'こんにちは',
      category: 'あいさつ', sectionId: 'phrases',
      tip: 'Hello, how are you today?\nこんにちは、今日はお元気ですか？',
    });
  });

  it('filters daily, business and idioms using the actual catalog categories', () => {
    const daily = buildCompositionPool(sections, 'daily');
    const business = buildCompositionPool(sections, 'business');
    const idioms = buildCompositionPool(sections, 'idioms');
    expect(new Set(daily.map(({ category }) => category))).toEqual(new Set([
      '日常会話', '旅行', 'あいさつ', 'ショッピング', 'レストラン', '医療・健康', '道案内', '気持ち・意見',
    ]));
    expect(new Set(business.map(({ category }) => category))).toEqual(new Set(['ビジネス', '電話', 'プレゼン', '交渉']));
    expect(new Set(idioms.map(({ sectionId }) => sectionId))).toEqual(new Set(['idioms']));
  });

  it('extracts bilingual weak points, reuses catalog IDs, and skips duplicate or unusable entries', () => {
    const hello = { english: 'Hello', japanese: 'こんにちは' };
    const grammar = sections.find(({ id }) => id === 'grammar')!.categories[0].lessons[0].items[0];
    const items = buildCompositionPool(sections, 'weak-points', [
      weakPoint('listening-quiz:1', 'listening-quiz', hello),
      weakPoint('listening-quiz:2', 'listening-quiz', hello),
      weakPoint('dictation:1', 'dictation', { sentence: 'Take the first exit.', japanese: '最初の出口を出て。' }),
      weakPoint('reorder:1', 'reorder', { words: ['Try', 'again.'], japanese: 'もう一度やってみて。' }),
      weakPoint('malformed', 'reading', null),
      weakPoint('missing-translation', 'reading', { english: 'An English question' }),
      weakPoint('grammar-note', 'listening-quiz', grammar),
    ]);
    expect(items.map(({ id, english }) => [id, english])).toEqual([
      ['greetings-basic-1', 'Hello'],
      ['dictation:1', 'Take the first exit.'],
      ['reorder:1', 'Try again.'],
    ]);
    expect(buildCompositionPool(sections, 'weak-points')).toEqual([]);
  });

  it('keeps the original SRS ID when an uncatalogued weak point is missed again', () => {
    const question = {
      id: 'reorder:1', english: 'Try again.', japanese: 'もう一度やってみて。', sectionId: 'weak-points', category: '弱点',
    };
    expect(buildCompositionPool([], 'weak-points', [
      weakPoint('instant-composition:weak-points:reorder:1', 'instant-composition', question),
      weakPoint('reorder:1', 'reorder', { words: ['Try', 'again.'], japanese: question.japanese }),
    ])).toEqual([question]);
  });
});

describe('composition hints and scoring', () => {
  it.each([
    ['  Could you   help me with this? ', 'Could you ... (6語)'],
    ["I'll go.", "I'll ... (2語)"],
    ['Hello!', 'Hello! (1語)'],
    ['  ... ', ''],
  ])('returns a short hint for %j', (english, hint) => {
    expect(getFirstWordsHint(english)).toBe(hint);
  });

  it('maps ratings to the SM-2 pass and fail qualities', () => {
    expect(ratingToSrsQuality('good')).toBe(5);
    expect(ratingToSrsQuality('hard')).toBe(3);
    expect(ratingToSrsQuality('again')).toBe(0);
  });

  it('counts each rating and gives half credit to hard', () => {
    expect(summarizeCompositionSession(['again', 'good', 'hard', 'good'])).toEqual({
      total: 4, good: 2, hard: 1, again: 1, scorePct: 63,
    });
    expect(summarizeCompositionSession([])).toEqual({ total: 0, good: 0, hard: 0, again: 0, scorePct: 0 });
  });
});
