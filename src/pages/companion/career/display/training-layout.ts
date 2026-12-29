import { CAREER_STAT_KEYS, type CareerStatKey } from '@/components/game/career-types';
import type { CompanionStageLayout } from '../../companion-scale';
import { WIDGET_IDS, type WidgetId } from '../widgets/widget';
import { HUD_PARTS, partDefinition, type HudPart } from './hud-parts';

export const DEFAULT_TRAINING_ORDER = [
  'header',
  'timeline',
  'setup',
  'training',
  'skills',
  'spotlight',
  'deck',
  'scenario',
  'details',
  'footer'
] as const;

export type TrainingSection = (typeof DEFAULT_TRAINING_ORDER)[number];
export type BuiltInBlock = TrainingSection | HudPart;
export type TrainingBlock = BuiltInBlock | WidgetId;
export const TRAINING_BLOCKS = [...DEFAULT_TRAINING_ORDER, ...HUD_PARTS, ...WIDGET_IDS];

export function isStatBlock(block: TrainingBlock): block is CareerStatKey {
  return CAREER_STAT_KEYS.some((key) => key === block);
}

export function isSection(block: unknown): block is TrainingSection {
  return DEFAULT_TRAINING_ORDER.some((section) => section === block);
}

const SECTION_LABELS: Record<TrainingSection, string> = {
  header: 'Turn header',
  timeline: 'Timeline',
  setup: 'Active setup',
  training: 'Training offers',
  skills: 'Skill planner',
  spotlight: 'Events and race previews',
  deck: 'Support deck',
  scenario: 'Scenario',
  details: 'Goals and pace',
  footer: 'Footer'
};

export function blockLabel(block: BuiltInBlock): string {
  return isSection(block) ? SECTION_LABELS[block] : partDefinition(block).label;
}

export function readTrainingOrder(value: unknown): TrainingSection[] {
  return readOrder(value, DEFAULT_TRAINING_ORDER);
}

export function readOrder<Key extends string>(value: unknown, defaults: readonly Key[]): Key[] {
  if (!Array.isArray(value) || value.length !== defaults.length) {
    return [...defaults];
  }

  const order: Key[] = [];
  for (const id of value) {
    const block = defaults.find((item) => item === id);
    if (!block || order.includes(block)) return [...defaults];

    order.push(block);
  }

  return order;
}

export function moveTrainingBlock<Key extends string>(order: Key[], from: Key, to: Key) {
  if (from === to) return order;

  const result = order.filter((block) => block !== from);
  result.splice(order.indexOf(to), 0, from);
  return result;
}

function usesDefaultOrder(order: TrainingSection[]) {
  return order.every((item, index) => item === DEFAULT_TRAINING_ORDER[index]);
}

export function usesCompactTrainingLayout(layout: CompanionStageLayout, order: TrainingSection[]) {
  return layout === 'tall' && usesDefaultOrder(order);
}

// A summary beside a full-height card would still occupy the entire row.
export function separateSummaries(
  rows: TrainingSection[][],
  isSummary: (block: TrainingSection) => boolean
) {
  return rows.flatMap((row) => {
    if (row.length < 2) return [row];

    const summaries = row.filter(isSummary);
    if (!summaries.length || summaries.length === row.length) return [row];

    const full = row.filter((block) => !isSummary(block));
    return summaries[0] === row[0] ? [summaries, full] : [full, summaries];
  });
}

function isFullWidth(block: TrainingSection, layout: CompanionStageLayout) {
  switch (block) {
    case 'training':
      return layout === 'tall';
    case 'deck':
    case 'scenario':
    case 'skills':
    case 'details':
      return false;
    default:
      return true;
  }
}

export function trainingRows({
  order,
  layout,
  editing = false,
  visible
}: {
  order: TrainingSection[];
  layout: CompanionStageLayout;
  editing?: boolean;
  visible: (block: TrainingSection) => boolean;
}): TrainingSection[][] {
  // Scenario is one of the detail tabs here, and the tabs need the full width to stay readable.
  if (!editing && usesCompactTrainingLayout(layout, order)) {
    const rows: TrainingSection[][] = [
      ['header'],
      ['spotlight'],
      ['timeline'],
      ['setup'],
      ['training'],
      ['deck', 'skills'],
      ['details'],
      ['footer']
    ];

    return rows.map((row) => row.filter(visible)).filter((row) => row.length > 0);
  }

  // An open event or race is the decision to make, so it goes above the training offers.
  const shownOrder =
    !editing && usesDefaultOrder(order) ? moveTrainingBlock(order, 'spotlight', 'timeline') : order;

  const rows: TrainingSection[][] = [];
  let row: TrainingSection[] = [];
  for (const block of shownOrder) {
    if (!visible(block)) continue;

    if (isFullWidth(block, layout)) {
      rows.push([block]);
      row = [];
      continue;
    }

    const needsRoom = block === 'training' || block === 'skills';
    const hasWidePanel = row.includes('training') || row.includes('skills');
    const capacity = layout === 'tall' || needsRoom || hasWidePanel ? 2 : 3;
    if (row.length === 0 || row.length >= capacity) {
      row = [];
      rows.push(row);
    }

    row.push(block);
  }

  return rows;
}
