// @vitest-environment jsdom
import { beforeEach, describe, it, expect } from 'vitest';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';
import { renderWithRouter, screen, fireEvent, within } from '../test/test-utils';
import Home from './Home';
import { STORAGE_KEY, type LastActivity } from '../hooks/useLastActivity';
import type { DrillMistake } from '../utils/drillMistakes';
import type { DrillQuestion } from '../utils/drillTypes';

expect.extend(matchers);

const DRILL_MISTAKES_KEY = 'english-learn-drill-mistakes';

beforeEach(() => {
  localStorage.clear();
});

// 今日のローカル暦日を 'YYYY-MM-DD' で返す(useStudyTimer の getDateString と同等)。
function todayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function makeDrillQuestion(id: string): DrillQuestion {
  return {
    id,
    genre: 'vocab',
    difficulty: 'beginner',
    prompt: `Prompt ${id}`,
    options: ['a', 'b', 'c', 'd'],
    correctIndex: 1,
    explanation: `Explanation ${id}`,
  };
}

function seedDrillMistakes(count: number): void {
  const mistakes: DrillMistake[] = Array.from({ length: count }, (_, index) => ({
    question: makeDrillQuestion(`q${index + 1}`),
    correctStreak: 0,
    wrongCount: 1,
    addedAt: 1000 + index,
    lastSeenAt: 1000 + index,
  }));
  localStorage.setItem(DRILL_MISTAKES_KEY, JSON.stringify(mistakes));
}

describe('Home a11y smoke', () => {
  it('renders without axe violations', async () => {
    const { container } = renderWithRouter(<Home />, { route: '/' });

    // Light structure assertions so the test isn't axe-only.
    expect(screen.getByRole('heading', { level: 1, name: '英語を楽しく学ぼう' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /レベル診断テスト/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ドリルモード/ })).toHaveAttribute('href', '/drill');
    expect(screen.queryByText('苦手分野をトレーニング')).not.toBeInTheDocument();

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});

describe('Home 前回の続き card (US-002)', () => {
  it('shows the resume card with a Link to last.path when last-activity is seeded', () => {
    const seeded: LastActivity = { path: '/toeic-practice', label: 'TOEIC練習' };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));

    renderWithRouter(<Home />, { route: '/' });

    const card = screen.getByRole('link', { name: '前回の続き: TOEIC練習 を再開する' });
    expect(card).toBeInTheDocument();
    expect(card).toHaveAttribute('href', '/toeic-practice');
  });

  it('does not show the resume card when there is no last-activity', () => {
    renderWithRouter(<Home />, { route: '/' });
    expect(screen.queryByRole('link', { name: /前回の続き/ })).not.toBeInTheDocument();
  });

  it('clears last-activity and hides the card when the × button is clicked', () => {
    const seeded: LastActivity = { path: '/toeic-practice', label: 'TOEIC練習' };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));

    renderWithRouter(<Home />, { route: '/' });
    const clearBtn = screen.getByRole('button', { name: '前回の続きを閉じる' });
    fireEvent.click(clearBtn);

    // クリック後: カードが消え、localStorage も null に書き戻る。
    expect(screen.queryByRole('link', { name: '前回の続き: TOEIC練習 を再開する' })).not.toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBe('null');
  });
});

describe('Home 間違い問題の復習CTA', () => {
  it('mistakes があると復習カードとバッジを表示する', () => {
    seedDrillMistakes(2);

    renderWithRouter(<Home />, { route: '/' });

    const card = screen.getByRole('link', { name: /間違い問題の復習/ });
    expect(card).toHaveAttribute('href', '/drill/review');
    expect(card).toHaveTextContent('2');
    expect(card).toHaveTextContent('間違えた問題を復習して弱点をつぶそう');
  });

  it('mistakes がゼロなら復習カードを表示しない', () => {
    renderWithRouter(<Home />, { route: '/' });

    expect(screen.queryByRole('link', { name: /間違い問題の復習/ })).not.toBeInTheDocument();
  });
});

describe('Home 復帰提案カード (round64)', () => {
  const PROGRESS_KEY = 'english-learn-progress';
  function seedLastStudy(daysAgo: number, extra: Record<string, unknown> = {}): void {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    const lastStudyDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        lessons: {},
        fillInBlankScores: {},
        readingScores: {},
        totalStudyTime: 0,
        streak: 0,
        lastStudyDate,
        freezeTokens: 0,
        ...extra,
      }),
    );
  }

  it('3日以上ぶりのとき「おかえりなさい」カードを表示する', () => {
    seedLastStudy(5);
    renderWithRouter(<Home />, { route: '/' });
    expect(screen.getByText('おかえりなさい！')).toBeInTheDocument();
    expect(screen.getByText(/5日ぶりの学習/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /クイズで再開する/ });
    expect(link).toHaveAttribute('href', '/daily-quiz');
  });

  it('今日学習済み(離脱0日)のときは復帰カードを出さない', () => {
    seedLastStudy(0, { streak: 1 });
    renderWithRouter(<Home />, { route: '/' });
    expect(screen.queryByText('おかえりなさい！')).not.toBeInTheDocument();
  });

  it('離脱が2日(threshold未満)なら復帰カードを出さない', () => {
    seedLastStudy(2);
    renderWithRouter(<Home />, { route: '/' });
    expect(screen.queryByText('おかえりなさい！')).not.toBeInTheDocument();
  });
});

