import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sections } from '../data/sections';
import type { SRSCard } from '../hooks/useSpacedRepetition';
import type { WeakPoint } from '../hooks/useWeakPoints';
import { getTodayString } from '../utils/dailyQuizSelect';
import { buildDailyCoursePlan, loadDailyCourseCompletion, saveDailyCourseCompletion } from '../utils/dailyCourse';
import DailyCoursePage from './DailyCoursePage';

const { recordComplete } = vi.hoisted(() => ({ recordComplete: vi.fn() }));

vi.mock('../hooks/useExerciseRecorder', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useExerciseRecorder')>();
  return {
    ...actual,
    useExerciseRecorder: (...args: Parameters<typeof actual.useExerciseRecorder>) => {
      const recorder = actual.useExerciseRecorder(...args);
      return {
        ...recorder,
        recordComplete: (result: Parameters<typeof recorder.recordComplete>[0]) => {
          recordComplete(result);
          recorder.recordComplete(result);
        },
      };
    },
  };
});

vi.mock('../utils/dailyCourse', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/dailyCourse')>();
  return { ...actual, saveDailyCourseCompletion: vi.fn(actual.saveDailyCourseCompletion) };
});

function renderPage() {
  return render(<StrictMode><MemoryRouter initialEntries={['/daily-course']}><DailyCoursePage /></MemoryRouter></StrictMode>);
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name, exact: true }));
}

async function ready() {
  await waitFor(() => expect(screen.getByRole('button', { name: 'おまかせ10分コースを開始' })).toBeEnabled());
}

const srsKey = 'english-learn-srs';
const weakKey = 'english-learn-weak-points';
const skip = 'ステージをスキップ';

beforeEach(() => vi.clearAllMocks());

