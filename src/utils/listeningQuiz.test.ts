import { describe, it, expect } from 'vitest';
import { pickDistractors, buildListeningOptions } from './listeningQuiz';
import type { PhraseItem } from '../data/types';

function item(id: string, japanese: string): PhraseItem {
  return { id, english: `en-${id}`, japanese } as PhraseItem;
}

const pool = [
  item('1', 'いち'),
  item('2', 'に'),
  item('3', 'さん'),
  item('4', 'よん'),
  item('5', 'ご'),
];

describe('pickDistractors', () => {
  it('正解(correctId)の項目は必ず除外される', () => {
    // correct='1'(いち) を除いた4件から選ぶので「いち」は決して含まれない。
    for (let i = 0; i < 20; i++) {
      const d = pickDistractors(pool, '1', 3);
      expect(d).not.toContain('いち');
    }
  });

  it('count 件を返す(候補が十分なとき)', () => {
    expect(pickDistractors(pool, '1', 3)).toHaveLength(3);
  });

  it('候補が count に満たなければある分だけ返す', () => {
    const small = [item('1', 'a'), item('2', 'b')];
    // correct='1' を除くと1件 → count=3 でも1件
    expect(pickDistractors(small, '1', 3)).toHaveLength(1);
  });

  it('返り値はすべて非正解項目の日本語訳', () => {
    const d = pickDistractors(pool, '1', 4);
    const allowed = new Set(['に', 'さん', 'よん', 'ご']);
    expect(d.every((x) => allowed.has(x))).toBe(true);
    // 4件すべて(重複なし)
    expect(new Set(d).size).toBe(4);
  });

  it('correctId が存在しなくても全件から選べる', () => {
    const d = pickDistractors(pool, 'nonexistent', 5);
    expect(d).toHaveLength(5);
  });
});

describe('pickDistractors: 重複・形式・補充', () => {
  it('別IDでも空白違い・同文の訳は正解にも互いにも重複させない', () => {
    const items = [
      item('1', 'ありがとう'),
      item('2', ' ありがとう '),
      item('3', 'おはよう'),
      item('4', 'おはよう'),
      item('5', 'こんばんは'),
      item('6', 'さようなら'),
    ];
    const d = pickDistractors(items, '1', 3);
    expect(new Set(d.map((x) => x.trim())).size).toBe(d.length);
    expect(d.map((x) => x.trim())).not.toContain('ありがとう');
    expect(d).toHaveLength(3);
  });

  it('同形式がレッスン内に足りないときは fallback から同形式で補う', () => {
    const items = [
      item('1', '何時ですか？'),
      item('2', '手伝ってくれる？'),
      item('3', 'よく眠れた？'),
      item('4', '鍵を忘れた'),
    ];
    const fallback = [item('9', '駅はどこですか？'), item('10', '鍵を忘れた')];
    const d = pickDistractors(items, '1', 3, fallback);
    expect(d).toHaveLength(3);
    expect(d.every((x) => /？$/.test(x))).toBe(true);
  });

  it('候補が全くなければ空配列', () => {
    expect(pickDistractors([item('1', 'a')], '1', 3)).toEqual([]);
  });
});

describe('buildListeningOptions', () => {
  const rand = () => 0.999; // 位置を常に末尾側に寄せる
  const correct = item('1', 'りんご');

  it('誤答が足りなくても correctIndex は実際の選択肢数の範囲内で、正解が指す', () => {
    const only = buildListeningOptions(correct, [correct, item('2', ' りんご ')], [correct], rand);
    expect(only.options).toEqual(['りんご']);
    expect(only.correctIndex).toBe(0);

    const one = buildListeningOptions(correct, [item('3', 'みかん')], [], rand);
    expect(one.options).toHaveLength(2);
    expect(one.options[one.correctIndex]).toBe('りんご');
  });

  it('十分な候補があれば3択で正解位置が正しい', () => {
    for (const r of [0, 0.4, 0.99]) {
      const res = buildListeningOptions(correct, pool, pool, () => r);
      expect(res.options).toHaveLength(3);
      expect(res.options[res.correctIndex]).toBe('りんご');
    }
  });
});
