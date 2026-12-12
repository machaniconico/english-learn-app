import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSection } from '../hooks/useSection';
import { useStudyTimer } from '../hooks/useStudyTimer';
import PronunciationPractice from '../components/PronunciationPractice';
import ContentLoading from '../components/ContentLoading';
import type { PhraseItem } from '../data/types';
import { shuffleArray } from '../utils/array';

const PRACTICE_SIZE = 10;

export default function PronunciationPage() {
  const section = useSection('phrases');
  const { startTimer, stopTimer } = useStudyTimer();

  useEffect(() => {
    startTimer('pronunciation');
    return () => {
      stopTimer();
    };
  }, [startTimer, stopTimer]);

  // 「もう一度」で round を進め、新しい問題を抽出し直す。
  const [round, setRound] = useState(0);
  const deal = useMemo(() => {
    const all: PhraseItem[] = section
      ? section.categories.flatMap((c) => c.lessons.flatMap((l) => l.items))
      : [];
    return { round, items: shuffleArray(all).slice(0, PRACTICE_SIZE) };
  }, [section, round]);
  const items = deal.items;

  return (
    <div>
      <div className="mb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-sm text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 font-medium transition-colors mb-4"
        >
          &larr; ホーム
        </Link>
        <div className="flex items-center gap-3">
          <span className="text-3xl" aria-hidden="true">🎤</span>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">発音練習</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              フレーズを声に出して、発音をチェックしよう
            </p>
          </div>
        </div>
      </div>

      {section === undefined ? (
        <ContentLoading />
      ) : items.length === 0 ? (
        <p className="text-center text-gray-500 dark:text-gray-400 py-20">練習できるフレーズがありません。</p>
      ) : (
        <PronunciationPractice
          key={deal.round}
          items={items}
          onRestart={() => setRound((r) => r + 1)}
        />
      )}
    </div>
  );
}
