// バックアップ復元で localStorage が書き換わったことを同一タブ内へ知らせる。
// `storage` イベントは別タブにしか届かないため、メモリにキャッシュを持つストアは
// このイベントで読み直さないと、古い状態で復元データを上書きしてしまう。

export const STORAGE_RESTORED_EVENT = 'english-learn:storage-restored';

/** 復元の内容。省略時は「全体が変わりうる」扱い。merge では keys に含まれるキーだけが変わる。 */
export interface StorageRestoredDetail {
  mode?: 'merge' | 'replace';
  keys?: readonly string[];
}

export function notifyStorageRestored(detail?: StorageRestoredDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<StorageRestoredDetail | undefined>(STORAGE_RESTORED_EVENT, { detail }));
}

/** 復元通知を購読し、解除関数を返す。 */
export function onStorageRestored(handler: (detail?: StorageRestoredDetail) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (e: Event) => handler((e as CustomEvent<StorageRestoredDetail | undefined>).detail ?? undefined);
  window.addEventListener(STORAGE_RESTORED_EVENT, listener);
  return () => window.removeEventListener(STORAGE_RESTORED_EVENT, listener);
}
