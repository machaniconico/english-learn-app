import { useCallback, useEffect, useRef, useState } from 'react';
import { MessagesSquare, Play, Square } from 'lucide-react';
import SpeechAccentSelect from './SpeechAccentSelect';
import type { Part3Question } from '../data/types';
import { useSpeechAccent } from '../hooks/useSpeechAccent';
import { percentage, scoreBarColor, scoreEmoji } from '../utils/quizScoreDisplay';
import { assignConversationVoices, ENGLISH_ACCENTS } from '../utils/speechVoice';

export interface Part3MissInfo {
  /** 会話 / トークの id */
  id: string;
  /** 会話 / トーク内の設問 index */
  questionIndex: number;
  question: string;
  wrongAnswer: string;
  correctAnswer: string;
}

interface ConversationListeningProps {
  conversations: Part3Question[];
  onComplete?: (result: { correct: number; total: number }) => void;
  onMiss?: (miss: Part3MissInfo) => void;
}

const OPTION_LABELS = ['A', 'B', 'C', 'D'] as const;

export default function ConversationListening({ conversations, onComplete, onMiss }: ConversationListeningProps) {
  const { accent, setAccent } = useSpeechAccent();
  const [convIndex, setConvIndex] = useState(0);
  const [qIndex, setQIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const [results, setResults] = useState<boolean[]>([]);
  const [finished, setFinished] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playingLine, setPlayingLine] = useState<number | null>(null);
  const [showScript, setShowScript] = useState(false);
  const [allQuestionsAnswered, setAllQuestionsAnswered] = useState(false);
  const [rate, setRate] = useState(1);
  const [hasPlayed, setHasPlayed] = useState(false);

  // 再生の世代と行間タイマー。stop() で世代を進めると古い連鎖は何もしない。
  const sequenceRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const current = conversations[convIndex];
  const currentQ = current.questions[qIndex];
  const correctCount = results.filter(Boolean).length;
  const totalQuestions = conversations.reduce((sum, c) => sum + c.questions.length, 0);

  const answeredSoFar = results.length;

  const cancelSequence = useCallback(() => {
    sequenceRef.current += 1;
    if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
    timeoutRef.current = null;
  }, []);

  const stop = useCallback(() => {
    cancelSequence();
    window.speechSynthesis?.cancel();
    setPlaying(false);
    setPlayingLine(null);
  }, [cancelSequence]);

  const playConversation = useCallback(() => {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;

    stop();
    const sequence = sequenceRef.current;
    setPlaying(true);
    setHasPlayed(true);

    const lines = current.conversation;
    const assignments = assignConversationVoices(lines.map((line) => line.speaker), synth.getVoices(), accent);
    let idx = 0;

    const playNext = () => {
      if (sequence !== sequenceRef.current) return;
      if (idx >= lines.length) {
        setPlaying(false);
        setPlayingLine(null);
        return;
      }
      const lineIdx = idx;
      idx++;
      setPlayingLine(lineIdx);
      const line = lines[lineIdx];
      const { lang, pitch, voice } = assignments.get(line.speaker)!;
      const utterance = new SpeechSynthesisUtterance(line.text);
      utterance.lang = lang;
      utterance.rate = rate;
      utterance.pitch = pitch;
      if (voice) utterance.voice = voice;

      const finishLine = () => {
        if (sequence !== sequenceRef.current) return;
        setPlayingLine(null);
        timeoutRef.current = setTimeout(playNext, 500);
      };
      utterance.onend = finishLine;
      utterance.onerror = finishLine;
      synth.speak(utterance);
    };

    playNext();
  }, [accent, current.conversation, rate, stop]);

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

  const handleNextConversation = () => {
    stop();
    const nextConv = convIndex + 1;
    if (nextConv >= conversations.length) {
      setFinished(true);
      onComplete?.({ correct: correctCount, total: results.length });
    } else {
      setConvIndex(nextConv);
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
    setConvIndex(0);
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
      cancelSequence();
      window.speechSynthesis?.cancel();
    };
  }, [cancelSequence]);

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

          {/* Per-conversation breakdown */}
          <div className="mb-8">
            <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-3">会話別スコア</h3>
            <div className="space-y-2">
              {conversations.map((conv, ci) => {
                const startIdx = conversations
                  .slice(0, ci)
                  .reduce((sum, c) => sum + c.questions.length, 0);
                const convResults = results.slice(startIdx, startIdx + conv.questions.length);
                const convCorrect = convResults.filter(Boolean).length;
                return (
                  <div key={conv.id} className="flex items-center justify-between text-sm">
                    <span className="text-gray-600 dark:text-gray-300">
                      Conv {ci + 1}
                      <span
                        className={`ml-2 inline-block px-2 py-0.5 text-xs font-semibold rounded-full ${
                          conv.level === 'beginner'
                            ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300'
                            : conv.level === 'intermediate'
                              ? 'bg-yellow-100 dark:bg-yellow-900/40 text-yellow-700 dark:text-yellow-300'
                              : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                        }`}
                      >
                        {conv.level}
                      </span>
                    </span>
                    <span
                      className={`font-medium ${
                        convCorrect === conv.questions.length
                          ? 'text-green-600 dark:text-green-400'
                          : convCorrect === 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-yellow-600 dark:text-yellow-400'
                      }`}
                    >
                      {convCorrect} / {conv.questions.length}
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

  const scriptVoices = showScript
    ? assignConversationVoices(current.conversation.map((line) => line.speaker), [], accent)
    : undefined;

  return (
    <div className="w-full max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 text-sm">
        <span className="text-gray-500 dark:text-gray-400 font-medium">
          Conversation {convIndex + 1} / {conversations.length}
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

      {/* Level badge */}
      <div className="flex items-center justify-between mb-4">
        <span
          className={`inline-block px-3 py-1 text-xs font-bold rounded-full border capitalize ${
            current.level === 'beginner'
              ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 border-green-200 dark:border-green-800'
              : current.level === 'intermediate'
                ? 'bg-yellow-100 dark:bg-yellow-900/40 text-yellow-700 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800'
                : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
          }`}
        >
          {current.level}
        </span>
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500 dark:text-gray-400 font-medium" htmlFor="conv-speed">速度</label>
          <select
            id="conv-speed"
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

      {/* Conversation playback area */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-lg p-6 sm:p-8 mb-4">
        <div className="flex items-center justify-between mb-4">
          <p className="inline-flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 font-medium">
            <MessagesSquare aria-hidden="true" className="size-4 shrink-0" />
            Conversation / 会話
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {current.conversation.length} lines
          </p>
        </div>

        {/* Speaker indicators during playback */}
        {playing && playingLine !== null && (
          <div className="mb-4 p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-900">
            <span className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
              {current.conversation[playingLine].speaker}:
            </span>
            <span className="text-sm text-indigo-600 dark:text-indigo-400 ml-2">Speaking...</span>
          </div>
        )}

        {!playing && !hasPlayed && (
          <p className="text-center text-sm text-gray-500 dark:text-gray-400 mb-4">
            会話を聞いて、質問に答えましょう。テキストは全問回答後に表示されます。
          </p>
        )}

        {/* Play / Replay button */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={playing ? stop : playConversation}
            className={`inline-flex min-h-[44px] items-center gap-2 px-5 py-3 rounded-xl font-semibold text-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:focus-visible:outline-indigo-400 ${
              playing
                ? 'bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-900/70'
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
                {hasPlayed ? 'もう一度聞く' : 'Play Conversation'}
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
            <div className="space-y-2">
              {current.conversation.map((line, i) => (
                <div key={i} className="flex gap-2">
                  <span
                    className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${
                      line.speaker.toLowerCase().includes('woman') ||
                      line.speaker.toLowerCase().includes('female') ||
                      line.speaker === 'Speaker 2'
                        ? 'bg-pink-100 dark:bg-pink-900/40 text-pink-700 dark:text-pink-300'
                        : 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300'
                    }`}
                  >
                    {line.speaker}
                    <span className="ml-1 rounded bg-white/70 px-1 dark:bg-gray-900/60">
                      {ENGLISH_ACCENTS.find(({ id }) => id === scriptVoices?.get(line.speaker)?.lang)?.shortLabel}
                    </span>
                  </span>
                  <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">{line.text}</p>
                </div>
              ))}
            </div>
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
                  'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-gray-700 dark:text-gray-200';

                if (answered) {
                  if (index === currentQ.correctIndex) {
                    optionStyle =
                      'bg-green-50 dark:bg-green-900/30 border-green-400 dark:border-green-600 text-green-800 dark:text-green-200 ring-2 ring-green-300 dark:ring-green-700';
                  } else if (index === selectedIndex && index !== currentQ.correctIndex) {
                    optionStyle = 'bg-red-50 dark:bg-red-900/30 border-red-400 dark:border-red-600 text-red-800 dark:text-red-200 ring-2 ring-red-300 dark:ring-red-700';
                  } else {
                    optionStyle = 'bg-gray-50 dark:bg-gray-900/50 border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500';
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
                            ? 'bg-green-200 dark:bg-green-800 text-green-800 dark:text-green-100'
                            : answered && index === selectedIndex
                              ? 'bg-red-200 dark:bg-red-800 text-red-800 dark:text-red-100'
                              : 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300'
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
                    ? 'bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-800'
                    : 'bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-800'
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

      {/* After all questions answered: show next conversation button */}
      {allQuestionsAnswered && (
        <div className="text-center mt-6">
          <button
            type="button"
            onClick={handleNextConversation}
            className="px-6 py-3 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 transition-colors cursor-pointer shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2"
          >
            {convIndex + 1 >= conversations.length
              ? '結果を見る'
              : '次の会話 \u2192'}
          </button>
        </div>
      )}
    </div>
  );
}
