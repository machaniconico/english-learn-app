// @vitest-environment jsdom
import { StrictMode } from 'react';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { screen, fireEvent } from '../test/test-utils';
import Part1Page from './Part1Page';
import Part2Page from './Part2Page';
import Part3Page from './Part3Page';
import Part4Page from './Part4Page';
import { getWeakPointQuestionText } from './weakPointsCsv';
import { part1Sets } from '../data/toeic/part1-listening';
import { part2Sets } from '../data/toeic/part2-listening';
import { part3Conversations } from '../data/toeic/part3-listening';
import { part4Talks } from '../data/toeic/part4-listening';
import type { WeakPoint } from '../hooks/useWeakPoints';

const read = <T,>(key: string): T => JSON.parse(localStorage.getItem(key) ?? 'null') as T;
const events = () => read<{ type: string; category?: string; score?: number }[]>('english-learn-analytics');
const accuracy = () =>
  read<{ type: string; setId: string; correct: number; total: number; score: number }[]>('english-learn-accuracy');
const weak = () => read<WeakPoint[]>('english-learn-weak-points');
const activity = () => read<{ currentActivity: string | null }>('english-learn-study-time')?.currentActivity ?? null;

beforeEach(() => {
  localStorage.clear();
});

function renderRoute(path: string, route: string, el: React.ReactElement, strict = false) {
  const tree = (
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path={path} element={el} />
      </Routes>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

const wrongIdx = (correct: number, n: number) => (correct === 0 ? 1 : 0) % n;

/** Part1: q0 wrong, rest correct. */
function playPart1(set: (typeof part1Sets)[number]) {
  set.questions.forEach((q, i) => {
    const pick = i === 0 ? wrongIdx(q.correctIndex, 4) : q.correctIndex;
    fireEvent.click(screen.getByRole('button', { name: `選択肢 ${'ABCD'[pick]}` }));
    fireEvent.click(screen.getByRole('button', { name: i + 1 >= set.questions.length ? /結果を見る/ : /Next Question/ }));
  });
}

/** Part2: q0 wrong, rest correct. */
function playPart2(set: (typeof part2Sets)[number]) {
  set.questions.forEach((q, i) => {
    const pick = i === 0 ? wrongIdx(q.correctIndex, 3) : q.correctIndex;
    fireEvent.click(screen.getByRole('button', { name: `応答 ${'ABC'[pick]}` }));
    fireEvent.click(screen.getByRole('button', { name: i + 1 >= set.questions.length ? /結果を見る/ : /次の問題/ }));
  });
}

/** Part3/4: first sub-question of the first item wrong, the rest correct. */
function playItems(items: { questions: { options: string[]; correctIndex: number }[] }[]) {
  items.forEach((item, ii) => {
    item.questions.forEach((q, qi) => {
      const pick = ii === 0 && qi === 0 ? wrongIdx(q.correctIndex, 4) : q.correctIndex;
      fireEvent.click(screen.getByText(q.options[pick], { selector: 'span' }));
      fireEvent.click(screen.getByRole('button', { name: /次の質問|スクリプトを見る|次のトーク|スクリプト/ }));
    });
    fireEvent.click(screen.getByRole('button', { name: ii + 1 >= items.length ? /結果を見る/ : /次の(会話|トーク)/ }));
  });
}

describe('Part1Page recording', () => {
  const set = part1Sets[0];
  const route = `/part1-listening/${set.id}`;

  it('records analytics, accuracy, weak point and timer', () => {
    const { unmount } = renderRoute('/part1-listening/:setId', route, <Part1Page />);
    expect(activity()).toBe('part1');
    playPart1(set);

    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({ type: 'quiz_complete', category: 'toeic' });
    const total = set.questions.length;
    expect(accuracy()).toHaveLength(1);
    expect(accuracy()[0]).toMatchObject({ type: 'part1', setId: set.id, correct: total - 1, total });
    expect(weak()).toHaveLength(1);
    expect(weak()[0]).toMatchObject({ type: 'part1', id: `part1:${set.id}:${set.questions[0].id}` });
    expect(getWeakPointQuestionText(weak()[0])).toBe(set.questions[0].scenario);

    unmount();
    expect(activity()).toBeNull();
  });

  it('records again after restart', () => {
    renderRoute('/part1-listening/:setId', route, <Part1Page />);
    playPart1(set);
    fireEvent.click(screen.getByRole('button', { name: /もう一度/ }));
    playPart1(set);
    expect(events()).toHaveLength(2);
    expect(accuracy()).toHaveLength(2);
    expect(weak()).toHaveLength(1);
  });
});

describe('Part1 Play All のタイマー', () => {
  const set = part1Sets[0];
  const route = `/part1-listening/${set.id}`;
  const speak = () => window.speechSynthesis.speak as unknown as ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('Play All の途中でアンマウントすると、600ms 以上経っても次の選択肢を再生しない', () => {
    const { unmount } = renderRoute('/part1-listening/:setId', route, <Part1Page />);
    speak().mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Play All/ }));
    // モックの speak は即座に onend を呼ぶので、A の再生後に 600ms の待機に入る
    expect(speak()).toHaveBeenCalledTimes(1);
    unmount();
    act(() => vi.advanceTimersByTime(2000));
    expect(speak()).toHaveBeenCalledTimes(1);
  });

  it('Stop を押すと連鎖が止まり、600ms 以上経っても次の選択肢を再生しない', () => {
    renderRoute('/part1-listening/:setId', route, <Part1Page />);
    speak().mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Play All/ }));
    expect(speak()).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Stop/ }));
    act(() => vi.advanceTimersByTime(2000));
    expect(speak()).toHaveBeenCalledTimes(1);
  });

  it('止めなければ 600ms ごとに 4 つの選択肢を順に再生する', () => {
    renderRoute('/part1-listening/:setId', route, <Part1Page />);
    speak().mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Play All/ }));
    act(() => vi.advanceTimersByTime(600));
    act(() => vi.advanceTimersByTime(600));
    act(() => vi.advanceTimersByTime(600));
    expect(speak()).toHaveBeenCalledTimes(4);
  });
});

