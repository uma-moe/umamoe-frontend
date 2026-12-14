import type { CompanionStageLayout } from '../../companion-scale';
import {
  isWidgetId,
  readWidgets,
  WIDGET_IDS,
  type HudWidget,
  type WidgetId
} from '../widgets/widget';
import {
  GRID_ROW_HEIGHT,
  MAX_GRID_ROWS,
  readLegacyTrainingGrid,
  readTrainingGrid,
  removeGridWidget,
  type TrainingGrid
} from './training-grid';
import { isStatBlock, readTrainingOrder, type TrainingBlock } from './training-layout';

const DISPLAY_KEY = 'uma:companion-training-display-v1';
const LEGACY_ROWS_KEY = 'uma:companion-table-rows-v2';

export const DEFAULT_FACILITY_ROW_PREFS = {
  evScore: true,
  totalGain: true,
  statBreakdown: true,
  skillPoints: true,
  energy: true,
  failRate: true,
  rainbows: true,
  partners: true,
  recommendation: true,
  levels: true,
  raceCallout: true,
  actions: true
};

export const DEFAULT_TURN_HEADER_DISPLAY = {
  mood: true,
  conditions: true,
  endingBonus: true,
  paceBadge: true,
  energy: true,
  skillPoints: true,
  fans: true,
  rating: true,
  stats: true,
  advisory: true
};

const automaticGrids: Record<CompanionStageLayout, TrainingGrid | undefined> = {
  wide: undefined,
  tall: undefined
};
const defaultWidgets: HudWidget[] = [];
type FitHeights = Partial<Record<CompanionStageLayout, number>>;
const automaticHeights: FitHeights = {};

export const DEFAULT_TRAINING_DISPLAY = {
  gridVersion: 2,
  grids: automaticGrids,
  fitHeights: automaticHeights,
  widgets: defaultWidgets,
  order: readTrainingOrder(null),
  panels: {
    training: true,
    skills: true,
    deck: true,
    timeline: true,
    setup: true,
    scenario: true,
    goals: true,
    pace: true,
    events: true,
    preRace: true,
    inspiration: true,
    projections: true
  },
  header: DEFAULT_TURN_HEADER_DISPLAY,
  stats: { speed: true, stamina: true, power: true, guts: true, wit: true },
  rows: DEFAULT_FACILITY_ROW_PREFS,
  footer: {
    counters: true,
    levels: true,
    fans: true,
    inspiration: true
  }
};

export type TrainingDisplay = typeof DEFAULT_TRAINING_DISPLAY;
export type TurnHeaderDisplay = TrainingDisplay['header'];
export type FacilityTableRowPrefs = TrainingDisplay['rows'];

function readFitHeights(value: unknown): FitHeights {
  const heights: FitHeights = {};
  if (!isRecord(value)) return heights;

  for (const layout of ['wide', 'tall'] as const) {
    const height = value[layout];
    if (typeof height !== 'number' || !Number.isInteger(height)) continue;
    if (height >= 480 && height <= MAX_GRID_ROWS * GRID_ROW_HEIGHT) heights[layout] = height;
  }

  return heights;
}

// Keep the pre-edit fit when a custom canvas grows beyond the window.
export function withLayoutFit(
  display: TrainingDisplay,
  layout: CompanionStageLayout,
  height: number
) {
  if (display.fitHeights[layout] !== undefined) return display;

  return { ...display, fitHeights: { ...display.fitHeights, [layout]: height } };
}

export function resetTrainingLayout(display: TrainingDisplay, layout: CompanionStageLayout) {
  const fitHeights = { ...display.fitHeights };
  delete fitHeights[layout];

  return { ...display, fitHeights, grids: { ...display.grids, [layout]: undefined } };
}

export const OFFER_DETAILS = [
  'evScore',
  'totalGain',
  'statBreakdown',
  'skillPoints',
  'energy',
  'failRate',
  'rainbows',
  'partners'
] as const satisfies readonly (keyof FacilityTableRowPrefs)[];

