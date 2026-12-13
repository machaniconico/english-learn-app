import { useMemo, useSyncExternalStore } from 'react';
import {
  DEFAULT_PINNED_IDS,
  HOME_GOAL_KEY,
  HOME_PINS_KEY,
  MAX_PINNED_FEATURES,
  getHomeFeature,
  isHomeFeatureId,
  parseGoalView,
  parsePinnedIds,
  readStorageValue,
  writeStorageValue,
  type HomeGoalView,
} from '../utils/homeShortcuts';
import { onStorageRestored } from '../utils/storageRestore';

const KEYS: readonly string[] = [HOME_PINS_KEY, HOME_GOAL_KEY];
const listeners = new Set<() => void>();
// 保存に失敗した値。このタブの中だけは操作結果を保つ。
const unsaved = new Map<string, string>();

function read(key: string): string | null {
  return unsaved.get(key) ?? readStorageValue(key);
}

function notifyListeners() {
  listeners.forEach((notify) => notify());
}

function write(key: string, value: string) {
  if (writeStorageValue(key, value)) unsaved.delete(key);
  else unsaved.set(key, value);
  notifyListeners();
}

function refresh(keys: readonly string[]) {
  keys.forEach((key) => unsaved.delete(key));
  notifyListeners();
}

function handleStorage(event: StorageEvent) {
  if (event.key === null) refresh(KEYS);
  else if (KEYS.includes(event.key)) refresh([event.key]);
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) window.addEventListener('storage', handleStorage);
  return () => {
    listeners.delete(notify);
    if (listeners.size === 0) window.removeEventListener('storage', handleStorage);
  };
}

onStorageRestored((detail) => {
  const keys = detail?.keys;
  refresh(detail?.mode === 'merge' && keys ? KEYS.filter((key) => keys.includes(key)) : KEYS);
});

const getPinsSnapshot = () => read(HOME_PINS_KEY);
const getGoalSnapshot = () => read(HOME_GOAL_KEY);
const getServerSnapshot = () => null;

// 以下の操作は描画時の値ではなく最新の保存値を読む(連続呼び出しで取りこぼさない)。
function currentPins() {
  return parsePinnedIds(read(HOME_PINS_KEY));
}

function savePins(ids: readonly string[]) {
  write(HOME_PINS_KEY, JSON.stringify(ids));
}

function setGoalView(view: HomeGoalView) {
  write(HOME_GOAL_KEY, parseGoalView(view));
}

function togglePin(id: string) {
  if (!isHomeFeatureId(id)) return;
  const pins = currentPins();
  if (pins.includes(id)) savePins(pins.filter((pin) => pin !== id));
  else if (pins.length < MAX_PINNED_FEATURES) savePins([...pins, id]);
}

function movePin(id: string, direction: 'left' | 'right') {
  const pins: string[] = currentPins();
  const from = pins.indexOf(id);
  const to = direction === 'left' ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= pins.length) return;
  [pins[from], pins[to]] = [pins[to], pins[from]];
  savePins(pins);
}

function resetPins() {
  savePins(DEFAULT_PINNED_IDS);
}

export function useHomePreferences() {
  const rawPins = useSyncExternalStore(subscribe, getPinsSnapshot, getServerSnapshot);
  const rawGoal = useSyncExternalStore(subscribe, getGoalSnapshot, getServerSnapshot);
  const pinnedIds = useMemo(() => parsePinnedIds(rawPins), [rawPins]);
  const pinnedFeatures = useMemo(
    () => pinnedIds.flatMap((id) => getHomeFeature(id) ?? []),
    [pinnedIds],
  );

  return {
    pinnedIds,
    pinnedFeatures,
    goalView: parseGoalView(rawGoal),
    setGoalView,
    togglePin,
    movePin,
    resetPins,
    isPinned: (id: string) => (pinnedIds as string[]).includes(id),
    isFull: pinnedIds.length >= MAX_PINNED_FEATURES,
  };
}