describe('Home デイリー目標の進捗表示 (US-002)', () => {
  it('renders the daily-goal progressbar and 今日の目標 heading when goal & study-time are seeded', () => {
    // 目標分を 10 分に設定
    localStorage.setItem('english-learn-daily-goal', '10');
    // 今日のセッション(10分)を記録して達成状態にする
    const now = Date.now();
    const seeded = {
      sessions: [
        {
          date: todayStr(),
          startTime: now,
          endTime: now,
          duration: 600, // 秒 = 10分
          activity: 'test',
        },
      ],
      currentActivity: null,
      currentStart: null,
      lastInteraction: null,
    };
    localStorage.setItem('english-learn-study-time', JSON.stringify(seeded));

    renderWithRouter(<Home />, { route: '/' });

    // 進捗バー(role=progressbar)と『今日の目標』見出しが表示されること(最小アサーション)
    expect(screen.getByRole('progressbar', { name: '今日の学習目標の進捗' })).toBeInTheDocument();
    expect(screen.getByText('今日の目標')).toBeInTheDocument();
  });
});

describe('Home ストリーク保護チップ (Round 52)', () => {
  it('renders the freeze chip when progress.freezeTokens > 0', () => {
    // english-learn-progress に freezeTokens=2 と学習済みアイテムを入れて
    // hasProgress を成立させ、Progress Summary カードを表示させる。
    const seeded = {
      lessons: { l1: { lessonId: 'l1', completedItems: ['i1'], lastAccessed: 0 } },
      fillInBlankScores: {},
      readingScores: {},
      totalStudyTime: 0,
      streak: 5,
      lastStudyDate: '2026-01-01',
      freezeTokens: 2,
    };
    localStorage.setItem('english-learn-progress', JSON.stringify(seeded));

    renderWithRouter(<Home />, { route: '/' });

    expect(screen.getByText('❄️ ストリーク保護 ×2')).toBeInTheDocument();
  });
});

describe('Home 目的別ビュー切替', () => {
  const viewButton = (name: string) =>
    within(screen.getByRole('group', { name: '目的別ビュー' })).getByRole('button', { name });

  it('初期値は「すべて」で、一覧を表示しおすすめメニューは出さない', () => {
    renderWithRouter(<Home />, { route: '/' });

    expect(viewButton('すべて')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: 'リスニング練習' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '目的別おすすめメニュー' })).not.toBeInTheDocument();
  });

  it('目的を選ぶとおすすめに絞り、「すべて表示に戻す」で復帰する', () => {
    renderWithRouter(<Home />, { route: '/' });
    fireEvent.click(viewButton('会話・スピーキング'));

    const menu = screen.getByRole('region', { name: '目的別おすすめメニュー' });
    expect(within(menu).getByRole('link', { name: /瞬間英作文/ })).toHaveAttribute('href', '/instant-composition');
    expect(within(menu).queryByRole('link', { name: /SRS復習/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'リスニング練習' })).not.toBeInTheDocument();
    expect(localStorage.getItem('english-learn-home-goal')).toBe('speaking');

    fireEvent.click(within(menu).getByRole('button', { name: 'すべて表示に戻す' }));

    expect(viewButton('すべて')).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'リスニング練習' })).toBeInTheDocument();
  });

  it('保存された目的を復元する', () => {
    localStorage.setItem('english-learn-home-goal', 'toeic');
    renderWithRouter(<Home />, { route: '/' });
    expect(viewButton('TOEIC対策')).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Home ピン留め', () => {
  const pinSection = () => screen.getByRole('region', { name: 'よく使う機能' });
  const editButton = () => screen.getByRole('button', { name: 'ピン留めを編集' });
  const pinnedHrefs = () =>
    within(pinSection()).queryAllByRole('link').map((link) => link.getAttribute('href'));

  it('初期の4件をクイックアクセスとして表示する', () => {
    renderWithRouter(<Home />, { route: '/' });
    expect(pinnedHrefs()).toEqual(['/daily-course', '/drill', '/srs', '/toeic-mock']);
    expect(editButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('追加・並び替え・初期化ができ、最大6件を超えない', () => {
    renderWithRouter(<Home />, { route: '/' });
    fireEvent.click(editButton());
    expect(editButton()).toHaveAttribute('aria-expanded', 'true');

    const toggle = (label: string) => screen.getByRole('button', { name: `${label}をピン留め` });
    fireEvent.click(toggle('瞬間英作文'));
    fireEvent.click(toggle('単語帳'));
    expect(toggle('タイピング')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(toggle('タイピング'));
    expect(pinnedHrefs()).toHaveLength(6);
    expect(pinnedHrefs()).not.toContain('/typing');

    const moveRight = screen.getByRole('button', { name: 'おまかせ10分コースを右へ移動' });
    moveRight.focus();
    fireEvent.click(moveRight);
    expect(pinnedHrefs().slice(0, 2)).toEqual(['/drill', '/daily-course']);
    expect(screen.getByRole('button', { name: 'おまかせ10分コースを右へ移動' })).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: '初期設定に戻す' }));
    expect(pinnedHrefs()).toEqual(['/daily-course', '/drill', '/srs', '/toeic-mock']);
  });

  it('Escape で編集パネルを閉じ、編集ボタンへフォーカスを戻す', () => {
    renderWithRouter(<Home />, { route: '/' });
    fireEvent.click(editButton());
    const panel = screen.getByRole('group', { name: 'ピン留めの編集' });
    expect(panel).toHaveFocus();

    fireEvent.keyDown(panel, { key: 'Escape' });

    expect(screen.queryByRole('group', { name: 'ピン留めの編集' })).not.toBeInTheDocument();
    expect(editButton()).toHaveFocus();
  });

  it('編集パネルを開いた状態でも axe 違反がない', async () => {
    localStorage.setItem('english-learn-home-goal', 'vocab');
    const { container } = renderWithRouter(<Home />, { route: '/' });
    fireEvent.click(editButton());
    expect(await axe(container)).toHaveNoViolations();
  });
});
