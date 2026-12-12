import { describe, it, expect, vi } from 'vitest';
import type { ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PronunciationPage from '../pages/PronunciationPage';
import TypingPracticePage from '../pages/TypingPracticePage';
import DailyReview from '../components/DailyReview';
import { getWeakPointQuestionText } from '../pages/weakPointsCsv';
import type { WeakPoint } from '../hooks/useWeakPoints';
import type {
  DictationItem,
  ErrorCorrectionQuestion,
  FillInBlankQuestion,
  Part1Question,
  PhraseItem,
  ReorderQuestion,
} from '../data/types';

// 抽出のたびに並びが変わることを決定的に再現する。
const deals = vi.hoisted(() => ({ count: 0 }));
vi.mock('../utils/array', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/array')>()),
  shuffleArray: <T,>(arr: T[]) => {
    if (arr.length === 0) return [];
    const offset = (deals.count++ * 10) % arr.length;
    return [...arr.slice(offset), ...arr.slice(0, offset)];
  },
}));

vi.mock('../hooks/useSection', () => {
  const items = Array.from({ length: 30 }, (_, i) => ({
    id: `p${i}`,
    english: `phrase-${i}`,
    japanese: `意味-${i}`,
    pronunciation: `発音-${i}`,
  }));
  const section = { id: 'phrases', categories: [{ id: 'c', lessons: [{ id: 'l', items }] }] };
  return { useSection: () => section };
});

const show = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('#15 「もう一度」で問題を引き直す', () => {
  it('発音練習', () => {
    deals.count = 0;
    show(<PronunciationPage />);
    expect(screen.getByText('phrase-0')).toBeTruthy();
    for (let i = 0; i < 10; i++) fireEvent.click(screen.getByRole('button', { name: 'スキップ' }));

    fireEvent.click(screen.getByRole('button', { name: 'もう一度' }));

    expect(screen.getByText('phrase-10')).toBeTruthy();
    expect(screen.getByText('1 / 10')).toBeTruthy();
  });

  it('タイピング練習', () => {
    deals.count = 0;
    show(<TypingPracticePage />);
    expect(screen.getByText('意味-0')).toBeTruthy();
    for (let i = 0; i < 10; i++) {
      fireEvent.click(screen.getByRole('button', { name: '答えを見る' }));
      fireEvent.click(screen.getByRole('button', { name: /次へ|結果を見る/ }));
    }

    fireEvent.click(screen.getByRole('button', { name: 'もう一度' }));

    expect(screen.getByText('意味-10')).toBeTruthy();
  });
});

const weak = (type: WeakPoint['type'], question: unknown): WeakPoint => ({
  id: 'w',
  type,
  question,
  wrongAnswer: 'wrong',
  correctAnswer: 'right',
  timestamp: 0,
  reviewCount: 0,
  lastCorrect: false,
});

describe('#20 getWeakPointQuestionText は実データ型に一致する', () => {
  const fill: FillInBlankQuestion = {
    id: '1',
    sentence: 'A _____ B',
    options: ['a', 'b', 'c', 'd'],
    correctIndex: 0,
    explanation: 'e',
    category: 'grammar',
  };
  const error: ErrorCorrectionQuestion = {
    id: '2',
    sentence: 'He (A) go.',
    segments: ['a', 'b', 'c', 'd'],
    errorIndex: 0,
    correction: 'goes',
    explanation: 'e',
  };
  const part1: Part1Question = {
    id: '3',
    scenario: '会議室の場面',
    scenarioEn: 'A meeting room',
    options: ['a', 'b', 'c', 'd'],
    correctIndex: 0,
    explanation: 'e',
  };
  const dictation: DictationItem = { id: '4', sentence: 'Listen.', japanese: '聞いて。', level: 'beginner' };
  const reorder: ReorderQuestion = { id: '5', words: ['I', 'run'], japanese: '私は走る', level: 'beginner' };
  const phrase: PhraseItem = { id: '6', english: 'Hello', japanese: 'こんにちは', pronunciation: 'ハロー' };

  it.each([
    ['fill-in-blank', fill, 'A _____ B'],
    ['error-correction', error, 'He (A) go.'],
    ['part1', part1, '会議室の場面'],
    ['dictation', dictation, 'Listen.'],
    ['reorder', reorder, '私は走る'],
    ['part2', phrase, 'Hello'],
  ] as const)('%s', (type, question, expected) => {
    expect(getWeakPointQuestionText(weak(type, question))).toBe(expected);
  });
});

describe('#7 弱点復習カードの表面', () => {
  const review = (wp: WeakPoint) =>
    show(
      <DailyReview
        items={[{ kind: 'weak', id: 'weak-w', weak: wp }]}
        onReviewSrs={vi.fn()}
        onReviewWeak={vi.fn()}
      />,
    );

  it('問題文を表示し、正解は伏せる', () => {
    review(weak('fill-in-blank', { sentence: 'A _____ B' }));
    expect(screen.getByText('A _____ B')).toBeTruthy();
    expect(screen.getByText('wrong')).toBeTruthy();
    expect(screen.queryByText('right')).toBeNull();
  });

  it('ディクテーションは本文を出さず音声で出題する', () => {
    vi.mocked(window.speechSynthesis.speak).mockClear();
    review(weak('dictation', { sentence: 'Secret sentence.' }));
    expect(screen.queryByText('Secret sentence.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '音声を再生' }));

    expect(vi.mocked(window.speechSynthesis.speak).mock.calls[0][0].text).toBe('Secret sentence.');
  });
});
