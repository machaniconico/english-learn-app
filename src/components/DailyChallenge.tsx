import { useState, useEffect, useMemo, useCallback } from 'react';
import { dictionary } from '../data/dictionary';
import { sections } from '../data/sections';
import { fillInBlankSets } from '../data/toeic/fill-in-blank';
import AudioButton from './AudioButton';
import { useToday } from '../hooks/useToday';
import { useAnalytics } from '../hooks/useAnalytics';
import type { PhraseItem, Section } from '../data/types';
import { buildListeningOptions } from '../utils/listeningQuiz';
import { isDrillablePhraseSource } from '../utils/drillablePhrases';

// --- Seeded random based on date string ---
function seededRandom(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash) + seed.charCodeAt(i);
    hash |= 0;
  }
  return () => {
    hash = (hash * 1664525 + 1013904223) | 0;
    return (hash >>> 0) / 4294967296;
  };
}

function getTodayString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// --- Gather quizzable phrase items (explanation-only cards are excluded) ---
function getDrillablePhraseItems(section: Section): PhraseItem[] {
  return section.categories
    .filter(category => isDrillablePhraseSource(section.id, category.id))
    .flatMap(category => category.lessons.flatMap(lesson => lesson.items));
}

// Never falls back to explanation-only cards: an empty pool renders
// "出題できるフレーズがありません。" instead of quizzing excluded items.
function getAllPhraseItems(): PhraseItem[] {
  return sections.flatMap(getDrillablePhraseItems);
}

// --- Gather idiom items ---
function getIdiomItems(): PhraseItem[] {
  const idiomSection = sections.find(s => s.id === 'idioms');
  if (!idiomSection) return [];
  const items: PhraseItem[] = [];
  for (const category of idiomSection.categories) {
    for (const lesson of category.lessons) {
      items.push(...lesson.items);
    }
  }
  return items;
}

// --- localStorage helpers ---
function getStorageKey(date: string) {
  return `english-learn-daily-challenge-${date}`;
}

interface DailyChallengeState {
  completed: boolean[];
}

function createDefaultState(): DailyChallengeState {
  return { completed: [false, false, false, false, false] };
}

function isValidChallengeState(value: unknown): value is DailyChallengeState {
  if (!value || typeof value !== 'object') return false;

  const completed = (value as { completed?: unknown }).completed;
  return (
    Array.isArray(completed) &&
    completed.length === 5 &&
    completed.every(item => typeof item === 'boolean')
  );
}

function loadState(date: string): DailyChallengeState {
  try {
    const raw = localStorage.getItem(getStorageKey(date));
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidChallengeState(parsed)) {
        return { completed: [...parsed.completed] };
      }
    }
  } catch { /* ignore */ }
  return createDefaultState();
}

function saveState(date: string, state: DailyChallengeState) {
  try {
    localStorage.setItem(getStorageKey(date), JSON.stringify(state));
  } catch {
    // storage full or unavailable
  }
}

// --- Challenge types ---
interface WordOfTheDay {
  type: 'word';
  word: typeof dictionary[number];
}

interface FillInBlankChallenge {
  type: 'fillInBlank';
  question: {
    sentence: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  };
}

interface TranslationQuiz {
  type: 'translation';
  phrase: PhraseItem;
}

interface ListeningChallenge {
  type: 'listening';
  phrase: PhraseItem;
  options: string[];
  correctIndex: number;
}

interface IdiomOfTheDay {
  type: 'idiom';
  idiom: PhraseItem;
}

type Challenge = WordOfTheDay | FillInBlankChallenge | TranslationQuiz | ListeningChallenge | IdiomOfTheDay;

const challengeTitles = [
  'Word of the Day',
  'Fill in the Blank',
  'Translation Quiz',
  'Listening Challenge',
  'Idiom of the Day',
];

const challengeTitlesJa = [
  '今日の単語',
  '空所補充',
  '翻訳クイズ',
  'リスニング',
  '今日の慣用句',
];

const challengeIcons = ['📖', '✏️', '🔄', '🎧', '💡'];

// --- Main Component ---
interface DailyChallengeProps {
  /** 完了数(0〜5)が変わるたびに通知する。未指定なら何もしない(既定挙動は不変)。 */
  onProgressChange?: (completedCount: number) => void;
}

export default function DailyChallenge(props: DailyChallengeProps = {}) {
  const [today, isStale] = useToday(getTodayString);
  // 日付が変わったら key で作り直し、問題と回答状態をまとめて当日分にする。
  return <DailyChallengeForDate key={today} today={today} isStale={isStale} {...props} />;
}

