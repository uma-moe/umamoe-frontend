import type { CompanionStageLayout } from '../../companion-scale';
import { DEFAULT_TRAINING_ORDER, type TrainingBlock } from './training-layout';

export type GridRect = { x: number; y: number; w: number; h: number };
export type TrainingGrid = Partial<Record<TrainingBlock, GridRect>>;

export const GRID_COLUMN_STEPS = 8;
export const GRID_ROW_STEPS = 4;
export const GRID_ROW_HEIGHT = 16 / GRID_ROW_STEPS;
export const MAX_GRID_ROWS = 512 * GRID_ROW_STEPS;
const MIN_PANEL_WIDTH = 2 * GRID_COLUMN_STEPS;
const MIN_PANEL_HEIGHT = 2 * GRID_ROW_STEPS;
const MAX_PANEL_ROWS = 48 * GRID_ROW_STEPS;
const DEFAULT_HEIGHT_UNITS: Record<TrainingBlock, number> = {
  header: 12,
  timeline: 7,
  setup: 4,
  training: 25,
  skills: 21,
  spotlight: 25,
  deck: 21,
  scenario: 21,
  details: 21,
  footer: 4
};

export function gridColumns(layout: CompanionStageLayout): number {
  return (layout === 'wide' ? 24 : 12) * GRID_COLUMN_STEPS;
}

function minimumAutoWidth(block: TrainingBlock, layout: CompanionStageLayout) {
  if (block === 'header') return (layout === 'wide' ? 15 : 12) * GRID_COLUMN_STEPS;
  if (block === 'training') return (layout === 'wide' ? 12 : 10) * GRID_COLUMN_STEPS;
  if (layout === 'tall') return 6 * GRID_COLUMN_STEPS;

  return (block === 'skills' ? 8 : 7) * GRID_COLUMN_STEPS;
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;

  return Math.min(max, Math.max(min, Math.round(value)));
}

export function clampGridRect(
  _block: TrainingBlock,
  rect: GridRect,
  layout: CompanionStageLayout
): GridRect {
  const columns = gridColumns(layout);
  const w = clamp(rect.w, MIN_PANEL_WIDTH, columns);
  const h = clamp(rect.h, MIN_PANEL_HEIGHT, MAX_PANEL_ROWS);

  return {
    x: clamp(rect.x, 0, columns - w),
    y: clamp(rect.y, 0, MAX_GRID_ROWS - h),
    w,
    h
  };
}

function overlaps(a: GridRect, b: GridRect) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function fitRows(rows: TrainingBlock[][], layout: CompanionStageLayout) {
  const columns = gridColumns(layout);
  const fitted: TrainingBlock[][] = [];
  for (const row of rows) {
    let group: TrainingBlock[] = [];
    for (const block of row) {
      const width = columns / (group.length + 1);
      if (
        !Number.isInteger(width) ||
        minimumAutoWidth(block, layout) > width ||
        group.some((id) => minimumAutoWidth(id, layout) > width)
      ) {
        fitted.push(group);
        group = [];
      }

      group.push(block);
    }

    if (group.length) fitted.push(group);
  }

  return fitted;
}

interface MissingBlock {
  preferred: GridRect;
  placed: GridRect[];
  block: TrainingBlock;
  layout: CompanionStageLayout;
}

function slotAtRow({ preferred, placed, layout, block }: MissingBlock) {
  const columns = gridColumns(layout);
  const minWidth = minimumAutoWidth(block, layout);
  const occupied = placed
    .filter((rect) => preferred.y < rect.y + rect.h && rect.y < preferred.y + preferred.h)
    .sort((a, b) => a.x - b.x);

  let start = 0;
  let best: GridRect | undefined;
  for (let index = 0; index <= occupied.length; index++) {
    const next = occupied[index];
    const end = next?.x ?? columns;
    const w = Math.min(end - start, preferred.w);
    if (w >= minWidth) {
      const x = clamp(preferred.x, start, end - w);
      const nearer = best && Math.abs(x - preferred.x) < Math.abs(best.x - preferred.x);
      if (!best || w > best.w || (w === best.w && nearer)) best = { ...preferred, x, w };
    }

    if (next) start = Math.max(start, next.x + next.w);
  }

  return best;
}

