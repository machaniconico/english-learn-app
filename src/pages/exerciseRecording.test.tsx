// @vitest-environment jsdom
import { StrictMode, type ReactElement } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import FillInBlankPage from './FillInBlankPage';
import ReadingPracticePage from './ReadingPracticePage';
import ErrorCorrectionPage from './ErrorCorrectionPage';
import DictationPage from './DictationPage';
import ReorderPage from './ReorderPage';
import { fillInBlankSets } from '../data/toeic/fill-in-blank';
import { readingPassages } from '../data/toeic/reading-passages';
import { errorCorrectionSets } from '../data/toeic/error-correction';
import { dictationSets } from '../data/toeic/dictation';
import { reorderSets } from '../data/toeic/sentence-reorder';
import { getWeakPointQuestionText } from './weakPointsCsv';
import type { WeakPoint } from '../hooks/useWeakPoints';
import DailyReview from '../components/DailyReview';
import { buildReviewQueue } from '../utils/reviewQueue';
import { gradeResult } from '../utils/dictationSimilarity';

const read = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');
const weakPoints = (): WeakPoint[] => read('english-learn-weak-points') ?? [];
const events = () => read('english-learn-analytics')?.events ?? read('english-learn-analytics') ?? [];
const accuracy = () => {
  const v = read('english-learn-accuracy');
  return Array.isArray(v) ? v : (v?.results ?? []);
};

