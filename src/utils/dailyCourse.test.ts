import { describe, expect, it, vi } from 'vitest';
import { sections } from '../data/sections';
import { part3Conversations } from '../data/toeic/part3-listening';
import type { SRSCard } from '../hooks/useSpacedRepetition';
import type { CEFRLevel } from '../hooks/useUserLevel';
import type { WeakPoint } from '../hooks/useWeakPoints';
import {
  buildDailyCoursePlan, loadDailyCourseCompletion, saveDailyCourseCompletion, summarizeDailyCourse,
} from './dailyCourse';
import type { DrillMistake } from './drillMistakes';
import { normalizeOptionText } from './optionShape';

const date = '2026-12-13';
const input = {
  date,
  sections,
  srsCards: [],
  weakPoints: [],
  drillMistakes: [],
  level: 'A1',
  finish: 'listening',
} as const;

function srsCard(id: string, nextReview: string): SRSCard {
  return {
    id, nextReview, english: id, japanese: '復習カード', pronunciation: '', source: '',
    interval: 1, easeFactor: 2.5, repetitions: 0, lastReview: '',
  };
}

const weakPoint: WeakPoint = {
  id: 'fill-in-blank:set:1',
  type: 'fill-in-blank',
  question: { sentence: 'We ____ early yesterday.', options: ['left', 'leave', 'leaving', 'leaves'] },
  correctAnswer: 'left',
  wrongAnswer: 'leave',
  reviewCount: 1,
  lastCorrect: true,
  timestamp: 1,
};

const drillMistake: DrillMistake = {
  question: {
    id: 'drill1', genre: 'ja-en', difficulty: 'beginner', prompt: '準備はできています。',
    options: ["I'm ready.", "I'm busy.", "I'm fine.", "I'm tired."], correctIndex: 0, explanation: '',
  },
  correctStreak: 0,
  wrongCount: 1,
  addedAt: 2,
  lastSeenAt: 2,
};

