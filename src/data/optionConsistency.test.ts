import { describe, it, expect } from 'vitest'
import { drillExpertQuestions } from './drillExpert'
import { dailyQuizQuestions } from './dailyQuiz'
import { levelTestQuestions } from './levelTest'
import { fillInBlankSets } from './toeic/fill-in-blank'
import { readingPassages } from './toeic/reading-passages'
import { part1Sets } from './toeic/part1-listening'
import { part3Conversations } from './toeic/part3-listening'
import { part4Talks } from './toeic/part4-listening'
import { buildDrillPool } from '../utils/drillQuestionBank'
import { buildListeningOptions, pickDistractors } from '../utils/listeningQuiz'
import { sections } from './sections'

// 4択の選択肢の「形式」が 1 つだけ浮いていないか(単語 3 つに文 1 つ、英語 3 つに日本語 1 つ等)を検査する。
// 形式が浮くと、内容を読まなくても正解・誤答が推測できてしまう。

const CJK = /[぀-ヿ一-鿿]/
const TERMINAL = /[.?!。？！]$/

/** 他 3 つが同じ値で 1 つだけ違うときその添字、なければ -1。 */
function oddIndex(values: readonly (string | number | boolean)[]): number {
  return values.findIndex((value, i) => {
    const others = values.filter((_, j) => j !== i)
    return others.every((other) => other === others[0]) && value !== others[0]
  })
}

function hasOddOption(options: readonly string[]): boolean {
  const trimmed = options.map((option) => option.trim())
  if (oddIndex(trimmed.map((option) => CJK.test(option))) >= 0) return true
  if (oddIndex(trimmed.map((option) => TERMINAL.test(option))) >= 0) return true

  const words = trimmed.map((option) => option.split(/\s+/).length)
  // 日本語は空白区切りの語数に意味がないので、語数の比較は英語の選択肢だけに行う。
  const i = trimmed.some((o) => CJK.test(o)) ? -1 : oddIndex(words.map((count) => (count === 1 ? 1 : count <= 3 ? 2 : 3)))
  if (i >= 0) {
    const others = words.filter((_, j) => j !== i).sort((x, y) => x - y)
    if (Math.abs(words[i] - others[1]) >= 3) return true
  }

  return trimmed.some((option, i) => {
    const others = trimmed.filter((_, j) => j !== i).map((other) => other.length).sort((a, b) => a - b)
    const median = others[1]
    return (
      Math.abs(option.length - median) >= 12 &&
      (option.length > median * 2.5 || option.length < median / 2.5) &&
      others[2] < median * 2 + 6 &&
      others[0] > median / 2 - 1
    )
  })
}

function staticOptionSets(): string[][] {
  return [
    ...drillExpertQuestions.map((q) => q.options),
    ...dailyQuizQuestions.map((q) => q.options),
    ...levelTestQuestions.map((q) => q.options),
    ...fillInBlankSets.flatMap((set) => set.questions.map((q) => q.options)),
    ...readingPassages.flatMap((p) => p.questions.map((q) => q.options)),
    ...part1Sets.flatMap((set) => set.questions.map((q) => q.options)),
    ...part3Conversations.flatMap((c) => c.questions.map((q) => q.options)),
    ...part4Talks.flatMap((t) => t.questions.map((q) => q.options)),
  ].map((options) => [...options])
}

describe('4択データの選択肢形式の一貫性', () => {
  it('静的データで日本語/英語や文末句読点が 1 つだけ浮く問題がない(文法形の語数差は除く)', () => {
    const sets = staticOptionSets()
    const offenders = sets.filter((options) => oddIndex(options.map((o) => CJK.test(o))) >= 0)
    expect(offenders).toEqual([])
    // 文法形の変化を問う問題(to make / make / made 等)の誤検出を含む既知の残件の上限。増やさないこと。
    expect(sets.filter(hasOddOption).length).toBeLessThanOrEqual(12)
  })

  it('動的生成のドリル問題でも浮く選択肢はごく少数に収まる', () => {
    let seed = 12345
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const pools = (['vocab', 'en-ja', 'ja-en', 'listening'] as const).flatMap((genre) =>
      (['beginner', 'intermediate', 'advanced'] as const).flatMap((difficulty) =>
        buildDrillPool(genre, difficulty, rand),
      ),
    )
    const odd = pools.filter((q) => hasOddOption(q.options))
    expect(pools.length).toBeGreaterThan(1000)
    expect(odd.length / pools.length).toBeLessThan(0.02)
  })

  it('リスニングクイズ(同レッスン + 全体補充)の選択肢も浮かない', () => {
    const all = sections.flatMap((section) => section.categories.flatMap((c) => c.lessons.flatMap((l) => l.items)))
    const sets = sections.flatMap((section) =>
      section.categories.flatMap((category) =>
        category.lessons.flatMap((lesson) =>
          lesson.items.map((phrase) => [phrase.japanese, ...pickDistractors(lesson.items, phrase.id, 3, all)]),
        ),
      ),
    )
    expect(sets.length).toBeGreaterThan(500)
    expect(sets.every((options) => options.length === 4)).toBe(true)
    expect(sets.filter(hasOddOption).length / sets.length).toBeLessThan(0.02)
  })

  it('日替わりチャレンジのリスニング(3択)も浮かず、correctIndex が範囲内', () => {
    const all = sections.flatMap((section) => section.categories.flatMap((c) => c.lessons.flatMap((l) => l.items)))
    let seed = 777
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const sets = sections.flatMap((section) => {
      const sectionItems = section.categories.flatMap((c) => c.lessons.flatMap((l) => l.items))
      return sectionItems.map((phrase) => buildListeningOptions(phrase, sectionItems, all, rand))
    })
    expect(sets.every((s) => s.options.length === 3 && s.correctIndex >= 0 && s.correctIndex < 3)).toBe(true)
    const odd = sets.filter(
      (s) =>
        oddIndex(s.options.map((o) => CJK.test(o))) >= 0 || oddIndex(s.options.map((o) => TERMINAL.test(o.trim()))) >= 0,
    )
    expect(odd.length / sets.length).toBeLessThan(0.02)
  })
})
