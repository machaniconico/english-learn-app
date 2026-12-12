import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import FillInBlank from '../components/FillInBlank';
import ErrorCorrection from '../components/ErrorCorrection';
import ReadingComprehension from '../components/ReadingComprehension';
import Part1Listening from '../components/Part1Listening';
import Dictation from '../components/Dictation';
import SentenceReorder from '../components/SentenceReorder';
import { MemoryRouter } from 'react-router-dom';

const show = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

/** 現在フォーカス可能な(disabled でない)ボタン。 */
const enabledButton = () =>
  screen.getAllByRole('button').filter((b) => !(b as HTMLButtonElement).disabled).at(-1)!;

const options = (p: string): [string, string, string, string] => [`${p}-w`, `${p}-x`, `${p}-y`, `${p}-z`];

const choiceCases: { name: string; ui: () => ReactElement }[] = [
  {
    name: 'FillInBlank',
    ui: () => (
      <FillInBlank
        questions={['first', 'second'].map((p) => ({
          id: p,
          sentence: `${p} _____ .`,
          options: options(p),
          correctIndex: 0,
          explanation: `${p}-explanation`,
          category: 'grammar' as const,
        }))}
      />
    ),
  },
  {
    name: 'ErrorCorrection',
    ui: () => (
      <ErrorCorrection
        questions={['first', 'second'].map((p) => ({
          id: p,
          sentence: `(A) (B) (C) (D) ${p}`,
          segments: options(p),
          errorIndex: 0,
          correction: 'fix',
          explanation: `${p}-explanation`,
        }))}
      />
    ),
  },
  {
    name: 'ReadingComprehension',
    ui: () => (
      <ReadingComprehension
        passage={{
          id: 'r',
          title: 't',
          titleJa: 't',
          type: 'Email',
          typeJa: 'メール',
          passage: 'body',
          level: 'beginner',
          questions: ['first', 'second'].map((p) => ({
            id: p,
            question: `${p}?`,
            questionJa: `${p}の質問`,
            options: options(p),
            correctIndex: 0,
            explanation: `${p}-explanation`,
          })),
        }}
      />
    ),
  },
  {
    name: 'Part1Listening',
    ui: () => (
      <Part1Listening
        questions={['first', 'second'].map((p) => ({
          id: p,
          scenario: `${p}の場面`,
          scenarioEn: `${p} scene`,
          options: options(p),
          correctIndex: 0,
          explanation: `${p}-explanation`,
        }))}
      />
    ),
  },
];

beforeEach(() => {
  vi.mocked(window.speechSynthesis.speak).mockClear();
});

describe.each(choiceCases)('#12 $name のショートカット', ({ ui }) => {
  const explanation = () => screen.queryByText(/first-explanation/);

  it('修飾キー併用と IME 変換中は選択しない', () => {
    show(ui());
    fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'c', metaKey: true });
    fireEvent.keyDown(window, { key: '1', altKey: true });
    fireEvent.keyDown(window, { key: 'a', isComposing: true });
    expect(explanation()).toBeNull();

    fireEvent.keyDown(window, { key: 'a' });
    expect(explanation()).not.toBeNull();
  });

  it('ボタンにフォーカスがある Enter / Space は横取りしない', () => {
    show(ui());
    fireEvent.keyDown(window, { key: 'a' });

    // preventDefault されなければ fireEvent は true を返す
    expect(fireEvent.keyDown(enabledButton(), { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(enabledButton(), { key: ' ', code: 'Space' })).toBe(true);
    expect(explanation()).not.toBeNull();

    fireEvent.keyDown(window, { key: 'Enter' });
    expect(explanation()).toBeNull();
  });

  it('回答後に disabled になった選択肢にフォーカスが残っていても Enter で次へ進める', () => {
    show(ui());
    fireEvent.keyDown(window, { key: 'a' });
    const disabled = screen.getAllByRole('button').find((b) => (b as HTMLButtonElement).disabled)!;

    fireEvent.keyDown(disabled, { key: 'Enter' });

    expect(explanation()).toBeNull();
  });
});

describe('#12 Dictation のショートカット', () => {
  const items = [{ id: 'd1', sentence: 'hello', japanese: 'こんにちは', level: 'beginner' as const }];

  it('解答欄の Enter で採点し、修飾キー併用・ボタン上の Enter は無視する', () => {
    show(<Dictation items={items} />);
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'hello' } });

    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(enabledButton(), { key: 'Enter' });
    expect(screen.queryByText(/Perfect!/)).toBeNull();

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByText(/Perfect!/)).toBeTruthy();
  });
});

describe('#12 SentenceReorder のショートカット', () => {
  const questions = [{ id: 's1', words: ['I', 'run'], japanese: '私は走る', level: 'beginner' as const }];

  it('修飾キー併用・ボタン上の Enter では判定しない', () => {
    show(<SentenceReorder questions={questions} />);
    for (const word of ['I', 'run']) {
      fireEvent.click(screen.getByRole('button', { name: `${word} を追加` }));
    }
    const checked = () => screen.queryByRole('button', { name: /結果を見る|See Results/ });

    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(enabledButton(), { key: 'Enter' });
    expect(checked()).toBeNull();

    fireEvent.keyDown(window, { key: 'Enter' });
    expect(checked()).not.toBeNull();
  });
});
