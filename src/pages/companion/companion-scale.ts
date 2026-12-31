import { DEFAULT_TEXT } from './appearance/appearance';

export const COMPANION_DESIGN_WIDTH = 1000;
export const COMPANION_TALL_DESIGN_WIDTH = 640;
export const COMPANION_MAX_STAGE_WIDTH = 1920;
/** Left gutter only. The scrollbar fills the right one, outside the measured width. */
export const COMPANION_STAGE_PAD_X = 8;
export const COMPANION_STAGE_PAD_Y = 8;
export const COMPANION_TALL_ASPECT_THRESHOLD = 1.25;
/** Narrowest stage that still fits two columns. A half-screen window at 1080p does. */
export const COMPANION_TWO_COLUMN_WIDTH = 860;

const MAX_STAGE_SCALE = 3.6;
/** Height for a view that fills the window, with a comfortable number of list rows. */
const FILLED_HEIGHT: Record<CompanionStageLayout, number> = { wide: 760, tall: 880 };

export type CompanionStageLayout = 'wide' | 'tall';

export interface CompanionStageInput {
  availWidth: number;
  availHeight: number;
  layout: CompanionStageLayout;
  /** Leave out for views that stretch to `stageHeight`, or their own height feeds back into the zoom. */
  naturalHeight?: number;
  /** Multiplier applied on top of automatic stage fit (1 = 100%). */
  userScale?: number;
}

export interface CompanionStageGeometry {
  scale: number;
  stageWidth: number;
  stageHeight: number;
}

/**
 * Picks the Career Helper layout for the window. `tall` is one column, for windows that are
 * narrow or clearly taller than wide. Other tabs always use `wide`.
 */
export function chooseCompanionStageLayout(
  availWidth: number,
  availHeight: number,
  fitHeight: boolean,
  textSize = DEFAULT_TEXT.size
): CompanionStageLayout {
  if (
    !fitHeight ||
    !Number.isFinite(availWidth) ||
    availWidth <= 0 ||
    !Number.isFinite(availHeight) ||
    availHeight <= 0
  ) {
    return 'wide';
  }

  const twoColumnWidth = COMPANION_TWO_COLUMN_WIDTH * Math.max(1, textSize / DEFAULT_TEXT.size);
  if (availWidth - COMPANION_STAGE_PAD_X < twoColumnWidth) return 'tall';

  return availHeight / availWidth >= COMPANION_TALL_ASPECT_THRESHOLD ? 'tall' : 'wide';
}

/**
 * Sizes the Career Helper stage. The zoom grows while all the content fits the window and never
 * goes below 1, so text keeps the size the player picked and taller content scrolls.
 */
export function computeCompanionStageGeometry({
  availWidth,
  availHeight,
  layout,
  naturalHeight,
  userScale = 1
}: CompanionStageInput): CompanionStageGeometry {
  const usableW = Math.max(240, availWidth - COMPANION_STAGE_PAD_X);
  const usableH = Math.max(240, availHeight - COMPANION_STAGE_PAD_Y);

  const designWidth = layout === 'wide' ? COMPANION_DESIGN_WIDTH : COMPANION_TALL_DESIGN_WIDTH;
  const contentHeight = naturalHeight ?? FILLED_HEIGHT[layout];
  const fit = Math.min(usableW / designWidth, usableH / contentHeight);
  const baseScale = Math.max(1, Math.min(MAX_STAGE_SCALE, fit));
  const multiplier = Number.isFinite(userScale) && userScale > 0 ? userScale : 1;
  const scale =
    Math.floor(Math.max(0.2, Math.min(MAX_STAGE_SCALE * 2, baseScale * multiplier)) * 1000) / 1000;
  const maxStageWidth =
    multiplier < 1
      ? Math.ceil(COMPANION_MAX_STAGE_WIDTH / Math.max(0.2, multiplier))
      : COMPANION_MAX_STAGE_WIDTH;

  return {
    scale,
    stageWidth: Math.min(maxStageWidth, Math.floor(usableW / scale)),
    stageHeight: Math.floor(usableH / scale)
  };
}