function mount(ui: ReactElement, path: string, route: string, strict = false) {
  const tree = (
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path={path} element={ui} />
      </Routes>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

const key = (k: string) => fireEvent.keyDown(window, { key: k });
const enter = () => key('Enter');

/** 選択式: wrongAt の問題だけ誤答する */
function playChoice(items: { correct: number }[], wrongAt: number[]) {
  items.forEach((q, i) => {
    const pick = wrongAt.includes(i) ? (q.correct + 1) % 4 : q.correct;
    key(String(pick + 1));
    enter();
  });
}

describe('fill-in-blank', () => {
  const set = fillInBlankSets[0];
  const items = set.questions.map((q) => ({ correct: q.correctIndex }));

  it('完了で score / analytics / accuracy / 弱点を記録し、タイマーを管理する', () => {
    const { unmount } = mount(<FillInBlankPage />, '/p/:setId', `/p/${set.id}`);
    expect(read('english-learn-study-time').currentActivity).toBe('fill-in-blank');
    playChoice(items, [0]);

    const total = items.length;
    const pct = Math.round(((total - 1) / total) * 100);
    expect(read('english-learn-progress').fillInBlankScores[set.id]).toBe(pct);
    expect(events()).toEqual([expect.objectContaining({ type: 'quiz_complete', category: 'toeic', score: pct })]);
    expect(accuracy()).toEqual([
      expect.objectContaining({ type: 'fill-in-blank', setId: set.id, correct: total - 1, total, level: set.level }),
    ]);
    const wps = weakPoints();
    expect(wps).toHaveLength(1);
    expect(wps[0].type).toBe('fill-in-blank');
    expect(wps[0].id).toBe(`fill-in-blank:${set.id}:${set.questions[0].id}`);
    expect(getWeakPointQuestionText(wps[0])).toBe(set.questions[0].sentence);

    unmount();
    expect(read('english-learn-study-time').currentActivity).toBeNull();
  });

  it('一覧表示ではタイマーを動かさない', () => {
    mount(<FillInBlankPage />, '/p/:setId?', '/p');
    expect(read('english-learn-study-time')?.currentActivity ?? null).toBeNull();
  });

  it('StrictMode でも完了記録は 1 回', () => {
    mount(<FillInBlankPage />, '/p/:setId', `/p/${set.id}`, true);
    playChoice(items, [0]);
    expect(events()).toHaveLength(1);
    expect(accuracy()).toHaveLength(1);
    expect(weakPoints()).toHaveLength(1);
  });

  it('リスタート後の再完了は 2 件目、同じ問題の再誤答は弱点 1 件のまま', () => {
    mount(<FillInBlankPage />, '/p/:setId', `/p/${set.id}`);
    playChoice(items, [0]);
    fireEvent.click(screen.getByRole('button', { name: 'もう一度' }));
    playChoice(items, [0]);
    expect(events()).toHaveLength(2);
    expect(accuracy()).toHaveLength(2);
    expect(weakPoints()).toHaveLength(1);
  });
});

describe('reading', () => {
  const passage = readingPassages[0];
  const items = passage.questions.map((q) => ({ correct: q.correctIndex }));

  it('完了で score / analytics / accuracy / 弱点を記録し、タイマーを管理する', () => {
    const { unmount } = mount(<ReadingPracticePage />, '/p/:passageId', `/p/${passage.id}`);
    expect(read('english-learn-study-time').currentActivity).toBe('reading');
    playChoice(items, [0]);

    const total = items.length;
    const pct = Math.round(((total - 1) / total) * 100);
    expect(read('english-learn-progress').readingScores[passage.id]).toBe(pct);
    expect(events()).toEqual([expect.objectContaining({ type: 'quiz_complete', category: 'toeic', score: pct })]);
    expect(accuracy()).toEqual([
      expect.objectContaining({ type: 'reading', setId: passage.id, correct: total - 1, total, level: passage.level }),
    ]);
    const wps = weakPoints();
    expect(wps).toHaveLength(1);
    expect(wps[0].type).toBe('reading');
    expect(wps[0].id).toBe(`reading:${passage.id}:${passage.questions[0].id}`);
    expect(getWeakPointQuestionText(wps[0])).toBe(passage.questions[0].question);

    unmount();
    expect(read('english-learn-study-time').currentActivity).toBeNull();
  });
});

describe('error-correction', () => {
  const set = errorCorrectionSets[0];
  const items = set.questions.map((q) => ({ correct: q.errorIndex }));

  it('完了で analytics / accuracy / 弱点を記録し、タイマーを管理する', () => {
    const { unmount } = mount(<ErrorCorrectionPage />, '/p/:setId', `/p/${set.id}`);
    expect(read('english-learn-study-time').currentActivity).toBe('error-correction');
    playChoice(items, [0]);

    const total = items.length;
    const pct = Math.round(((total - 1) / total) * 100);
    expect(events()).toEqual([expect.objectContaining({ type: 'quiz_complete', category: 'toeic', score: pct })]);
    expect(accuracy()).toEqual([
      expect.objectContaining({ type: 'error-correction', setId: set.id, correct: total - 1, total, level: set.level }),
    ]);
    const wps = weakPoints();
    expect(wps).toHaveLength(1);
    expect(wps[0].type).toBe('error-correction');
    expect(wps[0].id).toBe(`error-correction:${set.id}:${set.questions[0].id}`);
    expect(getWeakPointQuestionText(wps[0])).toBe(set.questions[0].sentence);

    unmount();
    expect(read('english-learn-study-time').currentActivity).toBeNull();
  });
});

describe('dictation', () => {
  const set = dictationSets[0];

  it('完了で dictation_complete / accuracy / 弱点を記録し、タイマーを管理する', () => {
    const { unmount } = mount(<DictationPage />, '/p/:setId', `/p/${set.id}`);
    expect(read('english-learn-study-time').currentActivity).toBe('dictation');

    set.items.forEach((item, i) => {
      const input = screen.getByLabelText('聞こえた英語を入力');
      fireEvent.change(input, { target: { value: i === 0 ? 'zzz qqq' : item.sentence } });
      fireEvent.keyDown(input, { key: 'Enter' });
      fireEvent.keyDown(input, { key: 'Enter' });
    });

    const total = set.items.length;
    const pct = Math.round(((total - 1) / total) * 100);
    expect(events()).toEqual([expect.objectContaining({ type: 'dictation_complete', category: 'toeic', score: pct })]);
    expect(accuracy()).toEqual([
      expect.objectContaining({ type: 'dictation', setId: set.id, correct: total - 1, total, level: set.level }),
    ]);
    const wps = weakPoints();
    expect(wps).toHaveLength(1);
    expect(wps[0].type).toBe('dictation');
    expect(wps[0].id).toBe(`dictation:${set.id}:${set.items[0].id}`);
    expect(wps[0].wrongAnswer).toBe('zzz qqq');
    expect(getWeakPointQuestionText(wps[0])).toBe(set.items[0].sentence);

    unmount();
    expect(read('english-learn-study-time').currentActivity).toBeNull();
  });
});

describe('dictation の部分点と学習日', () => {
  const set = dictationSets[0];

  /** close 判定になる入力を作る (末尾から 1 文字ずつ削り、close になった最初の形を使う) */
  const closeInput = (sentence: string) => {
    for (let cut = 1; cut < sentence.length; cut++) {
      const typed = sentence.slice(0, -cut);
      if (gradeResult(typed, sentence).grade === 'close') return typed;
    }
    throw new Error(`close 判定の入力が作れない: ${sentence}`);
  };

  it('close を含む完了で、画面の表示スコアと保存スコアが一致し、学習日が記録される', () => {
    mount(<DictationPage />, '/p/:setId', `/p/${set.id}`);
    set.items.forEach((item, i) => {
      const input = screen.getByLabelText('聞こえた英語を入力');
      fireEvent.change(input, { target: { value: i === 0 ? closeInput(item.sentence) : item.sentence } });
      fireEvent.keyDown(input, { key: 'Enter' });
      fireEvent.keyDown(input, { key: 'Enter' });
    });

    const total = set.items.length;
    // perfect 10 点 / close 5 点の画面計算と同じ値
    const shown = Math.round((((total - 1) * 10 + 5) / (total * 10)) * 100);
    expect(shown).not.toBe(Math.round(((total - 1) / total) * 100));
    expect(screen.getByText(`${shown}% score`)).toBeTruthy();
    expect(events()).toEqual([expect.objectContaining({ type: 'dictation_complete', score: shown })]);
    expect(accuracy()).toEqual([expect.objectContaining({ type: 'dictation', score: shown, correct: total - 1, total })]);

    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(read('english-learn-progress')).toMatchObject({ lastStudyDate: today, streak: 1 });
  });
});

describe('reorder', () => {
  const set = reorderSets[0];

  const build = (words: string[]) => {
    for (const w of words) {
      fireEvent.click(screen.getAllByRole('button', { name: `${w} を追加` })[0]);
    }
  };
  const check = () => fireEvent.click(screen.getByRole('button', { name: 'チェックする' }));
  const next = () => fireEvent.click(screen.getByRole('button', { name: /Next|See Results/ }));

  it('retry で正解しても誤答は弱点に残り、最終結果で完了を記録し、タイマーを管理する', () => {
    const { unmount } = mount(<ReorderPage />, '/p/:setId', `/p/${set.id}`);
    expect(read('english-learn-study-time').currentActivity).toBe('reorder');

    set.questions.forEach((q, i) => {
      if (i === 0) {
        build([...q.words].reverse());
        check();
        // 語が回文でない限り逆順は誤答。再挑戦して正解にする。
        fireEvent.click(screen.getByRole('button', { name: 'もう一度挑戦' }));
      }
      build(q.words);
      check();
      next();
    });

    const total = set.questions.length;
    expect(events()).toEqual([expect.objectContaining({ type: 'quiz_complete', category: 'toeic', score: 100 })]);
    expect(accuracy()).toEqual([
      expect.objectContaining({ type: 'reorder', setId: set.id, correct: total, total, level: set.level }),
    ]);
    const wps = weakPoints();
    expect(wps).toHaveLength(1);
    expect(wps[0].type).toBe('reorder');
    expect(wps[0].id).toBe(`reorder:${set.id}:${set.questions[0].id}`);
    expect(getWeakPointQuestionText(wps[0])).toBe(set.questions[0].japanese);

    unmount();
    expect(read('english-learn-study-time').currentActivity).toBeNull();
  });
});

describe('DailyReview への弱点の出題面', () => {
  const renderReview = () =>
    render(
      <MemoryRouter>
        <DailyReview items={buildReviewQueue([], weakPoints())} onReviewSrs={vi.fn()} onReviewWeak={vi.fn()} />
      </MemoryRouter>,
    );

  it('ディクテーションの誤答は DailyReview で sentence が音声再生される', () => {
    const set = dictationSets[0];
    const { unmount } = mount(<DictationPage />, '/p/:setId', `/p/${set.id}`);
    set.items.forEach((item, i) => {
      const input = screen.getByLabelText('聞こえた英語を入力');
      fireEvent.change(input, { target: { value: i === 0 ? 'zzz qqq' : item.sentence } });
      fireEvent.keyDown(input, { key: 'Enter' });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    unmount();

    renderReview();
    const speak = window.speechSynthesis.speak as unknown as ReturnType<typeof vi.fn>;
    speak.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '音声を再生' }));
    expect(speak).toHaveBeenCalledTimes(1);
    expect((speak.mock.calls[0][0] as { text: string }).text).toBe(set.items[0].sentence);
  });

  it('語順の誤答は DailyReview の出題面で正解文を出さず日本語訳を出す', () => {
    const set = reorderSets[0];
    const q = set.questions[0];
    const { unmount } = mount(<ReorderPage />, '/p/:setId', `/p/${set.id}`);
    for (const w of [...q.words].reverse()) {
      fireEvent.click(screen.getAllByRole('button', { name: `${w} を追加` })[0]);
    }
    fireEvent.click(screen.getByRole('button', { name: 'チェックする' }));
    unmount();

    renderReview();
    expect(screen.getByText(q.japanese)).toBeTruthy();
    expect(screen.queryByText(q.words.join(' '))).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '答えを見る' }));
    expect(screen.getByText(q.words.join(' '))).toBeTruthy();
  });
});
