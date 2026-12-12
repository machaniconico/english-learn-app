// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { screen } from '../test/test-utils';
import LessonList from './LessonList';
import LessonPage from './LessonPage';
import QuizPage from './QuizPage';
import MatchingGamePage from './MatchingGamePage';
import type { Section } from '../data/types';

// 解説カード(grammar / toeic-p5g / toeic-lst)ではクイズ・マッチングを起動させない回帰テスト。
const items = [
  { id: 'a', english: 'Alpha', japanese: 'アルファ', pronunciation: 'アルファ' },
  { id: 'b', english: 'Bravo', japanese: 'ブラボー', pronunciation: 'ブラボー' },
];

// 解説カテゴリ固有の語。誤答選択肢に混ざらないことを確認する。
const explanationItems = [
  { id: 'x', english: 'Xray', japanese: 'カイセツイチ', pronunciation: 'エックスレイ' },
  { id: 'y', english: 'Yankee', japanese: 'カイセツニ', pronunciation: 'ヤンキー' },
];

function makeCategory(id: string, lessonItems = items) {
  return {
    id,
    title: `Title ${id}`,
    titleJa: id,
    description: 'd',
    icon: '📘',
    color: 'blue',
    lessons: [{ id: 'l1', title: 'Lesson', titleJa: 'レッスン', description: 'd', items: lessonItems }],
  };
}

function makeSection(id: string, categories: ReturnType<typeof makeCategory>[]): Section {
  return { id, title: `Section ${id}`, titleJa: id, description: 'd', icon: '📚', color: 'blue', categories };
}

const sections: Section[] = [
  makeSection('grammar', [makeCategory('tense')]),
  makeSection('toeic', [
    makeCategory('toeic-p5g', explanationItems),
    makeCategory('toeic-lst', explanationItems),
    makeCategory('toeic-vocab'),
    makeCategory('empty', []),
  ]),
];

vi.mock('../hooks/useSection', () => ({
  useSection: (id: string) => sections.find((s) => s.id === id) ?? null,
  useAllSections: () => sections,
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/section/:sectionId/:categoryId" element={<LessonList />} />
        <Route path="/section/:sectionId/:categoryId/:lessonId" element={<LessonPage />} />
        <Route path="/section/:sectionId/:categoryId/:lessonId/quiz" element={<QuizPage />} />
        <Route path="/matching" element={<MatchingGamePage />} />
        <Route path="/matching/:sectionId/:categoryId" element={<MatchingGamePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const hrefs = () => screen.queryAllByRole('link').map((a) => a.getAttribute('href') ?? '');

const blocked = [
  ['grammar', 'tense'],
  ['toeic', 'toeic-p5g'],
  ['toeic', 'toeic-lst'],
  ['toeic', 'empty'],
];

describe('解説カード・空レッスンの出題ガード', () => {
  it.each(blocked)('%s/%s はレッスン一覧とレッスンにクイズ導線を出さない', (s, c) => {
    const list = renderAt(`/section/${s}/${c}`);
    expect(hrefs().some((h) => h.endsWith('/quiz'))).toBe(false);
    list.unmount();

    renderAt(`/section/${s}/${c}/l1`);
    expect(hrefs().some((h) => h.endsWith('/quiz'))).toBe(false);
  });

  it.each(blocked)('%s/%s のクイズ直接アクセスは対象外表示になる', (s, c) => {
    renderAt(`/section/${s}/${c}/l1/quiz`);
    expect(screen.getByText('このレッスンはリスニングクイズ対象外です。')).toBeTruthy();
    expect(screen.queryByLabelText('Play audio')).toBeNull();
    expect(hrefs()).toContain(`/section/${s}/${c}/l1`);
  });

  it('対象レッスンにはクイズ導線を出す', () => {
    renderAt('/section/toeic/toeic-vocab/l1');
    expect(hrefs()).toContain('/section/toeic/toeic-vocab/l1/quiz');
  });

  it('誤答の補充元に解説カテゴリを使わない', () => {
    renderAt('/section/toeic/toeic-vocab/l1/quiz');
    expect(screen.getByLabelText('Play audio')).toBeTruthy();
    expect(screen.getByText(/アルファ/)).toBeTruthy();
    expect(screen.getByText(/ブラボー/)).toBeTruthy();
    expect(screen.queryByText(/カイセツ/)).toBeNull();
  });

  it('マッチング一覧は解説カテゴリを除外する', () => {
    renderAt('/matching');
    expect(hrefs().filter((h) => h.startsWith('/matching/'))).toEqual(['/matching/toeic/toeic-vocab']);
  });

  it.each(blocked.slice(0, 3))('%s/%s のマッチング直接アクセスはプレイできない', (s, c) => {
    renderAt(`/matching/${s}/${c}`);
    expect(screen.getByText('このカテゴリはマッチングゲーム対象外です。')).toBeTruthy();
  });
});
