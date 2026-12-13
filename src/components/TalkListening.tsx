import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Play, Square } from 'lucide-react';
import SpeechAccentSelect from './SpeechAccentSelect';
import type { Part4Question } from '../data/types';
import { useSpeechAccent } from '../hooks/useSpeechAccent';
import { percentage, scoreBarColor, scoreEmoji } from '../utils/quizScoreDisplay';
import { resolveAccentLang, selectVoice } from '../utils/speechVoice';

export interface Part4MissInfo {
  /** 会話 / トークの id */
  id: string;
  /** 会話 / トーク内の設問 index */
  questionIndex: number;
  question: string;
  wrongAnswer: string;
  correctAnswer: string;
}

interface TalkListeningProps {
  talks: Part4Question[];
  onComplete?: (result: { correct: number; total: number }) => void;
  onMiss?: (miss: Part4MissInfo) => void;
}

const OPTION_LABELS = ['A', 'B', 'C', 'D'] as const;

const TYPE_ICONS: Record<string, string> = {
  announcement: '\u{1F4E2}',
  voicemail: '\u{1F4DE}',
  introduction: '\u{1F91D}',
  advertisement: '\u{1F4F0}',
  news: '\u{1F4FA}',
};

export default function TalkListening({ talks, onComplete, onMiss }: TalkListeningProps) {
  const { accent, setAccent } = useSpeechAccent();
  const [talkIndex, setTalkIndex] = useState(0);
  const [qIndex, setQIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const [results, setResults] = useState<boolean[]>([]);
  const [finished, setFinished] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [showScript, setShowScript] = useState(false);
  const [allQuestionsAnswered, setAllQuestionsAnswered] = useState(false);
  const [rate, setRate] = useState(1);
  const [hasPlayed, setHasPlayed] = useState(false);

  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const current = talks[talkIndex];
  const currentQ = current.questions[qIndex];
  const correctCount = results.filter(Boolean).length;
  const totalQuestions = talks.reduce((sum, t) => sum + t.questions.length, 0);
  const answeredSoFar = results.length;

  const stop = useCallback(() => {
    utteranceRef.current = null;
    window.speechSynthesis?.cancel();
    setPlaying(false);
  }, []);

  const playTalk = useCallback(() => {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;

    stop();
    setPlaying(true);
    setHasPlayed(true);

    const utterance = new SpeechSynthesisUtterance(current.talk);
    utterance.lang = resolveAccentLang(accent, talkIndex);
    utterance.rate = rate;
    utterance.pitch = 1;

    const voice = selectVoice(synth.getVoices(), { lang: utterance.lang });
    if (voice) utterance.voice = voice;

    const finish = () => {
      if (utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      setPlaying(false);
    };
    utterance.onend = finish;
    utterance.onerror = finish;

    utteranceRef.current = utterance;
    synth.speak(utterance);
  }, [accent, current.talk, rate, stop, talkIndex]);

  const handleSelect = (index: number) => {
    if (answered) return;
    const isCorrect = index === currentQ.correctIndex;
    setSelectedIndex(index);
    setAnswered(true);
    setResults((prev) => [...prev, isCorrect]);
    if (!isCorrect) {
      onMiss?.({
        id: current.id,
        questionIndex: qIndex,
        question: currentQ.question,
        wrongAnswer: currentQ.options[index],
        correctAnswer: currentQ.options[currentQ.correctIndex],
      });
    }
  };

  const handleNext = () => {
    stop();
    const nextQ = qIndex + 1;
    if (nextQ < current.questions.length) {
      setQIndex(nextQ);
      setSelectedIndex(null);
      setAnswered(false);
    } else {
      setAllQuestionsAnswered(true);
      setShowScript(true);
    }
  };

  const handleNextTalk = () => {
    stop();
    const nextTalk = talkIndex + 1;
    if (nextTalk >= talks.length) {
      setFinished(true);
      onComplete?.({ correct: correctCount, total: results.length });
    } else {
      setTalkIndex(nextTalk);
      setQIndex(0);
      setSelectedIndex(null);
      setAnswered(false);
      setShowScript(false);
      setAllQuestionsAnswered(false);
      setHasPlayed(false);
    }
  };

  const handleRestart = () => {
    stop();
    setTalkIndex(0);
    setQIndex(0);
    setSelectedIndex(null);
    setAnswered(false);
    setResults([]);
    setFinished(false);
    setShowScript(false);
    setAllQuestionsAnswered(false);
    setHasPlayed(false);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      utteranceRef.current = null;
      window.speechSynthesis?.cancel();
    };
  }, []);

  // Results screen
  if (finished) {
    const scorePct = percentage(correctCount, totalQuestions);
    const barColor = scoreBarColor(scorePct);
    const emoji = scoreEmoji(scorePct);

    return (
      <div className="w-full max-w-2xl mx-auto">
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-lg p-8 sm:p-10">
          <div className="text-center mb-8">
            <p className="text-5xl mb-4">{emoji}</p>
            <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100 mb-2">Results / 結果</h2>

            <div className="inline-flex items-baseline gap-1 my-4">
              <span className="text-5xl font-bold text-indigo-600 dark:text-indigo-400">{correctCount}</span>
              <span className="text-2xl text-gray-500 dark:text-gray-400">/ {totalQuestions}</span>
            </div>

            <div className="w-full h-3 bg-gray-200 dark:bg-gray-700 rounded-full mb-2 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ease-out ${barColor}`}
                style={{ width: `${scorePct}%` }}
              />
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">{scorePct}% correct</p>
          </div>

          {/* Per-talk breakdown */}
          <div className="mb-8">
            <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-3">トーク別スコア</h3>
            <div className="space-y-2">
              {talks.map((talk, ti) => {
                const startIdx = talks
                  .slice(0, ti)
                  .reduce((sum, t) => sum + t.questions.length, 0);
                const talkResults = results.slice(startIdx, startIdx + talk.questions.length);
                const talkCorrect = talkResults.filter(Boolean).length;
                return (
                  <div key={talk.id} className="flex items-center justify-between text-sm">
                    <span className="text-gray-600 dark:text-gray-300 inline-flex items-center gap-2">
                      <span>{TYPE_ICONS[talk.type] || '\u{1F4AC}'}</span>
                      {talk.typeJa}
                      <span
                        className={`inline-block px-2 py-0.5 text-xs font-semibold rounded-full ${
                          talk.level === 'beginner'
                            ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300'
                            : talk.level === 'intermediate'
                              ? 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300'
                              : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                        }`}
                      >
                        {talk.level}
                      </span>
                    </span>
                    <span
                      className={`font-medium ${
                        talkCorrect === talk.questions.length
                          ? 'text-green-600 dark:text-green-300'
                          : talkCorrect === 0
                            ? 'text-red-600 dark:text-red-300'
                            : 'text-yellow-600 dark:text-yellow-300'
                      }`}
                    >
                      {talkCorrect} / {talk.questions.length}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="text-center">
            <button
              type="button"
              onClick={handleRestart}
              className="px-6 py-3 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 transition-colors cursor-pointer shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2"
            >
              もう一度挑戦
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 text-sm">
        <span className="text-gray-500 dark:text-gray-400 font-medium">
          Talk {talkIndex + 1} / {talks.length}
        </span>
        <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
          Score: {correctCount} / {answeredSoFar}
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full mb-6 overflow-hidden">
        <div
          className="h-full bg-indigo-500 rounded-full transition-all duration-300 ease-out"
          style={{ width: `${(answeredSoFar / totalQuestions) * 100}%` }}
        />
      </div>

      {/* Type badge + Level badge + Speed */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-full bg-purple-100 text-purple-700 border border-purple-200 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-800">
            {TYPE_ICONS[current.type] || '\u{1F4AC}'} {current.typeJa}
          </span>
          <span
            className={`inline-block px-3 py-1 text-xs font-bold rounded-full border capitalize ${
              current.level === 'beginner'
                ? 'bg-green-100 text-green-700 border-green-200 dark:bg-green-900/40 dark:text-green-300 dark:border-green-800'
                : current.level === 'intermediate'
                  ? 'bg-yellow-100 text-yellow-700 border-yellow-200 dark:bg-yellow-900/40 dark:text-yellow-300 dark:border-yellow-800'
                  : 'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-800'
            }`}
          >
            {current.level}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500 dark:text-gray-400 font-medium" htmlFor="talk-speed">速度</label>
          <select
            id="talk-speed"
            aria-label="再生速度"
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            className="min-h-[44px] min-w-[44px] text-xs border border-gray-300 dark:border-gray-600 rounded-lg px-2 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:focus-visible:outline-indigo-400"
          >
            <option value={0.6}>0.6x</option>
            <option value={0.8}>0.8x</option>
            <option value={1}>1.0x</option>
            <option value={1.2}>1.2x</option>
            <option value={1.5}>1.5x</option>
          </select>
        </div>
      </div>

      {/* Talk playback area */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-lg p-6 sm:p-8 mb-4">
        <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 font-medium mb-4">
          <Mic aria-hidden="true" className="size-4 shrink-0" />
          Talk / トーク
        </p>

        {playing && (
          <div className="mb-4 p-3 rounded-xl bg-indigo-50 border border-indigo-100 dark:bg-indigo-900/40 dark:border-indigo-800">
            <span className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">Playing...</span>
          </div>
        )}

        {!playing && !hasPlayed && (
          <p className="text-center text-sm text-gray-500 dark:text-gray-400 mb-4">
            トークを聞いて、質問に答えましょう。テキストは全問回答後に表示されます。
          </p>
        )}

        {/* Play / Replay button */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={playing ? stop : playTalk}
            className={`inline-flex min-h-[44px] items-center gap-2 px-5 py-3 rounded-xl font-semibold text-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:focus-visible:outline-indigo-400 ${
              playing
                ? 'bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-900/40 dark:text-red-300 dark:hover:bg-red-900/60'
                : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md'
            }`}
          >
            {playing ? (
              <>
                <Square aria-hidden="true" className="size-4" />
                Stop
              </>
            ) : (
              <>
                <Play aria-hidden="true" className="size-4" />
                {hasPlayed ? 'もう一度聞く' : 'Play Talk'}
              </>
            )}
          </button>
          <SpeechAccentSelect accent={accent} onChange={(next) => {
            if (playing) stop();
            setAccent(next);
          }} />
        </div>

        {/* Script (shown after all questions answered) */}
        {showScript && (
          <div className="mt-6 pt-4 border-t border-gray-100 dark:border-gray-700">
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-3 font-medium">Script / スクリプト</p>
            <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-line">
              {current.talk}
            </p>
          </div>
        )}
      </div>

      {/* Questions */}
      {!allQuestionsAnswered && (
        <>
          <div className="text-xs text-gray-500 dark:text-gray-400 mb-2 font-medium">
            Question {qIndex + 1} / {current.questions.length}
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow p-5 mb-4">
            <p className="text-base font-semibold text-gray-800 dark:text-gray-100 mb-1">{currentQ.question}</p>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{currentQ.questionJa}</p>

            <div className="space-y-2">
              {currentQ.options.map((option, index) => {
                let optionStyle =
                  'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 text-gray-700 dark:text-gray-300';

                if (answered) {
                  if (index === currentQ.correctIndex) {
                    optionStyle =
                      'bg-green-50 border-green-400 text-green-800 ring-2 ring-green-300 dark:bg-green-900/40 dark:border-green-700 dark:text-green-300 dark:ring-green-700';
                  } else if (index === selectedIndex && index !== currentQ.correctIndex) {
                    optionStyle = 'bg-red-50 border-red-400 text-red-800 ring-2 ring-red-300 dark:bg-red-900/40 dark:border-red-700 dark:text-red-300 dark:ring-red-700';
                  } else {
                    optionStyle = 'bg-gray-50 border-gray-200 text-gray-400 dark:bg-gray-900 dark:border-gray-700 dark:text-gray-500';
                  }
                }

                return (
                  <button
                    key={index}
                    type="button"
                    onClick={() => handleSelect(index)}
                    disabled={answered}
                    className={`w-full px-4 py-3 rounded-xl border-2 text-left font-medium transition-all duration-200 ${
                      answered ? 'cursor-default' : 'cursor-pointer active:scale-[0.98]'
                    } focus:outline-none focus:ring-2 focus:ring-indigo-300 ${optionStyle}`}
                  >
                    <span className="inline-flex items-center gap-3">
                      <span
                        className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-sm font-bold shrink-0 ${
                          answered && index === currentQ.correctIndex
                            ? 'bg-green-200 text-green-800 dark:bg-green-800 dark:text-green-200'
                            : answered && index === selectedIndex
                              ? 'bg-red-200 text-red-800 dark:bg-red-800 dark:text-red-200'
                              : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-300'
                        }`}
                      >
                        {answered
                          ? index === currentQ.correctIndex
                            ? '\u25CB'
                            : index === selectedIndex
                              ? '\u2715'
                              : OPTION_LABELS[index]
                          : OPTION_LABELS[index]}
                      </span>
                      <span>{option}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Explanation + Next question */}
          {answered && (
            <div className="space-y-4">
              <div
                className={`rounded-xl border p-4 ${
                  selectedIndex === currentQ.correctIndex
                    ? 'bg-green-50 border-green-200 dark:bg-green-900/40 dark:border-green-800'
                    : 'bg-red-50 border-red-200 dark:bg-red-900/40 dark:border-red-800'
                }`}
              >
                <p
                  className={`font-bold mb-2 ${
                    selectedIndex === currentQ.correctIndex ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'
                  }`}
                >
                  {selectedIndex === currentQ.correctIndex
                    ? '\u{1F389} 正解！'
                    : `\u274C 不正解。正答は (${OPTION_LABELS[currentQ.correctIndex]})`}
                </p>
                <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">{currentQ.explanation}</p>
              </div>

              <div className="text-center">
                <button
                  type="button"
                  onClick={handleNext}
                  className="px-6 py-3 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 transition-colors cursor-pointer shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2"
                >
                  {qIndex + 1 < current.questions.length
                    ? '次の質問 \u2192'
                    : 'スクリプトを見る \u2192'}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* After all questions answered: show next talk button */}
      {allQuestionsAnswered && (
        <div className="text-center mt-6">
          <button
            type="button"
            onClick={handleNextTalk}
            className="px-6 py-3 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 transition-colors cursor-pointer shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2"
          >
            {talkIndex + 1 >= talks.length ? '結果を見る' : '次のトーク \u2192'}
          </button>
        </div>
      )}
    </div>
  );
}
