// 「英語フレーズ ↔ 日本語訳」の4択に使えるレッスンかを判定する。
// grammar 全体と下記の TOEIC カテゴリは文法・音声変化の解説カードで、出題や誤答に混ぜると問題が成立しない。
// 学習ページの閲覧には使うので、データ側ではなく出題側で除外する。

const EXPLANATION_ONLY_CATEGORY_IDS: ReadonlySet<string> = new Set(['toeic-p5g', 'toeic-lst'])

export function isDrillablePhraseSource(sectionId: string, categoryId: string): boolean {
  return sectionId !== 'grammar' && !EXPLANATION_ONLY_CATEGORY_IDS.has(categoryId)
}
