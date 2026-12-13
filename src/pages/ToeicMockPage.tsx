import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Check, Circle, Clock, Flag, Headphones, ListChecks, Play, Square, X,
} from 'lucide-react';
import SpeechAccentSelect from '../components/SpeechAccentSelect';
import { useActivityTimer } from '../hooks/useActivityTimer';
import { useExerciseRecorder, weakPointId } from '../hooks/useExerciseRecorder';
import { useLastActivity } from '../hooks/useLastActivity';
import { useSpeechAccent } from '../hooks/useSpeechAccent';
import type { WeakPoint } from '../hooks/useWeakPoints';
import { assignConversationVoices, resolveAccentLang, selectVoice, type EnglishAccent } from '../utils/speechVoice';
import {
  buildMockExam, gradeMockExam, loadMockHistory, MOCK_COURSES, MOCK_PARTS, saveMockHistory,
  type MockCourseId, type MockGradeResult, type MockPart, type MockQuestion,
} from '../utils/toeicMockExam';

const TITLE = 'TOEIC 実践ミニ模試';
const PANEL = 'rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 sm:p-6';
const MUTED = 'text-gray-600 dark:text-gray-300';
const FOCUS = 'focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 dark:focus-visible:ring-indigo-400 dark:focus-visible:ring-offset-gray-900';
const BUTTON = `inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold disabled:cursor-default disabled:opacity-50 ${FOCUS}`;
const PRIMARY = `${BUTTON} bg-indigo-600 text-white hover:bg-indigo-700 active:bg-indigo-800`;
const SECONDARY = `${BUTTON} border border-gray-300 hover:bg-gray-100 active:bg-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 dark:active:bg-gray-600`;
const SELECTED = 'border-indigo-600 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200';

const WEAK_POINT_TYPE: Record<MockPart, WeakPoint['type']> = {
  1: 'part1', 2: 'part2', 3: 'part3', 4: 'part4', 5: 'fill-in-blank', 7: 'reading',
};

const ADVICE: Record<MockPart, string> = {
  1: '人の動作と物の位置に注目し、動詞と前置詞を聞き取る練習をしましょう。',
  2: '文頭の疑問詞を聞き取り、質問に対して自然な応答かを確かめましょう。',
  3: '設問を先に読み、話者の目的と次に取る行動を意識して聞きましょう。',
  4: '冒頭から場面と話の目的をつかみ、日時や変更点を聞き取りましょう。',
  5: '空欄の前後から必要な品詞を判断し、選択肢を絞りましょう。',
  7: '設問のキーワードを手がかりに、本文から答えの根拠を探しましょう。',
};

type Answers = Record<string, number | null>;
interface Attempt {
  questions: MockQuestion[];
  accent: EnglishAccent;
  deadline: number;
}
type Phase =
  | { name: 'setup' }
  | { name: 'exam'; attempt: Attempt }
  | { name: 'result'; questions: MockQuestion[]; answers: Answers; grade: MockGradeResult; timedOut: boolean };

const letter = (index: number) => String.fromCharCode(65 + index);

function formatTime(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map((value) => String(value).padStart(2, '0')).join(':');
}

function useMockAudio() {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const activeSynth = useRef<SpeechSynthesis | null>(null);

  const cancel = useCallback(() => {
    generation.current += 1;
    const synth = activeSynth.current;
    activeSynth.current = null;
    synth?.cancel();
  }, []);
  useEffect(() => cancel, [cancel]);

  const stop = () => {
    cancel();
    setPlaying(false);
  };

  const play = (question: MockQuestion, accent: EnglishAccent, index: number) => {
    stop();
    setError('');
    if (question.part === 5 || question.part === 7) return;
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      setError('このブラウザーでは音声を再生できません。');
      return;
    }

    const session = generation.current;
    const voices = synth.getVoices();
    const lang = resolveAccentLang(accent, index);
    const voice = selectVoice(voices, { lang });
    const optionLines = question.options.map((option, i) => `${letter(i)}. ${option}`);
    const utterances = question.part === 3
      ? question.conversation.map(({ text }) => new SpeechSynthesisUtterance(text))
      : (question.part === 4 ? [question.talk]
        : question.part === 2 ? [question.prompt, ...optionLines] : optionLines)
        .map((text) => new SpeechSynthesisUtterance(text));
    const speakers = question.part === 3
      ? assignConversationVoices(question.conversation.map((line) => line.speaker), voices, accent)
      : undefined;
    utterances.forEach((utterance, i) => {
      const speaker = question.part === 3 ? speakers?.get(question.conversation[i].speaker) : undefined;
      utterance.lang = speaker?.lang ?? lang;
      const selectedVoice = speaker ? speaker.voice : voice;
      if (selectedVoice) utterance.voice = selectedVoice;
      utterance.pitch = speaker?.pitch ?? 1;
      utterance.rate = 0.95;
    });

    const fail = () => {
      if (generation.current !== session) return;
      stop();
      setError('音声を再生できませんでした。もう一度お試しください。');
    };
    const speakNext = (i: number) => {
      if (generation.current !== session) return;
      const utterance = utterances[i];
      if (!utterance) {
        activeSynth.current = null;
        setPlaying(false);
        return;
      }
      utterance.onend = () => speakNext(i + 1);
      utterance.onerror = fail;
      try {
        synth.speak(utterance);
      } catch {
        fail();
      }
    };

    activeSynth.current = synth;
    setPlaying(true);
    speakNext(0);
  };

  const reset = () => {
    stop();
    setError('');
  };

  return { playing, error, play, stop, reset };
}

