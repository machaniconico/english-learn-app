// @vitest-environment jsdom
import { StrictMode, type ReactElement } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import LessonPage from './LessonPage';
import FlashcardPage from './FlashcardPage';
import QuizPage from './QuizPage';
import type { Section } from '../data/types';
import type { WeakPoint } from '../hooks/useWeakPoints';
import { getWeakPointQuestionText } from './weakPointsCsv';

const ITEMS = [
  { id: 'i1', english: 'Hello', japanese: 'こんにちは', pronunciation: 'ハロー' },
  { id: 'i2', english: 'Good morning', japanese: 'おはようございます', pronunciation: 'グッドモーニング' },
  { id: 'i3', english: 'Good evening', japanese: 'こんばんは', pronunciation: 'グッドイーブニング' },
  { id: 'i4', english: 'Good night', japanese: 'おやすみなさい', pronunciation: 'グッドナイト' },
  { id: 'i5', english: 'Goodbye', japanese: 'さようなら', pronunciation: 'グッドバイ' },
];

const mockSection: Section = {
  id: 'phrases',
  title: 'Phrases',
  titleJa: 'フレーズ',
  description: 'Common phrases',
  icon: '💬',
  color: 'indigo',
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
          id: 'greetings-basic',
          title: 'Basic Greetings',
          titleJa: '基本のあいさつ',
          description: 'Learn basic greetings',
          items: ITEMS,
        },
      ],
    },
  ],
};

vi.mock('../hooks/useSection', () => ({
  useSection: () => mockSection,
}));

const LESSON_PATH = '/section/:sectionId/:categoryId/:lessonId';
const LESSON_ROUTE = '/section/phrases/greetings/greetings-basic';

const read = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');
const events = (): { type: string; category?: string; lessonId?: string; score?: number }[] =>
  read('english-learn-analytics') ?? [];
const eventsOf = (type: string) => events().filter((e) => e.type === type);
const accuracy = (): { type: string; setId: string; score: number; total: number; correct: number }[] =>
  read('english-learn-accuracy') ?? [];
const weakPoints = (): WeakPoint[] => read('english-learn-weak-points') ?? [];
const lessonProgress = () => read('english-learn-progress')?.lessons?.['greetings-basic'];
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

describe('LessonPage の記録', () => {
  it('音声再生で markItemCompleted し、lesson_view は StrictMode でも 1 回', () => {
    mount(<LessonPage />, LESSON_PATH, LESSON_ROUTE, true);

    expect(eventsOf('lesson_view')).toEqual([
      expect.objectContaining({ type: 'lesson_view', category: 'phrases', lessonId: 'greetings-basic' }),
    ]);

    fireEvent.click(screen.getAllByRole('button', { name: '音声を再生' })[0]);
    expect(lessonProgress()?.completedItems).toEqual(['i1']);
    // 再レンダー後も lesson_view は増えない
    expect(eventsOf('lesson_view')).toHaveLength(1);
  });

  it('表示中は lesson タイマーが動き、アンマウントで止まる', () => {
    const view = mount(<LessonPage />, LESSON_PATH, LESSON_ROUTE);
    expect(currentActivity()).toBe('lesson');
    view.unmount();
    expect(currentActivity()).toBeNull();
  });
});

