import { useEffect, useRef, useSyncExternalStore } from 'react';
import { evaluateReminder, type ReminderSettings } from '../utils/reminder';
import { applyStreakBreak, loadProgress } from './useProgress';
import { onStorageRestored } from '../utils/storageRestore';

// 学習リマインダーの設定と通知発火を担うフック。
// 通知判定の純粋ロジックは src/utils/reminder.ts の evaluateReminder に委譲し、
// このモジュールは「設定の永続化」「権限管理」「while-open スケジューラ」のみを担う。
//  - useReminder          : 設定UI用(設定・権限の読み書き)。通知は発火しない。
//  - useReminderScheduler : 常駐する Layout で1回だけ呼ぶ。定期チェックと通知発火。

const STORAGE_KEY = 'english-learn-reminder';
const LAST_NOTIFIED_KEY = 'english-learn-reminder-last-notified';
const DEFAULT_SETTINGS: ReminderSettings = { enabled: false, time: '20:00' };
const INTERVAL_MS = 60_000;
const NOTIFICATION_ICON = '/icon-192.png';
const CHANNEL_NAME = 'english-learn-reminder';

export type ReminderPermission = NotificationPermission | 'unsupported';

export interface UseReminderArgs {
  /** 今日すでに学習したか(未学習時にリマインダー発火) */
  studiedToday: boolean;
  /** 現在の連続学習日数(メッセージ生成に使用) */
  currentStreak: number;
  /** 今日の日付文字列 'YYYY-MM-DD'(重複通知防止フラグのキーに使用) */
  todayStr: string;
}

export interface UseReminderResult {
  settings: ReminderSettings;
  setEnabled: (enabled: boolean) => void;
  setTime: (time: string) => void;
  permission: ReminderPermission;
  requestPermission: () => Promise<void>;
  canNotify: boolean;
}

function parseSettings(raw: string | null): ReminderSettings {
  try {
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ReminderSettings>;
      if (
        parsed &&
        typeof parsed.enabled === 'boolean' &&
        typeof parsed.time === 'string'
      ) {
        return { enabled: parsed.enabled, time: parsed.time };
      }
    }
  } catch {
    /* ignore: 破損データは既定値にフォールバック */
  }
  return { ...DEFAULT_SETTINGS };
}

// localStorage に頼れない場合の通知済み日付。保存に失敗した時と、別タブ等から当日分が知らされた時に入る。
// 別タブ経由では当日(todayStr)以外を受け付けないため、実質当日の1件だけが入る。上限は念のための肥大防止。
const notifiedInMemory = new Set<string>();
const MAX_NOTIFIED_IN_MEMORY = 32;

function addNotifiedInMemory(dateStr: string): void {
  notifiedInMemory.add(dateStr);
  // 肥大防止: 上限を超えたら、今追加した dateStr 以外で最も古い(文字列比較で最小の)日付から捨てる。
  while (notifiedInMemory.size > MAX_NOTIFIED_IN_MEMORY) {
    let oldest: string | null = null;
    for (const d of notifiedInMemory) {
      if (d !== dateStr && (oldest === null || d < oldest)) oldest = d;
    }
    if (oldest === null) break;
    notifiedInMemory.delete(oldest);
  }
}

function wasNotified(dateStr: string): boolean {
  if (notifiedInMemory.has(dateStr)) return true;
  try {
    return localStorage.getItem(LAST_NOTIFIED_KEY) === dateStr;
  } catch {
    return false;
  }
}

function saveLastNotified(dateStr: string): void {
  try {
    localStorage.setItem(LAST_NOTIFIED_KEY, dateStr);
  } catch {
    addNotifiedInMemory(dateStr);
  }
}

// タブ間で交わすメッセージ。sync は「当日の通知済みを教えて」の問い合わせ(date は省略可、当日以外は無視)。
// 旧形式(日付文字列だけ)の受信も許容する。
type NotifiedMessage = { type: 'sync'; date?: string } | { type: 'notified'; date: string };

// 実在する暦日('2026-06-99' のような形式だけ正しい日付は false)。
function isValidCalendarDate(date: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

// 通知済み日付を別タブ・独立したストアへ知らせる経路。未対応環境では null。
// 同期は当日(getToday())単位に限る。過去日・未来日・不正な日付の受信は無視するので、
// 大量に受信しても当日分は押し出されない。
function openNotifiedChannel(getToday: () => string): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    const recordIfToday = (date: string) => {
      if (isValidCalendarDate(date) && date === getToday()) addNotifiedInMemory(date);
    };
    channel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (typeof data === 'string') {
        recordIfToday(data);
        return;
      }
      if (typeof data !== 'object' || data === null) return;
      const msg = data as { type?: unknown; date?: unknown };
      if (msg.type === 'notified' && typeof msg.date === 'string') {
        recordIfToday(msg.date);
      } else if (msg.type === 'sync') {
        // 開いたばかりのタブへ、当日が通知済みなら返す。問い合わせの日付が当日以外なら応答しない。
        const today = getToday();
        if ((msg.date === undefined || msg.date === today) && wasNotified(today)) {
          channel.postMessage({ type: 'notified', date: today } satisfies NotifiedMessage);
        }
      }
    };
    // 過去のメッセージは受け取れないため、開いた直後に既存タブへ当日分を問い合わせる。
    channel.postMessage({ type: 'sync', date: getToday() } satisfies NotifiedMessage);
    return channel;
  } catch {
    return null;
  }
}

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// --- 設定UIとスケジューラで共有するストア ---
const listeners = new Set<() => void>();
// useSyncExternalStore は同じ内容なら同じ参照を要求するため、生文字列をキーに保持する。
let cachedSettings: { raw: string | null; value: ReminderSettings } | null = null;
// localStorage に書けない環境でも設定を保持するための退避先。
let unsavedSettings: ReminderSettings | null = null;
// requestPermission() の結果(Notification.permission が 'default' のままの場合に使う)。
let requestedPermission: NotificationPermission | null = null;