interface ExamProps {
  attempt: Attempt;
  onFinish: (answers: Answers, timedOut: boolean) => void;
}

function Exam({ attempt: { questions, accent, deadline }, onFinish }: ExamProps) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [marked, setMarked] = useState<Set<string>>(() => new Set());
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
  const finished = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const audio = useMockAudio();

  const question = questions[index];
  const part = MOCK_PARTS.find((item) => item.part === question.part);
  const answered = Object.keys(answers).length;
  const isMarked = marked.has(question.id);

  const finish = (timedOut: boolean) => {
    if (finished.current) return;
    finished.current = true;
    clearInterval(timer.current);
    audio.stop();
    onFinish(answers, timedOut);
  };

  const tick = useEffectEvent(() => {
    if (finished.current) return;
    const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    setRemaining(seconds);
    if (seconds === 0) finish(true);
  });

  useEffect(() => {
    const interval = setInterval(() => tick(), 250);
    timer.current = interval;
    const onVisibilityChange = () => tick();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [deadline, index]);

  useEffect(() => {
    heading.current?.focus();
  }, [index]);

  const whileTimed = (action: () => void) => {
    if (finished.current) return;
    if (Date.now() >= deadline) finish(true);
    else action();
  };

  const jumpTo = (next: number) => {
    if (next === index) return;
    whileTimed(() => {
      audio.reset();
      setIndex(next);
    });
  };

  const prompt = question.part === 2 ? '音声を聞き、最も適切な応答を選んでください。' : question.prompt;

  return (
    <>
      <section aria-label="模試の進捗" className={PANEL}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="timer" aria-label="残り時間" className={`flex items-center gap-2 font-bold tabular-nums ${remaining <= 180 ? 'text-amber-800 dark:text-amber-300' : ''}`}>
            <Clock aria-hidden="true" size={20} />
            <span className="text-2xl">{formatTime(remaining)}</span>
          </div>
          <p className="font-semibold">Part {question.part} {part?.label}</p>
          <button type="button" className={PRIMARY} onClick={() => finish(Date.now() >= deadline)}>提出する</button>
        </div>
        <p className="mt-2 text-sm text-amber-800 dark:text-amber-300" aria-live="polite">
          {remaining <= 180 && '残り3分以下です'}
        </p>
        <p aria-live="polite" className="mt-3 text-sm font-medium">回答済み {answered} / {questions.length} 問</p>
        <progress aria-label="回答済み進捗" value={answered} max={questions.length} className="mt-1 block h-2 w-full accent-indigo-600" />
      </section>

      <section className={PANEL} aria-labelledby="mock-question-heading">
        <h2 id="mock-question-heading" tabIndex={-1} ref={heading} className={`mb-4 rounded-sm text-lg font-bold ${FOCUS}`}>問題 {index + 1}</h2>
        {question.part <= 4 && (
          <div className="mb-4">
            <button type="button" className={SECONDARY} onClick={() => whileTimed(() => {
              if (audio.playing) audio.stop();
              else audio.play(question, accent, index);
            })}>
              {audio.playing ? <Square aria-hidden="true" size={16} /> : <Play aria-hidden="true" size={16} />}
              {audio.playing ? '音声を停止' : '音声を再生'}
            </button>
            {audio.error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{audio.error}</p>}
          </div>
        )}
        {question.part === 7 && (
          <div lang="en" className="mb-5 rounded-xl bg-gray-50 p-4 leading-relaxed dark:bg-gray-900/50">
            <h3 className="mb-2 font-bold">{question.passageTitle}</h3>
            <p className="whitespace-pre-wrap wrap-break-word">{question.passage}</p>
          </div>
        )}
        {question.part === 1 && <p className={`mb-1 text-sm ${MUTED}`}>写真の代わりに場面の説明を読み、音声を聞いてください。</p>}
        <p id="mock-question-prompt" lang={question.part >= 3 ? 'en' : undefined} className="mb-4 font-semibold leading-relaxed">{prompt}</p>
        <div role="group" aria-labelledby="mock-question-prompt" className="grid gap-2">
          {question.options.map((option, choice) => {
            const selected = answers[question.id] === choice;
            return (
              <button key={choice} type="button" aria-pressed={selected}
                className={`${SECONDARY} w-full justify-start text-left ${selected ? SELECTED : ''}`}
                onClick={() => whileTimed(() => setAnswers({ ...answers, [question.id]: choice }))}>
                <span className="w-5 shrink-0">{letter(choice)}</span>
                {question.part >= 3 && <span lang="en" className="flex-1">{option}</span>}
                {selected && <Check aria-hidden="true" size={17} className={question.part <= 2 ? 'ml-auto' : 'shrink-0'} />}
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" aria-pressed={isMarked}
            className={`${SECONDARY} ${isMarked ? SELECTED : ''}`}
            onClick={() => whileTimed(() => setMarked((previous) => {
              const next = new Set(previous);
              if (next.has(question.id)) next.delete(question.id);
              else next.add(question.id);
              return next;
            }))}>
            <Flag aria-hidden="true" size={16} fill={isMarked ? 'currentColor' : 'none'} /> 見直しマーク
          </button>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <button type="button" className={SECONDARY} disabled={index === 0} onClick={() => jumpTo(index - 1)}>
              <ArrowLeft aria-hidden="true" size={16} /> 前へ
            </button>
            <button type="button" className={SECONDARY} disabled={index === questions.length - 1} onClick={() => jumpTo(index + 1)}>
              次へ <ArrowRight aria-hidden="true" size={16} />
            </button>
          </div>
        </div>
      </section>

      <nav aria-label="問題番号ナビ" className={PANEL}>
        <p className={`mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs ${MUTED}`}>
          <span className="flex items-center gap-1"><Check aria-hidden="true" size={14} /> 回答済み</span>
          <span className="flex items-center gap-1"><Circle aria-hidden="true" size={14} /> 未回答</span>
          <span className="flex items-center gap-1"><Flag aria-hidden="true" size={14} /> 見直し</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {questions.map((item, i) => {
            const hasAnswer = answers[item.id] != null;
            const hasMark = marked.has(item.id);
            const AnswerIcon = hasAnswer ? Check : Circle;
            return (
              <button key={item.id} type="button"
                aria-label={`問題 ${i + 1}、${hasAnswer ? '回答済み' : '未回答'}${hasMark ? '、見直し' : ''}`}
                aria-current={i === index ? 'step' : undefined}
                className={`${SECONDARY} gap-1 px-2 ${hasAnswer ? SELECTED : ''} ${hasMark ? 'border-amber-600 dark:border-amber-400' : ''} ${i === index ? 'underline decoration-2 underline-offset-4' : ''}`}
                onClick={() => jumpTo(i)}>
                <span>{i + 1}</span>
                <AnswerIcon aria-hidden="true" size={13} />
                {hasMark && <Flag aria-hidden="true" size={13} className="text-amber-800 dark:text-amber-300" />}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}

function ReviewContext({ question }: { question: MockQuestion }) {
  if (question.part === 5) return null;
  return (
    <details className="mt-3 rounded-xl bg-gray-50 px-3 dark:bg-gray-900/50">
      <summary className={`min-h-11 cursor-pointer rounded-lg py-3 text-sm font-semibold ${FOCUS}`}>
        {question.part === 7 ? 'パッセージ本文' : 'リスニングスクリプト'}
      </summary>
      <div lang="en" className="space-y-2 pb-3 text-sm leading-relaxed">
        {question.part === 3 && question.conversation.map(({ speaker, text }, index) => (
          <p key={index}><strong className="mr-2">{speaker}</strong>{text}</p>
        ))}
        {question.part === 4 && <p>{question.talk}</p>}
        {question.part === 7 && (
          <>
            <p className="font-semibold">{question.passageTitle}</p>
            <p className="whitespace-pre-wrap wrap-break-word">{question.passage}</p>
          </>
        )}
        {question.part === 1 && <p>{question.scenarioEn}</p>}
        {question.part === 2 && <p>{question.prompt}</p>}
        {(question.part === 1 || question.part === 2) && (
          <ol className="list-[upper-alpha] space-y-1 pl-6">
            {question.options.map((option, index) => <li key={index}>{option}</li>)}
          </ol>
        )}
      </div>
    </details>
  );
}

function Result({ questions, answers, grade, timedOut, onRetry, onSetup }: Omit<Extract<Phase, { name: 'result' }>, 'name'> & {
  onRetry: () => void;
  onSetup: () => void;
}) {
  const [onlyMisses, setOnlyMisses] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const weakestPart = MOCK_PARTS
    .filter(({ part }) => grade.byPart[part].total > 0)
    .sort((a, b) => grade.byPart[a.part].accuracy - grade.byPart[b.part].accuracy)[0];
  const review = questions.map((question, index) => ({ question, number: index + 1 }))
    .filter(({ question }) => !onlyMisses || answers[question.id] !== question.correctIndex);

  return (
    <>
      <section className={PANEL} aria-labelledby="mock-score-heading">
        <h2 id="mock-score-heading" ref={heading} tabIndex={-1} className={`rounded-sm text-xl font-bold ${FOCUS}`}>推定 TOEIC スコア</h2>
        {timedOut && <p role="status" className="mt-2 font-medium text-amber-800 dark:text-amber-300">時間切れのため自動で提出しました。</p>}
        <dl className="mt-4 grid gap-4 sm:grid-cols-[1.4fr_1fr_1fr] sm:items-center">
          <div className="rounded-xl bg-indigo-50 p-4 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100">
            <dt className="text-sm font-semibold">合計</dt>
            <dd className="tabular-nums"><strong className="text-4xl">{grade.totalScore}</strong> / 990</dd>
          </div>
          <div>
            <dt className="text-sm font-semibold">Listening</dt>
            <dd className="tabular-nums"><strong className="text-2xl">{grade.listening.score}</strong> / 495</dd>
            <dd className={`text-sm ${MUTED}`}>正答率 {Math.round(grade.listening.accuracy)}%</dd>
          </div>
          <div>
            <dt className="text-sm font-semibold">Reading</dt>
            <dd className="tabular-nums"><strong className="text-2xl">{grade.reading.score}</strong> / 495</dd>
            <dd className={`text-sm ${MUTED}`}>正答率 {Math.round(grade.reading.accuracy)}%</dd>
          </div>
        </dl>
        <p className={`mt-4 text-sm ${MUTED}`}>{grade.correct} / {grade.total} 問正解（{Math.round(grade.accuracy)}%）。正答率に基づく目安です。</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link className={SECONDARY} to="/score">スコア予測へ <ArrowRight aria-hidden="true" size={16} /></Link>
          <button type="button" className={PRIMARY} onClick={onRetry}>もう一度挑戦</button>
          <button type="button" className={SECONDARY} onClick={onSetup}>コース選択に戻る</button>
        </div>
      </section>

      <section className={PANEL} aria-labelledby="mock-parts-heading">
        <h2 id="mock-parts-heading" className="mb-4 text-lg font-bold">Part 別正答率</h2>
        <ul className="grid gap-3 sm:grid-cols-2 sm:gap-x-6">
          {MOCK_PARTS.map(({ part, label }) => {
            const { correct, total, accuracy } = grade.byPart[part];
            return (
              <li key={part}>
                <div className="flex flex-wrap justify-between gap-x-2 text-sm">
                  <span className="font-semibold">Part {part} {label}</span>
                  <span className={MUTED}>{correct} / {total} 問（{Math.round(accuracy)}%）</span>
                </div>
                <progress className="mt-1 block h-2 w-full accent-indigo-600" aria-label={`Part ${part} の正答率`} value={accuracy} max={100} />
              </li>
            );
          })}
        </ul>
        {weakestPart && (
          <div className="mt-5 rounded-xl bg-indigo-50 p-4 dark:bg-indigo-950/60">
            <h3 className="font-bold">{grade.correct === grade.total ? '次の練習' : `伸びしろのある Part ${weakestPart.part} ${weakestPart.label}`}</h3>
            <p className={`mt-1 text-sm ${MUTED}`}>{grade.correct === grade.total
              ? '時間配分を意識しながら、別の問題でも満点を目指しましょう。'
              : ADVICE[weakestPart.part]}</p>
          </div>
        )}
      </section>

      <section aria-labelledby="mock-review-heading">
        <h2 id="mock-review-heading" className="text-xl font-bold">振り返り</h2>
        <div role="group" aria-label="振り返りフィルタ" className="mt-3 flex flex-wrap gap-2">
          {[false, true].map((value) => (
            <button key={String(value)} type="button" aria-pressed={onlyMisses === value} onClick={() => setOnlyMisses(value)}
              className={`${SECONDARY} ${onlyMisses === value ? SELECTED : ''}`}>
              {onlyMisses === value && <Check aria-hidden="true" size={16} />}
              {value ? '間違えた問題のみ' : 'すべて'}
            </button>
          ))}
        </div>
        <p aria-live="polite" className={`my-3 text-sm ${MUTED}`}>{review.length === 0 ? '間違えた問題はありません。' : `${review.length} 問を表示`}</p>
        <ol className="space-y-3">
          {review.map(({ question, number }) => {
            const answer = answers[question.id];
            const correct = answer === question.correctIndex;
            const StatusIcon = correct ? Check : answer == null ? Circle : X;
            return (
              <li key={question.id} className={PANEL}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold">問題 {number} <span className={`text-sm ${MUTED}`}>Part {question.part}</span></h3>
                  <p className={`inline-flex items-center gap-1 text-sm font-semibold ${correct ? 'text-emerald-700 dark:text-emerald-300' : MUTED}`}>
                    <StatusIcon size={16} aria-hidden="true" /> {correct ? '正解' : answer == null ? '未回答' : '不正解'}
                  </p>
                </div>
                <p lang={question.part === 1 ? undefined : 'en'} className="font-semibold">{question.prompt}</p>
                <dl className="my-3 grid gap-2 rounded-xl bg-gray-50 px-3 py-2 text-sm dark:bg-gray-900/50 sm:grid-cols-2">
                  <div>
                    <dt className={`font-semibold ${MUTED}`}>正解</dt>
                    <dd lang="en">{letter(question.correctIndex)}. {question.options[question.correctIndex]}</dd>
                  </div>
                  <div>
                    <dt className={`font-semibold ${MUTED}`}>自分の回答</dt>
                    <dd lang={answer == null ? undefined : 'en'}>{answer == null ? '未回答' : `${letter(answer)}. ${question.options[answer]}`}</dd>
                  </div>
                </dl>
                <h4 className="text-sm font-bold">解説</h4>
                <p className="mt-1 text-sm leading-relaxed">{question.explanation}</p>
                <ReviewContext question={question} />
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}

const COMPLETED_AT = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'short', timeStyle: 'short' });

export default function ToeicMockPage() {
  const [course, setCourse] = useState<MockCourseId>('short');
  const [phase, setPhase] = useState<Phase>({ name: 'setup' });
  const [history, setHistory] = useState(loadMockHistory);
  const { accent, setAccent } = useSpeechAccent();
  const { record } = useLastActivity();
  const { recordComplete, recordMiss } = useExerciseRecorder({
    setId: `toeic-mock-${course}`,
    event: { type: 'quiz_complete', category: 'toeic', lessonId: 'toeic-mock' },
  });
  const title = useRef<HTMLHeadingElement>(null);

  useActivityTimer('toeic-mock', phase.name === 'exam');

  useEffect(() => {
    record({ path: '/toeic-mock', label: TITLE });
  }, [record]);

  const start = () => {
    setPhase({
      name: 'exam',
      attempt: {
        questions: buildMockExam(course),
        accent,
        deadline: Date.now() + MOCK_COURSES[course].seconds * 1000,
      },
    });
  };

  const finish = (answers: Answers, timedOut: boolean) => {
    if (phase.name !== 'exam') return;
    const { questions } = phase.attempt;
    const grade = gradeMockExam(questions, answers);
    recordComplete({ correct: grade.correct, total: grade.total });
    for (const question of questions) {
      const answer = answers[question.id];
      if (answer == null || answer === question.correctIndex) continue;
      const type = WEAK_POINT_TYPE[question.part];
      recordMiss({
        id: weakPointId(type, question.sourceId, question.questionKey),
        type,
        question: {
          question: question.prompt,
          ...(question.part === 1 && { scenario: question.prompt, scenarioEn: question.scenarioEn }),
          ...(question.part === 5 && { sentence: question.prompt }),
        },
        wrongAnswer: question.options[answer],
        correctAnswer: question.options[question.correctIndex],
      });
    }
    const storedHistory = loadMockHistory();
    const nextHistory = [{
      course, completedAt: Date.now(), correct: grade.correct, total: grade.total, totalScore: grade.totalScore,
    }, ...(storedHistory.length ? storedHistory : history)].slice(0, 30);
    saveMockHistory(nextHistory);
    setHistory(nextHistory);
    setPhase({ name: 'result', questions, answers, grade, timedOut });
  };

  const { multiplier } = MOCK_COURSES[course];

  return (
    <div className="mx-auto max-w-3xl space-y-4 text-gray-900 dark:text-gray-100">
      <header className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-200">
          <ListChecks aria-hidden="true" size={24} />
        </span>
        <h1 ref={title} tabIndex={-1} className={`rounded-sm text-2xl font-bold sm:text-3xl ${FOCUS}`}>{TITLE}</h1>
      </header>

      {phase.name === 'setup' && (
        <>
          <section className={PANEL} aria-labelledby="mock-course-heading">
            <h2 id="mock-course-heading" className="text-lg font-bold">コース選択</h2>
            <div role="group" aria-labelledby="mock-course-heading" className="my-4 grid gap-2 sm:grid-cols-2">
              {(['short', 'standard'] as const).map((id) => (
                <button type="button" key={id} aria-pressed={course === id}
                  className={`${SECONDARY} justify-between text-left ${course === id ? SELECTED : ''}`} onClick={() => setCourse(id)}>
                  <span>{MOCK_COURSES[id].label} <span className={`ml-1 text-xs ${MUTED}`}>{18 * MOCK_COURSES[id].multiplier} 問</span></span>
                  {course === id && <Check aria-hidden="true" size={17} />}
                </button>
              ))}
            </div>
            <table className="w-full text-left text-sm">
              <caption className="pb-2 text-left font-bold">Part 別出題数・時間配分の目安</caption>
              <thead className={MUTED}>
                <tr>
                  <th scope="col" className="py-2">Part</th>
                  <th scope="col" className="text-right">出題数</th>
                  <th scope="col" className="text-right">目安時間</th>
                </tr>
              </thead>
              <tbody>
                {MOCK_PARTS.map(({ part, label, minutes, min, max }) => (
                  <tr key={part} className="border-t border-gray-200 dark:border-gray-700">
                    <th scope="row" className="py-2 font-medium">Part {part} {label}</th>
                    <td className="text-right tabular-nums">{min === max ? min * multiplier : `${min * multiplier}〜${max * multiplier}`} 問</td>
                    <td className="text-right tabular-nums">{minutes * multiplier} 分</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={`mt-3 text-sm ${MUTED}`}>Part 5・7 の出題数は本文の設問数に応じて変わります。制限時間は模試全体で共通です。</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Headphones aria-hidden="true" size={19} />
              <SpeechAccentSelect accent={accent} onChange={setAccent} />
            </div>
            <button type="button" className={`mt-5 ${PRIMARY}`} onClick={start}>
              模試を開始する <ArrowRight aria-hidden="true" size={16} />
            </button>
          </section>

          {history.length > 0 && (
            <section className={PANEL} aria-labelledby="mock-history-heading">
              <h2 id="mock-history-heading" className="text-lg font-bold">直近の模試履歴</h2>
              <ul className="mt-3 divide-y divide-gray-200 text-sm dark:divide-gray-700">
                {history.slice(0, 5).map((entry, index) => (
                  <li key={`${entry.completedAt}:${index}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <time className={MUTED} dateTime={new Date(entry.completedAt).toISOString()}>{COMPLETED_AT.format(entry.completedAt)}</time>
                    <span>{MOCK_COURSES[entry.course].label}</span>
                    <span className="font-semibold tabular-nums sm:ml-auto">{entry.totalScore} 点</span>
                    <span className={MUTED}>{entry.correct} / {entry.total} 問正解</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {phase.name === 'exam' && <Exam attempt={phase.attempt} onFinish={finish} />}
      {phase.name === 'result' && <Result {...phase} onRetry={start} onSetup={() => {
        setPhase({ name: 'setup' });
        title.current?.focus();
      }} />}
    </div>
  );
}