describe('FlashcardPage の記録', () => {
  const ROUTE = `${LESSON_ROUTE}/flashcard`;
  const PATH = `${LESSON_PATH}/flashcard`;

  function flipThroughDeck() {
    for (let i = 0; i < ITEMS.length; i++) {
      fireEvent.click(screen.getByRole('button', { name: '答えを見る' }));
      if (i < ITEMS.length - 1) fireEvent.click(screen.getByRole('button', { name: 'Next →' }));
    }
  }

  it('最後のカードを裏返すと 1 回だけ完了記録し、Reset 後の再完了で 2 回目を記録する', () => {
    mount(<FlashcardPage />, PATH, ROUTE, true);
    expect(currentActivity()).toBe('flashcard');

    // 最後以外のカードを裏返しても完了しない
    fireEvent.click(screen.getByRole('button', { name: '答えを見る' }));
    expect(eventsOf('flashcard_complete')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '問題に戻る' }));

    flipThroughDeck();
    expect(eventsOf('flashcard_complete')).toEqual([
      expect.objectContaining({ category: 'phrases', lessonId: 'greetings-basic' }),
    ]);
    expect(eventsOf('flashcard_complete')[0].score).toBeUndefined();
    expect(lessonProgress()?.flashcardCompleted).toBe(true);

    // 同じ周回で裏返し直しても再記録しない
    fireEvent.click(screen.getByRole('button', { name: '問題に戻る' }));
    fireEvent.click(screen.getByRole('button', { name: '答えを見る' }));
    expect(eventsOf('flashcard_complete')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /Reset/ }));
    flipThroughDeck();
    expect(eventsOf('flashcard_complete')).toHaveLength(2);
  });
});

describe('QuizPage (ListeningQuiz) の記録', () => {
  const ROUTE = `${LESSON_ROUTE}/quiz`;
  const PATH = `${LESSON_PATH}/quiz`;

  // Math.random を ~1 に固定すると shuffle が恒等になり、問題 N = ITEMS[N]、正解は常に選択肢 0。
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9999999);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function optionButtons() {
    return screen
      .getAllByRole('button')
      .filter((b) => ITEMS.some((it) => (b.textContent ?? '').includes(it.japanese)));
  }

  // wrongAt の問題だけ選択肢 1 (誤答) を選び、最後まで解く。
  function playQuiz(wrongAt: number[]) {
    for (let i = 0; i < ITEMS.length; i++) {
      fireEvent.click(optionButtons()[wrongAt.includes(i) ? 1 : 0]);
      fireEvent.click(screen.getByRole('button', { name: /Next Question|See Results/ }));
    }
    expect(screen.getByText('Quiz Complete!')).toBeTruthy();
  }

  it('完了で quizScore / quiz_complete / accuracy を 1 回記録し、誤答を弱点に入れる (StrictMode)', () => {
    mount(<QuizPage />, PATH, ROUTE, true);
    playQuiz([1]);

    expect(lessonProgress()?.quizScore).toBe(80);
    expect(eventsOf('quiz_complete')).toEqual([
      expect.objectContaining({ category: 'phrases', lessonId: 'greetings-basic', score: 80 }),
    ]);
    expect(accuracy()).toEqual([
      expect.objectContaining({ type: 'listening-quiz', setId: 'greetings-basic', score: 80, total: 5, correct: 4 }),
    ]);

    const wps = weakPoints();
    expect(wps).toHaveLength(1);
    expect(wps[0]).toMatchObject({
      id: 'listening-quiz:greetings-basic:i2',
      type: 'listening-quiz',
      correctAnswer: ITEMS[1].japanese,
    });
    expect(wps[0].wrongAnswer).not.toBe(ITEMS[1].japanese);
    expect(getWeakPointQuestionText(wps[0])).toBe(ITEMS[1].english);
  });

  it('Try Again 後の再完了で 2 件目を記録し、同じ問題の再誤答では弱点が増えない', () => {
    mount(<QuizPage />, PATH, ROUTE);
    playQuiz([1]);
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    playQuiz([1]);

    expect(eventsOf('quiz_complete')).toHaveLength(2);
    expect(accuracy()).toHaveLength(2);
    expect(weakPoints()).toHaveLength(1);
  });

  it('表示中は listening タイマーが動き、アンマウントで止まる', () => {
    const view = mount(<QuizPage />, PATH, ROUTE);
    expect(currentActivity()).toBe('listening');
    view.unmount();
    expect(currentActivity()).toBeNull();
  });
});
