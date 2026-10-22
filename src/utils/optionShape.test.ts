import { describe, it, expect } from 'vitest'
import { optionShapeDistance, sortByShapeSimilarity } from './optionShape'

describe('optionShapeDistance', () => {
  it('同じ形式の単語同士は近い', () => {
    expect(optionShapeDistance('apple', 'banana')).toBeLessThan(3)
  })

  it('単語と文は遠い(文末句読点・大文字・語数)', () => {
    expect(optionShapeDistance('apple', 'I would like an apple.')).toBeGreaterThan(12)
  })

  it('日本語と英語は非常に遠い', () => {
    expect(optionShapeDistance('りんご', 'apple')).toBeGreaterThanOrEqual(100)
  })
})

describe('sortByShapeSimilarity', () => {
  it('正解に形式が近い候補を先頭に並べる', () => {
    const candidates = ['I would like to book a room.', 'cheap', 'ご予約ですか？', 'quick']
    const sorted = sortByShapeSimilarity(candidates, 'fast', (c) => c)
    expect(sorted.slice(0, 2).sort()).toEqual(['cheap', 'quick'])
  })

  it('元の配列を破壊しない', () => {
    const candidates = ['b', 'A sentence here.', 'c']
    sortByShapeSimilarity(candidates, 'a', (c) => c)
    expect(candidates).toEqual(['b', 'A sentence here.', 'c'])
  })
})
