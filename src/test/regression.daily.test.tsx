import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ReactElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DailyChallenge from '../components/DailyChallenge';
import DailyQuiz from '../components/DailyQuiz';

const show = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);
const stored = (key: string) => localStorage.getItem(`english-learn-${key}`);
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 1, 23, 59, 58));
});

afterEach(() => {
  vi.useRealTimers();
});

const openWordCard = () => fireEvent.click(screen.getByText('Word of the Day'));
const completedFlags = (date: string) =>
  JSON.parse(stored(`daily-challenge-${date}`) ?? '{"completed":[]}').completed as boolean[];

describe('#16 DailyChallenge の日付またぎ', () => {
  it('0時を過ぎると当日分に切り替わり、前日の記録は残る', () => {
    show(<DailyChallenge />);
    openWordCard();
    fireEvent.click(screen.getByRole('button', { name: '覚えた！' }));
    expect(completedFlags('2026-06-01')[0]).toBe(true);

    tick(3000);

    expect(screen.getByText('2026-06-02')).toBeTruthy();
    expect(screen.getByText('0/5 完了')).toBeTruthy();
    expect(completedFlags('2026-06-01')[0]).toBe(true);
    expect(completedFlags('2026-06-02')[0]).toBe(false);
  });

  it('タブ復帰(visibilitychange)で日付を再評価する', () => {
    show(<DailyChallenge />);
    vi.setSystemTime(new Date(2026, 5, 3, 9));

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(screen.getByText('2026-06-03')).toBeTruthy();
  });

  it('定期チェック前の操作でも前日のキーへ書かない', () => {
    show(<DailyChallenge />);
    openWordCard();
    vi.setSystemTime(new Date(2026, 5, 2, 0, 0, 1));

    fireEvent.click(screen.getByRole('button', { name: '覚えた！' }));

    expect(completedFlags('2026-06-01')[0]).toBe(false);
    expect(completedFlags('2026-06-02')[0]).toBe(false);
    expect(screen.getByText('2026-06-02')).toBeTruthy();
  });
});

describe('#16 DailyQuiz の日付またぎ', () => {
  const answers = (date: string) =>
    JSON.parse(stored(`daily-quiz-${date}`) ?? 'null')?.answers as (number | null)[] | undefined;
  const firstOption = () => screen.getAllByRole('button')[0];

  it('0時を過ぎると当日の選択画面に戻る', () => {
    show(<DailyQuiz />);
    fireEvent.click(screen.getByText('初級'));
    expect(screen.getByText('第 1 問 / 10')).toBeTruthy();

    tick(3000);

    expect(screen.getByRole('group', { name: '難易度を選ぶ' })).toBeTruthy();
    expect(stored('daily-quiz-2026-06-02')).toBeNull();
    expect(answers('2026-06-01')?.every((a) => a === null)).toBe(true);
  });

  it('定期チェック前の回答は記録せず当日分へ切り替える', () => {
    show(<DailyQuiz />);
    fireEvent.click(screen.getByText('初級'));
    vi.setSystemTime(new Date(2026, 5, 2, 0, 0, 1));

    fireEvent.click(firstOption());

    expect(answers('2026-06-01')?.every((a) => a === null)).toBe(true);
    expect(stored('daily-quiz-2026-06-02')).toBeNull();
    expect(screen.getByRole('group', { name: '難易度を選ぶ' })).toBeTruthy();
  });
});
