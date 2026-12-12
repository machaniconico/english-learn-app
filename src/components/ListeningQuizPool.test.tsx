// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { fireEvent, render, screen } from '../test/test-utils';
import ListeningQuiz from './ListeningQuiz';
import type { PhraseItem } from '../data/types';

const makeItems = (prefix: string): PhraseItem[] =>
  Array.from({ length: 12 }, (_, i) => ({
    id: `${prefix}${i}`,
    english: `${prefix} word ${i}`,
    japanese: `${prefix}の訳${i}`,
    pronunciation: 'p',
  }));

/** 全問回答し、各問で出題された英文を順に返す。 */
function playThrough(): string[] {
  const asked: string[] = [];
  for (;;) {
    fireEvent.click(screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'))[0]);
    asked.push(screen.getByText(/^“.*”$/).textContent!.slice(1, -1));
    const next = screen.getByRole('button', { name: /Next Question|See Results/ });
    const last = next.textContent === 'See Results';
    fireEvent.click(next);
    if (last) return asked;
  }
}

describe('ListeningQuiz の出題プール', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Try Again 後は2問目以降も新しいプールから重複なく出題する', () => {
    const items = makeItems('en');
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.9999999);
    render(<ListeningQuiz items={items} />);
    expect(playThrough()).toEqual(items.slice(0, 10).map((i) => i.english));

    // rand=0 のシャッフルは [1..11, 0] になり、新プールは items[1..10]。
    random.mockReturnValue(0);
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(playThrough()).toEqual(items.slice(1, 11).map((i) => i.english));
  });

  it('items が差し替わったら新しい内容の1問目から始める', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9999999);
    const { rerender } = render(<ListeningQuiz items={makeItems('old')} />);
    fireEvent.click(screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'))[0]);

    const next = makeItems('new').slice(0, 5);
    rerender(<ListeningQuiz items={next} />);
    expect(screen.getByText('Question 1 / 5')).toBeTruthy();
    expect(playThrough()).toEqual(next.map((i) => i.english));
  });

  it('同じ内容の配列が渡し直されても進行を保つ', () => {
    const items = makeItems('en');
    const { rerender } = render(<ListeningQuiz items={items} />);
    fireEvent.click(screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'))[0]);
    rerender(<ListeningQuiz items={[...items]} />);
    expect(screen.getByRole('button', { name: 'Next Question →' })).toBeTruthy();
  });

  it('items が空でもクラッシュしない', () => {
    render(<ListeningQuiz items={[]} />);
    expect(screen.getByText('出題できる問題がありません。')).toBeTruthy();
  });
});
