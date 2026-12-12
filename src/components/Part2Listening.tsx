import { useCallback, useEffect, useRef, useState } from 'react';
import type { Part2Question } from '../data/types';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import { percentage as scorePercentage, scoreEmoji } from '../utils/quizScoreDisplay';

export interface Part2MissInfo {
  question: Part2Question;
  index: number;
  wrongAnswer: string;
  correctAnswer: string;
}

interface Part2ListeningProps {
  questions: Part2Question[];
  onComplete?: (result: { correct: number; total: number }) => void;
  onMiss?: (miss: Part2MissInfo) => void;
}

const LABELS = ['A', 'B', 'C'] as const;

export default function Part2Listening({ questions, onComplete, onMiss }: Part2ListeningProps) {
  const { speak, stop, speaking, rate, setRate } = useSpeechSynthesis();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const [results, setResults] = useState<boolean[]>([]);
  const [finished, setFinished] = useState(false);
  const [showText, setShowText] = useState(false);
  const [playingAll, setPlayingAll] = useState(false);

  // 連続再生の世代と保留中タイマー。世代が変われば古い連鎖は何もしない。
  const sequenceRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const current = questions[currentIndex];
  const correctCount = results.filter(Boolean).length;

  const cancelSequence = useCallback(() => {
    sequenceRef.current += 1;
    if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
  }, []);

  useEffect(() => cancelSequence, [cancelSequence]);

  // 連続再生も含めて音声を止める。
  const stopAll = useCallback(() => {
    cancelSequence();
    setPlayingAll(false);
    stop();
  }, [cancelSequence, stop]);

  // Play just the question
  const playQuestion = useCallback(() => {
    stopAll();
    speak(current.question);
  }, [current.question, speak, stopAll]);

  // Play a single response
  const playResponse = useCallback(
    (index: number) => {
      stopAll();
      speak(current.responses[index]);
    },
    [current.responses, speak, stopAll],
  );

  // Play all: question, then each response sequentially
  const playAll = useCallback(() => {
    stopAll();
    setPlayingAll(true);
    const sequence = sequenceRef.current;

    // 発話終了後、delay をおいて次へ。cancel() 由来の onend は世代で弾く。
    const then = (delay: number, next: () => void) => () => {
      if (sequence !== sequenceRef.current) return;
      timeoutRef.current = setTimeout(() => {
        if (sequence === sequenceRef.current) next();
      }, delay);
    };
    const [first, second, third] = current.responses;
    const playThird = () =>
      speak(third, () => {
        if (sequence === sequenceRef.current) setPlayingAll(false);
      });
    const playSecond = () => speak(second, then(400, playThird));
    const playFirst = () => speak(first, then(400, playSecond));
    speak(current.question, then(600, playFirst));
  }, [current, speak, stopAll]);

  const handleSelect = (index: number) => {
    if (answered) return;
    const isCorrect = index === current.correctIndex;
    setSelectedIndex(index);
    setAnswered(true);
    setResults((prev) => [...prev, isCorrect]);
    if (!isCorrect) {
      onMiss?.({
        question: current,
        index: currentIndex,
        wrongAnswer: current.responses[index],
        correctAnswer: current.responses[current.correctIndex],
      });
    }
  };

  const handleNext = () => {
    stopAll();
    if (currentIndex + 1 >= questions.length) {
      setFinished(true);
      onComplete?.({ correct: correctCount, total: results.length });
    } else {
      setCurrentIndex((prev) => prev + 1);
      setSelectedIndex(null);
      setAnswered(false);
      setShowText(false);
      setPlayingAll(false);
    }
  };

  const handleRestart = () => {
    stopAll();
    setCurrentIndex(0);
    setSelectedIndex(null);
    setAnswered(false);
    setResults([]);
    setFinished(false);
    setShowText(false);
    setPlayingAll(false);
  };

  // Results screen
  if (finished) {
    const percentage = scorePercentage(correctCount, questions.length);
    const emoji = scoreEmoji(percentage);

    // Score breakdown by question type
    const typeStats: Record<string, { correct: number; total: number }> = {};
    questions.forEach((q, i) => {
      if (!typeStats[q.questionType]) {
        typeStats[q.questionType] = { correct: 0, total: 0 };
      }
      typeStats[q.questionType].total += 1;
      if (results[i]) {
        typeStats[q.questionType].correct += 1;
      }
    });

    return (
      <div className="w-full max-w-lg mx-auto text-center">
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-lg p-8 sm:p-10">
          <p className="text-5xl mb-4">{emoji}</p>
          <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100 mb-2">Results</h2>
          <p className="text-gray-500 dark:text-gray-400 mb-6">Part 2 {'\u7D50\u679C'}</p>

          <div role="status" className="inline-flex items-baseline gap-1 mb-6">
            <span className="text-5xl font-bold text-indigo-600 dark:text-indigo-400">{correctCount}</span>
            <span className="text-2xl text-gray-500 dark:text-gray-400">/ {questions.length}</span>
          </div>

          <div className="w-full h-3 bg-gray-200 dark:bg-gray-700 rounded-full mb-2 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-700 ease-out ${
                percentage >= 80
                  ? 'bg-green-500 dark:bg-green-600'
                  : percentage >= 60
                    ? 'bg-yellow-500 dark:bg-yellow-600'
                    : 'bg-red-500 dark:bg-red-600'
              }`}
              style={{ width: `${percentage}%` }}
            />
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">{percentage}% correct</p>

          {/* Per-question results */}
          <div className="flex flex-wrap justify-center gap-2 mb-6">
            {results.map((correct, i) => (
              <div
                key={i}
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                  correct ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300' : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                }`}
              >
                {correct ? '\u25CB' : '\u2715'}
              </div>
            ))}
          </div>

          {/* Score by question type */}
          <div className="text-left bg-gray-50 dark:bg-gray-900 rounded-xl p-4 mb-8">
            <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-3">
              {'\u554F\u984C\u30BF\u30A4\u30D7\u5225\u30B9\u30B3\u30A2'}
            </h3>
            <div className="space-y-2">
              {Object.entries(typeStats).map(([type, stat]) => (
                <div key={type} className="flex items-center justify-between text-sm">
                  <span className="inline-flex items-center gap-2">
                    <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">
                      {type}
                    </span>
                  </span>
                  <span
                    className={`font-medium ${
                      stat.correct === stat.total
                        ? 'text-green-600 dark:text-green-300'
                        : stat.correct === 0
                          ? 'text-red-600 dark:text-red-300'
                          : 'text-yellow-600 dark:text-yellow-300'
                    }`}
                  >
                    {stat.correct} / {stat.total}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleRestart}
            className="px-6 py-3 rounded-xl bg-indigo-600 dark:bg-indigo-500 text-white font-semibold hover:bg-indigo-700 dark:hover:bg-indigo-600 transition-colors cursor-pointer shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 dark:focus:ring-offset-gray-900"
          >
            {'\u3082\u3046\u4E00\u5EA6\u6311\u6226'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-lg mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 text-sm">
        <span className="text-gray-500 dark:text-gray-400 font-medium">
          Question {currentIndex + 1} / {questions.length}
        </span>
        <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
          Score: {correctCount} / {currentIndex + (answered ? 1 : 0)}
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full mb-6 overflow-hidden">
        <div
          className="h-full bg-indigo-500 dark:bg-indigo-400 rounded-full transition-all duration-300 ease-out"
          style={{
            width: `${((currentIndex + (answered ? 1 : 0)) / questions.length) * 100}%`,
          }}
        />
      </div>

      {/* Question type badge + speed control */}
      <div className="flex items-center justify-between mb-4">
        <span className="inline-block px-3 py-1 text-xs font-bold rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
          {current.questionType}
        </span>
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500 dark:text-gray-400 font-medium">{'\u901F\u5EA6'}</label>
          <select
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            aria-label="再生速度"
            className="text-xs border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-indigo-300"
          >
            <option value={0.6}>0.6x</option>
            <option value={0.8}>0.8x</option>
            <option value={1}>1.0x</option>
            <option value={1.2}>1.2x</option>
            <option value={1.5}>1.5x</option>
          </select>
        </div>
      </div>

      {/* Question audio area */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-lg p-6 sm:p-8 mb-4 text-center">
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-1 font-medium">Listen to the question</p>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-5">
          {'\u8CEA\u554F\u3092\u805E\u3044\u3066\u3001\u6700\u3082\u9069\u5207\u306A\u5FDC\u7B54\u3092\u9078\u3073\u307E\u3057\u3087\u3046'}
        </p>

        <div className="flex items-center justify-center gap-3 mb-4">
          <button
            type="button"
            onClick={playQuestion}
            disabled={speaking}
            className={`w-14 h-14 rounded-full inline-flex items-center justify-center text-2xl transition-all duration-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 ${
              speaking && !playingAll
                ? 'bg-indigo-200 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 animate-pulse ring-2 ring-indigo-400'
                : 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-200 dark:hover:bg-indigo-900/60 active:scale-95'
            }`}
            aria-label="Play question"
          >
            {'\u{1F50A}'}
          </button>
          <button
            type="button"
            onClick={playAll}
            disabled={speaking}
            className={`px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 ${
              playingAll
                ? 'bg-purple-200 dark:bg-purple-900/60 text-purple-700 dark:text-purple-300 animate-pulse'
                : 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 hover:bg-purple-200 dark:hover:bg-purple-900/60 active:scale-95'
            }`}
          >
            {'\u25B6'} Play All
          </button>
        </div>
        <p className="text-xs text-gray-300 dark:text-gray-500">
          {speaking ? 'Playing...' : 'Tap to play'}
        </p>

        {/* Show question text after answering or with hint toggle */}
        {(answered || showText) && (
          <div className="mt-5 pt-4 border-t border-gray-100 dark:border-gray-700">
            <p className="text-lg font-semibold text-gray-700 dark:text-gray-300">
              &ldquo;{current.question}&rdquo;
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{current.questionJa}</p>
          </div>
        )}
      </div>

      {/* Hint toggle (before answering) */}
      {!answered && (
        <div className="flex justify-end mb-3">
          <button
            type="button"
            onClick={() => setShowText((prev) => !prev)}
            className="text-xs text-gray-500 dark:text-gray-400 hover:text-indigo-500 dark:hover:text-indigo-300 transition-colors cursor-pointer flex items-center gap-1"
          >
            {showText ? '\u{1F441}' : '\u{1F4AC}'}{' '}
            {showText
              ? '\u30C6\u30AD\u30B9\u30C8\u3092\u96A0\u3059'
              : '\u30D2\u30F3\u30C8: \u30C6\u30AD\u30B9\u30C8\u3092\u8868\u793A'}
          </button>
        </div>
      )}

      {/* Response options */}
      <div className="grid grid-cols-1 gap-3 mb-6">
        {current.responses.map((response, index) => {
          let optionStyle =
            'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 text-gray-700 dark:text-gray-300';

          if (answered) {
            if (index === current.correctIndex) {
              optionStyle =
                'bg-green-50 dark:bg-green-900/40 border-green-400 dark:border-green-700 text-green-800 dark:text-green-300 ring-2 ring-green-300 dark:ring-green-700';
            } else if (index === selectedIndex && index !== current.correctIndex) {
              optionStyle = 'bg-red-50 dark:bg-red-900/40 border-red-400 dark:border-red-700 text-red-800 dark:text-red-300 ring-2 ring-red-300 dark:ring-red-700';
            } else {
              optionStyle = 'bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500';
            }
          }

          return (
            <div key={index} className="flex items-stretch gap-2">
              {/* Play button for individual response */}
              <button
                type="button"
                onClick={() => playResponse(index)}
                disabled={speaking}
                className="w-10 shrink-0 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-gray-700 dark:text-gray-300 flex items-center justify-center text-sm hover:bg-indigo-50 dark:hover:bg-indigo-900/40 hover:border-indigo-200 dark:hover:border-indigo-800 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2"
                aria-label={`Play response ${LABELS[index]}`}
              >
                {'\u{1F50A}'}
              </button>
              {/* Selection button */}
              <button
                type="button"
                onClick={() => handleSelect(index)}
                disabled={answered}
                aria-label={`応答 ${LABELS[index]}`}
                aria-pressed={index === selectedIndex}
                className={`flex-1 px-5 py-4 rounded-xl border-2 text-left font-medium transition-all duration-200 ${
                  answered ? 'cursor-default' : 'cursor-pointer active:scale-[0.98]'
                } focus:outline-none focus:ring-2 focus:ring-indigo-300 ${optionStyle}`}
              >
                <span className="inline-flex items-center gap-3">
                  <span
                    className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-sm font-bold shrink-0 ${
                      answered && index === current.correctIndex
                        ? 'bg-green-200 dark:bg-green-900/60 text-green-800 dark:text-green-300'
                        : answered && index === selectedIndex
                          ? 'bg-red-200 dark:bg-red-900/60 text-red-800 dark:text-red-300'
                          : 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    {answered
                      ? index === current.correctIndex
                        ? '\u25CB'
                        : index === selectedIndex
                          ? '\u2715'
                          : LABELS[index]
                      : LABELS[index]}
                  </span>
                  <span>
                    {/* Show response text after answering or with hint */}
                    {answered || showText ? (
                      <span>
                        <span className="block">{response}</span>
                        {answered && (
                          <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                            {current.responsesJa[index]}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-gray-400 dark:text-gray-500">({LABELS[index]})</span>
                    )}
                  </span>
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Feedback and explanation */}
      {answered && (
        <div className="text-center">
          <div
            role="status"
            aria-live="polite"
            className={`rounded-xl p-4 mb-4 ${
              selectedIndex === current.correctIndex
                ? 'bg-green-50 dark:bg-green-900/40 border border-green-200 dark:border-green-800'
                : 'bg-red-50 dark:bg-red-900/40 border border-red-200 dark:border-red-800'
            }`}
          >
            <p
              className={`text-lg font-bold mb-2 ${
                selectedIndex === current.correctIndex
                  ? 'text-green-600 dark:text-green-300'
                  : 'text-red-600 dark:text-red-300'
              }`}
            >
              {selectedIndex === current.correctIndex
                ? '\u{1F389} \u6B63\u89E3\uFF01'
                : `\u274C \u4E0D\u6B63\u89E3\u3002\u6B63\u7B54\u306F (${LABELS[current.correctIndex]})`}
            </p>
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              {current.explanation}
            </p>
          </div>

          <button
            type="button"
            onClick={handleNext}
            className="px-6 py-3 rounded-xl bg-indigo-600 dark:bg-indigo-500 text-white font-semibold hover:bg-indigo-700 dark:hover:bg-indigo-600 transition-colors cursor-pointer shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 dark:focus:ring-offset-gray-900"
          >
            {currentIndex + 1 >= questions.length
              ? '\u7D50\u679C\u3092\u898B\u308B'
              : '\u6B21\u306E\u554F\u984C \u2192'}
          </button>
        </div>
      )}
    </div>
  );
}
