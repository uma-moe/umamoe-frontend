import type { CompanionStageLayout } from '../../companion-scale';
import { MATRIX_ROWS, readHudNumbers } from './hud-numbers';
import { DEFAULT_LOOK, readLook } from './hud-look';
import { readBlockStyle, type BlockStyle } from './block-style';
import {
  HUD_PARTS,
  OFFERS,
  SUPPORT_CARDS,
  isHudPart,
  partsOf,
  type HudPart,
  type OfferPart,
  type SupportCardPart
} from './hud-parts';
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
  removeGridBlock,
  type TrainingGrid
} from './training-grid';
import {
  TRAINING_BLOCKS,
  isSection,
  isStatBlock,
  readOrder,
  readTrainingOrder,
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
  actions: true,
  viewSwitches: false,
  hideOnGoalTurns: false
};

export const DEFAULT_TURN_HEADER_DISPLAY = {
  calendar: true,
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

export const HEADER_BANDS = ['vitals', 'stats', 'advisory'] as const;
export type HeaderBand = (typeof HEADER_BANDS)[number];
export const HEADER_VITALS = ['energy', 'skillPoints', 'fans', 'rating'] as const;
export type HeaderVital = (typeof HEADER_VITALS)[number];

export interface HeaderOrder {
  bands: HeaderBand[];
  vitals: HeaderVital[];
}

export function readHeaderOrder(value: unknown): HeaderOrder {
  const saved = isRecord(value) ? value : {};

  return {
    bands: readOrder(saved.bands, HEADER_BANDS),
    vitals: readOrder(saved.vitals, HEADER_VITALS)
  };
}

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

/** The names of a stat that are written out. Its icon has a switch of its own. */
export type StatNames = 'short' | 'full' | 'both' | 'hidden';

export type PanelHeading = 'full' | 'controls' | 'hidden';

export interface CardPreferences extends SkillImages, BlockStyle {
  heading?: PanelHeading;
  /** Stacks a single support card instead of drawing it as a row. */
  stacked?: boolean;
  spacing?: number;
  groupGap?: number;
  trackHeight?: number;
  align?: 'left' | 'center' | 'right';
  label?: StatNames;
  statIcons?: boolean;
  statRanks?: boolean;
  statCaps?: boolean;
  statChanges?: boolean;
  statBar?: boolean;
  size?: number;
  detail?: 'full' | 'summary';
}

export type TrainingCards = Partial<Record<TrainingBlock, CardPreferences>>;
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
  offerIcons: true,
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
  /** Names in the turn header, and on the trainings. */
  statNames: StatNames;
  offerNames: StatNames;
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
  statNames: 'short',
  offerNames: 'short',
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

const allOffers: Record<OfferPart, boolean> = {
  offerSpeed: true,
  offerStamina: true,
  offerPower: true,
  offerGuts: true,
  offerWit: true
};
const allSupports: Record<SupportCardPart, boolean> = {
  card1: true,
  card2: true,
  card3: true,
  card4: true,
  card5: true,
  card6: true
};

const DEFAULT_DISPLAY_SETTINGS = {
  gridVersion: 2,
  grids: automaticGrids,
  fitHeights: automaticHeights,
  cards: defaultCards,
  hud: DEFAULT_HUD,
  look: DEFAULT_LOOK,
  headerOrder: readHeaderOrder(null),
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
  offers: allOffers,
  supports: allSupports,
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
export const DEFAULT_LAYOUT_NAME = 'My layout';
/** The active layout holds the live settings. The others wait in `presets`. */
export type TrainingDisplay = DisplaySettings & { active: string; presets: LayoutPreset[] };
export const DEFAULT_TRAINING_DISPLAY: TrainingDisplay = {
  ...DEFAULT_DISPLAY_SETTINGS,
  active: DEFAULT_LAYOUT_NAME,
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

type FlagGroup = 'header' | 'stats' | 'rows' | 'footer' | 'panels' | 'offers' | 'supports';
type PartFlag =
  | { [Group in FlagGroup]: { group: Group; key: keyof TrainingDisplay[Group] } }[FlagGroup]
  | { group: 'show'; key: 'staff' | 'fanFest' | 'learned' };

function partFlag(part: HudPart): PartFlag {
  if (isStatBlock(part)) return { group: 'stats', key: part };

  const offer = OFFERS.find((id) => id === part);
  if (offer) return { group: 'offers', key: offer };

  const card = SUPPORT_CARDS.find((id) => id === part);
  if (card) return { group: 'supports', key: card };

  switch (part) {
    case 'calendar':
    case 'mood':
    case 'conditions':
    case 'energy':
    case 'skillPoints':
    case 'fans':
    case 'rating':
    case 'advisory':
      return { group: 'header', key: part };
    case 'actions':
    case 'raceCallout':
      return { group: 'rows', key: part };
    case 'staff':
    case 'fanFest':
    case 'learned':
      return { group: 'show', key: part };
    case 'pace':
      return { group: 'panels', key: part };
    case 'fanCheck':
      return { group: 'footer', key: 'fans' };
    case 'counters':
    case 'levels':
    case 'inspiration':
      return { group: 'footer', key: part };
    default:
      throw new Error(`Unknown HUD part: ${part}`);
  }
}

export function isPartEnabled(display: TrainingDisplay, part: HudPart): boolean {
  if (isStatBlock(part)) return display.header.stats && display.stats[part];

  const flag = partFlag(part);
  if (flag.group === 'show') return display.hud.show[flag.key];

  const flags: Partial<Record<string, boolean>> = display[flag.group];
  return flags[flag.key] === true;
}

export function setPartEnabled(
  display: TrainingDisplay,
  part: HudPart,
  enabled: boolean
): TrainingDisplay {
  const flag = partFlag(part);
  if (flag.group === 'show') {
    const show = { ...display.hud.show, [flag.key]: enabled };
    return { ...display, hud: { ...display.hud, show } };
  }

  const next = { ...display, [flag.group]: { ...display[flag.group], [flag.key]: enabled } };
  if (flag.group === 'stats' && enabled) next.header = { ...next.header, stats: true };

  return next;
}

/** Whether the part has its own place in this window shape. */
export function isPartOut(
  display: TrainingDisplay,
  part: HudPart,
  layout: CompanionStageLayout
): boolean {
  return display.grids[layout]?.[part] !== undefined;
}

/** What the panels show themselves, without the parts that were taken out of them. */
export function panelDisplay(
  display: TrainingDisplay,
  layout: CompanionStageLayout
): TrainingDisplay {
  const grid = display.grids[layout];
  if (!grid) return display;

  return HUD_PARTS.reduce(
    (docked, part) => (grid[part] ? setPartDocked(docked, part) : docked),
    display
  );
}

function setPartDocked(display: TrainingDisplay, part: HudPart) {
  return isPartEnabled(display, part) ? setPartEnabled(display, part, false) : display;
}

function setPanelParts(
  display: TrainingDisplay,
  panel: 'details' | 'footer',
  layout: CompanionStageLayout | undefined,
  enabled: boolean
) {
  return partsOf(panel).reduce(
    (next, part) =>
      layout && isPartOut(display, part, layout) ? next : setPartEnabled(next, part, enabled),
    display
  );
}

/** Parts that stand alone in `layout` stay visible when their panel is hidden. */
export function setBlockVisible(
  display: TrainingDisplay,
  block: TrainingBlock,
  visible: boolean,
  layout?: CompanionStageLayout
): TrainingDisplay {
  if (isWidgetId(block)) {
    const widgets = display.widgets.map((widget) =>
      widget.id === block ? { ...widget, visible } : widget
    );

    return { ...display, widgets };
  }

  if (isHudPart(block)) return setPartEnabled(display, block, visible);

  switch (block) {
    case 'header':
      return display;
    case 'timeline':
    case 'setup':
    case 'training':
    case 'skills':
    case 'deck':
    case 'scenario':
      return { ...display, panels: { ...display.panels, [block]: visible } };
    case 'spotlight':
      return { ...display, panels: { ...display.panels, events: visible, preRace: visible } };
    case 'details': {
      const next = { ...display, panels: { ...display.panels, goals: visible } };
      return setPanelParts(next, 'details', layout, visible);
    }
    case 'footer':
      return setPanelParts(display, 'footer', layout, visible);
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
      wide: removeGridBlock(result.wide, id),
      tall: removeGridBlock(result.tall, id)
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

  const cards = { ...display.cards };
  for (const id of WIDGET_IDS) {
    if (!ids.has(id)) delete cards[id];
  }

  return { ...display, widgets, grids, cards, presets };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const CARD_TEXT_SIZE = { min: 85, max: 250, step: 5 } as const;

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
    const saved = value[block];
    if (!isRecord(saved)) continue;

    const card: CardPreferences = readBlockStyle(saved);
    if (isWidgetId(block)) {
      if (Object.keys(card).length) cards[block] = card;
      continue;
    }

    if (isCardSize(saved.size)) card.size = saved.size;
    if (saved.detail === 'full' || saved.detail === 'summary') card.detail = saved.detail;
    if (inRange(saved.spacing, ROW_SPACING.min, ROW_SPACING.max)) card.spacing = saved.spacing;
    if (inRange(saved.groupGap, 0, 16)) card.groupGap = saved.groupGap;
    if (saved.heading === 'controls' || saved.heading === 'hidden') card.heading = saved.heading;
    if (saved.stacked === true) card.stacked = true;
    if (block === 'timeline' && inRange(saved.trackHeight, TRACK_HEIGHT.min, TRACK_HEIGHT.max)) {
      card.trackHeight = saved.trackHeight;
    }

    if (block === 'skills') {
      for (const { key } of SKILL_IMAGES) {
        const size = saved[key];
        if (inRange(size, SKILL_IMAGE_SIZE.min, SKILL_IMAGE_SIZE.max)) card[key] = size;
      }
    }

    if (!isSection(block)) {
      if (saved.align === 'left' || saved.align === 'center' || saved.align === 'right')
        card.align = saved.align;
    }

    if (isStatBlock(block)) {
      if (isStatNames(saved.label)) card.label = saved.label;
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

function isStatNames(value: unknown): value is StatNames {
  return value === 'short' || value === 'full' || value === 'both' || value === 'hidden';
}

export function readHud(value: unknown): HudDisplay {
  const saved = isRecord(value) ? value : {};

  const readings = isRecord(saved.show) ? saved.show : {};
  const show = readFlags(HUD_READINGS, readings);
  if (!('deckHints' in readings)) show.deckHints = show.hintMarkers;
  if (!('deckRainbows' in readings)) show.deckRainbows = show.rainbowMarkers;
  if (!('trainingIcons' in readings)) show.trainingIcons = show.statIcons;
  if (!('offerIcons' in readings)) show.offerIcons = show.trainingIcons;
  if (!('deckIcons' in readings)) show.deckIcons = show.statIcons;

  const offerNames = isStatNames(saved.offerNames) ? saved.offerNames : DEFAULT_HUD.offerNames;

  const columns = saved.deckColumns;

  return {
    stats: saved.stats === 'numbers' ? saved.stats : DEFAULT_HUD.stats,
    statNames: isStatNames(saved.statNames) ? saved.statNames : DEFAULT_HUD.statNames,
    // A training needs something to tell it apart.
    offerNames: offerNames === 'hidden' && !show.offerIcons ? DEFAULT_HUD.offerNames : offerNames,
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
    look: readLook(saved.look),
    headerOrder: readHeaderOrder(saved.headerOrder),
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
    offers: readFlags(defaults.offers, saved.offers),
    supports: readFlags(defaults.supports, saved.supports),
    footer: readFlags(defaults.footer, saved.footer)
  };

  return { ...display, widgets: readWidgets(saved.widgets) };
}

/** Default settings under the same name, with the player's widgets and other layouts kept. */
export function resetDisplay(display: TrainingDisplay): TrainingDisplay {
  const { widgets, active, presets } = display;

  return readTrainingDisplay({ widgets, active, presets });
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

  return {
    ...readSettings(preset.settings),
    widgets,
    active: display.active,
    presets: display.presets
  };
}

/** Swaps the active layout with a saved one, so unsaved tweaks move along with their name. */
export function switchLayout(display: TrainingDisplay, name: string): TrainingDisplay {
  const index = display.presets.findIndex((preset) => preset.name === name);
  const next = display.presets[index];
  if (!next) return display;

  const presets = [...display.presets];
  presets[index] = captureLayout(display.active, display);

  return { ...applyLayout(display, next), active: next.name, presets };
}

export function layoutNames(display: TrainingDisplay): string[] {
  return [display.active, ...display.presets.map((preset) => preset.name)];
}

export function availableLayoutName(display: TrainingDisplay, wanted: string): string {
  const taken = new Set(layoutNames(display).map((name) => name.toLowerCase()));
  const base = wanted.trim().slice(0, MAX_PRESET_NAME) || DEFAULT_LAYOUT_NAME;
  if (!taken.has(base.toLowerCase())) return base;

  for (let number = 2; ; number++) {
    const suffix = ` ${number}`;
    const name = base.slice(0, MAX_PRESET_NAME - suffix.length) + suffix;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

/** Keeps the current layout under its name and continues in a copy. */
export function duplicateLayout(display: TrainingDisplay, wanted: string): TrainingDisplay {
  if (display.presets.length >= MAX_PRESETS) return display;

  return {
    ...display,
    active: availableLayoutName(display, wanted),
    presets: [...display.presets, captureLayout(display.active, display)]
  };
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

  const active = readActiveName(isRecord(value) ? value.active : undefined, presets);

  return updateWidgets({ ...display, active, presets }, display.widgets);
}

function readActiveName(value: unknown, presets: LayoutPreset[]): string {
  const saved = typeof value === 'string' ? value : '';
  const unnamed = { ...DEFAULT_TRAINING_DISPLAY, active: '', presets };

  return availableLayoutName(unnamed, saved);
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
