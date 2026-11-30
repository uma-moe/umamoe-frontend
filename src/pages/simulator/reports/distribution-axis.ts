/** Roughly how wide one character of an axis label is drawn: 10px tabular figures. */
const CHARACTER_WIDTH = 5.8;
const LABEL_GAP = 8;
const MIN_TICK_SPACING = 52;

/** A label this close to an end, in percent, is drawn inwards from its tick instead of centred on it. */
const EDGE_PERCENT = 3;

export interface AxisLabel {
  value: number;
  text: string;
  /** Percent from the axis' left edge. */
  at: number;
  anchor: 'start' | 'middle' | 'end';
}

export interface AxisLayout {
  labels: AxisLabel[];
  /** Whether the words at each end of the axis have room. */
  sides: { left: boolean; right: boolean };
}

export interface AxisLayoutOptions {
  ticks: number[];
  text: (value: number) => string;
  /** A value's place along the axis, in percent from its left edge. */
  position: (value: number) => number;
  /** The drawn axis width in pixels. */
  width: number;
  /** Said at zero in place of its tick value. */
  zeroText?: string;
  /** Drawn widths of the words at either end of the axis, 0 where there are none. */
  sideWidths?: { left: number; right: number };
}

const isZero = (value: number) => Math.abs(value) < 1e-9;

/**
 * Which labels one axis line can carry: tick values far enough apart to read, what is said at zero, and the words at
 * either end. Zero keeps its label before a side keeps its words, and a tick gives way to both.
 */
export function layoutAxis({
  ticks,
  text,
  position,
  width,
  zeroText,
  sideWidths = { left: 0, right: 0 }
}: AxisLayoutOptions): AxisLayout {
  const labelAt = (value: number): AxisLabel => {
    const at = position(value);

    return {
      value,
      text: isZero(value) && zeroText !== undefined ? zeroText : text(value),
      at,
      anchor: at < EDGE_PERCENT ? 'start' : at > 100 - EDGE_PERCENT ? 'end' : 'middle'
    };
  };

  const extent = (label: AxisLabel) => {
    const tick = (label.at / 100) * width,
      drawn = label.text.length * CHARACTER_WIDTH;

    if (label.anchor === 'start') return { from: tick, to: tick + drawn };
    if (label.anchor === 'end') return { from: tick - drawn, to: tick };
    return { from: tick - drawn / 2, to: tick + drawn / 2 };
  };

  const zeroIndex = ticks.findIndex(isZero);
  const zero = zeroIndex < 0 ? undefined : extent(labelAt(ticks[zeroIndex]!));

  const bothSidesFit = sideWidths.left + sideWidths.right + LABEL_GAP <= width;
  const leftEnd = sideWidths.left + LABEL_GAP,
    rightStart = width - sideWidths.right - LABEL_GAP;

  const sides = {
    left: sideWidths.left > 0 && bothSidesFit && (!zero || zero.from >= leftEnd),
    right: sideWidths.right > 0 && bothSidesFit && (!zero || zero.to <= rightStart)
  };

  const spacing =
    ticks.length > 1 ? (Math.abs(position(ticks[1]!) - position(ticks[0]!)) / 100) * width : width;

  // Labels thin out from zero, so a margin axis always keeps the same values on both sides of it.
  const every = Math.max(1, Math.ceil(MIN_TICK_SPACING / Math.max(1, spacing)));
  const anchorIndex = Math.max(0, zeroIndex);

  const labels = ticks
    .filter((_, index) => (index - anchorIndex) % every === 0)
    .map(labelAt)
    .filter((label) => {
      const { from, to } = extent(label);

      if (sides.left && from < leftEnd) return false;
      if (sides.right && to > rightStart) return false;
      if (isZero(label.value) || zeroText === undefined || !zero) return true;

      return to + LABEL_GAP <= zero.from || from - LABEL_GAP >= zero.to;
    });

  return { labels, sides };
}