const STABILIZER_WINDOW_MS = 600;
const STAGE_HEIGHT_CYCLE_TOLERANCE_PX = 8;
const STAGE_HEIGHT_RESET_DROP_PX = 120;
const VIEWPORT_WIDTH_CYCLE_TOLERANCE_PX = 4;
const SCROLLBAR_DELTA_MAX_PX = 28;

export interface StageHeightStabilizer {
  reconcile: (rawNext: number, now: number, contextKey: string) => number;
  reset: (contextKey?: string) => void;
}

export function createStageHeightStabilizer(initialHeight: number): StageHeightStabilizer {
  let current = Math.max(480, Math.round(initialHeight));
  let contextKey = '';
  let lockedFloor: number | null = null;
  let recent: Array<{ value: number; at: number }> = [];
  let awaitingFreshBaseline = false;

  function reset(nextContextKey = ''): void {
    contextKey = nextContextKey;
    lockedFloor = null;
    recent = [];
    awaitingFreshBaseline = true;
  }

  function reconcile(rawNext: number, now: number, nextContextKey: string): number {
    const next = Math.max(480, Math.round(rawNext));
    if (nextContextKey !== contextKey) {
      if (contextKey === '') {
        contextKey = nextContextKey;
      } else {
        reset(nextContextKey);
      }
    }

    if (awaitingFreshBaseline) {
      awaitingFreshBaseline = false;
      current = next;
      recent = [{ value: next, at: now }];
      return current;
    }

    recent = recent.filter((entry) => now - entry.at <= STABILIZER_WINDOW_MS);

    if (lockedFloor !== null) {
      if (next > lockedFloor) {
        lockedFloor = next;
        current = next;
        recent.push({ value: next, at: now });
      }
      return lockedFloor;
    }

    if (next === current) {
      return current;
    }

    if (current - next > STAGE_HEIGHT_RESET_DROP_PX) {
      current = next;
      recent = [{ value: next, at: now }];
      return current;
    }

    if (next < current && current - next < 4) {
      return current;
    }

    const isCycle = recent.some(
      (entry) => Math.abs(entry.value - next) <= STAGE_HEIGHT_CYCLE_TOLERANCE_PX
    );
    if (isCycle) {
      let peak = Math.max(current, next);
      for (const entry of recent) {
        if (entry.value > peak) peak = entry.value;
      }
      lockedFloor = peak;
      current = peak;
      recent.push({ value: peak, at: now });
      return lockedFloor;
    }

    recent.push({ value: current, at: now });
    recent.push({ value: next, at: now });
    current = next;
    return current;
  }

  return { reconcile, reset };
}

export interface ViewportWidthStabilizer {
  reconcile: (rawWidth: number, now: number, windowKey: string) => number;
  reset: (windowKey?: string) => void;
}

export function createViewportWidthStabilizer(initialWidth: number): ViewportWidthStabilizer {
  let current = Math.max(240, Math.round(initialWidth));
  let windowKey = '';
  let lockedCeiling: number | null = null;
  let recent: Array<{ value: number; at: number }> = [];

  function reset(nextWindowKey = ''): void {
    windowKey = nextWindowKey;
    lockedCeiling = null;
    recent = [];
  }

  function reconcile(rawWidth: number, now: number, nextWindowKey: string): number {
    if (nextWindowKey !== windowKey) {
      reset(nextWindowKey);
    }

    const next = Math.max(240, Math.round(rawWidth));
    recent = recent.filter((entry) => now - entry.at <= STABILIZER_WINDOW_MS);

    if (lockedCeiling !== null) {
      const clamped = Math.min(next, lockedCeiling);
      current = clamped;
      return clamped;
    }

    if (next === current) {
      return current;
    }

    const delta = Math.abs(next - current);
    const isScrollbarCycle =
      delta <= SCROLLBAR_DELTA_MAX_PX &&
      recent.some((entry) => Math.abs(entry.value - next) <= VIEWPORT_WIDTH_CYCLE_TOLERANCE_PX);
    if (isScrollbarCycle) {
      lockedCeiling = Math.min(current, next);
      current = lockedCeiling;
      recent.push({ value: lockedCeiling, at: now });
      return lockedCeiling;
    }

    recent.push({ value: current, at: now });
    recent.push({ value: next, at: now });
    current = next;
    return current;
  }

  return { reconcile, reset };
}