describe('buildDailyCoursePlan', () => {
  it('期限到来分を古い順に最大5枚選び、入力を変更しない', () => {
    const srsCards = Object.freeze([
      srsCard('tomorrow', '2026-12-14'),
      srsCard('15', '2026-12-13'),
      ...['08', '11', '09', '12', '10'].map((day) => srsCard(day, `2026-12-${day}`)),
    ]);
    const [stage] = buildDailyCoursePlan({ ...input, srsCards }).stages;
    expect(stage.items.map(({ srsId }) => srsId)).toEqual(['08', '09', '10', '11', '12']);
    expect(stage.isFallback).toBe(false);
    expect(srsCards[0].id).toBe('tomorrow');
    const [oneCard] = buildDailyCoursePlan({ ...input, srsCards: [srsCards[1]] }).stages;
    expect(oneCard.items).toHaveLength(1);
  });

  it('未習得の弱点とドリル間違いを4択で出し、以前の正答も再復習できる', () => {
    const mastered = { ...weakPoint, id: 'mastered', correctCount: 2 };
    const plan = buildDailyCoursePlan({ ...input, weakPoints: [weakPoint, mastered], drillMistakes: [drillMistake] });
    const stage = plan.stages[1];
    expect(stage.isFallback).toBe(false);
    expect(stage.items.map(({ source }) => source?.kind)).toEqual(['drill', 'weak-point']);
    expect(stage.items.map(({ options, correctIndex }) => options[correctIndex])).toEqual(["I'm ready.", 'left']);
    expect(stage.items[1].options).toEqual(expect.arrayContaining(['left', 'leave', 'leaves', 'leaving']));
    expect(stage.items[1].options).toHaveLength(4);
  });

  it('復習対象がなければ教材から補い、同じ日の出題を再現できる', () => {
    const plan = buildDailyCoursePlan({ ...input, srsCards: [srsCard('future', '2026-12-14')] });
    const [warmup, review, output] = plan.stages;
    expect(plan).toEqual(buildDailyCoursePlan(input));
    expect(plan.stages.map(({ minutes }) => minutes)).toEqual([3, 4, 3]);
    expect(plan.stages.map(({ isFallback }) => isFallback)).toEqual([true, true, false]);
    expect(plan.stages.map(({ items }) => items.length)).toEqual([5, 5, 5]);
    expect(warmup.items.every(({ srsId, english, japanese }) => !srsId && english && japanese)).toBe(true);
    expect(review.items.every(({ options }) => options.length === 4)).toBe(true);
    if (output.kind !== 'listening') throw new Error('リスニングを選択済み');
    for (const question of output.items) {
      expect(question.audioText).toBeTruthy();
      expect(new Set(question.options.map(normalizeOptionText)).size).toBe(4);
      expect(question.options.every((option) => /[ぁ-んァ-ヶ一-龥]/.test(option))).toBe(true);
      expect(warmup.items.some(({ english }) => english === question.audioText)).toBe(false);
    }
  });

  it('保存済みの会話問題に元の文脈を補い、弱点復習を最大5問に絞る', () => {
    const conversation = part3Conversations[0];
    const question = conversation.questions[0];
    const oldPoint: WeakPoint = {
      ...weakPoint,
      id: `part3:${conversation.id}:0`,
      type: 'part3',
      question: { question: question.question },
      correctAnswer: question.options[question.correctIndex],
      lastCorrect: false,
      timestamp: 20,
    };
    const weakPoints = [
      oldPoint,
      ...Array.from({ length: 6 }, (_, index) => ({ ...weakPoint, id: `fill-in-blank:set:${index}` })),
    ];
    const stage = buildDailyCoursePlan({ ...input, weakPoints }).stages[1];
    expect(stage.items).toHaveLength(5);
    expect(stage.items[0].context).toContain(conversation.conversation[0].text);
    expect(stage.items[0].options).toHaveLength(4);
  });

  it.each<[CEFRLevel, string]>([
    ['A1', 'beginner'], ['A2', 'beginner'], ['B1', 'intermediate'], ['B2', 'advanced'], ['C1', 'expert'],
  ])('レベル %s で %s のドリル5問と瞬間英作文5問を作る', (level, difficulty) => {
    const [, review, output] = buildDailyCoursePlan({ ...input, level, finish: 'composition' }).stages;
    expect(review.items.map(({ source }) => source?.kind === 'drill' && source.question.difficulty))
      .toEqual(Array(5).fill(difficulty));
    expect(output.kind).toBe('composition');
    expect(output.items).toHaveLength(5);
    expect(output.items.every((item) => 'japanese' in item && item.japanese && item.english)).toBe(true);
  });

  it('不正形式の弱点や選択肢が不足するドリルを除外して補う', () => {
    const { stages } = buildDailyCoursePlan({
      ...input,
      weakPoints: [{ ...weakPoint, question: null }],
      drillMistakes: [{ ...drillMistake, question: { ...drillMistake.question, options: ['a', 'a', 'b', 'c'] } }],
    });
    expect(stages[1].isFallback).toBe(true);
    expect(stages[1].items).toHaveLength(5);
  });
});

describe('summarizeDailyCourse', () => {
  it('スキップした問題を集計の分母に含めない', () => {
    const results = [
      { id: 'srs', correct: 2, total: 3, skipped: 2 },
      { id: 'weakness', correct: 0, total: 0, skipped: 5 },
      { id: 'output', correct: 3, total: 5, skipped: 0 },
    ] as const;
    expect(summarizeDailyCourse(results)).toEqual({ correct: 5, total: 8, scorePct: 63, stages: results });
    expect(summarizeDailyCourse([])).toEqual({ correct: 0, total: 0, scorePct: 0, stages: [] });
  });
});

describe('daily course completion', () => {
  it('日付別に保存し、不正なJSONと予期しない値を無視する', () => {
    const key = `english-learn-daily-course-${date}`;
    expect(loadDailyCourseCompletion(date)).toBe(false);
    expect(saveDailyCourseCompletion(date)).toBe(true);
    expect(localStorage.getItem(key)).toBe('true');
    expect(loadDailyCourseCompletion(date)).toBe(true);
    expect(loadDailyCourseCompletion('2026-12-14')).toBe(false);
    localStorage.setItem(key, '{');
    expect(loadDailyCourseCompletion(date)).toBe(false);
    localStorage.setItem(key, '{"completed":true}');
    expect(loadDailyCourseCompletion(date)).toBe(false);
  });

  it('localStorage へのアクセスが拒否されても例外を出さない', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('denied'); },
    });
    try {
      expect(loadDailyCourseCompletion(date)).toBe(false);
      expect(saveDailyCourseCompletion(date)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
