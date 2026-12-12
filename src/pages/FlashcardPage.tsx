import { Link, useParams } from 'react-router-dom';
import { useSection } from '../hooks/useSection';
import { useActivityTimer } from '../hooks/useActivityTimer';
import { useProgress } from '../hooks/useProgress';
import { useAnalytics } from '../hooks/useAnalytics';
import ContentLoading from '../components/ContentLoading';
import Flashcard from '../components/Flashcard';

export default function FlashcardPage() {
  const { sectionId, categoryId, lessonId } = useParams<{
    sectionId: string;
    categoryId: string;
    lessonId: string;
  }>();

  const section = useSection(sectionId);
  const { markFlashcardCompleted } = useProgress();
  const { logEvent } = useAnalytics();
  const category = section?.categories.find((c) => c.id === categoryId);
  const lesson = category?.lessons.find((l) => l.id === lessonId);
  useActivityTimer('flashcard', !!lesson);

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
  const resolvedLessonId = lesson.id;

  // 採点が無いので score は付けない。
  function handleComplete() {
    markFlashcardCompleted(resolvedLessonId);
    logEvent({ type: 'flashcard_complete', category: sectionId, lessonId: resolvedLessonId });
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
          <span className="text-3xl">🃏</span>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">
              フラッシュカード
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              {lesson.title} - {lesson.titleJa}
            </p>
          </div>
        </div>
      </div>

      {/* Flashcard component */}
      <Flashcard items={lesson.items} onComplete={handleComplete} />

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