describe('Part2Page recording', () => {
  const set = part2Sets[0];
  const route = `/part2-listening/${set.id}`;

  it('records analytics, accuracy, weak point and timer', () => {
    const { unmount } = renderRoute('/part2-listening/:setId', route, <Part2Page />);
    expect(activity()).toBe('part2');
    playPart2(set);

    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({ type: 'quiz_complete', category: 'toeic' });
    const total = set.questions.length;
    expect(accuracy()[0]).toMatchObject({ type: 'part2', setId: set.id, correct: total - 1, total });
    expect(weak()).toHaveLength(1);
    expect(weak()[0]).toMatchObject({ type: 'part2', id: `part2:${set.id}:${set.questions[0].id}` });
    expect(getWeakPointQuestionText(weak()[0])).toBe(set.questions[0].question);

    unmount();
    expect(activity()).toBeNull();
  });

  it('records exactly once under StrictMode, and again after restart', () => {
    renderRoute('/part2-listening/:setId', route, <Part2Page />, true);
    playPart2(set);
    expect(events()).toHaveLength(1);
    expect(accuracy()).toHaveLength(1);
    expect(weak()).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /もう一度/ }));
    playPart2(set);
    expect(events()).toHaveLength(2);
    expect(accuracy()).toHaveLength(2);
    expect(weak()).toHaveLength(1);
  });
});

describe('Part3Page recording', () => {
  it('single conversation: records with conversation id; timer only while shown', () => {
    const conv = part3Conversations[0];
    renderRoute('/', '/', <Part3Page />);
    expect(activity()).toBeNull();
    fireEvent.click(screen.getAllByText(/^Conversation \d+/)[0]);
    expect(activity()).toBe('part3');
    playItems([conv]);

    const total = conv.questions.length;
    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({ type: 'quiz_complete', category: 'toeic' });
    expect(accuracy()[0]).toMatchObject({ type: 'part3', setId: conv.id, correct: total - 1, total });
    expect(weak()).toHaveLength(1);
    expect(weak()[0]).toMatchObject({ type: 'part3', id: `part3:${conv.id}:0` });
    expect(getWeakPointQuestionText(weak()[0])).toBe(conv.questions[0].question);

    fireEvent.click(screen.getAllByRole('button', { name: /問題一覧に戻る/ })[0]);
    expect(activity()).toBeNull();
  });

  it('all mode: setId is "all", total spans every conversation, weak id uses conversation id', () => {
    renderRoute('/', '/', <Part3Page />);
    fireEvent.click(screen.getByRole('button', { name: /全会話に挑戦/ }));
    expect(activity()).toBe('part3');
    playItems(part3Conversations);

    const total = part3Conversations.reduce((s, c) => s + c.questions.length, 0);
    expect(accuracy()).toHaveLength(1);
    expect(accuracy()[0]).toMatchObject({ type: 'part3', setId: 'all', correct: total - 1, total });
    expect(weak()[0].id).toBe(`part3:${part3Conversations[0].id}:0`);
  });
});

describe('Part4Page recording', () => {
  it('single talk: records with talk id; timer only while shown', () => {
    const talk = part4Talks[0];
    renderRoute('/', '/', <Part4Page />);
    expect(activity()).toBeNull();
    fireEvent.click(screen.getAllByText(new RegExp(talk.typeJa))[0]);
    expect(activity()).toBe('part4');
    playItems([talk]);

    const total = talk.questions.length;
    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({ type: 'quiz_complete', category: 'toeic' });
    expect(accuracy()[0]).toMatchObject({ type: 'part4', setId: talk.id, correct: total - 1, total });
    expect(weak()[0]).toMatchObject({ type: 'part4', id: `part4:${talk.id}:0` });
    expect(getWeakPointQuestionText(weak()[0])).toBe(talk.questions[0].question);

    fireEvent.click(screen.getAllByRole('button', { name: /問題一覧に戻る/ })[0]);
    expect(activity()).toBeNull();
  });

  it('all mode: setId is "all" and total spans every talk', () => {
    renderRoute('/', '/', <Part4Page />);
    fireEvent.click(screen.getByRole('button', { name: /全トークに挑戦/ }));
    playItems(part4Talks);
    const total = part4Talks.reduce((s, t) => s + t.questions.length, 0);
    expect(accuracy()[0]).toMatchObject({ type: 'part4', setId: 'all', correct: total - 1, total });
    expect(weak()[0].id).toBe(`part4:${part4Talks[0].id}:0`);
  });
});
