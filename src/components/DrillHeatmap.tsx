import { Grid3x3, Target } from 'lucide-react';
import {
  buildDrillHeatmap,
  findWeakestCell,
  type HeatmapCellStatus,
} from '../utils/drillHeatmap';
import type { DrillStatsData } from '../utils/drillStats';
import {
  DRILL_DIFFICULTIES,
  type DrillDifficulty,
  type DrillGenre,
} from '../utils/drillTypes';

interface DrillHeatmapProps {
  stats: DrillStatsData;
  onSelectCell: (genre: DrillGenre, difficulty: DrillDifficulty) => void;
  title?: string;
}

const CELL_STYLES: Record<HeatmapCellStatus, string> = {
  unplayed:
    'border-gray-200 bg-gray-50 text-gray-400 hover:border-sky-300 hover:bg-sky-50/60 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-500 dark:hover:border-sky-700',
  weak:
    'border-red-200 bg-red-50 text-red-800 hover:border-red-400 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:border-red-700',
  developing:
    'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-400 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:border-amber-700',
  strong:
    'border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-400 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:border-emerald-700',
};

export default function DrillHeatmap({
  stats,
  onSelectCell,
  title = 'ジャンル×難易度 苦手ヒートマップ',
}: DrillHeatmapProps) {
  const rows = buildDrillHeatmap(stats);
  const weakest = findWeakestCell(stats);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Grid3x3 className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">{title}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-red-300 dark:bg-red-700" aria-hidden="true" />
            苦手(&lt;60%)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-300 dark:bg-amber-700" aria-hidden="true" />
            練習中(60-79%)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-300 dark:bg-emerald-700" aria-hidden="true" />
            得意(80%+)
          </span>
        </div>
      </div>

      {weakest && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 dark:border-amber-800/60 dark:bg-amber-950/30">
          <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
            最弱ポイント:{' '}
            <span className="font-bold">
              {weakest.genreLabel} × {weakest.difficultyLabel}
            </span>
            （{weakest.accuracy}% / {weakest.answered}問）
          </p>
          <button
            type="button"
            onClick={() => onSelectCell(weakest.genre, weakest.difficulty)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            <Target className="h-3.5 w-3.5" aria-hidden="true" />
            最弱ポイントを練習
          </button>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] border-separate border-spacing-1.5 text-center">
          <thead>
            <tr>
              <th className="w-24 text-left text-xs font-semibold text-gray-500 dark:text-gray-400">
                ジャンル
              </th>
              {DRILL_DIFFICULTIES.map((d) => (
                <th
                  key={d.value}
                  className="text-xs font-semibold text-gray-600 dark:text-gray-300"
                >
                  {d.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.genre}>
                <th
                  scope="row"
                  className="text-left text-xs font-bold text-gray-700 dark:text-gray-200"
                >
                  {row.genreLabel}
                </th>
                {row.cells.map((cell) => {
                  const ariaLabel =
                    cell.answered > 0
                      ? `${cell.genreLabel} ${cell.difficultyLabel} ${cell.answered}問中${cell.correct}問正解 ${cell.accuracy}% クリックして練習`
                      : `${cell.genreLabel} ${cell.difficultyLabel} 未回答 クリックして練習`;
                  return (
                    <td key={cell.difficulty}>
                      <button
                        type="button"
                        onClick={() => onSelectCell(cell.genre, cell.difficulty)}
                        aria-label={ariaLabel}
                        className={`w-full cursor-pointer rounded-xl border px-2 py-2 transition-colors focus:outline-none focus:ring-2 focus:ring-sky-400 ${CELL_STYLES[cell.status]}`}
                      >
                        <div className="text-sm font-bold leading-tight">
                          {cell.answered > 0 ? `${cell.accuracy}%` : '—'}
                        </div>
                        <div className="mt-0.5 text-[10px] font-medium opacity-75">
                          {cell.answered > 0 ? `${cell.correct}/${cell.answered}` : '未回答'}
                        </div>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">
        セルをクリックすると、そのジャンル・難易度でドリルを開始します。
      </p>
    </div>
  );
}