function emit(): void {
  listeners.forEach((notify) => notify());
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener('storage', onChange); // 別タブでの変更
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onChange);
    if (listeners.size === 0) {
      unsavedSettings = null;
      requestedPermission = null;
      notifiedInMemory.clear();
    }
  };
}

function getSettingsSnapshot(): ReminderSettings {
  if (unsavedSettings) return unsavedSettings;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  if (!cachedSettings || cachedSettings.raw !== raw) {
    cachedSettings = { raw, value: parseSettings(raw) };
  }
  return cachedSettings.value;
}

function updateSettings(patch: Partial<ReminderSettings>): void {
  const next: ReminderSettings = { ...getSettingsSnapshot(), ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    unsavedSettings = null;
  } catch {
    unsavedSettings = next; // ストレージ不可環境でも動作を止めない
  }
  emit();
}

// バックアップ復元(同一タブ)後は、保存できず退避していた古い設定を捨てる。
onStorageRestored(() => {
  unsavedSettings = null;
  emit();
});

function getPermissionSnapshot(): ReminderPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  return requestedPermission ?? 'default';
}

// SSR とハイドレーション時の値。参照を固定するため定数をそのまま返す。
const getServerSettingsSnapshot = (): ReminderSettings => DEFAULT_SETTINGS;
const getServerPermissionSnapshot = (): ReminderPermission => 'default';

const setEnabled = (enabled: boolean) => updateSettings({ enabled });
const setTime = (time: string) => updateSettings({ time });

async function requestPermission(): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  requestedPermission = await Notification.requestPermission();
  emit();
}

export function useReminder(): UseReminderResult {
  const settings = useSyncExternalStore(subscribe, getSettingsSnapshot, getServerSettingsSnapshot);
  const permission = useSyncExternalStore(subscribe, getPermissionSnapshot, getServerPermissionSnapshot);
  const canNotify = permission === 'granted';

  return { settings, setEnabled, setTime, permission, requestPermission, canNotify };
}

/** 保存データから現在の学習状況を読む。日跨ぎや他画面での学習を反映するため毎回読み直す。 */
export function readReminderContext(): UseReminderArgs {
  const d = new Date();
  const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const progress = loadProgress();
  return {
    todayStr,
    studiedToday: progress.lastStudyDate === todayStr,
    currentStreak: applyStreakBreak(progress, todayStr).streak,
  };
}

/**
 * while-open スケジューラ: タブを開いている間だけ定期チェックし、
 * 条件が揃ったらその日に1回だけ new Notification を発火する。
 * タブを閉じている間は動かない(Service Worker 等のバックグラウンド想定なし)。
 * 設定と権限は tick ごとにストアから読むので、変更は interval を張り直さず反映される。
 */
export function useReminderScheduler(getContext: () => UseReminderArgs = readReminderContext): void {
  const getContextRef = useRef(getContext);
  useEffect(() => {
    getContextRef.current = getContext;
  }, [getContext]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;

    // 常駐中はストアを購読し続け、設定画面を離れても退避値が消えないようにする。
    const unsubscribe = subscribe(() => {});
    const channel = openNotifiedChannel(() => getContextRef.current().todayStr);

    const tick = () => {
      const settings = getSettingsSnapshot();
      if (!settings.enabled || getPermissionSnapshot() !== 'granted') return;

      const a = getContextRef.current();
      // 重複通知防止: 今日すでに通知済みならスキップ。
      if (wasNotified(a.todayStr)) return;

      const { reminderDue, message } = evaluateReminder({
        todayStr: a.todayStr,
        lastStudyDateStr: null,
        currentStreak: a.currentStreak,
        studiedToday: a.studiedToday,
        settings,
        nowHHMM: nowHHMM(),
      });

      if (reminderDue) {
        try {
          new Notification('学習リマインダー', {
            body: message,
            icon: NOTIFICATION_ICON,
            // 同じ日の通知はブラウザ側でも1件にまとめる(同時 tick・保存失敗への備え)。
            tag: `english-learn-reminder-${a.todayStr}`,
          });
          saveLastNotified(a.todayStr);
          channel?.postMessage({ type: 'notified', date: a.todayStr } satisfies NotifiedMessage);
        } catch {
          /* ignore: 通知生成失敗時は日付フラグも書かない(次回再試行を許す) */
        }
      }
    };

    const id = window.setInterval(tick, INTERVAL_MS);
    return () => {
      window.clearInterval(id);
      channel?.close();
      unsubscribe();
    };
  }, []);
}
