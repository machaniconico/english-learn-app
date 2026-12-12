import { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';
import { render } from '@testing-library/react';
import { renderWithRouter, screen, fireEvent, within } from '../test/test-utils';
import Part3Page from '../pages/Part3Page';
import Part4Page from '../pages/Part4Page';
import ChallengeDialog from './ChallengeDialog';

expect.extend(matchers);

afterEach(() => {
  document.body.style.overflow = '';
});

describe.each([
  { name: 'Part 3', Page: Part3Page, trigger: /全会話に挑戦する/, title: /全会話チャレンジ/ },
  { name: 'Part 4', Page: Part4Page, trigger: /全トークに挑戦する/, title: /全トークチャレンジ/ },
])('$name の全問チャレンジモーダル', ({ Page, trigger, title }) => {
  function open() {
    renderWithRouter(<Page />);
    const button = screen.getByRole('button', { name: trigger });
    button.focus();
    fireEvent.click(button);
    return { button, dialog: screen.getByRole('dialog', { name: title }) };
  }

  it('モーダルとして開き、閉じるボタンへ初期フォーカスし背景をロックする', () => {
    const { dialog } = open();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.className).toContain('z-[100]');
    expect(within(dialog).getByRole('button', { name: '閉じる' })).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('Escape で閉じ、スクロールとフォーカスを復元する', () => {
    document.body.style.overflow = 'scroll';
    const { button } = open();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('scroll');
    expect(button).toHaveFocus();
  });

  it('閉じるボタンでも閉じて復元する', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('axe 違反がない', async () => {
    const { dialog } = open();
    expect(await axe(dialog)).toHaveNoViolations();
  });
});

describe('ChallengeDialog — フォーカス管理', () => {
  function renderDialog(onClose = () => {}) {
    return renderWithRouter(
      <>
        <button type="button">背景のボタン</button>
        <ChallengeDialog title="t" description="d" onClose={onClose}>
          <button type="button">中のボタン</button>
        </ChallengeDialog>
      </>,
    );
  }

  it('Tab / Shift+Tab がモーダル内で循環する', () => {
    renderDialog();
    const close = screen.getByRole('button', { name: '閉じる' });
    const inner = screen.getByRole('button', { name: '中のボタン' });
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(inner).toHaveFocus();
    fireEvent.keyDown(inner, { key: 'Tab' });
    expect(close).toHaveFocus();
  });

  it('フォーカスが body に落ちても Escape が効き、重なった別レイヤーの Escape は無視する', () => {
    let closed = 0;
    renderDialog(() => closed++);
    fireEvent.keyDown(screen.getByRole('button', { name: '背景のボタン' }), { key: 'Escape' });
    expect(closed).toBe(0);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(closed).toBe(1);
  });
});

describe('ChallengeDialog — ネスト', () => {
  function Nested({ initialInner = false, onOuterClose = () => {} }) {
    const [outer, setOuter] = useState(false);
    const [inner, setInner] = useState(initialInner);
    return (
      <>
        <button type="button" onClick={() => setOuter(true)}>開く</button>
        <button type="button" onClick={() => setOuter(false)}>一括で閉じる</button>
        {outer && (
          <ChallengeDialog title="外側" description="d" onClose={() => { onOuterClose(); setOuter(false); }}>
            <button type="button" onClick={() => setInner(true)}>内側を開く</button>
            {inner && (
              <ChallengeDialog title="内側" description="d" onClose={() => setInner(false)}>
                <button type="button">内側のボタン</button>
              </ChallengeDialog>
            )}
          </ChallengeDialog>
        )}
      </>
    );
  }

  function click(name: string) {
    const button = screen.getByRole('button', { name });
    button.focus();
    fireEvent.click(button);
  }

  const escape = () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  const query = (name: string) => screen.queryByRole('dialog', { name: new RegExp(name) });

  it.each([
    { label: '順に開く', initialInner: false },
    { label: '同時にマウントする', initialInner: true },
  ])('$label: Escape は最上位だけを閉じ、全部閉じるまでロックを保つ', ({ initialInner }) => {
    document.body.style.overflow = 'scroll';
    const onOuterClose = vi.fn();
    renderWithRouter(<Nested initialInner={initialInner} onOuterClose={onOuterClose} />);
    click('開く');
    if (!initialInner) click('内側を開く');
    expect(query('内側')!.contains(document.activeElement)).toBe(true);

    escape();
    expect(query('内側')).toBeNull();
    expect(query('外側')).not.toBeNull();
    expect(onOuterClose).not.toHaveBeenCalled();
    expect(document.body.style.overflow).toBe('hidden');

    escape();
    expect(query('外側')).toBeNull();
    expect(document.body.style.overflow).toBe('scroll');
    expect(screen.getByRole('button', { name: '開く' })).toHaveFocus();
  });

  it.each([
    { label: '順に開いた', initialInner: false },
    { label: '同時にマウントした', initialInner: true },
  ])('$label 2枚を一括アンマウントしても overflow とフォーカスを復元する', ({ initialInner }) => {
    document.body.style.overflow = 'scroll';
    renderWithRouter(<Nested initialInner={initialInner} />);
    click('開く');
    if (!initialInner) click('内側を開く');

    fireEvent.click(screen.getByRole('button', { name: '一括で閉じる' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('scroll');
    expect(screen.getByRole('button', { name: '開く' })).toHaveFocus();
  });

  it('下のダイアログが先に消えても、残りがある間はロックを保つ', () => {
    const dialog = (title: string) => (
      <ChallengeDialog key={title} title={title} description="d" onClose={() => {}}>
        <span />
      </ChallengeDialog>
    );
    const { rerender, unmount } = render(<>{[dialog('下'), dialog('上')]}</>);
    rerender(<>{[dialog('上')]}</>);
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    unmount();
    expect(document.body.style.overflow).toBe('');
  });
});
