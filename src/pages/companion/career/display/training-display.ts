import type { CompanionStageLayout } from '../../companion-scale';
import { MATRIX_ROWS, readHudNumbers } from './hud-numbers';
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
import {
  TRAINING_BLOCKS,
  isStatBlock,
  readTrainingOrder,
  type BuiltInBlock,
  type TrainingBlock
} from './training-layout';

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

export const ROW_SPACING = { min: -6, max: 18 };
export const DEFAULT_SKILL_IMAGES = { skillIconSize: 20, portraitSize: 22, learnedIconSize: 24 };
export const SKILL_IMAGES = [
  { key: 'skillIconSize', label: 'Skill icons' },
  { key: 'portraitSize', label: 'Card portraits' },
  { key: 'learnedIconSize', label: 'Learned icons' }
] as const;
export const SKILL_IMAGE_SIZE = { min: 14, max: 36 };
export type SkillImages = Partial<typeof DEFAULT_SKILL_IMAGES>;

export const TRACK_HEIGHT = { min: 6, max: 22 };
export const STAT_PARTS = ['statIcons', 'statRanks', 'statCaps', 'statChanges', 'statBar'] as const;

export interface CardPreferences extends SkillImages {
  spacing?: number;
  groupGap?: number;
  trackHeight?: number;
  align?: 'left' | 'center' | 'right';
  label?: 'full' | 'short' | 'hidden';
  statIcons?: boolean;
  statRanks?: boolean;
  statCaps?: boolean;
  statChanges?: boolean;
  statBar?: boolean;
  size?: number;
  detail?: 'full' | 'summary';
}

export type TrainingCards = Partial<Record<BuiltInBlock, CardPreferences>>;
const defaultCards: TrainingCards = {};

const HUD_READINGS = {
  statIcons: true,
  statRanks: true,
  statCaps: true,
  statChanges: true,
  timelineYears: true,
  timelineRemaining: true,
  timelineGoal: true,
  timelineCamps: true,
  timelineScenario: true,
  timelineFans: true,
  evBars: true,
  trainingIcons: true,
  partnerBonds: true,
  hintMarkers: true,
  rainbowMarkers: true,
  deckArt: true,
  deckHints: true,
  deckRainbows: true,
  deckIcons: true,
  deckBonuses: true,
  limitBreaks: true,
  chains: true,
  locations: true,
  bondValues: true,
  bondBars: true,
  staff: true,
  fanFest: true,
  raceCourse: true,
  raceAptitudes: true,
  raceBanners: true,
  raceRewards: true,
  raceRequirements: true,
  sparkChance: true,
  hintLevels: false,
  hintPips: true,
  eventSources: true,
  learned: true
};

export interface HudDisplay {
  stats: 'bars' | 'numbers';
  partners: 'portraits' | 'initials' | 'count';
  deck: 'list' | 'grid' | 'strip';
  deckNames: 'auto' | 'full' | 'hidden';
  deckColumns: number;
  hideMaxed: boolean;
  training: 'matrix' | 'tiles';
  gains: 'compensated' | 'raw';
  skills: 'auto' | 'list' | 'columns';
  show: typeof HUD_READINGS;
}

export const DEFAULT_HUD: HudDisplay = {
  stats: 'bars',
  partners: 'portraits',
  deck: 'list',
  deckNames: 'auto',
  deckColumns: 0,
  hideMaxed: false,
  training: 'matrix',
  gains: 'compensated',
  skills: 'auto',
  show: HUD_READINGS
};

