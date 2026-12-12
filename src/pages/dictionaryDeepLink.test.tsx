import { describe, it, expect } from 'vitest';
import { Routes, Route, Link } from 'react-router-dom';
import { renderWithRouter, screen, fireEvent, waitFor } from '../test/test-utils';
import SearchPage from './SearchPage';
import Dictionary from './Dictionary';
import { dictionary } from '../data/dictionary';

// 監査 #14: 検索結果の辞書エントリから、その単語で絞り込まれた辞書へ遷移する。

const searchBox = () => screen.getByRole('textbox', { name: '英単語を検索' }) as HTMLInputElement;
const wordHeadings = () =>
  screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

// 部分一致する語が最も多く前に並ぶ語(完全一致を先頭にしないと埋もれる)
const buried = dictionary
  .map((entry, i) => ({
    entry,
    before: dictionary.slice(0, i).filter((e) => e.english.toLowerCase().includes(entry.english.toLowerCase())).length,
  }))
  .sort((a, b) => b.before - a.before)[0];

describe('辞書ディープリンク', () => {
  it('検索ページのリンクから ?q= 付きで辞書が開き、該当語で絞り込まれる', async () => {
    const target = dictionary.find((e) => e.english.includes(' ')) ?? dictionary[0];
    renderWithRouter(
      <Routes>
        <Route path="/search" element={<SearchPage />} />
        <Route path="/dictionary" element={<Dictionary />} />
      </Routes>,
      { route: '/search' },
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'コンテンツを検索' }), {
      target: { value: target.english },
    });
    const href = `/dictionary?q=${encodeURIComponent(target.english)}`;
    const link = await waitFor(() => {
      const found = screen.getAllByRole('link').find((a) => a.getAttribute('href') === href);
      expect(found).toBeDefined();
      return found!;
    }, { timeout: 5000 });

    fireEvent.click(link);

    expect(searchBox().value).toBe(target.english);
    expect(wordHeadings()[0]).toBe(target.english);
  });

  it('短い語でも完全一致が先頭に出る', () => {
    expect(buried.before).toBeGreaterThan(0);
    renderWithRouter(<Dictionary />, {
      route: `/dictionary?q=${encodeURIComponent(buried.entry.english)}`,
    });
    expect(wordHeadings()[0]?.toLowerCase()).toBe(buried.entry.english.toLowerCase());
  });

  it('表示中の URL クエリ変化に追従し、隠れる絞り込みは解除する', () => {
    const [first, second] = [dictionary[0], dictionary[dictionary.length - 1]];
    renderWithRouter(
      <>
        <Link to={`/dictionary?q=${encodeURIComponent(second.english)}`}>次の語</Link>
        <Dictionary />
      </>,
      { route: `/dictionary?q=${encodeURIComponent(first.english)}` },
    );
    expect(searchBox().value).toBe(first.english);
    const letter = screen.getByRole('button', { name: 'Z' });
    fireEvent.click(letter);

    fireEvent.click(screen.getByRole('link', { name: '次の語' }));

    expect(searchBox().value).toBe(second.english);
    expect(letter).toHaveAttribute('aria-pressed', 'false');
    expect(wordHeadings()[0]).toBe(second.english);
  });
});
