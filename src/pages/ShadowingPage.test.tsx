import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ShadowingPage from './ShadowingPage';

vi.mock('../data/sections', () => ({
  sections: ['phrases', 'vocabulary', 'idioms', 'toeic'].map((id) => ({
    id,
    categories: [{
      id: 'basics',
      titleJa: '基礎',
      lessons: [{
        items: [
          { id: 'first', english: `${id} one`, japanese: '一番。' },
          { id: 'second', english: `${id} two`, japanese: '二番。' },
          { id: 'third', english: `${id} three`, japanese: '三番。' },
        ],
      }],
    }],
  })),
}));

const progressKey = 'english-learn-progress';
const voices = ['en-US', 'en-GB', 'en-AU', 'ja-JP'].map((lang) => ({ lang, name: lang }) as SpeechSynthesisVoice);
let spoken: SpeechSynthesisUtterance[];

function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name, exact: true }));
}

function finishSpeech() {
  const utterance = spoken.at(-1)!;
  act(() => utterance.onend?.(new Event('end') as SpeechSynthesisEvent));
}

function advance(ms: number) {
  act(() => vi.advanceTimersByTime(ms));
}

function player() {
  return within(screen.getByRole('region', { name: 'シャドーイングプレイヤー' }));
}

beforeEach(() => {
  vi.useFakeTimers();
  spoken = [];
  vi.spyOn(window.speechSynthesis, 'speak').mockImplementation((utterance) => { spoken.push(utterance); });
  vi.spyOn(window.speechSynthesis, 'getVoices').mockReturnValue(voices);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('ShadowingPage', () => {
  it('switches all sources and offers a fallback for empty user sources', () => {
    localStorage.setItem('english-learn-bookmarks', JSON.stringify([
      { id: 'b', english: 'Saved phrase', japanese: '保存済み', pronunciation: '', addedAt: 0, source: 'phrases/basics/lesson' },
    ]));
    localStorage.setItem('english-learn-weak-points', JSON.stringify([
      { id: 'w', type: 'dictation', question: { sentence: 'My weak point', japanese: '弱点' }, correctAnswer: '', wrongAnswer: '', timestamp: 0, reviewCount: 0, lastCorrect: false },
    ]));
    localStorage.setItem('english-learn-custom-decks', JSON.stringify([
      { id: 'd1', name: '旅行', items: [{ id: 'c1', english: 'Travel phrase', japanese: '旅行フレーズ' }] },
      { id: 'd2', name: '空のデッキ', items: [] },
    ]));
    render(<ShadowingPage />);

    for (const [source, text] of [
      ['vocabulary', 'vocabulary one'], ['idioms', 'idioms one'], ['toeic', 'toeic one'],
      ['bookmarks', 'Saved phrase'], ['weak', 'My weak point'], ['decks', 'Travel phrase'],
    ]) {
      change('ソース', source);
      expect(player().getByText(text)).toBeVisible();
    }

    change('デッキ', 'd2');
    expect(screen.getByText('再生できる教材がまだありません')).toBeVisible();
    click('フレーズに切り替える');
    expect(player().getByText('phrases one')).toBeVisible();
    expect(JSON.parse(localStorage.getItem('english-learn-last-activity')!)).toEqual({
      path: '/shadowing', label: '聞き流し・シャドーイング',
    });
  });

  it('reads each phase with the configured rate and voices, repeats, and records a completed track', () => {
    render(<ShadowingPage />);
    change('アクセント', 'mixed');
    change('再生速度', '1.25');
    change('ポーズ秒数', '1.5');
    change('リピート', '2');
    click('再生');

    expect(spoken[0]).toMatchObject({ text: 'phrases one', lang: 'en-US', voice: voices[0], rate: 1.25 });
    finishSpeech();
    expect(player().getByRole('status')).toHaveTextContent('ポーズ中');
    advance(1499);
    expect(spoken).toHaveLength(1);
    advance(1);
    expect(spoken[1]).toMatchObject({ text: '一番。', lang: 'ja-JP', voice: voices[3] });
    finishSpeech();
    expect(spoken[2]).toMatchObject({ lang: 'en-US' });
    finishSpeech();
    expect(localStorage.getItem(progressKey)).toBeNull();
    expect(spoken[3]).toMatchObject({ text: 'phrases one', lang: 'en-US' });
    finishSpeech();
    advance(1500);
    finishSpeech();
    finishSpeech();

    expect(JSON.parse(localStorage.getItem(progressKey)!).streak).toBe(1);
    advance(0);
    expect(spoken.at(-1)).toMatchObject({ text: 'phrases two', lang: 'en-GB', voice: voices[1] });
    expect(player().getByRole('progressbar')).toHaveAttribute('value', '2');
  });

  it('pauses a silent step, resumes its remaining time, then cancels stale speech on stop', () => {
    render(<ShadowingPage />);
    click('再生');
    finishSpeech();
    advance(1000);
    click('一時停止');
    const studyTime = JSON.parse(localStorage.getItem('english-learn-study-time')!);
    expect(studyTime.sessions.at(-1)).toMatchObject({ activity: 'shadowing', duration: 1 });
    advance(5000);
    expect(spoken).toHaveLength(1);
    click('再開');
    advance(1999);
    expect(spoken).toHaveLength(1);
    advance(1);
    const stale = spoken[1].onend!;
    click('停止');
    act(() => stale.call(spoken[1], new Event('end') as SpeechSynthesisEvent));
    advance(5000);
    expect(spoken).toHaveLength(2);
    expect(localStorage.getItem(progressKey)).toBeNull();
    expect(player().getByRole('status')).toHaveTextContent('再生待ち');
  });

  it('invalidates old speech on a direct jump and clears timers on source changes and unmount', () => {
    const { unmount } = render(<ShadowingPage />);
    click('再生');
    const stale = spoken[0].onend!;
    click('2 phrases two 二番。');
    act(() => stale.call(spoken[0], new Event('end') as SpeechSynthesisEvent));
    expect(spoken.map(({ text }) => text)).toEqual(['phrases one', 'phrases two']);
    finishSpeech();
    change('ソース', 'toeic');
    advance(5000);
    expect(spoken).toHaveLength(2);
    click('再生');
    finishSpeech();
    unmount();
    advance(5000);
    expect(spoken).toHaveLength(3);
    expect(localStorage.getItem(progressKey)).toBeNull();
  });

  it('supports keyboard navigation, ignores select keystrokes, and toggles subtitles and shuffle', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    render(<ShadowingPage />);
    const select = screen.getByLabelText('再生パターン');
    select.focus();
    fireEvent.keyDown(select, { key: 'ArrowRight' });
    fireEvent.keyDown(select, { key: ' ' });
    expect(player().getByText('phrases one')).toBeVisible();
    expect(spoken).toHaveLength(0);

    select.blur();
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(player().getByText('phrases two')).toBeVisible();
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(spoken[0].text).toBe('phrases one');
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(player().getByRole('status')).toHaveTextContent('一時停止中');

    click('英語字幕');
    click('日本語字幕');
    expect(screen.queryByText('phrases one')).not.toBeInTheDocument();
    expect(screen.queryByText('一番。')).not.toBeInTheDocument();
    expect(player().getByRole('button', { name: '英語字幕' })).toHaveAttribute('aria-pressed', 'false');
    click('英語字幕');
    click('シャッフル');
    expect(player().getByText('phrases two')).toBeVisible();
    expect(player().getByRole('button', { name: 'シャッフル' })).toHaveAttribute('aria-pressed', 'true');
    click('シャッフル');
    expect(player().getByText('phrases one')).toBeVisible();
    random.mockRestore();
  });

  it('reports speech errors and can finish and replay the playlist', () => {
    render(<ShadowingPage />);
    change('再生パターン', 'en-only');
    click('3 phrases three 三番。');
    click('再生');
    act(() => spoken[0].onerror?.(new Event('error') as SpeechSynthesisErrorEvent));
    expect(player().getByRole('status')).toHaveTextContent('音声を再生できませんでした');
    expect(localStorage.getItem(progressKey)).toBeNull();
    click('再生');
    finishSpeech();
    expect(player().getByRole('status')).toHaveTextContent('再生完了');
    click('再生');
    expect(spoken.at(-1)?.text).toBe('phrases one');
  });

  it('keeps captions and navigation available when speech synthesis is unavailable', () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'SpeechSynthesisUtterance')!;
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: undefined });
    try {
      render(<ShadowingPage />);
      expect(screen.getByText(/音声合成に対応していません/)).toBeVisible();
      expect(screen.getByRole('button', { name: '再生', exact: true })).toBeDisabled();
      click('次へ');
      expect(player().getByText('phrases two')).toBeVisible();
    } finally {
      Object.defineProperty(window, 'SpeechSynthesisUtterance', descriptor);
    }
  });
});
