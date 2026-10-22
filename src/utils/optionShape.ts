// 4択の選択肢の「形式」(言語・文末句読点・大文字始まり・語数・長さ)の近さを測る純粋関数。
// 単語の正解に文や長い説明が混ざり、形式だけで正解が推測できるのを防ぐために誤答選びで使う。

const CJK_PATTERN = /[぀-ヿ㐀-䶿一-鿿ｦ-ﾟ]/
const TERMINAL_PATTERN = /[.?!。？！]$/
const SHAPE_BUCKET_SIZE = 3

/** 0 に近いほど同じ形式。言語違いは 100、文末句読点違いは 12、大文字始まり違いは 4、語数・長さの比は対数で加算。 */
export function optionShapeDistance(a: string, b: string): number {
  const x = a.trim()
  const y = b.trim()
  let distance = 0

  if (CJK_PATTERN.test(x) !== CJK_PATTERN.test(y)) distance += 100
  if (TERMINAL_PATTERN.test(x) !== TERMINAL_PATTERN.test(y)) distance += 12
  if (/^[A-Z]/.test(x) !== /^[A-Z]/.test(y)) distance += 4

  distance += Math.abs(Math.log(x.split(/\s+/).length / y.split(/\s+/).length)) * 6
  distance += Math.abs(Math.log(Math.max(x.length, 1) / Math.max(y.length, 1))) * 6

  return distance
}

/**
 * 候補を correct に形式が近い順に並べ替える(安定ソート)。
 * 同じ距離帯の中は入力順を保つので、呼び出し側で事前にシャッフルしておくと距離帯内はランダムになる。
 */
export function sortByShapeSimilarity<T>(
  candidates: readonly T[],
  correct: string,
  getText: (candidate: T) => string,
): T[] {
  return candidates
    .map((candidate) => ({
      candidate,
      bucket: Math.floor(optionShapeDistance(correct, getText(candidate)) / SHAPE_BUCKET_SIZE),
    }))
    .sort((left, right) => left.bucket - right.bucket)
    .map((entry) => entry.candidate)
}

/** 重複判定用に正規化する(NFKC・連続空白の圧縮・trim)。 */
export function normalizeOptionText(text: string): string {
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

/** これ未満の距離なら「正解と同じ形式」とみなす(言語違い・文末句読点違いは必ず超える)。 */
const COMPATIBLE_DISTANCE = 12

/**
 * 正解と同じ形式の誤答を count 件選ぶ。
 * 1) tiers を順に見て、各段階の「形式が近い順」から同形式のものだけ拾う(足りるまで次の段階へ)。
 * 2) それでも足りなければ全段階から距離が近い順に補う。
 * 正解・互いと正規化後に同一の文字列は除外する。candidates は呼び出し側で事前にシャッフルしておくこと。
 */
export function pickShapedDistractors<T>(
  tiers: readonly (readonly T[])[],
  correct: string,
  count: number,
  getText: (candidate: T) => string,
): string[] {
  const used = new Set([normalizeOptionText(correct)])
  const picked: string[] = []

  const take = (candidate: T) => {
    const text = getText(candidate).trim()
    const key = normalizeOptionText(text)
    if (!key || used.has(key)) return
    used.add(key)
    picked.push(text)
  }

  for (const tier of tiers) {
    if (picked.length >= count) break
    for (const candidate of sortByShapeSimilarity(tier, correct, getText)) {
      if (picked.length >= count) break
      if (optionShapeDistance(correct, getText(candidate)) < COMPATIBLE_DISTANCE) take(candidate)
    }
  }

  if (picked.length < count) {
    for (const candidate of sortByShapeSimilarity(tiers.flat(), correct, getText)) {
      if (picked.length >= count) break
      take(candidate)
    }
  }

  return picked
}
