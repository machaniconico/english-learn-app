import { useSyncExternalStore } from 'react';
import { ENGLISH_ACCENTS, type EnglishAccent } from '../utils/speechVoice';
import { onStorageRestored } from '../utils/storageRestore';

const STORAGE_KEY = 'english-learn-speech-accent';
const DEFAULT_ACCENT: EnglishAccent = 'en-US';
const listeners = new Set<() => void>();
let unsavedAccent: EnglishAccent | undefined;

function validateAccent(value: string | null): EnglishAccent {
  return ENGLISH_ACCENTS.find(({ id }) => id === value)?.id ?? DEFAULT_ACCENT;
}

function getSnapshot(): EnglishAccent {
  if (unsavedAccent !== undefined) return unsavedAccent;
  try {
    return validateAccent(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_ACCENT;
  }
}

function notifyListeners() {
  listeners.forEach((notify) => notify());
}

function refreshAccent() {
  unsavedAccent = undefined;
  notifyListeners();
}

function handleStorage(event: StorageEvent) {
  if (event.key === STORAGE_KEY || event.key === null) refreshAccent();
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) window.addEventListener('storage', handleStorage);
  return () => {
    listeners.delete(notify);
    if (listeners.size === 0) window.removeEventListener('storage', handleStorage);
  };
}

function setAccent(value: EnglishAccent) {
  const next = validateAccent(value);
  try {
    localStorage.setItem(STORAGE_KEY, next);
    unsavedAccent = undefined;
  } catch {
    unsavedAccent = next;
  }
  notifyListeners();
}

onStorageRestored((detail) => {
  if (detail?.mode === 'merge' && detail.keys && !detail.keys.includes(STORAGE_KEY)) return;
  refreshAccent();
});

export function useSpeechAccent() {
  const accent = useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_ACCENT);
  return { accent, setAccent };
}
