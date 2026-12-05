import { percentage } from './quizScoreDisplay';
import type { DrillStatsData } from './drillStats';
import {
  DRILL_DIFFICULTIES,
  DRILL_GENRES,
  type DrillDifficulty,
  type DrillGenre,
} from './drillTypes';

export type HeatmapCellStatus = 'unplayed' | 'weak' | 'developing' | 'strong';

export interface DrillHeatmapCell {
  genre: DrillGenre;
  genreLabel: string;
  difficulty: DrillDifficulty;
  difficultyLabel: string;
  answered: number;
  correct: number;
  accuracy: number;
  status: HeatmapCellStatus;
}

export interface DrillHeatmapRow {
  genre: DrillGenre;
  genreLabel: string;
  cells: DrillHeatmapCell[];
}

export function classifyHeatmapStatus(answered: number, accuracy: number): HeatmapCellStatus {
  if (answered === 0) return 'unplayed';
  if (accuracy < 60) return 'weak';
  if (accuracy < 80) return 'developing';
  return 'strong';
}

/** 5ジャンル × 4難易度のヒートマップ行列を生成する。 */
export function buildDrillHeatmap(stats: DrillStatsData): DrillHeatmapRow[] {
  return DRILL_GENRES.map(({ value: genre, label: genreLabel }) => ({
    genre,
    genreLabel,
    cells: DRILL_DIFFICULTIES.map(({ value: difficulty, label: difficultyLabel }) => {
      const totals = stats.byGenreDifficulty[genre]?.[difficulty] ?? { answered: 0, correct: 0 };
      const accuracy = percentage(totals.correct, totals.answered);
      return {
        genre,
        genreLabel,
        difficulty,
        difficultyLabel,
        answered: totals.answered,
        correct: totals.correct,
        accuracy,
        status: classifyHeatmapStatus(totals.answered, accuracy),
      };
    }),
  }));
}

/**
 * 回答済みセルの中で最も苦手なセル（正答率が低い順、同率なら回答数が多い順）を返す。
 * 1問も回答がない場合は null。
 */
export function findWeakestCell(stats: DrillStatsData): DrillHeatmapCell | null {
  const rows = buildDrillHeatmap(stats);
  let weakest: DrillHeatmapCell | null = null;

  for (const row of rows) {
    for (const cell of row.cells) {
      if (cell.answered === 0) continue;
      if (
        !weakest ||
        cell.accuracy < weakest.accuracy ||
        (cell.accuracy === weakest.accuracy && cell.answered > weakest.answered)
      ) {
        weakest = cell;
      }
    }
  }

  return weakest;
}
