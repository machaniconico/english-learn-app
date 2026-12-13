import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Brain, Check, CircleCheck, Clock, Headphones, Layers, Mic, SkipForward, Volume2 } from 'lucide-react';
import SpeechAccentSelect from '../components/SpeechAccentSelect';
import { loadAllSections } from '../data/sectionContent';
import type { Section } from '../data/types';
import { useActivityTimer } from '../hooks/useActivityTimer';
import { useDrillMistakes } from '../hooks/useDrillMistakes';
import { useExerciseRecorder } from '../hooks/useExerciseRecorder';
import { useLastActivity } from '../hooks/useLastActivity';
import { useSpacedRepetition } from '../hooks/useSpacedRepetition';
import { useSpeechAccent } from '../hooks/useSpeechAccent';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import { useToday } from '../hooks/useToday';
import { useUserLevel } from '../hooks/useUserLevel';
import { useWeakPoints } from '../hooks/useWeakPoints';
import { getTodayString } from '../utils/dailyQuizSelect';
import {
  buildDailyCoursePlan, loadDailyCourseCompletion, saveDailyCourseCompletion, summarizeDailyCourse,
  type DailyCourseCard, type DailyCourseChoice, type DailyCourseFinish,
  type DailyCoursePlan, type DailyCourseStageResult,
} from '../utils/dailyCourse';
import { ratingToSrsQuality, type CompositionRating } from '../utils/instantComposition';

const activity = 'daily-course';
const title = 'おまかせ10分コース';
const stageIcons = [Layers, Brain, Mic];
const finishModes = [
  { id: 'listening', label: 'リスニング', icon: Headphones },
  { id: 'composition', label: '瞬間英作文', icon: Mic },
] as const;
const ratings = [
  { id: 'good', label: '言えた' },
  { id: 'hard', label: '怪しい' },
  { id: 'again', label: '言えない' },
] as const;

const control = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:focus-visible:outline-indigo-400';
const primary = `${control} bg-indigo-600 text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50`;
const secondary = `${control} border border-gray-300 bg-white text-gray-800 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700`;
const panel = 'rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6';
const muted = 'text-sm text-gray-600 dark:text-gray-300';

type Completion = ReturnType<typeof summarizeDailyCourse>;
type Phase =
  | { phase: 'overview' }
  | { phase: 'playing'; plan: DailyCoursePlan }
  | { phase: 'summary'; plan: DailyCoursePlan; summary: Completion; saved: boolean };

