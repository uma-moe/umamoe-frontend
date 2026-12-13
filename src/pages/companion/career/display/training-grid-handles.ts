import type { CompanionStageLayout } from '../../companion-scale';
import { MAX_GRID_ROWS, clampGridRect, gridColumns, type GridRect } from './training-grid';
import type { TrainingBlock } from './training-layout';

export const RESIZE_HANDLES = ['se', 's', 'sw', 'w', 'nw', 'n', 'ne', 'e'] as const;
export type GridHandle = 'move' | (typeof RESIZE_HANDLES)[number];

export function adjustPanel({
  block,
  layout,
  start,
  handle,
  dx,
  dy
}: {
  block: TrainingBlock;
  layout: CompanionStageLayout;
  start: GridRect;
  handle: GridHandle;
  dx: number;
  dy: number;
}): GridRect {
  if (handle === 'move') {
    return clampGridRect(block, { ...start, x: start.x + dx, y: start.y + dy }, layout);
  }

  const next = { ...start };
  const right = start.x + start.w;
  const bottom = start.y + start.h;
  if (handle.includes('w')) next.w = Math.min(right, start.w - dx);
  if (handle.includes('e')) next.w = Math.min(gridColumns(layout) - start.x, start.w + dx);
  if (handle.includes('n')) next.h = Math.min(bottom, start.h - dy);
  if (handle.includes('s')) next.h = Math.min(MAX_GRID_ROWS - start.y, start.h + dy);

  // Anchor the opposite edge even when a minimum size stops the handle.
  const rect = clampGridRect(block, next, layout);
  rect.x = handle.includes('w') ? right - rect.w : start.x;
  rect.y = handle.includes('n') ? bottom - rect.h : start.y;
  return rect;
}
