// @vitest-environment jsdom
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Section } from '../data/types';
import InstantCompositionPage from './InstantCompositionPage';

const mockSections: Section[] = [{
  id: 'phrases', title: 'Phrases', titleJa: 'フレーズ', description: '', icon: '', color: '',
  categories: [{
    id: 'greetings', title: 'Greetings', titleJa: 'あいさつ', description: '', icon: '', color: '',
    lessons: [{
      id: 'greetings-basic', title: '', titleJa: '', description: '',
      items: [
        { id: 'hello', english: 'Hello, how are you?', japanese: 'こんにちは、お元気ですか？', pronunciation: 'ハロー', exampleJa: '会話の始めに使えます。' },
        { id: 'morning', english: 'Good morning!', japanese: 'おはようございます！', pronunciation: 'グッドモーニング' },
        { id: 'meet', english: 'Nice to meet you.', japanese: 'はじめまして。', pronunciation: 'ナイス トゥ ミート ユー' },
      ],
    }],
  }],
}];

vi.mock('../hooks/useSection', () => ({ useAllSections: () => mockSections }));
vi.mock('../utils/array', () => ({ shuffleArray: <T,>(items: T[]) => [...items] }));

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const key = (value: string, props: KeyboardEventInit = {}) => fireEvent.keyDown(window, { key: value, ...props });

const speak = vi.fn();
const cancel = vi.fn();

class MockUtterance {
  lang = '';
  constructor(readonly text: string) {}
}

