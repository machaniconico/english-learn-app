// @vitest-environment jsdom
import { StrictMode, type ReactElement } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DrillPage from './DrillPage';
import DailyChallengePage from './DailyChallengePage';
import MatchingGamePage from './MatchingGamePage';
import type { Section } from '../data/types';

const mockSection: Section = {
  id: 'phrases',
  title: 'Phrases',
  titleJa: 'フレーズ',
  description: 'Common phrases',
  icon: '💬',
  color: 'blue',
  categories: [
    {
      id: 'greetings',
      title: 'Greetings',
      titleJa: 'あいさつ',
      description: 'Greeting phrases',
      icon: '👋',
      color: 'blue',
      lessons: [
        {
          id: 'lesson1',
          title: 'Basic',
          titleJa: '基本',
          description: 'Basic',
          items: [
            { id: 'a', english: 'apple', japanese: 'りんご', pronunciation: 'アップル' },
            { id: 'd', english: 'dog', japanese: 'いぬ', pronunciation: 'ドッグ' },
          ],
        },
      ],
    },
  ],
};

vi.mock('../hooks/useSection', () => ({
  useSection: () => mockSection,
  useAllSections: () => [mockSection],
}));

const read = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');
const eventsOf = (type: string): { type: string; category?: string; score?: number }[] =>
  ((read('english-learn-analytics') ?? []) as { type: string }[]).filter((e) => e.type === type);
const currentActivity = () => read('english-learn-study-time')?.currentActivity ?? null;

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

describe('DrillPage の記録', () => {
  it('終了時に logResult と同じ rate で quiz_complete を 1 回記録し、ジャンルが section id でなければ category を省く', async () => {
    const view = mount(<DrillPage />, '/drill', '/drill?genre=vocab&difficulty=beginner', true);
    expect(currentActivity()).toBe('drill');
    expect(await screen.findByText('第 1 問')).toBeInTheDocument();

    const answers = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') !== null);
    fireEvent.click(answers[0]);
    fireEvent.click(screen.getByRole('button', { name: '終了' }));
    expect(screen.getByRole('heading', { name: 'ドリルモード終了' })).toBeInTheDocument();

    const accuracy = read('english-learn-accuracy') as { type: string; score: number }[];
    expect(accuracy).toHaveLength(1);
    const events = eventsOf('quiz_complete');
    expect(events).toHaveLength(1);
    expect(events[0].score).toBe(accuracy[0].score);
    expect(events[0]).not.toHaveProperty('category');

    view.unmount();
    expect(currentActivity()).toBeNull();
  });
});

// DailyChallenge.test.tsx と同じ手順で 5 件すべて完了させる。
function expandChallenge(title: string): HTMLElement {
  const header = screen.getByText(title).closest('button');
  if (!header?.parentElement) throw new Error(`Challenge header not found: ${title}`);
  fireEvent.click(header);
  return header.parentElement;
}

function submitOptionChallenge(card: HTMLElement, optionIndex: number) {
  const options = within(card)
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-pressed') !== null && !b.hasAttribute('aria-label'));
  fireEvent.click(options[optionIndex]);
  fireEvent.click(within(card).getByRole('button', { name: '回答する' }));
}

function completeAllChallenges() {
  let card = expandChallenge('Word of the Day');
  fireEvent.click(within(card).getByRole('button', { name: '覚えた！' }));

  card = expandChallenge('Fill in the Blank');
  submitOptionChallenge(card, 0);

  card = expandChallenge('Translation Quiz');
  const input = within(card).getByLabelText('英語の訳を入力');
  fireEvent.change(input, { target: { value: '__completion_attempt__' } });
  fireEvent.keyDown(input, { key: 'Enter' });

  card = expandChallenge('Listening Challenge');
  submitOptionChallenge(card, 0);

  card = expandChallenge('Idiom of the Day');
  fireEvent.click(within(card).getByRole('button', { name: '覚えた！' }));
}

describe('DailyChallengePage の記録', () => {
  it('5 件目完了の遷移で daily_challenge を 1 回だけ記録し、完了済みの日を開き直しても記録しない', () => {
    const view = mount(<DailyChallengePage />, '/daily-challenge', '/daily-challenge', true);
    expect(eventsOf('daily_challenge')).toHaveLength(0);

    completeAllChallenges();
    expect(screen.getByText('5/5 完了')).toBeInTheDocument();
    expect(eventsOf('daily_challenge')).toHaveLength(1);

    view.unmount();
    mount(<DailyChallengePage />, '/daily-challenge', '/daily-challenge', true);
    expect(screen.getByText('5/5 完了')).toBeInTheDocument();
    expect(eventsOf('daily_challenge')).toHaveLength(1);
  });
});

describe('MatchingGamePage の記録', () => {
  function findCard(text: string): HTMLElement {
    const card = screen
      .getAllByRole('button')
      .find((b) => b.getAttribute('aria-label') === 'Face-down card' && b.textContent?.includes(text));
    if (!card) throw new Error(`No face-down card: ${text}`);
    return card;
  }

  async function matchAll() {
    fireEvent.click(findCard('apple'));
    fireEvent.click(findCard('りんご'));
    await waitFor(() => expect(screen.getByText('1 / 2')).toBeInTheDocument(), { timeout: 2000 });
    fireEvent.click(findCard('dog'));
    fireEvent.click(findCard('いぬ'));
    await waitFor(() => expect(screen.getByText('コンプリート！')).toBeInTheDocument(), { timeout: 2000 });
  }

  it('完了で matching_complete を 1 回記録してタイマーを止め、もう一度で再開・再記録する', async () => {
    const view = mount(<MatchingGamePage />, '/matching/:sectionId/:categoryId', '/matching/phrases/greetings', true);
    expect(currentActivity()).toBe('matching');

    await matchAll();
    expect(eventsOf('matching_complete')).toEqual([
      expect.objectContaining({ type: 'matching_complete', category: 'phrases' }),
    ]);
    // 完了は 600ms タイマー(act 外)で起きるため、timer 停止の passive effect は DOM 反映より後に走りうる。
    await waitFor(() => expect(currentActivity()).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: /もう一度/ }));
    expect(currentActivity()).toBe('matching');

    await matchAll();
    expect(eventsOf('matching_complete')).toHaveLength(2);
    await waitFor(() => expect(currentActivity()).toBeNull());

    view.unmount();
    expect(currentActivity()).toBeNull();
  });
});
