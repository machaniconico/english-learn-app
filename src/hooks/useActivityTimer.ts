import { useEffect } from 'react';
import { useStudyTimer } from './useStudyTimer';

/** enabled の間だけ学習タイマーを動かす。cleanup / disabled で停止する。 */
export function useActivityTimer(activity: string, enabled = true): void {
  const { startTimer, stopTimer } = useStudyTimer();
  useEffect(() => {
    if (!enabled) return;
    startTimer(activity);
    return () => stopTimer();
  }, [activity, enabled, startTimer, stopTimer]);
}
