// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '../test/test-utils';
import DrillHeatmap from './DrillHeatmap';
import { createEmptyDrillStats, recordDrillAnswer } from '../utils/drillStats';

describe('DrillHeatmap', () => {
  it('renders 5x4 matrix and invokes onSelectCell on click', () => {
    let stats = createEmptyDrillStats();
    stats = recordDrillAnswer(stats, 'listening', 'advanced', false);
    stats = recordDrillAnswer(stats, 'vocab', 'beginner', true);

    const onSelectCell = vi.fn();
    render(<DrillHeatmap stats={stats} onSelectCell={onSelectCell} />);

    expect(screen.getByText('ジャンル×難易度 苦手ヒートマップ')).toBeInTheDocument();
    expect(screen.getByText(/最弱ポイント:/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '最弱ポイントを練習' }));
    expect(onSelectCell).toHaveBeenCalledWith('listening', 'advanced');

    fireEvent.click(
      screen.getByRole('button', { name: /単語 初級 1問中1問正解 100% クリックして練習/ }),
    );
    expect(onSelectCell).toHaveBeenCalledWith('vocab', 'beginner');
  });

  it('hides weakest callout when no drill answers exist', () => {
    render(<DrillHeatmap stats={createEmptyDrillStats()} onSelectCell={() => {}} />);

    expect(screen.queryByRole('button', { name: '最弱ポイントを練習' })).not.toBeInTheDocument();
  });
});
