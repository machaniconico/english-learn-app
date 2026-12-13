import { part1Sets } from '../data/toeic/part1-listening';
import { part2Sets } from '../data/toeic/part2-listening';
import { part3Conversations } from '../data/toeic/part3-listening';
import { part4Talks } from '../data/toeic/part4-listening';
import { readingPassages } from '../data/toeic/reading-passages';
import type { Section } from '../data/types';
import { sortDueCardsByUrgency, type SRSCard } from '../hooks/useSpacedRepetition';
import type { CEFRLevel } from '../hooks/useUserLevel';
import type { WeakPoint } from '../hooks/useWeakPoints';
import { getWeakPointQuestionText } from '../pages/weakPointsCsv';
import { shuffleWithRand } from './array';
import { getTodayString, seededRandom } from './dailyQuizSelect';
import type { DrillMistake } from './drillMistakes';
import { buildDrillPool, buildOptions } from './drillQuestionBank';
import type { DrillDifficulty, DrillQuestion } from './drillTypes';
import { buildCompositionPool } from './instantComposition';
import { normalizeOptionText, pickShapedDistractors } from './optionShape';
import { isWeakPointMastered } from './reviewQueue';

export type DailyCourseFinish = 'listening' | 'composition';

const stageDetails = [
  { id: 'srs', title: 'SRS復習', minutes: 3 },
  { id: 'weakness', title: '弱点・間違い復習', minutes: 4 },
  { id: 'output', title: '仕上げアウトプット', minutes: 3 },
] as const;

export type DailyCourseStageId = typeof stageDetails[number]['id'];

export interface DailyCourseCard {
  id: string;
  english: string;
  japanese: string;
  srsId?: string;
}

export interface DailyCourseChoice {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  audioText?: string;
  context?: string;
  source?:
    | { kind: 'weak-point'; point: WeakPoint }
    | { kind: 'drill'; question: DrillQuestion; isMistake: boolean };
}

type Stage<T, Kind extends string, Item> = T & {
  kind: Kind;
  items: Item[];
  isFallback: boolean;
};

export type DailyCoursePlan = {
  stages: [
    Stage<typeof stageDetails[0], 'cards', DailyCourseCard>,
    Stage<typeof stageDetails[1], 'choices', DailyCourseChoice>,
    | Stage<typeof stageDetails[2], 'listening', DailyCourseChoice>
    | Stage<typeof stageDetails[2], 'composition', DailyCourseCard>,
  ];
};

interface DailyCourseInput {
  date: string;
  sections: readonly Section[];
  srsCards: readonly SRSCard[];
  weakPoints: readonly WeakPoint[];
  drillMistakes: readonly DrillMistake[];
  level: CEFRLevel;
  finish: DailyCourseFinish;
}

const questionLimit = 5;

const difficultyByLevel: Record<CEFRLevel, DrillDifficulty> = {
  A1: 'beginner',
  A2: 'beginner',
  B1: 'intermediate',
  B2: 'advanced',
  C1: 'expert',
};

