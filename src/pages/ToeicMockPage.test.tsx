import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { buildMockExam, loadMockHistory } from '../utils/toeicMockExam';
import ToeicMockPage from './ToeicMockPage';

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const start = () => fireEvent.click(button('模試を開始する'));
const jump = (index: number) => fireEvent.click(button(new RegExp(`^問題 ${index + 1}、`)));
const answers = () => within(screen.getByRole('group')).getAllByRole('button');

function setup() {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  return render(<MemoryRouter initialEntries={['/toeic-mock']}><ToeicMockPage /></MemoryRouter>);
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('ToeicMockPage', () => {
  it('selects the standard course and shows all question types without revealing listening scripts', () => {
    setup();
    fireEvent.click(button(/30分実践模試/));
    expect(button(/30分実践模試/)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('row', { name: /Part 3 会話問題 6 問 6 分/ })).toBeInTheDocument();

    start();
    expect(screen.getByRole('timer')).toHaveTextContent('30:00');
    expect(screen.getByRole('button', { name: /^問題 36、/ })).toBeInTheDocument();
    const questions = buildMockExam('standard', () => 0);
    for (const part of [1, 2, 3, 4, 5, 7]) {
      const i = questions.findIndex((q) => q.part === part);
      const question = questions[i];
      jump(i);
      expect(screen.getByText(new RegExp(`^Part ${part} `))).toBeInTheDocument();
      if (part <= 4) expect(button('音声を再生')).toBeInTheDocument();
      expect(answers()).toHaveLength(part === 2 ? 3 : 4);
      if (question.part === 1 || question.part === 2) {
        expect(screen.queryByText(question.options[0])).not.toBeInTheDocument();
      }
      if (question.part === 3) expect(screen.queryByText(question.conversation[0].text)).not.toBeInTheDocument();
      if (question.part === 4) expect(screen.queryByText(question.talk)).not.toBeInTheDocument();
      if (question.part === 7) expect(screen.getByRole('heading', { name: question.passageTitle })).toBeInTheDocument();
    }
    expect(screen.queryByText('解説')).not.toBeInTheDocument();
  });

  it('keeps answers and marks when jumping and records exactly one completed attempt', () => {
    setup();
    expect(JSON.parse(localStorage.getItem('english-learn-last-activity') ?? 'null')).toMatchObject({ path: '/toeic-mock' });
    start();
    const [first, second] = buildMockExam('short', () => 0);
    fireEvent.click(answers()[first.correctIndex]);
    fireEvent.click(button('見直しマーク'));
    expect(button('問題 1、回答済み、見直し')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('progressbar', { name: '回答済み進捗' })).toHaveAttribute('value', '1');
    fireEvent.click(button(/次へ/));
    const wrong = (second.correctIndex + 1) % second.options.length;
    fireEvent.click(answers()[wrong]);
    jump(0);
    expect(button(String.fromCharCode(65 + first.correctIndex))).toHaveAttribute('aria-pressed', 'true');
    expect(button('見直しマーク')).toHaveAttribute('aria-pressed', 'true');
    const submit = button('提出する');
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(screen.getByRole('heading', { name: '推定 TOEIC スコア' })).toHaveFocus();
    expect(screen.getByRole('link', { name: /スコア予測へ/ })).toHaveAttribute('href', '/score');
    expect(screen.getByRole('progressbar', { name: 'Part 1 の正答率' })).toHaveAttribute('value', '50');
    expect(screen.getAllByText('リスニングスクリプト').length).toBe(11);
    expect(screen.getByText(second.explanation)).toBeInTheDocument();
    fireEvent.click(button('間違えた問題のみ'));
    expect(screen.getByText('17 問を表示')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '問題 1 Part 1' })).not.toBeInTheDocument();

    expect(loadMockHistory()).toMatchObject([{ course: 'short', correct: 1, total: 18 }]);
    const events = JSON.parse(localStorage.getItem('english-learn-analytics') ?? '[]');
    expect(events).toMatchObject([{ type: 'quiz_complete', lessonId: 'toeic-mock' }]);
    const weakPoints = JSON.parse(localStorage.getItem('english-learn-weak-points') ?? '[]');
    expect(weakPoints).toMatchObject([{
      type: 'part1', wrongAnswer: second.options[wrong], correctAnswer: second.options[second.correctIndex],
    }]);

    fireEvent.click(button('もう一度挑戦'));
    expect(screen.getByRole('timer')).toHaveTextContent('15:00');
    expect(button('問題 1、未回答')).toHaveAttribute('aria-current', 'step');
    expect(button('見直しマーク')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button('提出する'));
    fireEvent.click(button('コース選択に戻る'));
    expect(screen.getByRole('heading', { name: '直近の模試履歴' })).toBeInTheDocument();
    expect(loadMockHistory()).toHaveLength(2);
  });

  it('uses a fixed deadline across question changes and auto-submits at zero', () => {
    vi.useFakeTimers();
    const beganAt = new Date('2026-12-13T08:00:00+09:00').getTime();
    vi.setSystemTime(beganAt);
    vi.spyOn(window.speechSynthesis, 'speak').mockImplementation(() => {});
    const cancel = vi.mocked(window.speechSynthesis.cancel);
    setup();
    start();
    expect(screen.getByRole('timer')).toHaveTextContent('15:00');

    vi.setSystemTime(beganAt + 720_000);
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByRole('timer')).toHaveTextContent('03:00');
    expect(screen.getByText('残り3分以下です')).toBeInTheDocument();
    jump(1);
    expect(screen.getByRole('timer')).toHaveTextContent('03:00');
    fireEvent.click(button('音声を再生'));

    vi.setSystemTime(beganAt + 899_750);
    act(() => vi.advanceTimersByTime(250));
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('時間切れのため自動で提出しました。');
    expect(cancel).toHaveBeenCalledTimes(1);
    const studyTime = JSON.parse(localStorage.getItem('english-learn-study-time') ?? 'null');
    expect(studyTime).toMatchObject({
      currentActivity: null, sessions: expect.arrayContaining([{ activity: 'toeic-mock', duration: 900, date: expect.any(String), startTime: beganAt, endTime: beganAt + 900_000 }]),
    });
    expect(loadMockHistory()).toMatchObject([{ correct: 0, total: 18, totalScore: 10 }]);
    act(() => vi.advanceTimersByTime(2000));
    expect(loadMockHistory()).toHaveLength(1);
  });

  it('applies the selected accent, separates speakers and cancels stale audio on navigation and unmount', () => {
    const cancel = vi.mocked(window.speechSynthesis.cancel);
    const utterances: SpeechSynthesisUtterance[] = [];
    const speak = vi.spyOn(window.speechSynthesis, 'speak').mockImplementation((utterance) => {
      utterances.push(utterance);
    });
    const page = setup();
    fireEvent.change(screen.getByLabelText('アクセント'), { target: { value: 'en-GB' } });
    start();
    fireEvent.click(button('音声を再生'));
    expect(button('音声を停止')).toBeInTheDocument();
    expect(utterances[0].lang).toBe('en-GB');

    const questions = buildMockExam('short', () => 0);
    const conversationIndex = questions.findIndex((question) => question.part === 3);
    jump(conversationIndex);
    expect(cancel).toHaveBeenCalledTimes(1);
    const end = new Event('end') as SpeechSynthesisEvent;
    act(() => utterances[0].onend?.(end));
    expect(speak).toHaveBeenCalledTimes(1);

    fireEvent.click(button('音声を再生'));
    act(() => utterances[1].onend?.(end));
    expect(utterances[1].lang).toBe('en-GB');
    expect(utterances[2].lang).toBe('en-GB');
    expect(utterances[1].pitch).not.toBe(utterances[2].pitch);
    page.unmount();
    expect(cancel).toHaveBeenCalledTimes(2);
    act(() => utterances[2].onend?.(end));
    expect(speak).toHaveBeenCalledTimes(3);
    expect(loadMockHistory()).toEqual([]);
  });

  it('has no detected accessibility violations in setup, exam, and results', async () => {
    const { container } = setup();
    expect((await axe(container)).violations).toEqual([]);
    start();
    expect((await axe(container)).violations).toEqual([]);
    fireEvent.click(button('提出する'));
    expect((await axe(container)).violations).toEqual([]);
  });
});