function DailyChallengeForDate({
  today,
  isStale,
  onProgressChange,
}: DailyChallengeProps & { today: string; isStale: (date: string) => boolean }) {
  const [state, setState] = useState<DailyChallengeState>(() => loadState(today));
  const { logEvent } = useAnalytics();
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);

  // Fill-in-blank answer state
  const [fibSelected, setFibSelected] = useState<number | null>(null);
  const [fibSubmitted, setFibSubmitted] = useState(false);

  // Translation quiz state
  const [translationInput, setTranslationInput] = useState('');
  const [translationSubmitted, setTranslationSubmitted] = useState(false);

  // Listening challenge state
  const [listeningSelected, setListeningSelected] = useState<number | null>(null);
  const [listeningSubmitted, setListeningSubmitted] = useState(false);

  // Countdown
  const [countdown, setCountdown] = useState('');

  const completedCount = state.completed.filter(Boolean).length;
  const allCompleted = completedCount === 5;

  // Generate challenges deterministically based on today's date
  const challenges: Challenge[] = useMemo(() => {
    const rng = seededRandom(today);
    const allPhrases = getAllPhraseItems();
    const idiomItems = getIdiomItems();
    const allQuestions = fillInBlankSets.flatMap(s => s.questions);

    // 1. Word of the Day
    const wordIndex = Math.floor(rng() * dictionary.length);
    const word: WordOfTheDay = { type: 'word', word: dictionary[wordIndex] };

    // 2. Fill in the Blank
    const fibIndex = Math.floor(rng() * allQuestions.length);
    const fibQ = allQuestions[fibIndex];
    const fib: FillInBlankChallenge = {
      type: 'fillInBlank',
      question: {
        sentence: fibQ.sentence,
        options: [...fibQ.options],
        correctIndex: fibQ.correctIndex,
        explanation: fibQ.explanation,
      },
    };

    // 3. Translation Quiz
    const transIndex = Math.floor(rng() * allPhrases.length);
    const trans: TranslationQuiz = { type: 'translation', phrase: allPhrases[transIndex] };

    // 4. Listening Challenge
    const listenIndex = Math.floor(rng() * allPhrases.length);
    const correctPhrase = allPhrases[listenIndex];
    // Wrong options: same section first, closest in form to the correct answer
    const sameSection = correctPhrase
      ? sections.find(sec => sec.categories.some(cat => cat.lessons.some(l => l.items.some(i => i.id === correctPhrase.id))))
      : undefined;
    const drillableInSection = sameSection ? getDrillablePhraseItems(sameSection) : [];
    const sameSectionPhrases = drillableInSection.length > 0 ? drillableInSection : allPhrases;
    const { options: listeningOptions, correctIndex: correctPos } = correctPhrase
      ? buildListeningOptions(correctPhrase, sameSectionPhrases, allPhrases, rng)
      : { options: [], correctIndex: 0 };

    const listening: ListeningChallenge = {
      type: 'listening',
      phrase: correctPhrase,
      options: listeningOptions,
      correctIndex: correctPos,
    };

    // 5. Idiom of the Day
    const idiomPool = idiomItems.length > 0 ? idiomItems : allPhrases;
    const idiomIndex = Math.floor(rng() * idiomPool.length);
    const idiom: IdiomOfTheDay = { type: 'idiom', idiom: idiomPool[idiomIndex] };

    return [word, fib, trans, listening, idiom];
  }, [today]);

  // Save state whenever it changes
  useEffect(() => {
    saveState(today, state);
  }, [today, state]);

  // 完了数が変わるたび(初回マウント含む)に親へ通知する。ドリル導線の昇格表示に使う。
  useEffect(() => {
    onProgressChange?.(completedCount);
  }, [completedCount, onProgressChange]);

  // Auto-dismiss the celebration 3s after it is shown.
  // (setState here runs in a timeout callback, not synchronously during the
  // effect, so it does not trip react-hooks/set-state-in-effect.)
  useEffect(() => {
    if (!showCelebration) return;
    const timer = setTimeout(() => setShowCelebration(false), 3000);
    return () => clearTimeout(timer);
  }, [showCelebration]);

  // Countdown timer
  useEffect(() => {
    if (!allCompleted) return;

    const updateCountdown = () => {
      const now = new Date();
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const diff = tomorrow.getTime() - now.getTime();
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      setCountdown(`${hours}時間 ${minutes}分 ${seconds}秒`);
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [allCompleted]);

  const markCompleted = useCallback((index: number) => {
    if (isStale(today) || state.completed[index]) return;
    const newCompleted = [...state.completed];
    newCompleted[index] = true;
    setState({ completed: newCompleted });
    // Trigger the celebration from the completion event, not from an effect.
    // 5 件目完了の遷移時だけ記録する(完了済みの日を開き直しても記録しない)。
    if (newCompleted.every(Boolean)) {
      setShowCelebration(true);
      logEvent({ type: 'daily_challenge' });
    }
  }, [state.completed, today, isStale, logEvent]);

  const toggleExpand = (index: number) => {
    if (expandedIndex === index) {
      setExpandedIndex(null);
    } else {
      setExpandedIndex(index);
      // Reset interactive states when opening a new card
      setFibSelected(null);
      setFibSubmitted(false);
      setTranslationInput('');
      setTranslationSubmitted(false);
      setListeningSelected(null);
      setListeningSubmitted(false);
    }
  };

  // --- Render challenge content ---
  function renderChallenge(challenge: Challenge, index: number) {
    // Phrase-based cards have nothing to show when the sections hold no items at all
    const isEmpty =
      ((challenge.type === 'translation' || challenge.type === 'listening') && !challenge.phrase) ||
      (challenge.type === 'idiom' && !challenge.idiom);
    if (isEmpty) {
      return <p className="text-sm text-gray-500 dark:text-gray-400">出題できるフレーズがありません。</p>;
    }

    switch (challenge.type) {
      case 'word': {
        const { word } = challenge;
        return (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-2xl font-bold text-indigo-700 dark:text-indigo-400">{word.english}</span>
              <AudioButton text={word.english} size="sm" />
              <span className="text-sm text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded">{word.partOfSpeech}</span>
            </div>
            <p className="text-lg text-gray-700 dark:text-gray-300">{word.japanese} <span className="text-sm text-gray-600 dark:text-gray-400">({word.pronunciation})</span></p>
            <div className="bg-indigo-50 dark:bg-indigo-900/40 rounded-lg p-3 border border-indigo-100 dark:border-indigo-800">
              <div className="flex items-center gap-2">
                <AudioButton text={word.example} size="sm" />
                <p className="text-sm text-gray-800 dark:text-gray-100 italic">"{word.example}"</p>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{word.exampleJa}</p>
            </div>
            {!state.completed[index] && (
              <button
                type="button"
                onClick={() => markCompleted(index)}
                className="mt-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                覚えた！
              </button>
            )}
          </div>
        );
      }

      case 'fillInBlank': {
        const { question } = challenge;
        return (
          <div className="space-y-3">
            <p className="text-gray-800 dark:text-gray-100 font-medium">{question.sentence}</p>
            <div className="grid grid-cols-2 gap-2">
              {question.options.map((opt, i) => {
                let btnClass = 'p-2.5 rounded-lg border text-sm font-medium transition-all cursor-pointer ';
                if (fibSubmitted) {
                  if (i === question.correctIndex) {
                    btnClass += 'bg-green-100 dark:bg-green-900/40 border-green-400 dark:border-green-800 text-green-800 dark:text-green-300';
                  } else if (i === fibSelected) {
                    btnClass += 'bg-red-100 dark:bg-red-900/40 border-red-400 dark:border-red-800 text-red-800 dark:text-red-300';
                  } else {
                    btnClass += 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500';
                  }
                } else if (i === fibSelected) {
                  btnClass += 'bg-indigo-100 dark:bg-indigo-900/40 border-indigo-400 dark:border-indigo-800 text-indigo-800 dark:text-indigo-300';
                } else {
                  btnClass += 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-gray-700';
                }
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={fibSubmitted}
                    aria-pressed={i === fibSelected}
                    onClick={() => setFibSelected(i)}
                    className={btnClass}
                  >
                    {opt}
                    {fibSubmitted && i === question.correctIndex && (
                      <span className="sr-only">（正解）</span>
                    )}
                    {fibSubmitted && i === fibSelected && i !== question.correctIndex && (
                      <span className="sr-only">（あなたの回答・不正解）</span>
                    )}
                  </button>
                );
              })}
            </div>
            {fibSelected !== null && !fibSubmitted && (
              <button
                type="button"
                onClick={() => {
                  setFibSubmitted(true);
                  markCompleted(index);
                }}
                className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                回答する
              </button>
            )}
            {fibSubmitted && (
              <div role="status" aria-live="polite" className={`p-3 rounded-lg text-sm ${fibSelected === question.correctIndex ? 'bg-green-50 dark:bg-green-900/40 border border-green-200 dark:border-green-800 text-green-800 dark:text-green-300' : 'bg-amber-50 dark:bg-amber-900/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'}`}>
                {fibSelected === question.correctIndex ? '正解！ ' : '不正解... '}
                {question.explanation}
              </div>
            )}
          </div>
        );
      }

      case 'translation': {
        const { phrase } = challenge;
        const isCorrect = translationInput.trim().toLowerCase() === phrase.english.toLowerCase();
        return (
          <div className="space-y-3">
            <p className="text-gray-600 dark:text-gray-300 text-sm">次の日本語を英語に翻訳してください：</p>
            <p className="text-lg font-bold text-gray-800 dark:text-gray-100">{phrase.japanese}</p>
            <input
              type="text"
              value={translationInput}
              onChange={(e) => setTranslationInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && translationInput.trim() && !translationSubmitted) {
                  setTranslationSubmitted(true);
                  markCompleted(index);
                }
              }}
              disabled={translationSubmitted}
              aria-label="英語の訳を入力"
              placeholder="英語を入力..."
              className="w-full p-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-transparent disabled:bg-gray-50 dark:disabled:bg-gray-900"
            />
            {translationInput.trim() && !translationSubmitted && (
              <button
                type="button"
                onClick={() => {
                  setTranslationSubmitted(true);
                  markCompleted(index);
                }}
                className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                回答する
              </button>
            )}
            {translationSubmitted && (
              <div role="status" aria-live="polite" className="space-y-2">
                <div className={`p-3 rounded-lg text-sm ${isCorrect ? 'bg-green-50 dark:bg-green-900/40 border border-green-200 dark:border-green-800 text-green-800 dark:text-green-300' : 'bg-amber-50 dark:bg-amber-900/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'}`}>
                  {isCorrect ? '正解！' : (
                    <>
                      <p>正解: <span className="font-bold">{phrase.english}</span></p>
                      <p className="mt-1">あなたの回答: {translationInput}</p>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <AudioButton text={phrase.english} size="sm" />
                  <span className="text-sm text-gray-500 dark:text-gray-400">{phrase.pronunciation}</span>
                </div>
              </div>
            )}
          </div>
        );
      }

      case 'listening': {
        const { phrase, options, correctIndex } = challenge;
        return (
          <div className="space-y-3">
            <p className="text-gray-600 dark:text-gray-300 text-sm">音声を聞いて、正しい日本語訳を選んでください：</p>
            <div className="flex items-center gap-3 bg-indigo-50 dark:bg-indigo-900/40 p-3 rounded-lg">
              <AudioButton text={phrase.english} size="lg" />
              <span className="text-sm text-gray-500 dark:text-gray-400">音声を再生</span>
            </div>
            <div className="space-y-2">
              {options.map((opt, i) => {
                let btnClass = 'w-full text-left p-3 rounded-lg border text-sm font-medium transition-all cursor-pointer ';
                if (listeningSubmitted) {
                  if (i === correctIndex) {
                    btnClass += 'bg-green-100 dark:bg-green-900/40 border-green-400 dark:border-green-800 text-green-800 dark:text-green-300';
                  } else if (i === listeningSelected) {
                    btnClass += 'bg-red-100 dark:bg-red-900/40 border-red-400 dark:border-red-800 text-red-800 dark:text-red-300';
                  } else {
                    btnClass += 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500';
                  }
                } else if (i === listeningSelected) {
                  btnClass += 'bg-indigo-100 dark:bg-indigo-900/40 border-indigo-400 dark:border-indigo-800 text-indigo-800 dark:text-indigo-300';
                } else {
                  btnClass += 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-gray-700';
                }
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={listeningSubmitted}
                    aria-pressed={i === listeningSelected}
                    onClick={() => setListeningSelected(i)}
                    className={btnClass}
                  >
                    {opt}
                    {listeningSubmitted && i === correctIndex && (
                      <span className="sr-only">（正解）</span>
                    )}
                    {listeningSubmitted && i === listeningSelected && i !== correctIndex && (
                      <span className="sr-only">（あなたの回答・不正解）</span>
                    )}
                  </button>
                );
              })}
            </div>
            {listeningSelected !== null && !listeningSubmitted && (
              <button
                type="button"
                onClick={() => {
                  setListeningSubmitted(true);
                  markCompleted(index);
                }}
                className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                回答する
              </button>
            )}
            {listeningSubmitted && (
              <div role="status" aria-live="polite" className={`p-3 rounded-lg text-sm ${listeningSelected === correctIndex ? 'bg-green-50 dark:bg-green-900/40 border border-green-200 dark:border-green-800 text-green-800 dark:text-green-300' : 'bg-amber-50 dark:bg-amber-900/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'}`}>
                {listeningSelected === correctIndex ? '正解！' : `不正解... 正解は「${options[correctIndex]}」`}
                <p className="mt-1 text-gray-600 dark:text-gray-300">英語: <span className="font-medium">{phrase.english}</span></p>
              </div>
            )}
          </div>
        );
      }

      case 'idiom': {
        const { idiom } = challenge;
        return (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-xl font-bold text-amber-700 dark:text-amber-300">{idiom.english}</span>
              <AudioButton text={idiom.english} size="sm" />
            </div>
            <p className="text-lg text-gray-700 dark:text-gray-300">{idiom.japanese}</p>
            {idiom.pronunciation && (
              <p className="text-sm text-gray-500 dark:text-gray-400">{idiom.pronunciation}</p>
            )}
            {idiom.example && (
              <div className="bg-amber-50 dark:bg-amber-900/40 rounded-lg p-3 border border-amber-100 dark:border-amber-800">
                <div className="flex items-center gap-2">
                  <AudioButton text={idiom.example} size="sm" />
                  <p className="text-sm text-gray-800 dark:text-gray-100 italic">"{idiom.example}"</p>
                </div>
                {idiom.exampleJa && (
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{idiom.exampleJa}</p>
                )}
              </div>
            )}
            {!state.completed[index] && (
              <button
                type="button"
                onClick={() => markCompleted(index)}
                className="mt-2 px-4 py-2 bg-amber-600 text-white text-sm font-medium rounded-lg hover:bg-amber-700 transition-colors cursor-pointer"
              >
                覚えた！
              </button>
            )}
          </div>
        );
      }
    }
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="text-center">
        <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">{today}</p>
        <h2 className="text-2xl font-extrabold text-gray-900 dark:text-gray-100 mt-1">Daily Challenge</h2>
        <div className="mt-2 inline-flex items-center gap-2 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 px-3 py-1.5 rounded-full text-sm font-bold">
          <span>{completedCount}/5 完了</span>
          {allCompleted && <span className="text-green-600 dark:text-green-400">✓</span>}
        </div>
      </div>

      {/* Celebration */}
      {showCelebration && (
        <div role="status" aria-live="polite" className="text-center py-4 animate-bounce">
          <p className="text-4xl mb-2">🎉</p>
          <p className="text-lg font-bold text-indigo-700 dark:text-indigo-400">全チャレンジ完了！</p>
          <p className="text-sm text-gray-500 dark:text-gray-400">素晴らしい！明日も頑張りましょう！</p>
        </div>
      )}

      {/* Countdown (shown when all completed) */}
      {allCompleted && !showCelebration && countdown && (
        <div className="text-center bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-indigo-900/40 dark:to-purple-900/40 rounded-xl p-4 border border-indigo-200 dark:border-indigo-800">
          <p className="text-sm text-gray-500 dark:text-gray-400">明日のチャレンジまで</p>
          <p className="text-lg font-bold text-indigo-700 dark:text-indigo-400 mt-1">{countdown}</p>
        </div>
      )}

      {/* Challenge Cards */}
      <div className="space-y-3">
        {challenges.map((challenge, index) => {
          const isExpanded = expandedIndex === index;
          const isCompleted = state.completed[index];

          return (
            <div
              key={index}
              className={`rounded-xl border transition-all duration-200 overflow-hidden ${
                isCompleted
                  ? 'border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-900/40'
                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-indigo-200 dark:hover:border-indigo-700'
              }`}
            >
              {/* Card Header (clickable) */}
              <button
                type="button"
                onClick={() => toggleExpand(index)}
                className="w-full flex items-center gap-3 p-4 text-left cursor-pointer"
              >
                <span className="text-2xl shrink-0">{challengeIcons[index]}</span>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-gray-900 dark:text-gray-100 text-sm">{challengeTitles[index]}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{challengeTitlesJa[index]}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isCompleted && (
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-green-500 dark:bg-green-600 text-white text-xs">
                      ✓
                    </span>
                  )}
                  <span className={`text-gray-400 dark:text-gray-500 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}>
                    ▼
                  </span>
                </div>
              </button>

              {/* Expanded Content */}
              {isExpanded && (
                <div className="px-4 pb-4 border-t border-gray-100 dark:border-gray-700 pt-3">
                  {renderChallenge(challenge, index)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
