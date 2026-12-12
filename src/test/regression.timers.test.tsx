import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ReactElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MatchingGame from '../components/MatchingGame';
import Part2Listening from '../components/Part2Listening';
import ConversationListening from '../components/ConversationListening';

const show = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const speak = () => vi.mocked(window.speechSynthesis.speak);

beforeEach(() => {
  vi.useFakeTimers();
  speak().mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('#17 MatchingGame', () => {
  it('判定待ちのままアンマウントしてもタイマーを残さない', () => {
    const view = show(<MatchingGame items={[{ english: 'apple', japanese: 'りんご' }]} />);
    const card = (text: string) => screen.getByText(text).closest('button')!;
    fireEvent.click(card('apple'));
    fireEvent.click(card('りんご'));
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    view.unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('#17 Part2Listening の連続再生', () => {
  const questions = ['first', 'second'].map((p) => ({
    id: p,
    question: `${p}?`,
    questionJa: p,
    responses: ['r1', 'r2', 'r3'] as [string, string, string],
    responsesJa: ['1', '2', '3'] as [string, string, string],
    correctIndex: 0,
    explanation: 'e',
    questionType: 'Where',
  }));
  const playAll = () => fireEvent.click(screen.getByRole('button', { name: /Play All/ }));

  it('中断しなければ最後まで再生する', () => {
    show(<Part2Listening questions={questions} />);
    playAll();
    for (let i = 0; i < 3; i++) tick(600);
    expect(speak()).toHaveBeenCalledTimes(4);
  });

  it('個別再生に切り替えたら連続再生を打ち切る', () => {
    show(<Part2Listening questions={questions} />);
    playAll();
    fireEvent.click(screen.getByRole('button', { name: 'Play response A' }));
    tick(5000);
    expect(speak()).toHaveBeenCalledTimes(2);
  });

  it('次の問題へ移ったら遅延音声を出さない', () => {
    show(<Part2Listening questions={questions} />);
    playAll();
    fireEvent.click(screen.getByRole('button', { name: '応答 A' }));
    fireEvent.click(screen.getByRole('button', { name: /次の問題/ }));
    tick(5000);
    expect(speak()).toHaveBeenCalledTimes(1);
  });

  it('アンマウント後は遅延音声を出さない', () => {
    const view = show(<Part2Listening questions={questions} />);
    playAll();
    view.unmount();
    tick(5000);
    expect(speak()).toHaveBeenCalledTimes(1);
  });

  it('停止後に遅れて届いた onend では次を予約しない', () => {
    let pending: SpeechSynthesisUtterance | undefined;
    speak().mockImplementationOnce((u) => {
      pending = u;
    });
    const view = show(<Part2Listening questions={questions} />);
    playAll();
    view.unmount();

    act(() => pending?.onend?.({} as SpeechSynthesisEvent));
    tick(5000);

    expect(speak()).toHaveBeenCalledTimes(1);
  });
});

describe('#17 ConversationListening', () => {
  const conversations = [
    {
      id: 'c1',
      level: 'beginner' as const,
      conversation: [
        { speaker: 'Man', text: 'one' },
        { speaker: 'Woman', text: 'two' },
      ],
      questions: [
        {
          question: 'q?',
          questionJa: 'q',
          options: ['a', 'b', 'c', 'd'] as [string, string, string, string],
          correctIndex: 0,
          explanation: 'e',
        },
      ],
    },
  ];
  const play = () => fireEvent.click(screen.getByRole('button', { name: /Play Conversation|もう一度聞く/ }));

  it('Stop 後は次の行を再生しない', () => {
    show(<ConversationListening conversations={conversations} />);
    play();
    fireEvent.click(screen.getByRole('button', { name: /Stop/ }));
    tick(5000);
    expect(speak()).toHaveBeenCalledTimes(1);
  });

  it('Stop 直後に再生し直しても古い連鎖は復活しない', () => {
    show(<ConversationListening conversations={conversations} />);
    play();
    fireEvent.click(screen.getByRole('button', { name: /Stop/ }));
    play();
    tick(5000);
    // 1回目の1行目 + 2回目の2行
    expect(speak()).toHaveBeenCalledTimes(3);
  });

  it('アンマウント後は次の行を再生しない', () => {
    const view = show(<ConversationListening conversations={conversations} />);
    play();
    view.unmount();
    tick(5000);
    expect(speak()).toHaveBeenCalledTimes(1);
  });
});
