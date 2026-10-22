import type { PhraseItem } from '../data/types';
import { shuffleArray, shuffleWithRand } from './array';
import { pickShapedDistractors } from './optionShape';

// リスニングクイズの誤答(distractor)生成ロジック(純粋)。
// ListeningQuiz.tsx から抽出。React/DOM 非依存でテスト可能。

/**
 * 正解(correctId)を除いた項目から、正解の日本語訳と同じ形式のもの(同じ形式内はランダム)を count 件選び、その日本語訳を返す。
 * items で同形式が足りなければ fallbackItems から補う。正解と正規化後に同文の訳・訳同士の重複は除外する。
 * 候補が count に満たなければある分だけ返す。
 */
export function pickDistractors(
  items: PhraseItem[],
  correctId: string,
  count: number,
  fallbackItems: PhraseItem[] = [],
): string[] {
  const correct = items.find((item) => item.id === correctId);
  const prepare = (list: PhraseItem[]) => shuffleArray(list.filter((item) => item.id !== correctId));
  return pickShapedDistractors(
    [prepare(items), prepare(fallbackItems)],
    correct?.japanese ?? '',
    count,
    (item) => item.japanese,
  );
}

/**
 * 日替わりチャレンジのリスニング選択肢(正解 + 最大2誤答)を作る。
 * 誤答が足りないときは実際の選択肢数の範囲で正解位置を決める(correctIndex は必ず options 内)。
 */
export function buildListeningOptions(
  correct: PhraseItem,
  sameSectionPhrases: PhraseItem[],
  allPhrases: PhraseItem[],
  rand: () => number,
): { options: string[]; correctIndex: number } {
  const prepare = (list: PhraseItem[]) =>
    shuffleWithRand(list.filter((item) => item.id !== correct.id), rand);
  const wrong = pickShapedDistractors(
    [prepare(sameSectionPhrases), prepare(allPhrases)],
    correct.japanese,
    2,
    (item) => item.japanese,
  );
  const correctIndex = Math.floor(rand() * (wrong.length + 1));
  const options = [...wrong];
  options.splice(correctIndex, 0, correct.japanese);
  return { options, correctIndex };
}