const DEFAULT_DISPLAY_SETTINGS = {
  gridVersion: 2,
  grids: automaticGrids,
  fitHeights: automaticHeights,
  cards: defaultCards,
  hud: DEFAULT_HUD,
  numbers: readHudNumbers(null),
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

type DisplaySettings = typeof DEFAULT_DISPLAY_SETTINGS;
export interface LayoutPreset {
  name: string;
  settings: Omit<DisplaySettings, 'widgets'>;
  visible: WidgetId[];
}
export const MAX_PRESETS = 8;
export const MAX_PRESET_NAME = 36;
export type TrainingDisplay = DisplaySettings & { presets: LayoutPreset[] };
export const DEFAULT_TRAINING_DISPLAY: TrainingDisplay = {
  ...DEFAULT_DISPLAY_SETTINGS,
  presets: []
};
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

export const OFFER_DETAILS = MATRIX_ROWS satisfies readonly (keyof FacilityTableRowPrefs)[];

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

function retainWidgetSlots(grids: DisplaySettings['grids'], ids: Set<WidgetId>) {
  let result = grids;
  for (const id of WIDGET_IDS) {
    if (ids.has(id) || (!result.wide?.[id] && !result.tall?.[id])) continue;

    result = {
      wide: removeGridWidget(result.wide, id),
      tall: removeGridWidget(result.tall, id)
    };
  }

  return result;
}

export function updateWidgets(display: TrainingDisplay, widgets: HudWidget[]): TrainingDisplay {
  const ids = new Set(widgets.map((widget) => widget.id));
  const grids = retainWidgetSlots(display.grids, ids);
  const presets = display.presets.map(({ name, settings, visible }) => ({
    name,
    settings: { ...settings, grids: retainWidgetSlots(settings.grids, ids) },
    visible: visible.filter((id) => ids.has(id))
  }));

  return { ...display, widgets, grids, presets };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const CARD_TEXT_SIZE = { min: 90, max: 135, step: 5 } as const;

function isCardSize(size: unknown): size is number {
  const { min, max, step } = CARD_TEXT_SIZE;
  return typeof size === 'number' && size >= min && size <= max && size % step === 0;
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function readCards(value: unknown): TrainingCards {
  const cards: TrainingCards = {};
  if (!isRecord(value)) return cards;

  for (const block of TRAINING_BLOCKS) {
    if (isWidgetId(block)) continue;

    const saved = value[block];
    if (!isRecord(saved)) continue;

    const card: CardPreferences = {};
    if (isCardSize(saved.size)) card.size = saved.size;
    if (saved.detail === 'full' || saved.detail === 'summary') card.detail = saved.detail;
    if (inRange(saved.spacing, ROW_SPACING.min, ROW_SPACING.max)) card.spacing = saved.spacing;
    if (inRange(saved.groupGap, 0, 16)) card.groupGap = saved.groupGap;
    if (block === 'timeline' && inRange(saved.trackHeight, TRACK_HEIGHT.min, TRACK_HEIGHT.max)) {
      card.trackHeight = saved.trackHeight;
    }

    if (block === 'skills') {
      for (const { key } of SKILL_IMAGES) {
        const size = saved[key];
        if (inRange(size, SKILL_IMAGE_SIZE.min, SKILL_IMAGE_SIZE.max)) card[key] = size;
      }
    }

    if (isStatBlock(block)) {
      if (saved.align === 'left' || saved.align === 'center' || saved.align === 'right')
        card.align = saved.align;
      if (saved.label === 'full' || saved.label === 'short' || saved.label === 'hidden')
        card.label = saved.label;
      for (const key of STAT_PARTS) {
        if (typeof saved[key] === 'boolean') card[key] = saved[key];
      }
    }

    if (Object.keys(card).length) cards[block] = card;
  }

  return cards;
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

export function readHud(value: unknown): HudDisplay {
  const saved = isRecord(value) ? value : {};

  const readings = isRecord(saved.show) ? saved.show : {};
  const show = readFlags(HUD_READINGS, readings);
  if (!('deckHints' in readings)) show.deckHints = show.hintMarkers;
  if (!('deckRainbows' in readings)) show.deckRainbows = show.rainbowMarkers;
  if (!('trainingIcons' in readings)) show.trainingIcons = show.statIcons;
  if (!('deckIcons' in readings)) show.deckIcons = show.statIcons;

  const columns = saved.deckColumns;

  return {
    stats: saved.stats === 'numbers' ? saved.stats : DEFAULT_HUD.stats,
    partners:
      saved.partners === 'initials' || saved.partners === 'count'
        ? saved.partners
        : DEFAULT_HUD.partners,
    deck: saved.deck === 'grid' || saved.deck === 'strip' ? saved.deck : DEFAULT_HUD.deck,
    deckNames:
      saved.deckNames === 'hidden' || saved.deckNames === 'full'
        ? saved.deckNames
        : DEFAULT_HUD.deckNames,
    deckColumns:
      typeof columns === 'number' && Number.isInteger(columns) && columns >= 1 && columns <= 6
        ? columns
        : DEFAULT_HUD.deckColumns,
    hideMaxed: saved.hideMaxed === true,
    training: saved.training === 'tiles' ? saved.training : DEFAULT_HUD.training,
    gains: saved.gains === 'raw' ? saved.gains : DEFAULT_HUD.gains,
    skills:
      saved.skills === 'list' || saved.skills === 'columns' ? saved.skills : DEFAULT_HUD.skills,
    show
  };
}

function readSettings(value: unknown): DisplaySettings {
  const saved = isRecord(value) ? value : {};
  const grids = isRecord(saved.grids) ? saved.grids : {};
  const readGrid = saved.gridVersion === undefined ? readLegacyTrainingGrid : readTrainingGrid;
  const defaults = DEFAULT_TRAINING_DISPLAY;
  const rows = readFlags(defaults.rows, saved.rows);
  if (!OFFER_DETAILS.some((key) => rows[key])) Object.assign(rows, defaults.rows);

  const display = {
    gridVersion: defaults.gridVersion,
    fitHeights: readFitHeights(saved.fitHeights),
    cards: readCards(saved.cards),
    hud: readHud(saved.hud),
    numbers: readHudNumbers(saved.numbers),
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

  return { ...display, widgets: readWidgets(saved.widgets) };
}

export function captureLayout(name: string, display: TrainingDisplay): LayoutPreset {
  const { widgets, ...settings } = readSettings(display);

  return {
    name,
    settings,
    visible: widgets.filter((widget) => widget.visible).map((widget) => widget.id)
  };
}

export function applyLayout(display: TrainingDisplay, preset: LayoutPreset): TrainingDisplay {
  const widgets = display.widgets.map((widget) => ({
    ...widget,
    visible: preset.visible.includes(widget.id)
  }));

  return { ...readSettings(preset.settings), widgets, presets: display.presets };
}

function readPresets(value: unknown): LayoutPreset[] {
  const presets: LayoutPreset[] = [];
  if (!Array.isArray(value)) return presets;

  for (const candidate of value.slice(0, MAX_PRESETS)) {
    if (!isRecord(candidate) || !isRecord(candidate.settings) || typeof candidate.name !== 'string')
      continue;
    const name = candidate.name.trim();
    if (!name || name.length > MAX_PRESET_NAME || presets.some((preset) => preset.name === name))
      continue;

    const { widgets: _ignored, ...settings } = readSettings(candidate.settings);
    const ids = candidate.visible;
    const visible = Array.isArray(ids) ? WIDGET_IDS.filter((id) => ids.includes(id)) : [];
    presets.push({ name, settings, visible });
  }

  return presets;
}

export function readTrainingDisplay(value: unknown): TrainingDisplay {
  const display = readSettings(value);
  const presets = readPresets(isRecord(value) ? value.presets : undefined);

  return updateWidgets({ ...display, presets }, display.widgets);
}

export function loadTrainingDisplay(): TrainingDisplay {
  try {
    const saved = localStorage.getItem(DISPLAY_KEY);
    const legacy = saved === null ? localStorage.getItem(LEGACY_ROWS_KEY) : null;
    const value: unknown =
      saved === null ? { rows: JSON.parse(legacy ?? 'null') } : JSON.parse(saved);
    const display = readTrainingDisplay(value);
    const hud = isRecord(value) && isRecord(value.hud) ? value.hud : {};

    if (
      !('training' in hud) &&
      localStorage.getItem('uma:companion-training-view-v1') === 'tiles'
    ) {
      display.hud.training = 'tiles';
    }
    if (!('gains' in hud) && localStorage.getItem('uma:companion-gain-mode') === 'raw') {
      display.hud.gains = 'raw';
    }
    if (!('hideMaxed' in hud))
      display.hud.hideMaxed = localStorage.getItem('uma:companion-hide-maxed') === 'true';

    return display;
  } catch {
    return readTrainingDisplay(null);
  }
}

export function saveTrainingDisplay(display: TrainingDisplay): boolean {
  try {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(display));
    return true;
  } catch {
    return false;
  }
}
