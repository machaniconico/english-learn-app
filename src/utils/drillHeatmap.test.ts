import { describe, expect, it } from 'vitest';
import { createEmptyDrillStats, recordDrillAnswer } from './drillStats';
import { buildDrillHeatmap, classifyHeatmapStatus, findWeakestCell } from './drillHeatmap';

describe('drillHeatmap', () => {
  it('classifies cell statuses across accuracy boundaries', () => {
    expect(classifyHeatmapStatus(0, 0)).toBe('unplayed');
    expect(classifyHeatmapStatus(5, 0)).toBe('weak');
    expect(classifyHeatmapStatus(5, 59)).toBe('weak');
    expect(classifyHeatmapStatus(5, 60)).toBe('developing');
    expect(classifyHeatmapStatus(5, 79)).toBe('developing');
    expect(classifyHeatmapStatus(5, 80)).toBe('strong');
    expect(classifyHeatmapStatus(5, 100)).toBe('strong');
  });

  it('builds a 5x4 genre x difficulty matrix', () => {
    let stats = createEmptyDrillStats();
    stats = recordDrillAnswer(stats, 'vocab', 'beginner', true);
    stats = recordDrillAnswer(stats, 'vocab', 'beginner', true);
    stats = recordDrillAnswer(stats, 'listening', 'advanced', false);

    const rows = buildDrillHeatmap(stats);
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.cells.length === 4)).toBe(true);

    const vocabBeginner = rows.find((r) => r.genre === 'vocab')!.cells.find(
      (c) => c.difficulty === 'beginner',
    )!;
    expect(vocabBeginner.answered).toBe(2);
    expect(vocabBeginner.accuracy).toBe(100);
    expect(vocabBeginner.status).toBe('strong');

    const listeningAdvanced = rows.find((r) => r.genre === 'listening')!.cells.find(
      (c) => c.difficulty === 'advanced',
    )!;
    expect(listeningAdvanced.answered).toBe(1);
    expect(listeningAdvanced.accuracy).toBe(0);
    expect(listeningAdvanced.status).toBe('weak');
  });

  it('returns null for weakest cell when no answers exist', () => {
    expect(findWeakestCell(createEmptyDrillStats())).toBeNull();
  });

  it('picks lowest accuracy cell and breaks ties by higher answered count', () => {
    let stats = createEmptyDrillStats();
    // fill-blank beginner: 1/2 (50%)
    stats = recordDrillAnswer(stats, 'fill-blank', 'beginner', true);
    stats = recordDrillAnswer(stats, 'fill-blank', 'beginner', false);
    // listening intermediate: 2/4 (50%) -> same accuracy, more attempts -> wins
    stats = recordDrillAnswer(stats, 'listening', 'intermediate', true);
    stats = recordDrillAnswer(stats, 'listening', 'intermediate', true);
    stats = recordDrillAnswer(stats, 'listening', 'intermediate', false);
    stats = recordDrillAnswer(stats, 'listening', 'intermediate', false);
    // vocab advanced: 4/4 (100%)
    stats = recordDrillAnswer(stats, 'vocab', 'advanced', true);

    const weakest = findWeakestCell(stats);
    expect(weakest?.genre).toBe('listening');
    expect(weakest?.difficulty).toBe('intermediate');
    expect(weakest?.accuracy).toBe(50);
  });
});
