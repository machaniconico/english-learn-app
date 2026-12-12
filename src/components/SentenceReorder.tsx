import { useCallback, useEffect, useState } from 'react';
import type { ReorderQuestion } from '../data/types';
import AudioButton from './AudioButton';
import { shuffleArray, arraysEqual } from '../utils/array';
import { percentage, scoreBarColor } from '../utils/quizScoreDisplay';
import { shouldIgnoreQuizKey } from '../utils/drillShortcuts';

interface SentenceReorderProps {
  questions: ReorderQuestion[];
  /** 全問回答後に結果画面へ遷移した時に 1 回呼ばれる (retry で差し替えられた最終結果で集計) */
  onComplete?: (r: { correct: number; total: number }) => void;
  /** 誤答の判定時に呼ばれる (後で retry して正解しても通知済み) */
  onMiss?: (m: { question: ReorderQuestion; index: number; wrongAnswer: string; correctAnswer: string }) => void;
}

export default function SentenceReorder({ questions, onComplete, onMiss }: SentenceReorderProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  // pool と answer は語の移動で同時に変わるため 1 つの state にまとめ、純粋な updater で更新する
  // (updater 内で別 setState を呼ぶと StrictMode の二重実行で語が二重追加される)。
  const [board, setBoard] = useState<{ pool: string[]; answer: string[] }>({ pool: [], answer: [] });
  const { pool, answer } = board;
  const [checked, setChecked] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [hintUsed, setHintUsed] = useState(false);
  const [finished, setFinished] = useState(false);
  // results は現在の questions 内の添字(index)ごとに1件。question.id は重複しうるのでキーにしない。
  const [results, setResults] = useState<{ index: number; question: ReorderQuestion; correct: boolean }[]>([]);
  // restartCount は、1問構成のように index が変わらない restart でも盤面を初期化するための世代番号。
  const [restartCount, setRestartCount] = useState(0);

  const currentQuestion = questions[currentIndex];
  // score は results から導出し、再挑戦でも二重計上しない。
  const score = results.filter((r) => r.correct).length;

  // Build a shuffled pool whose order differs from the correct order.
  const buildPool = useCallback((idx: number) => {
    const q = questions[idx];
    if (!q) return [];
    let shuffled = shuffleArray(q.words);
    // Ensure shuffled order differs from correct order
    let attempts = 0;
    while (arraysEqual(shuffled, q.words) && attempts < 20) {
      shuffled = shuffleArray(q.words);
      attempts++;
    }
    return shuffled;
  }, [questions]);

  // 問題セットのシグネチャ(ID と語の並び)。参照が変わっても内容が同じなら同一セッションとみなす。
  const questionsKey = questions.map((q) => `${q.id}\0${q.words.join('\x1f')}`).join('\n');
  const [prevQuestionsKey, setPrevQuestionsKey] = useState(questionsKey);
  // 盤面を初期化済みの「世代:問題 index」。null は未初期化(初回レンダー)。
  const [initializedKey, setInitializedKey] = useState<string | null>(null);
  // 1問ぶんの回答状態を初期化する(問題切替・セッションリセット・再挑戦で共用)。
  const initQuestion = useCallback((idx: number) => {
    setBoard({ pool: buildPool(idx), answer: [] });
    setChecked(false);
    setIsCorrect(false);
    setShaking(false);
    setHintUsed(false);
  }, [buildPool]);
  // レンダー中に同期でリセットする(React の "storing information from previous renders" パターン)。
  // effect でのリセットと違い、旧セッション・旧問題の状態を1フレームも描画しない。
  if (prevQuestionsKey !== questionsKey) {
    // 問題セットが変わったらセッション全体(進捗・結果・終了状態・盤面)を作り直す。
    setPrevQuestionsKey(questionsKey);
    setCurrentIndex(0);
    setFinished(false);
    setResults([]);
    setInitializedKey(`${restartCount}:0`);
    initQuestion(0);
  } else if (initializedKey !== `${restartCount}:${currentIndex}`) {
    // 同じセッション内で問題が進んだ / restart されたら、その問題の盤面だけ作り直す。
    setInitializedKey(`${restartCount}:${currentIndex}`);
    initQuestion(currentIndex);
  }

  const handlePickWord = useCallback((index: number) => {
    if (checked) return;
    setBoard((prev) => {
      if (index < 0 || index >= prev.pool.length) return prev;
      const nextPool = [...prev.pool];
      const [word] = nextPool.splice(index, 1);
      return { pool: nextPool, answer: [...prev.answer, word] };
    });
  }, [checked]);

  const handleRemoveWord = useCallback((index: number) => {
    if (checked) return;
    setBoard((prev) => {
      if (index < 0 || index >= prev.answer.length) return prev;
      const nextAnswer = [...prev.answer];
      const [word] = nextAnswer.splice(index, 1);
      return { pool: [...prev.pool, word], answer: nextAnswer };
    });
  }, [checked]);

  const handleCheck = useCallback(() => {
    if (answer.length !== currentQuestion.words.length) return;
    const correct = arraysEqual(answer, currentQuestion.words);
    setChecked(true);
    setIsCorrect(correct);

    if (!correct) {
      onMiss?.({
        question: currentQuestion,
        index: currentIndex,
        wrongAnswer: answer.join(' '),
        correctAnswer: currentQuestion.words.join(' '),
      });
      setShaking(true);
      setTimeout(() => setShaking(false), 600);
    }

    // 再挑戦(handleRetry)後の採点は、同じ問題の前回結果を差し替える。
    setResults((prev) => [
      ...prev.filter((r) => r.index !== currentIndex),
      { index: currentIndex, question: currentQuestion, correct },
    ]);
  }, [answer, currentQuestion, currentIndex, onMiss]);

  const handleNext = useCallback(() => {
    const nextIndex = currentIndex + 1;
    if (nextIndex >= questions.length) {
      setFinished(true);
      onComplete?.({ correct: results.filter((r) => r.correct).length, total: questions.length });
    } else {
      setCurrentIndex(nextIndex);
    }
  }, [currentIndex, questions.length, results, onComplete]);

  const handleRetry = useCallback(() => {
    initQuestion(currentIndex);
  }, [currentIndex, initQuestion]);

  const handleRestart = useCallback(() => {
    setFinished(false);
    setCurrentIndex(0);
    setResults([]);
    setRestartCount((n) => n + 1);
  }, []);

  const handleHint = useCallback(() => {
    if (checked || hintUsed) return;
    const firstWord = currentQuestion.words[0];
    // If the first correct word is still in the pool, move it to answer
    setBoard((prev) => {
      const poolIdx = prev.pool.indexOf(firstWord);
      if (poolIdx === -1 || prev.answer.length !== 0) return prev;
      const nextPool = [...prev.pool];
      nextPool.splice(poolIdx, 1);
      return { pool: nextPool, answer: [firstWord] };
    });
    setHintUsed(true);
  }, [checked, hintUsed, currentQuestion]);

  // Keyboard: Enter to check or next
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (shouldIgnoreQuizKey(e)) return;
      if (finished || !currentQuestion) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (checked) {
          handleNext();
        } else if (answer.length === currentQuestion.words.length) {
          handleCheck();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [checked, finished, answer, currentQuestion, handleCheck, handleNext]);

  if (!currentQuestion) {
    return (
      <p className="text-center text-gray-500 dark:text-gray-400 py-10">
        並べ替え問題がありません。
      </p>
    );
  }

  // Results screen
  if (finished) {
    const scorePct = percentage(score, questions.length);
    const barColor = scoreBarColor(scorePct);
    const mistakes = results.filter((r) => !r.correct);

    return (
      <div className="w-full max-w-2xl mx-auto">
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-lg p-8 sm:p-10">
          {/* Score */}
          <div className="text-center mb-8">
            <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100 mb-2">Results / 結果</h2>

            <div className="inline-flex items-baseline gap-1 my-4">
              <span className="text-5xl font-bold text-indigo-600 dark:text-indigo-400">{score}</span>
              <span className="text-2xl text-gray-500 dark:text-gray-400">/ {questions.length}</span>
            </div>

            <div
              className="w-full h-3 bg-gray-200 dark:bg-gray-700 rounded-full mb-2 overflow-hidden"
              role="progressbar"
              aria-valuenow={Math.round(scorePct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="スコア"
            >
              <div
                className={`h-full rounded-full transition-all duration-700 ease-out ${barColor}`}
                style={{ width: `${scorePct}%` }}
              />
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">{scorePct}% correct</p>

            <div className="flex justify-center gap-4 mt-4 text-sm">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-green-50 dark:bg-green-900/40 text-green-700 dark:text-green-300 rounded-full">
                <span className="w-2 h-2 rounded-full bg-green-500" />
                Correct: {score}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-red-50 dark:bg-red-900/40 text-red-700 dark:text-red-300 rounded-full">
                <span className="w-2 h-2 rounded-full bg-red-500" />
                Wrong: {questions.length - score}
              </span>
            </div>
          </div>

          {/* Mistakes review */}
          {mistakes.length > 0 && (
            <div className="mb-8">
              <h3 className="text-lg font-bold text-gray-700 dark:text-gray-300 mb-4 flex items-center gap-2">
                <span className="text-red-500">&#10005;</span>
                間違えた問題の復習
              </h3>
              <div className="space-y-4">
                {mistakes.map((result) => (
                  <div
                    key={result.index}
                    className="border rounded-xl p-4 bg-red-50 dark:bg-red-900/40 border-red-200 dark:border-red-800"
                  >
                    <p className="text-sm text-gray-700 dark:text-gray-300 mb-1">
                      <span className="font-medium">Correct order:</span>{' '}
                      {result.question.words.join(' ')}
                    </p>
                    <p className="text-sm text-indigo-600 dark:text-indigo-400 mt-1">{result.question.japanese}</p>
                    <div className="mt-2">
                      <AudioButton text={result.question.words.join(' ')} size="sm" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Try again */}
          <div className="text-center">
            <button
              type="button"
              onClick={handleRestart}
              className="px-6 py-3 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 transition-colors cursor-pointer shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2"
            >
              もう一度
            </button>
          </div>
        </div>
      </div>
    );
  }

  const allPlaced = answer.length === currentQuestion.words.length;
  const correctSentence = currentQuestion.words.join(' ');

  return (
    <div className="w-full max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 text-sm">
        <span className="text-gray-500 dark:text-gray-400 font-medium">
          Question {currentIndex + 1} / {questions.length}
        </span>
        <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
          Score: {score} / {results.length}
        </span>
      </div>

      {/* Progress bar */}
      <div
        className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full mb-6 overflow-hidden"
        role="progressbar"
        aria-valuenow={Math.round(currentIndex + (checked ? 1 : 0))}
        aria-valuemin={0}
        aria-valuemax={questions.length}
        aria-label="問題の進捗"
      >
        <div
          className="h-full bg-indigo-500 rounded-full transition-all duration-300 ease-out"
          style={{
            width: `${((currentIndex + (checked ? 1 : 0)) / questions.length) * 100}%`,
          }}
        />
      </div>

      {/* Question card */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-lg p-6 sm:p-8 mb-6">
        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mb-4 uppercase tracking-wide">
          Arrange the words / 語順を並べ替えよう
        </p>

        {/* Japanese hint */}
        <div className="mb-6 bg-indigo-50 dark:bg-indigo-900/40 border border-indigo-100 dark:border-indigo-800 rounded-xl px-4 py-3">
          <p className="text-xs text-indigo-400 dark:text-indigo-300 font-medium mb-1">Japanese / 日本語訳</p>
          <p className="text-base text-indigo-800 dark:text-indigo-200 font-medium">{currentQuestion.japanese}</p>
        </div>

        {/* Answer area */}
        <div className="mb-6">
          <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mb-2 uppercase tracking-wide">
            Your answer / あなたの回答
          </p>
          <div
            className={`
              min-h-[60px] rounded-xl border-2 border-dashed p-3 flex flex-wrap gap-2 items-start transition-all duration-300
              ${checked && isCorrect ? 'border-green-400 dark:border-green-700 bg-green-50 dark:bg-green-900/40' : ''}
              ${checked && !isCorrect ? 'border-red-400 dark:border-red-700 bg-red-50 dark:bg-red-900/40' : ''}
              ${!checked ? 'border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900' : ''}
              ${shaking ? 'animate-shake' : ''}
            `}
          >
            {answer.length === 0 && !checked && (
              <p className="text-sm text-gray-500 dark:text-gray-400 italic m-auto">
                下のワードをタップして文を作ろう
              </p>
            )}
            {answer.map((word, i) => (
              <button
                key={`ans-${i}-${word}`}
                type="button"
                onClick={() => handleRemoveWord(i)}
                disabled={checked}
                aria-label={`${word} を削除`}
                className={`
                  px-3 py-1.5 rounded-full text-sm font-medium transition-all duration-200 border
                  ${checked && isCorrect
                    ? 'bg-green-100 dark:bg-green-900/40 border-green-300 dark:border-green-800 text-green-800 dark:text-green-300 cursor-default'
                    : checked && !isCorrect
                      ? 'bg-red-100 dark:bg-red-900/40 border-red-300 dark:border-red-800 text-red-800 dark:text-red-300 cursor-default'
                      : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-red-50 dark:hover:bg-red-900/40 hover:border-red-300 dark:hover:border-red-800 hover:text-red-600 dark:hover:text-red-300 cursor-pointer active:scale-95'}
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-1
                `}
              >
                {word}
              </button>
            ))}
          </div>
          <p aria-live="polite" className="sr-only">
            {answer.length > 0
              ? `現在の回答: ${answer.join(' ')}`
              : 'まだワードが選ばれていません'}
          </p>
        </div>

        {/* Word pool */}
        {(!checked || !isCorrect) && (
          <div className="mb-6">
            <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mb-2 uppercase tracking-wide">
              Available words / 使えるワード
            </p>
            <div className="flex flex-wrap gap-2">
              {pool.map((word, i) => (
                <button
                  key={`pool-${i}-${word}`}
                  type="button"
                  onClick={() => handlePickWord(i)}
                  disabled={checked}
                  aria-label={`${word} を追加`}
                  className={`
                    px-3 py-1.5 rounded-full text-sm font-medium transition-all duration-200 border
                    ${checked
                      ? 'bg-gray-100 dark:bg-gray-700 border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500 cursor-default'
                      : 'bg-indigo-50 dark:bg-indigo-900/40 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 hover:border-indigo-400 dark:hover:border-indigo-700 cursor-pointer active:scale-95 shadow-sm'}
                    focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-1
                  `}
                >
                  {word}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Hint button */}
        {!checked && !hintUsed && (
          <div className="mb-4">
            <button
              type="button"
              onClick={handleHint}
              className="text-sm text-indigo-500 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 font-medium transition-colors cursor-pointer"
            >
              ヒントを見る
            </button>
          </div>
        )}
        {!checked && hintUsed && (
          <div className="mb-4">
            <p className="text-sm text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
              <span className="font-medium">Hint:</span> 最初のワードは「{currentQuestion.words[0]}」です
            </p>
          </div>
        )}

        {/* Check button */}
        {!checked && (
          <button
            type="button"
            onClick={handleCheck}
            disabled={!allPlaced}
            className={`
              w-full px-6 py-3 rounded-xl font-semibold text-white transition-all duration-200 shadow-md
              ${!allPlaced
                ? 'bg-gray-300 dark:bg-gray-700 cursor-not-allowed'
                : 'bg-indigo-600 hover:bg-indigo-700 cursor-pointer active:scale-[0.98]'}
              focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2
            `}
          >
            チェックする
          </button>
        )}

        {/* Result feedback */}
        {checked && (
          <div
            role="status"
            aria-live="assertive"
            className={`rounded-xl border p-4 mb-4 ${
              isCorrect ? 'bg-green-50 dark:bg-green-900/40 border-green-200 dark:border-green-800' : 'bg-red-50 dark:bg-red-900/40 border-red-200 dark:border-red-800'
            }`}
          >
            <p
              className={`font-bold mb-2 ${
                isCorrect ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'
              }`}
            >
              {isCorrect ? 'Correct! 正解！' : 'Incorrect / 不正解'}
            </p>

            {!isCorrect && (
              <div className="text-sm space-y-1 mb-2">
                <p className="text-gray-600 dark:text-gray-300">
                  <span className="font-medium">Your answer:</span> {answer.join(' ')}
                </p>
                <p>
                  <span className="font-medium text-gray-600 dark:text-gray-300">Correct order:</span>{' '}
                  <span className="text-green-700 dark:text-green-300 font-medium">{correctSentence}</span>
                </p>
              </div>
            )}

            {isCorrect && (
              <p className="text-sm text-green-700 dark:text-green-300 font-medium">{correctSentence}</p>
            )}

            <div className="flex items-center gap-3 mt-3">
              <AudioButton text={correctSentence} size="sm" />
              <span className="text-sm text-indigo-600 dark:text-indigo-400">{currentQuestion.japanese}</span>
            </div>
          </div>
        )}
      </div>

      {/* Action buttons */}
      {checked && (
        <div className="text-center space-y-3">
          {!isCorrect && (
            <button
              type="button"
              onClick={handleRetry}
              className="mr-3 px-5 py-2.5 rounded-xl text-sm font-medium text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-300"
            >
              もう一度挑戦
            </button>
          )}
          <button
            type="button"
            onClick={handleNext}
            className="px-6 py-3 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 transition-colors cursor-pointer shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2"
          >
            {currentIndex + 1 >= questions.length ? 'See Results / 結果を見る' : 'Next \u2192'}
          </button>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Press Enter to continue</p>
        </div>
      )}

      {/* Keyboard hint */}
      {!checked && allPlaced && (
        <p className="text-center text-xs text-gray-500 dark:text-gray-400 mt-2">
          Press Enter to check your answer
        </p>
      )}
    </div>
  );
}