export function hideTrainingBlock(display: TrainingDisplay, block: TrainingBlock): TrainingDisplay {
  if (isWidgetId(block)) {
    const widgets = display.widgets.map((widget) =>
      widget.id === block ? { ...widget, visible: false } : widget
    );

    return { ...display, widgets };
  }

  if (isStatBlock(block)) {
    return { ...display, stats: { ...display.stats, [block]: false } };
  }

  switch (block) {
    case 'header':
      return display;
    case 'timeline':
    case 'setup':
    case 'training':
    case 'skills':
    case 'deck':
    case 'scenario':
      return { ...display, panels: { ...display.panels, [block]: false } };
    case 'spotlight':
      return { ...display, panels: { ...display.panels, events: false, preRace: false } };
    case 'details':
      return { ...display, panels: { ...display.panels, goals: false, pace: false } };
    case 'footer':
      return {
        ...display,
        footer: { counters: false, levels: false, fans: false, inspiration: false }
      };
    default: {
      const unknown: never = block;
      throw new Error(`Unknown training block: ${unknown}`);
    }
  }
}

function withoutWidget(grids: TrainingDisplay['grids'], id: WidgetId) {
  return {
    wide: removeGridWidget(grids.wide, id),
    tall: removeGridWidget(grids.tall, id)
  };
}

export function updateWidgets(display: TrainingDisplay, widgets: HudWidget[]): TrainingDisplay {
  let grids = display.grids;
  for (const id of WIDGET_IDS) {
    if (widgets.some((widget) => widget.id === id)) continue;
    if (grids.wide?.[id] || grids.tall?.[id]) grids = withoutWidget(grids, id);
  }

  return { ...display, widgets, grids };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readFlags<Key extends string>(defaults: Record<Key, boolean>, value: unknown) {
  const result = { ...defaults };
  if (!isRecord(value)) return result;

  for (const key in defaults) {
    const saved = value[key];
    if (typeof saved === 'boolean') result[key] = saved;
  }

  return result;
}

export function readTrainingDisplay(value: unknown): TrainingDisplay {
  const saved = isRecord(value) ? value : {};
  const grids = isRecord(saved.grids) ? saved.grids : {};
  const readGrid = saved.gridVersion === undefined ? readLegacyTrainingGrid : readTrainingGrid;
  const defaults = DEFAULT_TRAINING_DISPLAY;
  const rows = readFlags(defaults.rows, saved.rows);
  if (!OFFER_DETAILS.some((key) => rows[key])) Object.assign(rows, defaults.rows);

  const display = {
    gridVersion: defaults.gridVersion,
    fitHeights: readFitHeights(saved.fitHeights),
    widgets: defaults.widgets,
    grids: {
      wide: readGrid(grids.wide, 'wide'),
      tall: readGrid(grids.tall, 'tall')
    },
    order: readTrainingOrder(saved.order),
    panels: readFlags(defaults.panels, saved.panels),
    header: readFlags(defaults.header, saved.header),
    stats: readFlags(defaults.stats, saved.stats),
    rows,
    footer: readFlags(defaults.footer, saved.footer)
  };

  return updateWidgets(display, readWidgets(saved.widgets));
}

export function loadTrainingDisplay(): TrainingDisplay {
  try {
    const saved = localStorage.getItem(DISPLAY_KEY);
    if (saved !== null) return readTrainingDisplay(JSON.parse(saved));

    const legacy = localStorage.getItem(LEGACY_ROWS_KEY);
    if (legacy !== null) return readTrainingDisplay({ rows: JSON.parse(legacy) });
  } catch {
    return readTrainingDisplay(null);
  }

  return readTrainingDisplay(null);
}

export function saveTrainingDisplay(display: TrainingDisplay): boolean {
  try {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(display));
    return true;
  } catch {
    return false;
  }
}
