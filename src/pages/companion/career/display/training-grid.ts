import { CAREER_STAT_KEYS, type CareerStatKey } from '@/components/game/career-types';
import type { CompanionStageLayout } from '../../companion-scale';
import { WIDGET_IDS, type WidgetId } from '../widgets/widget';
import {
  DEFAULT_TRAINING_ORDER,
  TRAINING_BLOCKS,
  type TrainingBlock,
  type TrainingSection
} from './training-layout';

export type GridRect = { x: number; y: number; w: number; h: number };
type PanelRect = GridRect & { layer?: number };
export type TrainingGrid = Partial<Record<TrainingBlock, PanelRect>> & {
  header?: PanelRect & { reservedStatRows?: number };
};

export const GRID_COLUMN_STEPS = 8;
export const GRID_ROW_STEPS = 4;
export const GRID_ROW_HEIGHT = 16 / GRID_ROW_STEPS;
export const MAX_GRID_ROWS = 512 * GRID_ROW_STEPS;
const MIN_PANEL_WIDTH = 2 * GRID_COLUMN_STEPS;
const MIN_PANEL_HEIGHT = 2 * GRID_ROW_STEPS;
const MAX_PANEL_ROWS = 48 * GRID_ROW_STEPS;
const STAT_ROWS = 16;
const DEFAULT_HEIGHT_UNITS: Record<TrainingSection, number> = {
  header: 12,
  timeline: 3,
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

function minimumAutoWidth(block: TrainingSection, layout: CompanionStageLayout) {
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

export function overlaps(a: GridRect, b: GridRect) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function fitRows(rows: TrainingSection[][], layout: CompanionStageLayout) {
  const columns = gridColumns(layout);
  const fitted: TrainingSection[][] = [];
  for (const row of rows) {
    let group: TrainingSection[] = [];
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

interface FreeSlot {
  preferred: GridRect;
  placed: GridRect[];
  layout: CompanionStageLayout;
  minWidth: number;
}

function slotAtRow({ preferred, placed, layout, minWidth }: FreeSlot) {
  const columns = gridColumns(layout);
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
  let start = 0;
  let best = { ...preferred, y: 0, h: 0 };
  for (const rect of [...placed].sort((a, b) => a.y - b.y)) {
    const height = rect.y - start;
    if (height > best.h) best = { ...preferred, y: start, h: height };

    start = Math.max(start, rect.y + rect.h);
  }

  const remaining = MAX_GRID_ROWS - start;
  if (remaining > best.h) best = { ...preferred, y: start, h: remaining };

  // A full canvas can still accept an overlapping panel without displacing its neighbors.
  return best.h < MIN_PANEL_HEIGHT ? preferred : { ...best, h: Math.min(best.h, preferred.h) };
}

function placeMissingBlock({ preferred, placed, minWidth, layout }: FreeSlot): GridRect {
  if (!placed.some((other) => overlaps(preferred, other))) return preferred;

  const nearby = new Set([preferred.y]);
  let bottom = 0;
  for (const rect of placed) {
    const above = rect.y - preferred.h;
    const end = rect.y + rect.h;
    bottom = Math.max(bottom, end);
    if (above >= 0 && Math.abs(above - preferred.y) <= preferred.h) nearby.add(above);
    if (Math.abs(end - preferred.y) <= preferred.h) nearby.add(end);
  }

  const byDistance = [...nearby].sort(
    (a, b) => Math.abs(a - preferred.y) - Math.abs(b - preferred.y)
  );
  for (const y of byDistance) {
    if (y + preferred.h > MAX_GRID_ROWS) continue;

    const slot = slotAtRow({ preferred: { ...preferred, y }, placed, layout, minWidth });
    if (slot) return slot;
  }

  if (bottom + preferred.h <= MAX_GRID_ROWS) return { ...preferred, y: bottom };

  return largestGap(preferred, placed);
}

function findWidgetSlot(placed: GridRect[], layout: CompanionStageLayout): GridRect {
  const preferred = { x: 0, y: 0, w: 6 * GRID_COLUMN_STEPS, h: 6 * GRID_ROW_STEPS };
  // A new horizontal opening can only start at the top or the bottom edge of another panel.
  const edges = new Set(placed.map((rect) => rect.y + rect.h));
  for (const y of [0, ...edges].sort((a, b) => a - b)) {
    if (y + preferred.h > MAX_GRID_ROWS) break;

    const slot = slotAtRow({
      preferred: { ...preferred, y },
      placed,
      layout,
      minWidth: preferred.w
    });
    if (slot) return slot;
  }

  return largestGap(preferred, placed);
}

export function populateTrainingGrid({
  rows,
  layout,
  grid,
  gridWidth,
  stats = [],
  widgets = []
}: {
  rows: TrainingSection[][];
  layout: CompanionStageLayout;
  grid: TrainingGrid | undefined;
  gridWidth?: number;
  stats?: CareerStatKey[];
  widgets?: WidgetId[];
}): TrainingGrid {
  const result: TrainingGrid = {};
  const placed: GridRect[] = [];
  for (const block of [...rows.flat(), ...stats, ...widgets]) {
    const saved = grid?.[block];
    if (!saved) continue;

    result[block] = saved;
    placed.push(saved);
  }

  // On phones the status controls and the turn hint both wrap onto extra lines.
  const narrow = layout === 'tall' && gridWidth !== undefined && gridWidth < 490;
  const tallHeaderUnits = narrow ? 21 : 16;
  const fitted = narrow ? rows.flat().map((block) => [block]) : fitRows(rows, layout);
  let y = 0;
  for (const row of fitted) {
    const width = gridColumns(layout) / row.length;
    const height = Math.max(...row.map((id) => DEFAULT_HEIGHT_UNITS[id]));
    const rowHeight =
      (layout === 'tall' && row.includes('header') ? tallHeaderUnits : height) * GRID_ROW_STEPS;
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
      const rect = placeMissingBlock({
        preferred,
        placed,
        minWidth: minimumAutoWidth(block, layout),
        layout
      });
      result[block] = rect;
      placed.push(rect);
      rowY ??= rect.y;
    }

    y += rowHeight;
  }

  if (!widgets.some((id) => !result[id])) return result;

  // Keep saved space for hidden panels when choosing the initial position of a widget.
  for (const block of TRAINING_BLOCKS) {
    const saved = grid?.[block];
    if (saved && !result[block]) placed.push(saved);
  }

  for (const widget of widgets) {
    if (result[widget]) continue;

    const rect = findWidgetSlot(placed, layout);
    result[widget] = rect;
    placed.push(rect);
  }

  return result;
}

function backToFront(grid: TrainingGrid): TrainingBlock[] {
  return TRAINING_BLOCKS.filter((block) => grid[block]).sort(
    (a, b) => (grid[a]?.layer ?? 0) - (grid[b]?.layer ?? 0)
  );
}

export function overlappingBlocks(grid: TrainingGrid): TrainingBlock[] {
  const blocks = backToFront(grid);
  return blocks.filter((block) => {
    const rect = grid[block];
    if (!rect) return false;

    return blocks.some((other) => {
      const candidate = grid[other];
      return block !== other && candidate !== undefined && overlaps(rect, candidate);
    });
  });
}

function assignLayers(grid: TrainingGrid, order: TrainingBlock[]): TrainingGrid {
  const result = { ...grid };

  for (const [index, block] of order.entries()) {
    const rect = grid[block];
    if (!rect || (order.length === 1 && rect.layer === undefined)) continue;

    const layer = index + 1;
    if (rect.layer !== layer) result[block] = { ...rect, layer };
  }

  return result;
}

export function removeGridWidget(
  grid: TrainingGrid | undefined,
  id: WidgetId
): TrainingGrid | undefined {
  if (!grid?.[id]) return grid;

  const remaining = { ...grid };
  delete remaining[id];
  const order = backToFront(remaining);
  return order.length ? assignLayers(remaining, order) : undefined;
}

export function bringPanelToFront(grid: TrainingGrid, block: TrainingBlock): TrainingGrid {
  if (!grid[block]) return { ...grid };

  const order = backToFront(grid).filter((other) => other !== block);
  order.push(block);

  return assignLayers(grid, order);
}

export function retainHiddenBlocks(
  visible: TrainingGrid,
  saved: TrainingGrid | undefined
): TrainingGrid {
  return { ...saved, ...visible };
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
  const target = clampGridRect(block, rect, layout);
  return bringPanelToFront({ ...grid, [block]: { ...grid[block], ...target } }, block);
}

export function hasSplitStats(grid: TrainingGrid | undefined): boolean {
  return grid !== undefined && CAREER_STAT_KEYS.every((key) => grid[key] !== undefined);
}

export function splitStats(grid: TrainingGrid, layout: CompanionStageLayout): TrainingGrid {
  const header = grid.header;
  if (!header || hasSplitStats(grid)) return grid;

  const result = { ...grid };
  const count = CAREER_STAT_KEYS.length;
  const fits = header.h >= STAT_ROWS + MIN_PANEL_HEIGHT && header.w >= count * MIN_PANEL_WIDTH;
  let strip: GridRect;
  if (fits) {
    const h = header.h - STAT_ROWS;
    result.header = { ...header, h, reservedStatRows: STAT_ROWS };
    strip = { x: header.x, y: header.y + h, w: header.w, h: STAT_ROWS };
  } else {
    // A compact header has no room to spare. Keep it intact and find a free row.
    strip = placeMissingBlock({
      preferred: {
        x: 0,
        y: Math.min(header.y + header.h, MAX_GRID_ROWS - STAT_ROWS),
        w: gridColumns(layout),
        h: STAT_ROWS
      },
      placed: Object.values(grid),
      minWidth: minimumAutoWidth('header', layout),
      layout
    });
  }

  for (const [index, key] of CAREER_STAT_KEYS.entries()) {
    const left = Math.round((strip.w * index) / count);
    const right = Math.round((strip.w * (index + 1)) / count);
    result[key] = { x: strip.x + left, y: strip.y, w: right - left, h: strip.h };
  }

  return assignLayers(result, [...backToFront(grid), ...CAREER_STAT_KEYS]);
}

export function groupStats(grid: TrainingGrid): TrainingGrid {
  if (!hasSplitStats(grid)) return grid;

  const result = { ...grid };
  for (const key of CAREER_STAT_KEYS) delete result[key];

  if (grid.header?.reservedStatRows) {
    const { reservedStatRows, ...header } = grid.header;
    header.h = Math.min(header.h + reservedStatRows, MAX_GRID_ROWS - header.y, MAX_PANEL_ROWS);
    result.header = header;
  }

  return assignLayers(result, backToFront(result));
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
  const allowed = format === 'legacy' ? DEFAULT_TRAINING_ORDER : TRAINING_BLOCKS;
  const hasStats = CAREER_STAT_KEYS.some((key) => Object.hasOwn(value, key));
  const widgetCount = WIDGET_IDS.filter((id) => Object.hasOwn(value, id)).length;
  const maxLayer =
    DEFAULT_TRAINING_ORDER.length + (hasStats ? CAREER_STAT_KEYS.length : 0) + widgetCount;
  for (const [id, rect] of Object.entries(value)) {
    const block = allowed.find((item) => item === id);
    if (!block || !isRecord(rect)) return;

    const hasLayer = Object.hasOwn(rect, 'layer');
    const reserved = Object.hasOwn(rect, 'reservedStatRows');
    if (reserved && (block !== 'header' || !hasStats || rect.reservedStatRows !== STAT_ROWS))
      return;
    if (Object.keys(rect).length !== 4 + Number(hasLayer) + Number(reserved)) return;

    const { x, y, w, h, layer } = rect;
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
    if (scaled.x !== valid.x || scaled.y !== valid.y) return;
    if (scaled.w !== valid.w || scaled.h !== valid.h) return;

    if (hasLayer) {
      if (!isInteger(layer) || layer < 0 || layer > maxLayer) return;

      grid[block] = { ...valid, layer };
    } else {
      grid[block] = valid;
    }

    if (reserved && grid.header) grid.header.reservedStatRows = STAT_ROWS;
  }

  if (!Object.keys(grid).length) return;
  if (hasStats && (!grid.header || !hasSplitStats(grid))) return;

  const layers = overlappingBlocks(grid).map((block) => grid[block]?.layer ?? 0);
  if (new Set(layers).size !== layers.length) return assignLayers(grid, backToFront(grid));

  return grid;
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
