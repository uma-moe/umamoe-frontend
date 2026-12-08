export const COMPANION_DESIGN_WIDTH = 1000;
export const COMPANION_TALL_DESIGN_WIDTH = 640;
export const COMPANION_MAX_STAGE_WIDTH = 1920;
export const COMPANION_STAGE_PAD_X = 12;
export const COMPANION_STAGE_PAD_Y = 8;
export const COMPANION_TALL_ASPECT_THRESHOLD = 1.25;

export type CompanionStageLayout = 'wide' | 'tall';

export interface CompanionScaleInput {
  availWidth: number;
  availHeight: number;
  naturalHeight: number;
  fitHeight: boolean;
  designWidth?: number;
}

export interface CompanionStageGeometry {
  scale: number;
  stageWidth: number;
}

/**
 * Picks the canonical stage layout for the current browser window proportions:
 * - `'tall'` (`560px`, 1-column cockpit) when the viewport is notably taller than wide
 *   (e.g. 4K tall half-screen, 1080p Right 1/3 sidebar), eliminating empty bottom space
 *   and boosting text readability.
 * - `'wide'` (`1000px`, 2-column cockpit) for landscape, Career Slot, and fullscreen monitors.
 */
export function chooseCompanionStageLayout(
  availWidth: number,
  availHeight: number,
  fitHeight: boolean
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
  return availHeight / availWidth >= COMPANION_TALL_ASPECT_THRESHOLD ? 'tall' : 'wide';
}

/**
 * Computes a proportional scale-to-fit zoom factor for the fixed-layout companion stage.
 * - Career cockpit (`fitHeight: true`): fits both width and height cleanly into the viewport
 *   without collapsing into mobile breakpoints, scaling up to fill 1440p and 4K monitors.
 * - Setup / Runs / Sync (`fitHeight: false`): scales proportionally to viewport width and
 *   scrolls vertically.
 */
export function computeCompanionScale(input: CompanionScaleInput): number {
  const designWidth = input.designWidth ?? COMPANION_DESIGN_WIDTH;
  if (!Number.isFinite(input.availWidth) || input.availWidth <= 0 || designWidth <= 0) {
    return 1;
  }

  const usableW = Math.max(240, input.availWidth - COMPANION_STAGE_PAD_X);
  const scaleW = usableW / designWidth;

  if (
    !input.fitHeight ||
    !Number.isFinite(input.availHeight) ||
    input.availHeight <= 0 ||
    !Number.isFinite(input.naturalHeight) ||
    input.naturalHeight <= 0
  ) {
    const floorWidthScale = Math.min(scaleW, 0.45);
    const clampedWidthScale = Math.max(floorWidthScale, Math.min(2.6, scaleW));
    return Math.floor(clampedWidthScale * 1000) / 1000;
  }

  const usableH = Math.max(240, input.availHeight - COMPANION_STAGE_PAD_Y);
  const scaleH = usableH / input.naturalHeight;
  const ideal = Math.min(scaleW, scaleH);
  // Prevent impossibly flat windows (e.g. 1200x260) from crushing typography past readability,
  // while scaling smoothly up to fill 4K displays (up to 3.6x).
  const floorScale = Math.min(scaleW, 0.52);
  const clamped = Math.max(floorScale, Math.min(3.6, ideal));
  return Math.floor(clamped * 1000) / 1000;
}

/**
 * Computes both the zoom factor and the fluid logical stage width so the companion fills
 * 100% of the available horizontal viewport width while still fitting the full viewport height
 * (eliminating unused left/right side margins on 4K, 2K, 1080p, and tall portrait windows).
 */
export function computeCompanionStageGeometry(input: CompanionScaleInput): CompanionStageGeometry {
  const minDesignWidth = input.designWidth ?? COMPANION_DESIGN_WIDTH;
  const scale = computeCompanionScale(input);
  if (!Number.isFinite(input.availWidth) || input.availWidth <= 0 || scale <= 0) {
    return { scale, stageWidth: minDesignWidth };
  }
  const usableW = Math.max(240, input.availWidth - COMPANION_STAGE_PAD_X);
  const fullWidthAtScale = Math.floor(usableW / scale);
  const stageWidth = Math.max(
    minDesignWidth,
    Math.min(COMPANION_MAX_STAGE_WIDTH, fullWidthAtScale)
  );
  return { scale, stageWidth };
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
