import { Link, useParams } from 'react-router-dom';
import { fillInBlankSets } from '../data/toeic/fill-in-blank';
import FillInBlank from '../components/FillInBlank';
import { useProgress } from '../hooks/useProgress';
import { useActivityTimer } from '../hooks/useActivityTimer';
import { useExerciseRecorder, weakPointId } from '../hooks/useExerciseRecorder';

const levelConfig = {
  beginner: {
    badge: 'bg-green-100 text-green-700 border-green-200 dark:bg-green-900/40 dark:text-green-300 dark:border-green-800',
    gradient: 'from-green-500 to-emerald-600',
    icon: '🌱',
  },
  intermediate: {
    badge: 'bg-yellow-100 text-yellow-700 border-yellow-200 dark:bg-yellow-900/40 dark:text-yellow-300 dark:border-yellow-800',
    gradient: 'from-yellow-500 to-amber-600',
    icon: '📈',
  },
  advanced: {
    badge: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800',
    gradient: 'from-red-500 to-rose-600',
    icon: '🔥',
  },
} as const;

export default function FillInBlankPage() {
  const { setId } = useParams<{ setId: string }>();
  const set = setId ? fillInBlankSets.find((s) => s.id === setId) : undefined;
  const { saveFillInBlankScore } = useProgress();
  useActivityTimer('fill-in-blank', !!set);
  const { recordComplete, recordMiss } = useExerciseRecorder({
    accuracyType: 'fill-in-blank',
    setId: set?.id ?? '',
    level: set?.level,
    event: { type: 'quiz_complete', category: 'toeic' },
    saveScore: (pct) => set && saveFillInBlankScore(set.id, pct),
  });

  // Quiz mode: render the selected set
  if (setId) {

    if (!set) {
      return (
        <div className="text-center py-20">
          <p className="text-4xl mb-4" aria-hidden="true">😥</p>
          <p className="text-gray-500 dark:text-gray-400 text-lg">問題セットが見つかりませんでした。</p>
          <Link
            to="/toeic-practice"
            className="mt-6 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 transition-colors"
          >
            &larr; 問題一覧に戻る
          </Link>
        </div>
      );
    }

    const config = levelConfig[set.level];

    return (
      <div>
        {/* Header */}
        <div className="mb-6">
          <Link
            to="/toeic-practice"
            className="inline-flex items-center gap-1 text-sm text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 font-medium transition-colors mb-4"
          >
            &larr; 問題一覧に戻る
          </Link>
          <div className="flex items-center gap-3">
            <span className="text-3xl" aria-hidden="true">{config.icon}</span>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">
                {set.titleJa}
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{set.title}</p>
            </div>
          </div>
        </div>

        {/* Quiz */}
        <FillInBlank
          questions={set.questions}
          onComplete={recordComplete}
          onMiss={({ question, wrongAnswer, correctAnswer }) =>
            recordMiss({
              id: weakPointId('fill-in-blank', set.id, question.id),
              type: 'fill-in-blank',
              question,
              wrongAnswer,
              correctAnswer,
            })
          }
        />

        {/* Back link */}
        <div className="mt-8 text-center pb-6">
          <Link
            to="/toeic-practice"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 transition-colors"
          >
            <span aria-hidden="true">📋</span> 問題一覧に戻る
          </Link>
        </div>
      </div>
    );
  }

  // Selection mode: show set cards
  return (
    <div>
      {/* Hero */}
      <div className="text-center mb-8">
        <p className="text-4xl mb-3" aria-hidden="true">📝</p>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">
          TOEIC Part 5 Practice
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">TOEIC模試 - 空所補充問題</p>
        <p className="mt-3 text-gray-500 dark:text-gray-400 max-w-md mx-auto text-sm leading-relaxed">
          TOEIC Part 5形式の空所補充問題で、語彙・文法・前置詞・接続詞の力を鍛えましょう。
        </p>
      </div>

      {/* Back to home */}
      <div className="mb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-sm text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 font-medium transition-colors"
        >
          &larr; ホームに戻る
        </Link>
      </div>

      {/* Set cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 pb-10">
        {fillInBlankSets.map((set) => {
          const config = levelConfig[set.level];

          return (
            <Link
              key={set.id}
              to={`/toeic-practice/${set.id}`}
              className="group block rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6 transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5"
            >
              {/* Icon */}
              <div
                className={`inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-br ${config.gradient} text-2xl shadow-sm mb-4`}
                aria-hidden="true"
              >
                {config.icon}
              </div>

              {/* Level badge */}
              <div className="mb-3">
                <span
                  className={`inline-block px-2.5 py-0.5 text-xs font-semibold rounded-full border ${config.badge} capitalize`}
                >
                  {set.level}
                </span>
              </div>

              {/* Title */}
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">
                {set.titleJa}
              </h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{set.title}</p>

              {/* Description */}
              <p className="mt-3 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                {set.description}
              </p>

              {/* Footer */}
              <div className="mt-4 flex items-center justify-between">
                <span className="text-xs font-medium text-gray-400 dark:text-gray-500">
                  {set.questions.length} 問
                </span>
                <span className="text-sm font-medium text-indigo-500 dark:text-indigo-400 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">
                  開始する &rarr;
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
