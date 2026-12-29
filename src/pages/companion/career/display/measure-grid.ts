import type { CompanionStageLayout } from '../../companion-scale';
import { GRID_ROW_HEIGHT, clampGridRect, gridColumns, type TrainingGrid } from './training-grid';
import { TRAINING_BLOCKS } from './training-layout';

/** Text rounds up when the editor zooms the HUD down, so panels get a little spare height. */
const SPARE_HEIGHT = 1.02;

/** Reads the automatic layout off the page, so nothing moves when editing starts. */
export function measureTrainingGrid(
  frame: HTMLElement,
  layout: CompanionStageLayout
): TrainingGrid | undefined {
  const grid: TrainingGrid = {};
  const width = frame.clientWidth;
  const zoom = frame.getBoundingClientRect().width / frame.offsetWidth;
  if (!width || !zoom) return;

  const columns = gridColumns(layout);
  let y = 0;
  for (const row of frame.querySelectorAll<HTMLElement>('.training-row')) {
    const area = row.getBoundingClientRect();
    let rowHeight = 0;
    for (const panel of row.querySelectorAll<HTMLElement>('[data-training-block]')) {
      const block = TRAINING_BLOCKS.find((id) => id === panel.dataset.trainingBlock);
      if (!block) continue;

      const rect = panel.getBoundingClientRect();
      const left = Math.round(((rect.left - area.left) / area.width) * columns);
      const right = Math.round(((rect.right - area.left) / area.width) * columns);
      const top = Math.round((rect.top - area.top) / zoom / GRID_ROW_HEIGHT);
      const h = Math.ceil((rect.height * SPARE_HEIGHT) / zoom / GRID_ROW_HEIGHT);
      grid[block] = clampGridRect(block, { x: left, y: y + top, w: right - left, h }, layout);
      rowHeight = Math.max(rowHeight, top + h);
    }

    y += rowHeight;
  }

  return Object.keys(grid).length ? grid : undefined;
}
