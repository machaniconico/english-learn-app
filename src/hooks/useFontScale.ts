import { useEffect, useSyncExternalStore } from 'react';
import { onStorageRestored } from '../utils/storageRestore';

// 文字サイズの選択肢。rem ベースの Tailwind を前提に、
// html 要素の font-size を変更することでアプリ全体を拡縮する。
export type FontScale = 'small' | 'normal' | 'large' | 'xlarge';

// 各スケールに対応する html ルート font-size (px)。
// index.css 側に root font-size 指定は無く、既定は 16px (= 'normal')。
export const FONT_SCALE_PX: Record<FontScale, number> = {
  small: 14,
  normal: 16,
  large: 18,
  xlarge: 20,
};

const STORAGE_KEY = 'english-learn-font-scale';
const DEFAULT_SCALE: FontScale = 'normal';

function isFontScale(value: unknown): value is FontScale {
  return (
    value === 'small' ||
    value === 'normal' ||
    value === 'large' ||
    value === 'xlarge'
  );
}

// localStorage から保存済みスケールを読み込む。不正値や未対応環境では 'normal'。
function readStoredScale(): FontScale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isFontScale(saved)) return saved;
  } catch {
    /* ignore */
  }
  return DEFAULT_SCALE;
}

// html 要素の font-size を指定スケールの px に反映する。
// SSR や document 未対応環境では何もしない。
function applyFontScale(scale: FontScale): void {
  if (typeof document === 'undefined') return;
  const px = FONT_SCALE_PX[scale];
  document.documentElement.style.fontSize = `${px}px`;
}

// 起動直後(最初の描画前)に保存済みサイズを適用する。
if (typeof window !== 'undefined') applyFontScale(readStoredScale());

// --- 全マウント箇所で共有するストア ---
const listeners = new Set<() => void>();
// localStorage に書けない環境でも、選んだサイズを保持するための退避先。
let unsavedScale: FontScale | null = null;

function getSnapshot(): FontScale {
  return unsavedScale ?? readStoredScale();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener('storage', onChange); // 別タブでの変更
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onChange);
    if (listeners.size === 0) unsavedScale = null;
  };
}

function setScale(next: FontScale): void {
  try {
    localStorage.setItem(STORAGE_KEY, next);
    unsavedScale = null;
  } catch {
    unsavedScale = next;
  }
  applyFontScale(next);
  listeners.forEach((notify) => notify());
}

// バックアップ復元(同一タブ)後は退避値を捨て、保存値を適用し直す。
onStorageRestored(() => {
  unsavedScale = null;
  applyFontScale(readStoredScale());
  listeners.forEach((notify) => notify());
});

export function useFontScale() {
  const scale = useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_SCALE);

  // mount 時および scale 変更時(別タブ含む)に html の font-size を適用する。
  useEffect(() => {
    applyFontScale(scale);
  }, [scale]);

  return { scale, setScale };
}
