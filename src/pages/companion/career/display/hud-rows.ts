import { isHudPart, partDefinition } from './hud-parts';
import { MAX_GRID_ROWS, gridColumns, overlaps } from './training-grid';
import type { GridRect, TrainingGrid } from './training-grid';
import { isStatBlock, type TrainingBlock } from './training-layout';
import type { CompanionStageLayout } from '../../companion-scale';

/** How close a dragged block has to come before it joins a row, about 12px each way. */
const SNAP = { columns: 2, rows: 3 };

/** Trainings line up with trainings and stats with stats, but not with a panel beside them. */
function matches(a: TrainingBlock, b: TrainingBlock) {
  return isHudPart(a) && isHudPart(b) && partDefinition(a).height === partDefinition(b).height;
}

/** `block` and the matching blocks that stand side by side with it, without a gap. */
export function rowOf(
  grid: TrainingGrid,
  block: TrainingBlock,
  blocks: readonly TrainingBlock[]
): TrainingBlock[] {
  const row = [block];
  for (const member of row) {
    const rect = grid[member];
    if (!rect) continue;

    for (const other of blocks) {
      const next = grid[other];
      if (!next || next.y !== rect.y || row.includes(other) || !matches(block, other)) continue;
      if (next.x === rect.x + rect.w || rect.x === next.x + next.w) row.push(other);
    }
  }

  return row;
}

function rowHeight(grid: TrainingGrid, row: TrainingBlock[]) {
  return Math.max(0, ...row.map((id) => grid[id]?.h ?? 0));
}

function setRow(grid: TrainingGrid, row: TrainingBlock[], size: { y: number; h: number }) {
  const result = { ...grid };
  for (const id of row) {
    const rect = grid[id];
    if (rect) result[id] = { ...rect, ...size };
  }

  return result;
}

/** Gives a row one height again after `block` was moved or resized. */
export function levelRow({
  before,
  after,
  block,
  blocks
}: {
  before: TrainingGrid;
  after: TrainingGrid;
  block: TrainingBlock;
  blocks: readonly TrainingBlock[];
}): TrainingGrid {
  const rect = after[block];
  if (!rect || !isHudPart(block)) return after;

  const start = before[block];
  if (start && start.h !== rect.h) {
    const followed = setRow(after, rowOf(before, block, blocks), { y: rect.y, h: rect.h });
    return setRow(followed, rowOf(followed, block, blocks), { y: rect.y, h: rect.h });
  }

  // A block that joins a row takes the height that is already there.
  const row = rowOf(after, block, blocks);
  const joined = rowHeight(
    after,
    row.filter((id) => id !== block)
  );
  return joined ? setRow(after, row, { y: rect.y, h: joined }) : after;
}

function collides(grid: TrainingGrid, ids: TrainingBlock[], others: TrainingBlock[]) {
  return ids.some((id) => {
    const rect = grid[id];
    return others.some((other) => {
      const next = grid[other];
      return rect !== undefined && next !== undefined && overlaps(rect, next);
    });
  });
}

/** Makes the row of `block` taller and moves what is below it down when it gets in the way. */
export function growRow(
  grid: TrainingGrid,
  block: TrainingBlock,
  h: number,
  blocks: readonly TrainingBlock[]
): TrainingGrid {
  const rect = grid[block];
  if (!rect || h <= rect.h) return grid;

  const row = rowOf(grid, block, blocks);
  const bottom = rect.y + rect.h;
  const grown = setRow(grid, row, { y: rect.y, h: Math.min(h, MAX_GRID_ROWS - rect.y) });
  const below = blocks.filter((id) => !row.includes(id) && (grid[id]?.y ?? 0) >= bottom);
  if (!collides(grown, row, below)) return grown;

  for (const id of below) {
    const other = grown[id];
    if (!other) continue;

    grown[id] = { ...other, y: Math.min(other.y + h - rect.h, MAX_GRID_ROWS - other.h) };
  }

  return grown;
}

/** Levels rows of a layout that was saved with uneven heights, where there is room for it. */
export function levelRows(grid: TrainingGrid, blocks: readonly TrainingBlock[]): TrainingGrid {
  let result = grid;
  for (const block of blocks) {
    // Split stats could already differ on purpose, so they only change when they are edited.
    if (!isHudPart(block) || isStatBlock(block)) continue;

    const row = rowOf(result, block, blocks);
    const rect = result[block];
    const h = rowHeight(result, row);
    if (!rect || rect.h === h) continue;

    const level = setRow(result, row, { y: rect.y, h });
    const others = blocks.filter((id) => !row.includes(id));
    if (!collides(level, row, others)) result = level;
  }

  return result;
}

/** Pulls a dragged block against a matching neighbor that is almost in line with it. */
export function snapToRow({
  grid,
  block,
  rect,
  blocks,
  layout
}: {
  grid: TrainingGrid;
  block: TrainingBlock;
  rect: GridRect;
  blocks: readonly TrainingBlock[];
  layout: CompanionStageLayout;
}): GridRect {
  let best: GridRect | undefined;
  let nearest = Infinity;
  for (const other of blocks) {
    const next = grid[other];
    if (!next || other === block || !matches(block, other)) continue;

    const rows = Math.abs(rect.y - next.y);
    if (rows > SNAP.rows) continue;

    for (const x of [next.x + next.w, next.x - rect.w]) {
      const columns = Math.abs(rect.x - x);
      const distance = columns + rows;
      if (columns > SNAP.columns || distance >= nearest) continue;
      if (x < 0 || x + rect.w > gridColumns(layout)) continue;

      nearest = distance;
      best = { x, y: next.y, w: rect.w, h: next.h };
    }
  }

  return best ?? rect;
}