describe('DailyCoursePage', () => {
  it('SRS・弱点・リスニングを進め、学習記録と本日の完了を一度だけ保存する', async () => {
    const today = getTodayString();
    const card: SRSCard = {
      id: 'card', japanese: '準備はできています。', english: "I'm ready.", pronunciation: '', source: '',
      interval: 1, repetitions: 0, easeFactor: 2.5, lastReview: '', nextReview: today,
    };
    const weak: WeakPoint = {
      id: 'fill-in-blank:test:1',
      type: 'fill-in-blank',
      question: { sentence: 'We ____ early yesterday.', options: ['left', 'leave', 'leaving', 'leaves'] },
      correctAnswer: 'left', wrongAnswer: 'leave', reviewCount: 0, timestamp: 2, lastCorrect: false,
    };
    const secondWeak = { ...weak, id: 'fill-in-blank:test:2', timestamp: 1 };
    localStorage.setItem(srsKey, JSON.stringify([card]));
    localStorage.setItem(weakKey, JSON.stringify([weak, secondWeak]));
    const page = renderPage();

    await ready();
    expect(screen.getByText('1枚 · 約3分')).toBeInTheDocument();
    expect(screen.getByText('2問 · 約4分')).toBeInTheDocument();
    expect(screen.queryByText('本日完了済み')).not.toBeInTheDocument();
    click('おまかせ10分コースを開始');
    expect(screen.getByText('SRS復習', { selector: 'li' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '8');
    expect(screen.getByRole('heading', { name: card.japanese })).toHaveFocus();
    click('答えを見る');
    expect(screen.getByText(card.english)).toBeInTheDocument();
    click('音声を再生');
    expect(window.speechSynthesis.speak).toHaveBeenCalledWith(expect.objectContaining({ text: card.english }));
    const cancel = vi.mocked(window.speechSynthesis.cancel);
    cancel.mockClear();
    click('言えた');
    expect(cancel).toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(srsKey) ?? '[]')[0]).toMatchObject({ repetitions: 1, lastReview: today });

    click('left');
    expect(screen.getByText('正解！')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '次へ' })).toHaveFocus();
    click('次へ');
    click('leaving');
    expect(screen.getByText('不正解')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(weakKey) ?? '[]')).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: weak.id, lastCorrect: true, reviewCount: 1 }),
      expect.objectContaining({ id: secondWeak.id, lastCorrect: false, wrongAnswer: 'leaving' }),
    ]));
    click('次へ');

    expect(screen.getByText('仕上げアウトプット', { selector: 'li' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByLabelText('アクセント')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('アクセント'), { target: { value: 'en-GB' } });
    click('音声を再生');
    expect(window.speechSynthesis.speak).toHaveBeenLastCalledWith(expect.objectContaining({ lang: 'en-GB' }));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3');
    const output = buildDailyCoursePlan({
      date: today, sections, srsCards: [card], weakPoints: [weak, secondWeak],
      drillMistakes: [], level: 'A1', finish: 'listening',
    }).stages[2];
    if (output.kind !== 'listening') throw new Error('リスニングを選択済み');
    const first = output.items[0];
    if (!first.audioText) throw new Error('読み上げ用英文が必要');
    expect(screen.queryByText(first.audioText)).not.toBeInTheDocument();
    click(first.options[first.correctIndex]);
    expect(screen.getByText(first.audioText)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '4');
    click(skip);

    expect(screen.getByRole('heading', { name: 'コース完了' })).toHaveFocus();
    expect(screen.getByText('3 / 4 問正解')).toBeInTheDocument();
    expect(screen.getByText('正答率 75%')).toBeInTheDocument();
    expect(screen.getByText('1 / 1 問正解 · 4問スキップ')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('学習記録を保存しました');
    expect(screen.getByRole('link', { name: 'ホームに戻る' })).toHaveAttribute('href', '/');
    expect(recordComplete).toHaveBeenCalledExactlyOnceWith({ correct: 3, total: 4, scorePct: 75 });
    expect(saveDailyCourseCompletion).toHaveBeenCalledExactlyOnceWith(today);
    expect(loadDailyCourseCompletion(today)).toBe(true);
    expect(JSON.parse(localStorage.getItem('english-learn-progress') ?? '{}')).toMatchObject({ lastStudyDate: today });
    expect(JSON.parse(localStorage.getItem('english-learn-last-activity') ?? '{}')).toMatchObject({ path: '/daily-course' });

    click('もう一度コースをやる');
    expect(screen.getByRole('heading', { name: '今日の3ステップ' })).toHaveFocus();
    expect(screen.getByText('本日完了済み')).toBeInTheDocument();
    expect(recordComplete).toHaveBeenCalledTimes(1);
    page.unmount();
    renderPage();
    await ready();
    expect(screen.getByText('本日完了済み')).toBeInTheDocument();
  });

  it('瞬間英作文に切り替え、自己評価で完走できる', async () => {
    renderPage();
    await ready();
    expect(screen.getByText(/ウォームアップを出題/)).toBeInTheDocument();
    expect(screen.getByText(/レベルに合ったドリルを出題/)).toBeInTheDocument();
    click('瞬間英作文');
    expect(screen.getByRole('button', { name: '瞬間英作文' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'リスニング' })).toHaveAttribute('aria-pressed', 'false');
    click('おまかせ10分コースを開始');
    click(skip);
    click(skip);
    expect(screen.getByText(/仕上げアウトプット · 瞬間英作文/)).toBeInTheDocument();
    for (const rating of ['言えた', '怪しい', '言えない', '言えた', '言えた']) {
      expect(screen.queryByRole('button', { name: rating })).not.toBeInTheDocument();
      click('答えを見る');
      expect(within(screen.getByRole('group', { name: '英語で言えましたか？' })).getAllByRole('button')).toHaveLength(3);
      click(rating);
    }
    expect(screen.getByText('3 / 5 問正解', { selector: 'p' })).toBeInTheDocument();
    expect(recordComplete).toHaveBeenCalledExactlyOnceWith({ correct: 3, total: 5, scorePct: 60 });
  });

  it('再生中に離脱した場合は音声を取り消し、コース完了を記録しない', async () => {
    const page = renderPage();
    await ready();
    click('おまかせ10分コースを開始');
    click(skip);
    click(skip);
    click('音声を再生');
    const cancel = vi.mocked(window.speechSynthesis.cancel);
    cancel.mockClear();
    page.unmount();
    expect(cancel).toHaveBeenCalled();
    expect(recordComplete).not.toHaveBeenCalled();
    expect(saveDailyCourseCompletion).not.toHaveBeenCalled();
  });
});
