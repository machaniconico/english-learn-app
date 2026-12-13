import { part1Sets } from '../data/toeic/part1-listening';
import { part2Sets } from '../data/toeic/part2-listening';
import { part3Conversations } from '../data/toeic/part3-listening';
import { part4Talks } from '../data/toeic/part4-listening';
import { fillInBlankSets } from '../data/toeic/fill-in-blank';
import { readingPassages } from '../data/toeic/reading-passages';
import type { ConversationLine } from '../data/types';
import { shuffleWithRand } from './array';

export type MockCourseId = 'short' | 'standard';
export type MockPart = 1 | 2 | 3 | 4 | 5 | 7;

interface QuestionDetails {
  id: string;
  sourceId: string;
  questionKey: string | number;
  prompt: string;
  options: readonly string[];
  correctIndex: number;
  explanation: string;
}

export type MockQuestion = QuestionDetails & (
  | { part: 1; scenarioEn: string }
  | { part: 2 }
  | { part: 3; conversation: ConversationLine[] }
  | { part: 4; talk: string }
  | { part: 5 }
  | { part: 7; passage: string; passageTitle: string }
);

export const MOCK_COURSES = {
  short: { label: '15分ミニ模試', seconds: 900, multiplier: 1 },
  standard: { label: '30分実践模試', seconds: 1800, multiplier: 2 },
} as const;

export const MOCK_PARTS = [
  { part: 1, label: '写真描写', minutes: 1, min: 2, max: 2 },
  { part: 2, label: '応答問題', minutes: 2, min: 3, max: 3 },
  { part: 3, label: '会話問題', minutes: 3, min: 3, max: 3 },
  { part: 4, label: '説明文問題', minutes: 3, min: 3, max: 3 },
  { part: 5, label: '短文穴埋め', minutes: 2, min: 3, max: 4 },
  { part: 7, label: '読解問題', minutes: 4, min: 3, max: 4 },
] as const;

export function buildMockExam(course: MockCourseId, rand = Math.random): MockQuestion[] {
  const { multiplier } = MOCK_COURSES[course];
  const sample = <T>(items: readonly T[], count: number) => shuffleWithRand(items, rand).slice(0, count);
  const from = (part: MockPart, sourceId: string, questionKey: string | number) => ({
    id: `${part}:${sourceId}:${questionKey}`,
    sourceId,
    questionKey,
  });

  const photos = sample(part1Sets.flatMap((set) => set.questions.map((q) => ({
    ...from(1, set.id, q.id), part: 1 as const, prompt: q.scenario, scenarioEn: q.scenarioEn,
    options: q.options, correctIndex: q.correctIndex, explanation: q.explanation,
  }))), 2 * multiplier);
  const responses = sample(part2Sets.flatMap((set) => set.questions.map((q) => ({
    ...from(2, set.id, q.id), part: 2 as const, prompt: q.question,
    options: q.responses, correctIndex: q.correctIndex, explanation: q.explanation,
  }))), 3 * multiplier);
  const conversations = sample(part3Conversations.filter((group) => group.questions.length === 3), multiplier)
    .flatMap((group) => group.questions.map((q, index) => ({
      ...from(3, group.id, index), part: 3 as const, prompt: q.question, conversation: group.conversation,
      options: q.options, correctIndex: q.correctIndex, explanation: q.explanation,
    })));
  const talks = sample(part4Talks.filter((group) => group.questions.length === 3), multiplier)
    .flatMap((group) => group.questions.map((q, index) => ({
      ...from(4, group.id, index), part: 4 as const, prompt: q.question, talk: group.talk,
      options: q.options, correctIndex: q.correctIndex, explanation: q.explanation,
    })));
  const reading = sample(readingPassages, multiplier)
    .flatMap((group) => group.questions.map((q) => ({
      ...from(7, group.id, q.id), part: 7 as const, prompt: q.question,
      passage: group.passage, passageTitle: group.title,
      options: q.options, correctIndex: q.correctIndex, explanation: q.explanation,
    })));
  // 本文の設問数に合わせて Part 5 の出題数を調整し、総数を揃える。
  const blanks = sample(fillInBlankSets.flatMap((set) => set.questions.map((q) => ({
    ...from(5, set.id, q.id), part: 5 as const, prompt: q.sentence,
    options: q.options, correctIndex: q.correctIndex, explanation: q.explanation,
  }))), 7 * multiplier - reading.length);

  return [...photos, ...responses, ...conversations, ...talks, ...blanks, ...reading];
}

interface MockAccuracy {
  correct: number;
  total: number;
  accuracy: number;
}

export interface MockGradeResult extends MockAccuracy {
  listening: MockAccuracy & { score: number };
  reading: MockAccuracy & { score: number };
  totalScore: number;
  byPart: Record<MockPart, MockAccuracy>;
}

export function gradeMockExam(
  questions: MockQuestion[],
  answers: Record<string, number | null>,
): MockGradeResult {
  const count = (items: MockQuestion[]): MockAccuracy => {
    const correct = items.filter((q) => answers[q.id] === q.correctIndex).length;
    return { correct, total: items.length, accuracy: items.length ? correct / items.length * 100 : 0 };
  };
  const scoreSection = (items: MockQuestion[]) => {
    const result = count(items);
    return { ...result, score: 5 + 5 * Math.round(result.accuracy * 98 / 100) };
  };

  const listening = scoreSection(questions.filter((q) => q.part <= 4));
  const reading = scoreSection(questions.filter((q) => q.part >= 5));
  const byPart = Object.fromEntries(MOCK_PARTS.map(({ part }) => [
    part, count(questions.filter((q) => q.part === part)),
  ])) as MockGradeResult['byPart'];

  return { ...count(questions), listening, reading, totalScore: listening.score + reading.score, byPart };
}

export interface MockHistoryEntry {
  course: MockCourseId;
  completedAt: number;
  correct: number;
  total: number;
  totalScore: number;
}

const HISTORY_KEY = 'english-learn-toeic-mock-history';
const HISTORY_LIMIT = 30;

function isHistoryEntry(value: unknown): value is MockHistoryEntry {
  if (typeof value !== 'object' || value === null) return false;
  const { course, completedAt, correct, total, totalScore } = value as Partial<MockHistoryEntry>;
  return (course === 'short' || course === 'standard')
    && typeof completedAt === 'number' && Number.isFinite(new Date(completedAt).getTime())
    && typeof total === 'number' && Number.isSafeInteger(total) && total > 0
    && typeof correct === 'number' && Number.isInteger(correct) && correct >= 0 && correct <= total
    && typeof totalScore === 'number' && totalScore >= 10 && totalScore <= 990 && totalScore % 5 === 0;
}

export function loadMockHistory(): MockHistoryEntry[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isHistoryEntry).slice(0, HISTORY_LIMIT) : [];
  } catch {
    return [];
  }
}

export function saveMockHistory(history: MockHistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, HISTORY_LIMIT)));
  } catch {
    // 模試の採点結果はストレージが使えない場合も画面に表示する。
  }
}
