import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Lightbulb, MessageCircle, Mic, RotateCcw, Volume2 } from 'lucide-react';
import ContentLoading from '../components/ContentLoading';
import SpeechAccentSelect from '../components/SpeechAccentSelect';
import { useActivityTimer } from '../hooks/useActivityTimer';
import { useExerciseRecorder, weakPointId } from '../hooks/useExerciseRecorder';
import { useLastActivity } from '../hooks/useLastActivity';
import { useAllSections } from '../hooks/useSection';
import { useSpacedRepetition } from '../hooks/useSpacedRepetition';
import { useSpeechAccent } from '../hooks/useSpeechAccent';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import { shuffleArray } from '../utils/array';
import {
  isModifiedOrComposing,
  isNativeActivation,
  isSpaceKey,
  shouldIgnoreShortcutTarget,
} from '../utils/drillShortcuts';
import {
  buildCompositionPool,
  getFirstWordsHint,
  ratingToSrsQuality,
  summarizeCompositionSession,
  type CompositionItem,
  type CompositionRating,
  type CompositionSource,
} from '../utils/instantComposition';
import { scorePronunciation } from '../utils/pronunciationScore';

const activity = 'instant-composition';
const title = '瞬間英作文';
const sources: Record<CompositionSource, string> = {
  'all-phrases': 'すべてのフレーズ',
  daily: '日常・旅行',
  business: 'ビジネス',
  idioms: 'イディオム',
  'weak-points': '弱点',
};
const ratingOptions = [
  { rating: 'good', key: '3', label: '言えた', color: 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:hover:bg-emerald-900' },
  { rating: 'hard', key: '2', label: '怪しい', color: 'bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:hover:bg-amber-900' },
  { rating: 'again', key: '1', label: '言えない', color: 'bg-rose-100 text-rose-900 hover:bg-rose-200 dark:bg-rose-950 dark:text-rose-200 dark:hover:bg-rose-900' },
] as const;

const card = 'rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6';
const muted = 'text-sm text-gray-600 dark:text-gray-300';
const control = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-indigo-400 dark:focus-visible:ring-offset-gray-800';
const primary = `${control} bg-indigo-600 text-white hover:bg-indigo-700 active:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50`;
const secondary = `${control} border border-gray-300 bg-white text-gray-800 hover:bg-gray-100 active:bg-gray-200 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700`;
const selected = `${control} border border-indigo-500 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 dark:border-indigo-400 dark:bg-indigo-950 dark:text-indigo-200 dark:hover:bg-indigo-900`;

type Phase = 'setup' | 'play' | 'result';

interface QuestionProps {
  item: CompositionItem;
  index: number;
  total: number;
  seconds: number;
  autoSpeak: boolean;
  onRate: (rating: CompositionRating, transcript: string) => void;
}

function CompositionQuestion({ item, index, total, seconds, autoSpeak, onRate }: QuestionProps) {
  const [revealed, setRevealed] = useState(false);
  const [hint, setHint] = useState(false);
  const [remaining, setRemaining] = useState(seconds);
  const [micError, setMicError] = useState(false);
  const generation = useRef(0);
  const revealedRef = useRef(false);
  const ratedRef = useRef(false);
  const promptRef = useRef<HTMLHeadingElement>(null);
  const answerRef = useRef<HTMLHeadingElement>(null);
  const { speak, stop, speaking } = useSpeechSynthesis();
  const { supported, listening, transcript, startListening, stopListening } = useSpeechRecognition(true);

  function reveal() {
    if (revealedRef.current) return;
    revealedRef.current = true;
    generation.current += 1;
    if (listening) stopListening();
    setRevealed(true);
    if (autoSpeak) speak(item.english);
  }

  function rate(rating: CompositionRating) {
    if (!revealedRef.current || ratedRef.current) return;
    ratedRef.current = true;
    onRate(rating, transcript);
  }

  const revealOnTimeout = useEffectEvent(reveal);
  useEffect(() => {
    if (seconds === 0 || revealed) return;
    const currentGeneration = ++generation.current;
    const deadline = Date.now() + seconds * 1000;
    const timer = window.setInterval(() => {
      if (generation.current !== currentGeneration) return;
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0) revealOnTimeout();
    }, 250);

    return () => {
      generation.current += 1;
      window.clearInterval(timer);
    };
  }, [seconds, revealed]);

  useEffect(() => {
    (revealed ? answerRef : promptRef).current?.focus();
  }, [revealed]);

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented || isModifiedOrComposing(event) || event.keyCode === 229 ||
      event.shiftKey || event.repeat || shouldIgnoreShortcutTarget(event.target)
    ) return;

    const target = event.target;
    if (target instanceof Element && target.closest('[role="textbox"], [role="dialog"], dialog')) return;

    if (!revealed && isSpaceKey(event)) {
      if (isNativeActivation(event)) return;
      event.preventDefault();
      reveal();
    } else if (revealed) {
      const option = ratingOptions.find(({ key }) => key === event.key);
      if (!option) return;
      event.preventDefault();
      rate(option.rating);
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleShortcut(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  function toggleRecognition() {
    setMicError(false);
    if (listening) {
      stopListening();
      return;
    }
    try {
      startListening();
    } catch {
      stopListening();
      setMicError(true);
    }
  }

  return (
    <section className={card} aria-label="英作文の問題">
      <div className={`flex justify-between gap-3 ${muted}`}>
        <span>{item.category}</span>
        <span className="shrink-0 tabular-nums">{index + 1} / {total}</span>
      </div>
      <h2 ref={promptRef} tabIndex={-1} className="mt-3 text-xl font-bold leading-relaxed sm:text-2xl">
        <span className="sr-only">{index + 1}問目 </span>{item.japanese}
      </h2>

      {!revealed && seconds > 0 && (
        <div className="mt-4">
          <p className={`mb-1.5 tabular-nums ${muted}`}>残り {remaining} 秒</p>
          <div
            role="progressbar" aria-label="思考タイマー" aria-valuemin={0} aria-valuemax={seconds}
            aria-valuenow={remaining} aria-valuetext={`残り ${remaining} 秒`}
            className="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"
          >
            <div className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400" style={{ width: `${remaining / seconds * 100}%` }} />
          </div>
        </div>
      )}

      {!revealed && (
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className={primary} onClick={reveal} aria-keyshortcuts="Space">
            答えを見る <kbd aria-hidden="true" className="hidden text-xs sm:inline">Space</kbd>
          </button>
          <button type="button" className={hint ? selected : secondary} aria-pressed={hint} onClick={() => setHint(!hint)}>
            <Lightbulb size={16} aria-hidden="true" /> ヒント
          </button>
          {supported && (
            <button type="button" className={listening ? selected : secondary} aria-pressed={listening} onClick={toggleRecognition}>
              <Mic size={16} aria-hidden="true" /> 声でチェック
            </button>
          )}
        </div>
      )}

      <div aria-live="polite" className={muted}>
        {hint && !revealed && <p lang="en" className="mt-3">{getFirstWordsHint(item.english)}</p>}
        {listening && !revealed && <p className="mt-3">聞き取り中…</p>}
        {micError && !revealed && <p className="mt-3">音声認識を開始できませんでした。</p>}
        {transcript && (
          <p className="mt-3">
            認識結果 <span lang="en">{transcript}</span>
            <span className="block">単語の一致度（目安） {scorePronunciation(item.english, transcript).score}%</span>
          </p>
        )}
      </div>

      {revealed && (
        <div className="mt-5 border-t border-gray-200 pt-4 dark:border-gray-700">
          <div className="flex items-start justify-between gap-3">
            <h3 ref={answerRef} tabIndex={-1} lang="en" className="min-w-0 wrap-break-word text-xl font-bold leading-relaxed sm:text-2xl">
              {item.english}
            </h3>
            <button
              type="button" className={`${secondary} shrink-0`} aria-label={speaking ? '音声を停止' : '音声を再生'}
              onClick={() => speaking ? stop() : speak(item.english)}
            >
              <Volume2 size={18} aria-hidden="true" />
            </button>
          </div>
          {item.tip && <p className={`mt-3 whitespace-pre-line leading-relaxed ${muted}`}>{item.tip}</p>}
          <fieldset className="mt-5">
            <legend className="mb-2 text-sm font-semibold">どのくらい言えましたか？</legend>
            <div className="flex flex-wrap gap-2">
              {ratingOptions.map(({ rating, key, label, color }) => (
                <button key={rating} type="button" className={`${control} ${color}`} onClick={() => rate(rating)} aria-keyshortcuts={key}>
                  {label} <kbd aria-hidden="true" className="text-xs">{key}</kbd>
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </section>
  );
}

export default function InstantCompositionPage() {
  const sections = useAllSections();
  const { record } = useLastActivity();
  const { accent, setAccent } = useSpeechAccent();
  const { addCard, reviewCard } = useSpacedRepetition();
  const [phase, setPhase] = useState<Phase>('setup');
  const [source, setSource] = useState<CompositionSource>('all-phrases');
  const [count, setCount] = useState(10);
  const [seconds, setSeconds] = useState(0);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [items, setItems] = useState<CompositionItem[]>([]);
  const [ratings, setRatings] = useState<CompositionRating[]>([]);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const sourceRef = useRef<HTMLSelectElement>(null);
  const { recordComplete, recordMiss, weakPoints } = useExerciseRecorder({
    setId: activity,
    event: { type: 'quiz_complete', category: activity },
  });

  useActivityTimer(activity, phase === 'play');
  useEffect(() => record({ path: '/instant-composition', label: title }), [record]);
  useEffect(() => {
    if (phase === 'result') resultRef.current?.focus();
    if (phase === 'setup' && ratings.length > 0) sourceRef.current?.focus();
  }, [phase, ratings.length]);

  const pool = useMemo(() => buildCompositionPool(sections ?? [], source, weakPoints), [sections, source, weakPoints]);
  const current = items[ratings.length];

  function startSession(questions: CompositionItem[]) {
    if (questions.length === 0) return;
    setItems(questions);
    setRatings([]);
    setPhase('play');
  }

  function startFresh() {
    startSession(shuffleArray(pool).slice(0, count));
  }

  function handleRating(rating: CompositionRating, transcript: string) {
    const section = sections?.find(({ id }) => id === current.sectionId);
    const category = section?.categories.find(({ titleJa }) => titleJa === current.category);
    const lesson = category?.lessons.find(({ items }) => items.some(({ id }) => id === current.id));
    const phrase = lesson?.items.find(({ id }) => id === current.id);
    addCard({
      id: current.id,
      english: current.english,
      japanese: current.japanese,
      pronunciation: phrase?.pronunciation ?? '',
      source: section && category && lesson ? `${section.id}/${category.id}/${lesson.id}` : activity,
    });
    reviewCard(current.id, ratingToSrsQuality(rating));

    if (rating === 'again') {
      recordMiss({
        id: weakPointId(activity, current.sectionId, current.id),
        type: activity,
        question: current,
        wrongAnswer: transcript || '言えなかった',
        correctAnswer: current.english,
      });
    }

    const next = [...ratings, rating];
    setRatings(next);
    if (next.length === items.length) {
      const { total, good, scorePct } = summarizeCompositionSession(next);
      recordComplete({ correct: good, total, scorePct });
      setPhase('result');
    }
  }

  const summary = summarizeCompositionSession(ratings);
  const missed = items.filter((_, index) => ratings[index] === 'again');

  return (
    <div className="mx-auto max-w-2xl text-gray-900 dark:text-gray-100">
      <header className="mb-5 flex items-center gap-3">
        <MessageCircle size={26} className="shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
      </header>

      {phase === 'setup' && (
        <section className={card} aria-label="出題設定">
          <p className="mb-5 leading-relaxed">日本語を見て、すぐに英語で言ってみましょう。</p>
          <div className="space-y-5">
            <div>
              <label htmlFor="composition-source" className="mb-2 block text-sm font-semibold">出題ソース</label>
              <select
                ref={sourceRef} id="composition-source" className={`${secondary} max-w-full scheme-light dark:scheme-dark`} value={source}
                onChange={(event) => setSource(event.target.value as CompositionSource)}
              >
                {Object.entries(sources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>

            <fieldset>
              <legend className="mb-2 text-sm font-semibold">問題数</legend>
              <div className="flex flex-wrap gap-2">
                {[5, 10, 20].map((size) => (
                  <button key={size} type="button" aria-pressed={count === size} className={count === size ? selected : secondary} onClick={() => setCount(size)}>
                    {size}問
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-sm font-semibold">思考タイマー</legend>
              <div className="flex flex-wrap gap-2">
                {[0, 3, 5, 8].map((time) => (
                  <button key={time} type="button" aria-pressed={seconds === time} className={seconds === time ? selected : secondary} onClick={() => setSeconds(time)}>
                    {time === 0 ? 'オフ' : `${time}秒`}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center gap-3">
              <button type="button" aria-pressed={autoSpeak} className={autoSpeak ? selected : secondary} onClick={() => setAutoSpeak(!autoSpeak)}>
                <Volume2 size={16} aria-hidden="true" /> 答えの自動再生
                <span aria-hidden="true" className="text-xs">{autoSpeak ? 'ON' : 'OFF'}</span>
              </button>
              <SpeechAccentSelect accent={accent} onChange={setAccent} />
            </div>
          </div>

          <div className="mt-5 min-h-6" aria-live="polite">
            {sections === undefined ? <ContentLoading /> : (
              <p className={muted}>
                {pool.length === 0
                  ? source === 'weak-points'
                    ? '英作文に使える弱点がありません。ほかの出題ソースを選んでください。'
                    : '出題できるフレーズがありません。ほかの出題ソースを選んでください。'
                  : `${Math.min(count, pool.length)}問出題（対象 ${pool.length}件）`}
              </p>
            )}
          </div>
          <button type="button" className={`${primary} mt-3`} disabled={pool.length === 0} onClick={startFresh}>練習を始める</button>
        </section>
      )}

      {phase === 'play' && current && (
        <CompositionQuestion
          key={ratings.length} item={current} index={ratings.length} total={items.length}
          seconds={seconds} autoSpeak={autoSpeak} onRate={handleRating}
        />
      )}

      {phase === 'result' && (
        <section className={card} aria-labelledby="composition-result">
          <h2 ref={resultRef} tabIndex={-1} id="composition-result" className="text-xl font-bold">練習結果</h2>
          <p className="mt-3 text-2xl font-bold tabular-nums">{summary.scorePct}% <span className={muted}>スコア</span></p>
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            {ratingOptions.map(({ rating, label }) => (
              <div key={rating} className="flex items-baseline gap-2">
                <dt className={muted}>{label}</dt>
                <dd className="font-semibold tabular-nums">{summary[rating]}問</dd>
              </div>
            ))}
          </dl>
          {summary.hard + summary.again > 0 && (
            <div className="mt-5 border-t border-gray-200 pt-4 dark:border-gray-700">
              <h3 className="font-bold">復習したい問題</h3>
              <ul className="mt-2 divide-y divide-gray-200 dark:divide-gray-700">
                {items.map((item, index) => {
                  const rating = ratings[index];
                  if (rating === 'good') return null;
                  return (
                    <li key={index} className="py-2">
                      <p>{item.japanese} <span className={muted}>（{rating === 'hard' ? '怪しい' : '言えない'}）</span></p>
                      <p lang="en" className="font-semibold">{item.english}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            {missed.length > 0 && (
              <button type="button" className={primary} onClick={() => startSession(missed)}>言えなかった問題だけ再挑戦</button>
            )}
            <button type="button" className={missed.length > 0 ? secondary : primary} onClick={startFresh}>
              <RotateCcw size={16} aria-hidden="true" /> もう一度
            </button>
            <button type="button" className={secondary} onClick={() => setPhase('setup')}>設定に戻る</button>
          </div>
        </section>
      )}
    </div>
  );
}
