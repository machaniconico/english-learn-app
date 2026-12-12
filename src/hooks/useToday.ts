import { useCallback, useEffect, useState } from 'react';

const CHECK_INTERVAL_MS = 1000;

/**
 * 日付またぎに追従する「今日」。定期チェックとタブ復帰時に現在日付を読み直す。
 * `isStale(date)` は date が現在日付と違えば true を返して「今日」を更新する
 * (定期チェックより先に操作が来ても、前日のキーへ書かないためのガード)。
 */
export function useToday(getToday: () => string): [string, (date: string) => boolean] {
  const [today, setToday] = useState(getToday);

  useEffect(() => {
    const sync = () => setToday(getToday());
    const timer = setInterval(sync, CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
    };
  }, [getToday]);

  const isStale = useCallback(
    (date: string) => {
      const now = getToday();
      if (now === date) return false;
      setToday(now);
      return true;
    },
    [getToday],
  );

  return [today, isStale];
}
