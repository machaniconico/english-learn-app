export const OPTION_LABELS = ['A', 'B', 'C', 'D'] as const;

export const SHORTCUT_OPTION_KEYS: Record<string, number> = {
  '1': 0,
  '2': 1,
  '3': 2,
  '4': 3,
  a: 0,
  b: 1,
  c: 2,
  d: 3,
};

export function shouldIgnoreShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  const tagName = target.tagName.toLowerCase();
  return (
    tagName === 'input' ||
    tagName === 'textarea' ||
    tagName === 'select' ||
    target.isContentEditable ||
    target.closest('[contenteditable="true"], [contenteditable=""]') !== null
  );
}

export function isSpaceKey(event: KeyboardEvent): boolean {
  return event.key === ' ' || event.key === 'Space' || event.key === 'Spacebar' || event.code === 'Space';
}

/** Ctrl / Cmd / Alt 併用や IME 変換中の入力はショートカットとして扱わない。 */
export function isModifiedOrComposing(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.metaKey || event.altKey || event.isComposing;
}

/** Space / Enter が標準の操作(ボタン押下・リンク遷移)になる要素にフォーカスがあるか。 */
export function isNativeActivation(event: KeyboardEvent): boolean {
  if (event.key !== 'Enter' && !isSpaceKey(event)) return false;
  if (!(event.target instanceof HTMLElement)) return false;
  const control = event.target.closest('button, a');
  // 回答後に disabled になった選択肢はフォーカスが残っても何もしないので、抑止しない。
  return control !== null && !(control instanceof HTMLButtonElement && control.disabled);
}

/** クイズ画面の window keydown ハンドラで無視すべきイベントか。 */
export function shouldIgnoreQuizKey(event: KeyboardEvent): boolean {
  return (
    isModifiedOrComposing(event) ||
    shouldIgnoreShortcutTarget(event.target) ||
    isNativeActivation(event)
  );
}
