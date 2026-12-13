import type { CompanionStageLayout } from '../../companion-scale';
import { DEFAULT_TRAINING_ORDER, type TrainingBlock } from './training-layout';

export type GridRect = { x: number; y: number; w: number; h: number };
export type TrainingGrid = Partial<Record<TrainingBlock, GridRect>>;

export const GRID_ROW_HEIGHT = 16;
const MAX_PANEL_ROWS = 48;
const MAX_GRID_ROWS = 512;
const DEFAULT_HEIGHTS: Record<TrainingBlock, number> = {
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
  return layout === 'wide' ? 24 : 12;
}

function minimumWidth(block: TrainingBlock, layout: CompanionStageLayout) {
  if (block === 'header') return layout === 'wide' ? 15 : 12;
  if (block === 'training') return layout === 'wide' ? 12 : 10;
  if (layout === 'tall') return 6;

  return block === 'skills' ? 8 : 7;
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;

  return Math.min(max, Math.max(min, Math.round(value)));
}

export function clampGridRect(
  block: TrainingBlock,
  rect: GridRect,
  layout: CompanionStageLayout
): GridRect {
  const columns = gridColumns(layout);
  const compact = block === 'timeline' || block === 'setup' || block === 'footer';
  const w = clamp(rect.w, minimumWidth(block, layout), columns);
  const h = clamp(rect.h, compact ? 3 : 6, MAX_PANEL_ROWS);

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
        minimumWidth(block, layout) > width ||
        group.some((id) => minimumWidth(id, layout) > width)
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
  const minWidth = minimumWidth(block, layout);
  for (let w = preferred.w; w >= minWidth; w--) {
    let nearest: GridRect | undefined;
    for (let x = 0; x + w <= columns; x++) {
      const candidate = { ...preferred, x, w };
      if (placed.some((rect) => overlaps(rect, candidate))) continue;
      if (x === preferred.x) return candidate;

      if (!nearest || Math.abs(x - preferred.x) < Math.abs(nearest.x - preferred.x)) {
        nearest = candidate;
      }
    }

    if (nearest) return nearest;
  }

  return undefined;
}

function largestGap(preferred: GridRect, placed: GridRect[]) {
  // Nine other panels can cover at most 432 rows, leaving a gap of at least eight.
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
    const height = Math.max(...row.map((id) => DEFAULT_HEIGHTS[id]));
    const rowHeight = layout === 'tall' && row.includes('header') ? 14 : height;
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

export function readTrainingGrid(
  value: unknown,
  layout: CompanionStageLayout
): TrainingGrid | undefined {
  if (!isRecord(value)) return;

  const grid: TrainingGrid = {};
  const placed: GridRect[] = [];
  for (const [id, rect] of Object.entries(value)) {
    const block = DEFAULT_TRAINING_ORDER.find((item) => item === id);
    if (!block || !isRecord(rect) || Object.keys(rect).length !== 4) return;

    const { x, y, w, h } = rect;
    if (!isInteger(x) || !isInteger(y) || !isInteger(w) || !isInteger(h)) return;

    const valid = clampGridRect(block, { x, y, w, h }, layout);
    if (x !== valid.x || y !== valid.y || w !== valid.w || h !== valid.h) return;
    if (placed.some((other) => overlaps(valid, other))) return;

    grid[block] = valid;
    placed.push(valid);
  }

  return placed.length ? grid : undefined;
}