function largestGap(preferred: GridRect, placed: GridRect[]) {
  // Nine other panels can cover at most 1,728 rows, leaving a gap of at least 32.
  let start = 0;
  let best = { ...preferred, y: 0, h: 0 };
  for (const rect of [...placed].sort((a, b) => a.y - b.y)) {
    const height = rect.y - start;
    if (height > best.h) best = { ...preferred, y: start, h: height };

    start = Math.max(start, rect.y + rect.h);
  }

  const remaining = MAX_GRID_ROWS - start;
  if (remaining > best.h) best = { ...preferred, y: start, h: remaining };

  return { ...best, h: Math.min(best.h, preferred.h) };
}

function placeMissingBlock({ preferred, placed, block, layout }: MissingBlock): GridRect {
  if (!placed.some((other) => overlaps(preferred, other))) return preferred;

  const nearby = new Set([preferred.y]);
  let bottom = 0;
  for (const rect of placed) {
    const above = rect.y - preferred.h;
    const end = rect.y + rect.h;
    bottom = Math.max(bottom, end);
    if (above >= 0 && Math.abs(above - preferred.y) < preferred.h) nearby.add(above);
    if (Math.abs(end - preferred.y) < preferred.h) nearby.add(end);
  }

  const byDistance = [...nearby].sort(
    (a, b) => Math.abs(a - preferred.y) - Math.abs(b - preferred.y)
  );
  for (const y of byDistance) {
    if (y + preferred.h > MAX_GRID_ROWS) continue;

    const slot = slotAtRow({ preferred: { ...preferred, y }, placed, layout, block });
    if (slot) return slot;
  }

  if (bottom + preferred.h <= MAX_GRID_ROWS) return { ...preferred, y: bottom };

  return largestGap(preferred, placed);
}

export function populateTrainingGrid({
  rows,
  layout,
  grid
}: {
  rows: TrainingBlock[][];
  layout: CompanionStageLayout;
  grid: TrainingGrid | undefined;
}): TrainingGrid {
  const result: TrainingGrid = {};
  const placed: GridRect[] = [];
  for (const block of rows.flat()) {
    const saved = grid?.[block];
    if (!saved) continue;

    result[block] = saved;
    placed.push(saved);
  }

  let y = 0;
  for (const row of fitRows(rows, layout)) {
    const width = gridColumns(layout) / row.length;
    const height = Math.max(...row.map((id) => DEFAULT_HEIGHT_UNITS[id]));
    const rowHeight = (layout === 'tall' && row.includes('header') ? 14 : height) * GRID_ROW_STEPS;
    const sibling = row.find((id) => result[id]);
    let rowY = sibling ? result[sibling]?.y : undefined;
    for (const [index, block] of row.entries()) {
      if (result[block]) continue;

      const preferred = {
        x: index * width,
        y: Math.min(rowY ?? y, MAX_GRID_ROWS - rowHeight),
        w: width,
        h: rowHeight
      };
      const rect = placeMissingBlock({ preferred, placed, block, layout });
      result[block] = rect;
      placed.push(rect);
      rowY ??= rect.y;
    }

    y += rowHeight;
  }

  return result;
}

export function retainHiddenBlocks(
  visible: TrainingGrid,
  saved: TrainingGrid | undefined
): TrainingGrid {
  const result = { ...visible };
  if (!saved) return result;

  const placed = Object.values(visible);
  for (const id of DEFAULT_TRAINING_ORDER) {
    const rect = saved[id];
    if (!rect || visible[id] || placed.some((other) => overlaps(other, rect))) continue;

    result[id] = rect;
    placed.push(rect);
  }

  return result;
}