function readStorage(keyName: string) {
  return JSON.parse(localStorage.getItem(`english-learn-${keyName}`) ?? 'null');
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('speechSynthesis', { speak, cancel, getVoices: () => [] });
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('InstantCompositionPage', () => {
  it('sets up the exercise, records last activity, and handles an empty source', () => {
    render(<InstantCompositionPage />);
    expect(screen.getByRole('heading', { name: '瞬間英作文' })).toBeInTheDocument();
    expect(readStorage('last-activity')).toEqual({ path: '/instant-composition', label: '瞬間英作文' });
    expect(screen.getByRole('button', { name: '10問' })).toHaveAttribute('aria-pressed', 'true');
    click('5問');
    expect(screen.getByRole('button', { name: '5問' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('出題ソース'), { target: { value: 'weak-points' } });
    expect(screen.getByText(/英作文に使える弱点がありません/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '練習を始める' })).toBeDisabled();
  });

  it('reveals and rates by keyboard, persists each answer, and replays only misses', () => {
    render(<StrictMode><InstantCompositionPage /></StrictMode>);
    click('練習を始める');
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '声でチェック' })).not.toBeInTheDocument();
    key('1');
    key(' ', { shiftKey: true });
    key(' ', { isComposing: true });
    const field = document.createElement('input');
    document.body.append(field);
    fireEvent.keyDown(field, { key: ' ' });
    field.remove();
    expect(screen.queryByRole('heading', { name: 'Hello, how are you?' })).not.toBeInTheDocument();
    click('ヒント');
    expect(screen.getByText('Hello, how ... (4語)')).toBeInTheDocument();
    key(' ');
    expect(screen.getByRole('heading', { name: 'Hello, how are you?' })).toHaveFocus();
    expect(screen.getByText('会話の始めに使えます。')).toBeInTheDocument();
    expect(speak).not.toHaveBeenCalled();
    click('音声を再生');
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: 'Hello, how are you?' }));
    key('1');
    key(' ');
    key('2');
    click('答えを見る');
    key('3', { repeat: true });
    expect(screen.getByText('3 / 3')).toBeInTheDocument();
    click('言えた');

    const result = within(screen.getByRole('region', { name: '練習結果' }));
    expect(result.getByText('50%')).toBeInTheDocument();
    expect(result.getAllByText('1問')).toHaveLength(3);
    expect(result.getByText('Hello, how are you?')).toBeInTheDocument();
    expect(result.getByText('Good morning!')).toBeInTheDocument();
    expect(result.queryByText('Nice to meet you.')).not.toBeInTheDocument();
    expect(readStorage('srs')).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'hello', repetitions: 0, pronunciation: 'ハロー', source: 'phrases/greetings/greetings-basic' }),
      expect.objectContaining({ id: 'morning', repetitions: 1, easeFactor: 2.36 }),
      expect.objectContaining({ id: 'meet', repetitions: 1, easeFactor: 2.6 }),
    ]));
    expect(readStorage('weak-points')).toEqual([
      expect.objectContaining({ type: 'instant-composition', correctAnswer: 'Hello, how are you?' }),
    ]);
    expect(readStorage('analytics')).toEqual([
      expect.objectContaining({ type: 'quiz_complete', category: 'instant-composition', score: 50 }),
    ]);

    click('言えなかった問題だけ再挑戦');
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    click('答えを見る');
    key('3');
    expect(readStorage('analytics')).toHaveLength(2);
    click('設定に戻る');
    expect(screen.getByLabelText('出題ソース')).toHaveFocus();
    fireEvent.change(screen.getByLabelText('出題ソース'), { target: { value: 'weak-points' } });
    expect(screen.getByText('1問出題（対象 1件）')).toBeInTheDocument();
  });

  it('auto-reveals once using the chosen accent and clears timers and audio when the question changes or unmounts', () => {
    vi.useFakeTimers();
    const { unmount } = render(<StrictMode><InstantCompositionPage /></StrictMode>);
    expect(readStorage('study-time')?.currentActivity ?? null).toBeNull();
    click('3秒');
    click('答えの自動再生');
    fireEvent.change(screen.getByLabelText('アクセント'), { target: { value: 'en-GB' } });
    click('練習を始める');
    expect(readStorage('study-time').currentActivity).toBe('instant-composition');
    expect(screen.getByRole('progressbar', { name: '思考タイマー' })).toHaveAttribute('aria-valuenow', '3');
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(speak).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('heading', { name: 'Hello, how are you?' })).toBeInTheDocument();
    expect(speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: 'Hello, how are you?', lang: 'en-GB' }));

    cancel.mockClear();
    key('3');
    expect(cancel).toHaveBeenCalled();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3');
    act(() => vi.advanceTimersByTime(1000));
    key(' ');
    expect(speak).toHaveBeenCalledTimes(2);
    key('3');
    unmount();
    expect(readStorage('study-time')).toEqual(expect.objectContaining({
      currentActivity: null,
      sessions: expect.arrayContaining([expect.objectContaining({ activity: 'instant-composition', duration: 4 })]),
    }));
    act(() => vi.advanceTimersByTime(10000));
    expect(speak).toHaveBeenCalledTimes(2);
  });

  it('shows the recognized words and their match, then resets recognition for the next question', () => {
    class Recognition {
      static current: Recognition;
      onresult?: (event: { results: { transcript: string }[][] }) => void;
      stop = vi.fn();
      constructor() { Recognition.current = this; }
      start() {}
    }
    vi.stubGlobal('SpeechRecognition', Recognition);
    render(<InstantCompositionPage />);
    click('練習を始める');
    click('声でチェック');
    expect(screen.getByRole('button', { name: '声でチェック' })).toHaveAttribute('aria-pressed', 'true');
    const recognition = Recognition.current;
    act(() => recognition.onresult?.({ results: [[{ transcript: 'Hello you' }]] }));
    expect(screen.getByText('Hello you')).toBeInTheDocument();
    expect(screen.getByText('単語の一致度（目安） 50%')).toBeInTheDocument();
    click('答えを見る');
    expect(recognition.stop).toHaveBeenCalled();
    click('怪しい');
    expect(screen.queryByText('Hello you')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '声でチェック' })).toHaveAttribute('aria-pressed', 'false');
  });
});
