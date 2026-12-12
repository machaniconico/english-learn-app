import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import ListeningQuiz, { type ListeningQuizMiss } from '../components/ListeningQuiz';
import ContentLoading from '../components/ContentLoading';
import { useSection } from '../hooks/useSection';
import { useActivityTimer } from '../hooks/useActivityTimer';
import { useProgress } from '../hooks/useProgress';
import { useExerciseRecorder, weakPointId } from '../hooks/useExerciseRecorder';
import { isDrillablePhraseSource } from '../utils/drillablePhrases';

export default function QuizPage() {
  const { sectionId, categoryId, lessonId } = useParams<{
    sectionId: string;
    categoryId: string;
    lessonId: string;
  }>();

  const section = useSection(sectionId);

  // 同レッスンに同形式の誤答が足りないときの補充元(同セクションの出題対象カテゴリの全項目)。
  const sectionItems = useMemo(
    () =>
      section?.categories
        .filter((c) => isDrillablePhraseSource(section.id, c.id))
        .flatMap((c) => c.lessons.flatMap((l) => l.items)),
    [section],
  );

  const category = section?.categories.find((c) => c.id === categoryId);
  const lesson = category?.lessons.find((l) => l.id === lessonId);
  const recordSetId = lesson?.id ?? '';

  // クイズが実際に遊べる時だけ計測する(対象外・未検出の画面では動かさない)。
  const canQuiz =
    !!section && !!category && !!lesson && isDrillablePhraseSource(section.id, category.id) && lesson.items.length > 0;
  useActivityTimer('listening', canQuiz);
  const { saveQuizScore } = useProgress();
  const { recordComplete, recordMiss } = useExerciseRecorder({
    accuracyType: 'listening-quiz',
    setId: recordSetId,
    event: { type: 'quiz_complete', category: sectionId, lessonId: lesson?.id },
    saveScore: (pct) => saveQuizScore(recordSetId, pct),
  });

  function handleMiss({ item, questionIndex, wrongAnswer, correctAnswer }: ListeningQuizMiss) {
    recordMiss({
      id: weakPointId('listening-quiz', recordSetId, item.id || questionIndex),
      type: 'listening-quiz',
      question: { question: item.english, english: item.english, japanese: item.japanese },
      wrongAnswer,
      correctAnswer,
    });
  }

  if (section === undefined) {
    return <ContentLoading />;
  }

  if (!section || !category || !lesson) {
    return (
      <div className="text-center py-20">
        <p className="text-4xl mb-4">😥</p>
        <p className="text-gray-500 dark:text-gray-400 text-lg">レッスンが見つかりませんでした。</p>
        <Link
          to="/"
          className="mt-6 inline-block text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 transition-colors"
        >
          &larr; ホームに戻る
        </Link>
      </div>
    );
  }

  const lessonPath = `/section/${sectionId}/${categoryId}/${lessonId}`;

  if (!isDrillablePhraseSource(section.id, category.id) || lesson.items.length === 0) {
    return (
      <div className="text-center py-20">
        <p className="text-4xl mb-4">📭</p>
        <p className="text-gray-500 dark:text-gray-400 text-lg">
          このレッスンはリスニングクイズ対象外です。
        </p>
        <Link
          to={lessonPath}
          className="mt-6 inline-block text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 transition-colors"
        >
          &larr; レッスンに戻る
        </Link>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <Link
          to={lessonPath}
          className="inline-flex items-center gap-1 text-sm text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 font-medium transition-colors mb-4"
        >
          &larr; {lesson.title} に戻る
        </Link>
        <div className="flex items-center gap-3">
          <span className="text-3xl">🎧</span>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">
              リスニングクイズ
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              {lesson.title} - {lesson.titleJa}
            </p>
          </div>
        </div>
      </div>

      {/* Quiz component */}
      <ListeningQuiz
        items={lesson.items}
        fallbackItems={sectionItems}
        onComplete={recordComplete}
        onMiss={handleMiss}
      />

      {/* Back to lesson */}
      <div className="mt-8 text-center pb-6">
        <Link
          to={lessonPath}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 transition-colors"
        >
          📖 レッスンに戻る
        </Link>
      </div>
    </div>
  );
}