function swapPosition(source: GridRect, target: GridRect, displaced: GridRect) {
  if (displaced.w > source.w || displaced.h > source.h) return;

  // A partial move can leave the vacancy at either edge of the source.
  for (const x of [source.x, source.x + source.w - displaced.w]) {
    for (const y of [source.y, source.y + source.h - displaced.h]) {
      const candidate = { ...displaced, x, y };
      if (!overlaps(candidate, target)) return candidate;
    }
  }

  return undefined;
}

function pushBelow(rect: GridRect, placed: GridRect[]) {
  let result = rect;
  let blocker = placed.find((other) => overlaps(result, other));
  while (blocker) {
    result = { ...rect, y: blocker.y + blocker.h };
    blocker = placed.find((other) => overlaps(result, other));
  }

  return result;
}

export function placeGridBlock({
  grid,
  block,
  rect,
  layout
}: {
  grid: TrainingGrid;
  block: TrainingBlock;
  rect: GridRect;
  layout: CompanionStageLayout;
}): TrainingGrid {
  const source = grid[block];
  const target = clampGridRect(block, rect, layout);
  const others: { id: TrainingBlock; rect: GridRect }[] = [];
  for (const id of DEFAULT_TRAINING_ORDER) {
    const current = grid[id];
    if (id !== block && current) others.push({ id, rect: current });
  }

  const hits = others.filter((item) => overlaps(item.rect, target));
  const result = { ...grid, [block]: target };
  if (hits.length === 0) return result;

  const [hit] = hits;
  if (hit && hits.length === 1 && source && source.w === target.w && source.h === target.h) {
    const vacancy = swapPosition(source, target, hit.rect);
    if (vacancy) return { ...result, [hit.id]: vacancy };
  }

  // Keep the dragged panel fixed and resolve earlier rows first, independent of JSON key order.
  others.sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
  const placed = [target];
  for (const item of others) {
    const next = pushBelow(item.rect, placed);
    if (next.y + next.h > MAX_GRID_ROWS) return grid;

    result[item.id] = next;
    placed.push(next);
  }

  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;

  const prototype = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function parseTrainingGrid(
  value: unknown,
  layout: CompanionStageLayout,
  format: 'current' | 'legacy'
): TrainingGrid | undefined {
  if (!isRecord(value)) return;

  const grid: TrainingGrid = {};
  const placed: GridRect[] = [];
  for (const [id, rect] of Object.entries(value)) {
    const block = DEFAULT_TRAINING_ORDER.find((item) => item === id);
    if (!block || !isRecord(rect) || Object.keys(rect).length !== 4) return;

    const { x, y, w, h } = rect;
    if (!isInteger(x) || !isInteger(y) || !isInteger(w) || !isInteger(h)) return;

    const scaled =
      format === 'legacy'
        ? {
            x: x * GRID_COLUMN_STEPS,
            y: y * GRID_ROW_STEPS,
            w: w * GRID_COLUMN_STEPS,
            h: h * GRID_ROW_STEPS
          }
        : { x, y, w, h };
    const valid = clampGridRect(block, scaled, layout);
    if (
      scaled.x !== valid.x ||
      scaled.y !== valid.y ||
      scaled.w !== valid.w ||
      scaled.h !== valid.h
    )
      return;
    if (placed.some((other) => overlaps(valid, other))) return;

    grid[block] = valid;
    placed.push(valid);
  }

  return placed.length ? grid : undefined;
}

export function readTrainingGrid(
  value: unknown,
  layout: CompanionStageLayout
): TrainingGrid | undefined {
  return parseTrainingGrid(value, layout, 'current');
}

export function readLegacyTrainingGrid(
  value: unknown,
  layout: CompanionStageLayout
): TrainingGrid | undefined {
  return parseTrainingGrid(value, layout, 'legacy');
}