function textOptions(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

interface WeakQuestionDetails {
  context?: string;
  options: readonly string[];
  explanation?: string;
}

function recoverWeakQuestion(point: WeakPoint): WeakQuestionDetails {
  const data = point.question as Record<string, unknown> | null | undefined;
  const [type, setId, questionId] = point.id.split(':');
  const fallback: WeakQuestionDetails = {
    options: textOptions(data?.options),
    explanation: typeof data?.explanation === 'string' ? data.explanation : undefined,
  };

  if (type === 'part1') {
    const question = part1Sets.find(({ id }) => id === setId)?.questions.find(({ id }) => id === questionId);
    return question ? { ...fallback, options: question.options, explanation: question.explanation } : fallback;
  }
  if (type === 'part2') {
    const question = part2Sets.find(({ id }) => id === setId)?.questions.find(({ id }) => id === questionId);
    return question ? { ...fallback, options: question.responses, explanation: question.explanation } : fallback;
  }
  if (type === 'part3' || type === 'part4') {
    const conversation = type === 'part3' ? part3Conversations.find(({ id }) => id === setId) : undefined;
    const talk = type === 'part4' ? part4Talks.find(({ id }) => id === setId) : undefined;
    const question = (conversation ?? talk)?.questions[Number(questionId)];
    const context = conversation?.conversation.map(({ speaker, text }) => `${speaker}: ${text}`).join('\n') ?? talk?.talk;
    return { context, options: question?.options ?? [], explanation: question?.explanation };
  }
  if (type === 'reading') {
    const passage = readingPassages.find(({ id }) => id === setId);
    return { ...fallback, context: passage?.passage };
  }

  return fallback;
}

function makeChoice(
  correct: string,
  tiers: readonly (readonly string[])[],
  rand: () => number,
) {
  return buildOptions(correct, pickShapedDistractors(tiers, correct, 3, (text) => text), rand);
}

function makeWeakChoice(
  point: WeakPoint,
  peers: readonly WeakPoint[],
  phraseAnswers: readonly string[],
  rand: () => number,
): DailyCourseChoice | null {
  const correct = point.correctAnswer.trim();
  const questionText = getWeakPointQuestionText(point).trim();
  if (!correct || !questionText) return null;

  const { context, options, explanation } = recoverWeakQuestion(point);
  if (['part3', 'part4', 'reading'].includes(point.type) && !context) return null;

  const audioText = point.type === 'dictation' || point.type === 'listening-quiz' ? questionText : undefined;
  const prompt = point.type === 'dictation' ? '聞こえた英文を選んでください。'
    : point.type === 'listening-quiz' ? '聞こえた英語の意味を選んでください。'
    : point.type === 'error-correction' ? `誤りを直す表現を選んでください。\n${questionText}`
    : questionText;
  if (!audioText && normalizeOptionText(questionText) === normalizeOptionText(correct)) return null;

  const peerAnswers = peers.filter(({ type }) => type === point.type).map(({ correctAnswer }) => correctAnswer);
  const choice = makeChoice(correct, [options, peerAnswers, phraseAnswers], rand);
  return choice && {
    ...choice,
    id: `weak:${point.id}`,
    prompt,
    audioText,
    context,
    explanation,
    source: { kind: 'weak-point', point },
  };
}

function makeDrillChoice(
  question: DrillQuestion,
  isMistake: boolean,
  rand: () => number,
): DailyCourseChoice | null {
  const correct = question.options[question.correctIndex];
  const choice = correct && makeChoice(correct, [question.options], rand);
  return choice ? {
    ...choice,
    id: `drill:${question.id}`,
    prompt: question.genre === 'listening' ? '聞こえた英語の意味を選んでください。' : question.prompt,
    audioText: question.genre === 'listening' ? question.audioText || question.prompt : undefined,
    explanation: question.explanation,
    source: { kind: 'drill', question, isMistake },
  } : null;
}

export function buildDailyCoursePlan(input: DailyCourseInput): DailyCoursePlan {
  const { date, sections, srsCards, weakPoints, drillMistakes, level, finish } = input;
  const rand = seededRandom(`daily-course-${date}`);
  const phrases = shuffleWithRand(buildCompositionPool(sections, 'all-phrases'), rand);
  const dueCards = sortDueCardsByUrgency(srsCards.filter(({ nextReview }) => nextReview <= date), date)
    .slice(0, questionLimit)
    .map(({ id, english, japanese }) => ({ id, english, japanese, srsId: id }));

  const japaneseAnswers = phrases.map(({ japanese }) => japanese);
  const phraseAnswers = [...japaneseAnswers, ...phrases.map(({ english }) => english)];
  const candidates = [
    ...weakPoints.filter((point) => !isWeakPointMastered(point)).map((point) => ({
      recentSuccess: Number(point.lastCorrect),
      timestamp: point.timestamp,
      build: () => makeWeakChoice(point, weakPoints, phraseAnswers, rand),
    })),
    ...drillMistakes.map(({ question, lastSeenAt, correctStreak }) => ({
      recentSuccess: correctStreak,
      timestamp: lastSeenAt,
      build: () => makeDrillChoice(question, true, rand),
    })),
  ].sort((a, b) => a.recentSuccess - b.recentSuccess || b.timestamp - a.timestamp);

  const reviewQuestions: DailyCourseChoice[] = [];
  const reviewIds = new Set<string>();
  for (const { build } of candidates) {
    if (reviewQuestions.length === questionLimit) break;
    const question = build();
    if (question && !reviewIds.has(question.id)) {
      reviewQuestions.push(question);
      reviewIds.add(question.id);
    }
  }

  const isReviewFallback = reviewQuestions.length === 0;
  if (isReviewFallback) {
    const pool = buildDrillPool('fill-blank', difficultyByLevel[level], rand);
    for (const question of shuffleWithRand(pool, rand)) {
      const choice = makeDrillChoice(question, false, rand);
      if (choice) reviewQuestions.push(choice);
      if (reviewQuestions.length === questionLimit) break;
    }
  }

  // Prefer conversational phrases for the finish and avoid repeating warm-up cards.
  const warmup = dueCards.length ? dueCards : phrases.slice(0, questionLimit);
  const warmupEnglish = new Set(warmup.map(({ english }) => normalizeOptionText(english)));
  const outputPool = [
    ...phrases.filter(({ sectionId }) => sectionId === 'phrases'),
    ...phrases.filter(({ sectionId }) => sectionId !== 'phrases'),
  ];
  const orderedOutput = [
    ...outputPool.filter(({ english }) => !warmupEnglish.has(normalizeOptionText(english))),
    ...outputPool.filter(({ english }) => warmupEnglish.has(normalizeOptionText(english))),
  ];
  const output = { ...stageDetails[2], isFallback: false };

  return {
    stages: [
      { ...stageDetails[0], kind: 'cards', items: warmup, isFallback: dueCards.length === 0 },
      { ...stageDetails[1], kind: 'choices', items: reviewQuestions, isFallback: isReviewFallback },
      finish === 'composition'
        ? { ...output, kind: finish, items: orderedOutput.slice(0, questionLimit) }
        : {
            ...output,
            kind: finish,
            items: orderedOutput.slice(0, questionLimit).flatMap(({ id, english, japanese }) => {
              const choice = makeChoice(japanese, [japaneseAnswers], rand);
              return choice ? [{ ...choice, id, prompt: '聞こえた英語の意味を選んでください。', audioText: english }] : [];
            }),
          },
    ],
  };
}

export interface DailyCourseStageResult {
  id: DailyCourseStageId;
  correct: number;
  total: number;
  skipped: number;
}

export function summarizeDailyCourse(stageResults: readonly DailyCourseStageResult[]) {
  const correct = stageResults.reduce((sum, stage) => sum + stage.correct, 0);
  const total = stageResults.reduce((sum, stage) => sum + stage.total, 0);
  return {
    correct,
    total,
    scorePct: total > 0 ? Math.round((correct / total) * 100) : 0,
    stages: [...stageResults],
  };
}

const completionKey = (date: string) => `english-learn-daily-course-${date}`;

export function loadDailyCourseCompletion(date = getTodayString()): boolean {
  try {
    return JSON.parse(localStorage.getItem(completionKey(date)) ?? 'null') === true;
  } catch {
    return false;
  }
}

export function saveDailyCourseCompletion(date = getTodayString()): boolean {
  try {
    localStorage.setItem(completionKey(date), JSON.stringify(true));
    return true;
  } catch {
    return false;
  }
}