export default function DailyCoursePage() {
  const [session, setSession] = useState<Phase>({ phase: 'overview' });
  const [finish, setFinish] = useState<DailyCourseFinish>('listening');
  const [content, setContent] = useState<Section[] | 'error' | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [completedDate, setCompletedDate] = useState<string | null>(null);
  const [today] = useToday(getTodayString);
  const finishedRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const overviewRef = useRef<HTMLHeadingElement>(null);
  const { cards, reviewCard } = useSpacedRepetition();
  const { weakPoints, markReviewed, addWeakPoint } = useWeakPoints();
  const { mistakes, addMistake, reviewMistake } = useDrillMistakes();
  const { level } = useUserLevel();
  const { record } = useLastActivity();
  const { recordComplete } = useExerciseRecorder({
    setId: activity,
    event: { type: 'quiz_complete', category: activity },
  });
  useActivityTimer(activity, session.phase === 'playing');

  useEffect(() => {
    let active = true;
    loadAllSections().then(
      (sections) => { if (active) setContent(sections); },
      () => { if (active) setContent('error'); },
    );
    return () => { active = false; };
  }, [loadAttempt]);

  useEffect(() => {
    record({ path: '/daily-course', label: title });
  }, [record]);

  useEffect(() => {
    if (session.phase === 'summary') headingRef.current?.focus();
    if (session.phase === 'overview' && finishedRef.current) overviewRef.current?.focus();
  }, [session.phase]);

  const completedToday = completedDate === today || loadDailyCourseCompletion(today);
  const preview = useMemo(() => {
    if (session.phase !== 'overview' || !content || content === 'error') return null;
    return buildDailyCoursePlan({
      date: today, sections: content, srsCards: cards, weakPoints, drillMistakes: mistakes, level, finish,
    });
  }, [session.phase, content, today, cards, weakPoints, mistakes, level, finish]);

  function complete(plan: DailyCoursePlan, results: DailyCourseStageResult[]) {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const summary = summarizeDailyCourse(results);
    const date = getTodayString();
    recordComplete({ correct: summary.correct, total: summary.total, scorePct: summary.scorePct });
    const saved = saveDailyCourseCompletion(date);
    setCompletedDate(date);
    setSession({ phase: 'summary', plan, summary, saved });
  }

  function recordChoice(choice: DailyCourseChoice, selected: number) {
    const correct = selected === choice.correctIndex;
    const source = choice.source;
    if (source?.kind === 'weak-point') {
      if (correct) {
        markReviewed(source.point.id, true);
      } else {
        const { id, type, question, correctAnswer } = source.point;
        addWeakPoint({ id, type, question, correctAnswer, wrongAnswer: choice.options[selected] });
      }
    } else if (source?.kind === 'drill') {
      if (source.isMistake) reviewMistake(source.question.id, correct);
      else if (!correct) addMistake(source.question);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-8 text-gray-900 dark:text-gray-100">
      <header className="flex items-center gap-3">
        <span className="rounded-xl bg-indigo-100 p-3 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
          <Clock size={22} aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
      </header>

      {session.phase === 'overview' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 ref={overviewRef} tabIndex={-1} className="text-lg font-bold">今日の3ステップ</h2>
            {completedToday && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                <Check size={16} aria-hidden="true" /> 本日完了済み
              </span>
            )}
          </div>
          {preview ? (
            <ol className={panel}>
              {preview.stages.map((stage, index) => {
                const Icon = stageIcons[index];
                const unit = stage.kind === 'cards' ? '枚' : '問';
                return (
                  <li key={stage.id} className="relative flex gap-4 pb-5 last:pb-0">
                    <span className="absolute top-10 bottom-0 left-5 w-px bg-indigo-200 dark:bg-indigo-800 [li:last-child_&]:hidden" aria-hidden="true" />
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <div className="space-y-1">
                      <h3 className="font-semibold">{stage.title}</h3>
                      <p className={muted}>{stage.items.length}{unit} · 約{stage.minutes}分</p>
                      {stage.isFallback && (
                        <p className={muted}>{stage.kind === 'cards' ? '期限到来のカードがないため、ウォームアップを出題' : '復習対象がないため、レベルに合ったドリルを出題'}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : content === 'error' ? (
            <div className={panel}>
              <p role="alert">教材を読み込めませんでした。</p>
              <button type="button" className={`${secondary} mt-3`} onClick={() => { setContent(null); setLoadAttempt((value) => value + 1); }}>
                再読み込み
              </button>
            </div>
          ) : <p role="status" className={muted}>教材を読み込み中…</p>}
          <fieldset className={panel}>
            <legend className="px-2 text-sm font-semibold">仕上げの練習</legend>
            <div className="flex flex-wrap gap-2">
              {finishModes.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" className={finish === id ? primary : secondary} aria-pressed={finish === id} onClick={() => setFinish(id)}>
                  <Icon size={18} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
          </fieldset>
          <button
            type="button"
            className={`${primary} w-full`}
            disabled={!preview}
            onClick={() => {
              if (!preview || !content || content === 'error') return;
              const date = getTodayString();
              const plan = date === today ? preview : buildDailyCoursePlan({
                date, sections: content, srsCards: cards, weakPoints, drillMistakes: mistakes, level, finish,
              });
              finishedRef.current = false;
              setSession({ phase: 'playing', plan });
            }}
          >
            おまかせ10分コースを開始 <ArrowRight size={18} aria-hidden="true" />
          </button>
        </>
      )}

      {session.phase === 'playing' && (
        <CoursePlayer
          plan={session.plan}
          onRate={(card, rating) => { if (card.srsId !== undefined) reviewCard(card.srsId, ratingToSrsQuality(rating)); }}
          onChoice={recordChoice}
          onComplete={(results) => complete(session.plan, results)}
        />
      )}

      {session.phase === 'summary' && (
        <>
          <section className={panel}>
            <h2 ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-xl font-bold">
              <CircleCheck size={24} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              コース完了
            </h2>
            <p className="mt-3 text-3xl font-bold">{session.summary.correct} / {session.summary.total} 問正解</p>
            <p className={`mt-1 ${muted}`}>正答率 {session.summary.scorePct}%</p>
            <dl className="my-4 divide-y divide-gray-200 dark:divide-gray-700">
              {session.summary.stages.map((result) => (
                <div key={result.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2">
                  <dt>{session.plan.stages.find(({ id }) => id === result.id)?.title}</dt>
                  <dd className={muted}>
                    {result.correct} / {result.total} 問正解{result.skipped > 0 && ` · ${result.skipped}問スキップ`}
                  </dd>
                </div>
              ))}
            </dl>
            <p role="status" className={muted}>
              {session.saved
                ? session.summary.total > 0 ? '学習記録を保存しました。' : '本日のコース完了を保存しました。'
                : '本日のコース完了を保存できませんでした。'}
            </p>
          </section>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={primary} onClick={() => setSession({ phase: 'overview' })}>もう一度コースをやる</button>
            <Link to="/" className={secondary}>ホームに戻る</Link>
          </div>
        </>
      )}
    </div>
  );
}

interface CoursePlayerProps {
  plan: DailyCoursePlan;
  onRate: (card: DailyCourseCard, rating: CompositionRating) => void;
  onChoice: (choice: DailyCourseChoice, selected: number) => void;
  onComplete: (results: DailyCourseStageResult[]) => void;
}

function CoursePlayer({ plan, onRate, onChoice, onComplete }: CoursePlayerProps) {
  const [results, setResults] = useState<DailyCourseStageResult[]>([]);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const promptRef = useRef<HTMLHeadingElement>(null);
  const ratingRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const { accent, setAccent } = useSpeechAccent();
  const { speak, stop, speaking } = useSpeechSynthesis();

  const stageIndex = results.length;
  const itemIndex = answers.length - (selected === null ? 0 : 1);
  const stage = plan.stages[stageIndex];
  const card = stage.kind === 'cards' || stage.kind === 'composition' ? stage.items[itemIndex] : undefined;
  const choice = stage.kind === 'choices' || stage.kind === 'listening' ? stage.items[itemIndex] : undefined;
  const total = plan.stages.reduce((sum, { items }) => sum + items.length, 0);
  const progress = plan.stages.slice(0, stageIndex).reduce((sum, { items }) => sum + items.length, answers.length);
  const selectedCorrect = choice && selected === choice.correctIndex;

  useEffect(() => {
    if (selected !== null) nextRef.current?.focus();
    else if (revealed) ratingRef.current?.focus();
    else promptRef.current?.focus();
  }, [stageIndex, itemIndex, revealed, selected]);

  function finishStage(stageAnswers: boolean[]) {
    stop();
    const next = [...results, {
      id: stage.id,
      correct: stageAnswers.filter(Boolean).length,
      total: stageAnswers.length,
      skipped: stage.items.length - stageAnswers.length,
    }];
    if (next.length === plan.stages.length) {
      onComplete(next);
    } else {
      setResults(next);
      setAnswers([]);
      setRevealed(false);
      setSelected(null);
    }
  }

  function advance(nextAnswers: boolean[]) {
    if (nextAnswers.length >= stage.items.length) {
      finishStage(nextAnswers);
    } else {
      stop();
      setAnswers(nextAnswers);
      setRevealed(false);
      setSelected(null);
    }
  }

  const canSpeak = Boolean(window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined');

  function playback(audioText: string, showAccent = false) {
    return canSpeak ? (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={secondary} aria-pressed={speaking} onClick={() => speaking ? stop() : speak(audioText)}>
          <Volume2 size={18} aria-hidden="true" /> {speaking ? '音声を停止' : '音声を再生'}
        </button>
        {showAccent && <SpeechAccentSelect accent={accent} onChange={(value) => { stop(); setAccent(value); }} />}
      </div>
    ) : <p className={muted}>このブラウザーでは音声を再生できません。</p>;
  }

  return (
    <>
      <ol aria-label="コースのステージ" className="grid grid-cols-3 gap-2">
        {plan.stages.map(({ id, title }, index) => (
          <li
            key={id}
            aria-current={stageIndex === index ? 'step' : undefined}
            className={`flex min-h-12 items-center justify-center gap-1 rounded-lg px-2 text-center text-xs font-semibold sm:text-sm ${stageIndex === index
              ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200'
              : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}
          >
            {index < stageIndex && <Check size={16} className="shrink-0" aria-hidden="true" />}
            {title}
          </li>
        ))}
      </ol>
      <div>
        <div className={`mb-1 flex justify-between ${muted}`}>
          <span id="daily-course-progress-label">コース全体の進捗</span>
          <span>{progress} / {total}</span>
        </div>
        <div
          role="progressbar"
          aria-labelledby="daily-course-progress-label"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={progress}
          className="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"
        >
          <div className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400" style={{ width: `${total ? progress / total * 100 : 0}%` }} />
        </div>
      </div>
      <section className={`${panel} space-y-4`}>
        <p className={muted}>
          {stage.title}{stage.kind === 'listening' ? ' · リスニング' : stage.kind === 'composition' ? ' · 瞬間英作文' : ''}
          {stage.items.length > 0 && ` · ${itemIndex + 1} / ${stage.items.length}`}
        </p>
        {choice?.context && <p lang="en" className="whitespace-pre-line rounded-lg bg-gray-100 p-4 dark:bg-gray-900">{choice.context}</p>}
        <h2 ref={promptRef} tabIndex={-1} className="whitespace-pre-line text-xl font-bold">
          {card?.japanese ?? choice?.prompt ?? 'このステージの問題はありません。'}
        </h2>

        {card && !revealed && <p className={muted}>英語で言ってみましょう。</p>}
        {card && (revealed ? (
          <div ref={ratingRef} tabIndex={-1} className="space-y-4">
            <p lang="en" className="text-xl font-semibold text-indigo-800 dark:text-indigo-200">{card.english}</p>
            {playback(card.english)}
            <fieldset>
              <legend className={`mb-2 ${muted}`}>英語で言えましたか？</legend>
              <div className="flex flex-wrap gap-2">
                {ratings.map(({ id, label }) => (
                  <button key={id} type="button" className={secondary} onClick={() => {
                    onRate(card, id);
                    advance([...answers, id === 'good']);
                  }}>
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
        ) : <button type="button" className={primary} onClick={() => setRevealed(true)}>答えを見る</button>)}

        {choice && (
          <>
            {choice.audioText && playback(choice.audioText, true)}
            {choice.audioText && !canSpeak && <p lang="en">{choice.audioText}</p>}
            <ul className="grid gap-2">
              {choice.options.map((option, index) => (
                <li key={option}>
                  <button
                    type="button"
                    className={`${secondary} w-full justify-start text-left ${selected !== null && index === choice.correctIndex
                      ? 'ring-2 ring-emerald-500' : selected === index ? 'ring-2 ring-red-500' : ''}`}
                    aria-pressed={selected === index}
                    disabled={selected !== null}
                    onClick={() => {
                      stop();
                      onChoice(choice, index);
                      setSelected(index);
                      setAnswers([...answers, index === choice.correctIndex]);
                    }}
                  >
                    {option}
                  </button>
                </li>
              ))}
            </ul>
            <div aria-live="polite" aria-atomic="true">
              {selected !== null && (
                <div className="space-y-1">
                  <p className={`font-bold ${selectedCorrect ? 'text-emerald-800 dark:text-emerald-300' : 'text-red-800 dark:text-red-300'}`}>
                    {selectedCorrect ? '正解！' : '不正解'} <span className="font-normal">正解は「{choice.options[choice.correctIndex]}」です。</span>
                  </p>
                  {choice.audioText && canSpeak && <p lang="en">{choice.audioText}</p>}
                  {choice.explanation && <p className={muted}>{choice.explanation}</p>}
                </div>
              )}
            </div>
            {selected !== null && <button ref={nextRef} type="button" className={primary} onClick={() => advance(answers)}>次へ</button>}
          </>
        )}
      </section>
      <button type="button" className={secondary} onClick={() => finishStage(answers)}>
        <SkipForward size={18} aria-hidden="true" /> ステージをスキップ
      </button>
    </>
  );
}
