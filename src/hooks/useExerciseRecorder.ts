import { useCallback, useEffect, useRef } from 'react';
import { useAccuracy, type QuizResult } from './useAccuracy';
import { useAnalytics, type LearningEvent } from './useAnalytics';
import { useWeakPoints, type WeakPoint } from './useWeakPoints';
import { recordStudyDayInStorage } from './useProgress';

type NewWeakPoint = Omit<WeakPoint, 'timestamp' | 'reviewCount' | 'correctCount' | 'lastCorrect'>;

export interface ExerciseRecorderOptions {
  /** 省略時は accuracy への記録をスキップする */
  accuracyType?: QuizResult['type'];
  setId: string;
  level?: string;
  event: { type: LearningEvent['type']; category?: string; lessonId?: string };
  /** 0-100 の % を受け取る進捗保存 (saveQuizScore 等) */
  saveScore?: (pct: number) => void;
}

/** 弱点 id: `${type}:${setId}:${questionKey}` (questionKey は問題 id、無ければ index) */
export function weakPointId(type: WeakPoint['type'], setId: string, questionKey: string | number): string {
  return `${type}:${setId}:${questionKey}`;
}

/** 演習の完了・誤答を progress / analytics / accuracy / weak-points に記録する。返す関数は参照安定。 */
export function useExerciseRecorder(opts: ExerciseRecorderOptions) {
  const { logEvent } = useAnalytics();
  const { logResult } = useAccuracy();
  const { addWeakPoint, weakPoints } = useWeakPoints();

  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });

  const recordComplete = useCallback(
    ({ correct: rawCorrect, total, scorePct }: { correct: number; total: number; scorePct?: number }) => {
      // NaN / Infinity / 0 問は壊れた結果なので何も保存しない
      if (!Number.isFinite(rawCorrect) || !Number.isFinite(total) || total <= 0) return;
      const o = optsRef.current;
      const correct = Math.min(total, Math.max(0, rawCorrect));
      // 画面と同じ点数 (部分点込み) が渡されればそれを使い、無ければ正答率から算出する
      const pct =
        scorePct !== undefined && Number.isFinite(scorePct)
          ? Math.min(100, Math.max(0, scorePct))
          : Math.round((correct / total) * 100);
      o.saveScore?.(pct);
      // saveScore の有無に関係なく学習日を記録する。ページ側の useProgress と state を
      // 共有しないよう、localStorage を読み直して書く関数を使う (同日内は冪等)。
      recordStudyDayInStorage();
      logEvent({
        type: o.event.type,
        ...(o.event.category !== undefined && { category: o.event.category }),
        ...(o.event.lessonId !== undefined && { lessonId: o.event.lessonId }),
        score: pct,
      });
      if (o.accuracyType) {
        logResult({
          type: o.accuracyType,
          setId: o.setId,
          score: pct,
          total,
          correct,
          ...(o.level !== undefined && { level: o.level }),
        });
      }
    },
    [logEvent, logResult],
  );

  const recordMiss = useCallback((wp: NewWeakPoint) => addWeakPoint(wp), [addWeakPoint]);

  return { recordComplete, recordMiss, weakPoints };
}
