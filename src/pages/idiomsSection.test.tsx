import { describe, it, expect, vi } from 'vitest';
import { renderWithRouter, screen } from '../test/test-utils';
import Home from './Home';
import ProgressPage from './ProgressPage';
import AnalyticsPage from './AnalyticsPage';

// 監査 #19: idioms セクションの表示定義が欠けていないこと。

const card = () => screen.getByRole('link', { name: /Idioms & Collocations/ });

describe('idioms セクション', () => {
  it('Home のカードは専用の配色とアイコンを持つ(灰色フォールバックではない)', () => {
    renderWithRouter(<Home />);
    expect(card().className).toContain('bg-rose-50');
    expect(card().className).not.toContain('bg-gray-50');
    expect(card().querySelector('.lucide-lightbulb')).not.toBeNull();
  });

  it('進捗ページは専用のアイコンと配色を使う', () => {
    renderWithRouter(<ProgressPage />, { route: '/progress' });
    const icon = screen.getByText('\u{1F4A1}');
    expect(icon.className).toContain('from-rose-500');
  });

  it('分析ページは idioms を日本語ラベルで表示する', () => {
    localStorage.setItem(
      'english-learn-analytics',
      JSON.stringify([{ type: 'quiz', category: 'idioms', timestamp: Date.now() }]),
    );
    vi.stubGlobal('scrollTo', vi.fn());
    renderWithRouter(<AnalyticsPage />);
    expect(screen.getAllByText('慣用句').length).toBeGreaterThan(0);
    expect(screen.queryByText('idioms')).toBeNull();
  });
});
