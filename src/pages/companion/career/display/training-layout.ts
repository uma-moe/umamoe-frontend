import {
  CAREER_STAT_KEYS,
  CAREER_STAT_LABELS,
  type CareerStatKey
} from '@/components/game/career-types';
import type { CompanionStageLayout } from '../../companion-scale';
import { WIDGET_IDS, type WidgetId } from '../widgets/widget';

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
export type BuiltInBlock = TrainingSection | CareerStatKey;
export type TrainingBlock = BuiltInBlock | WidgetId;
export const TRAINING_BLOCKS = [...DEFAULT_TRAINING_ORDER, ...CAREER_STAT_KEYS, ...WIDGET_IDS];

export function isStatBlock(block: TrainingBlock): block is CareerStatKey {
  return CAREER_STAT_KEYS.some((key) => key === block);
}

export const TRAINING_BLOCK_LABELS: Record<BuiltInBlock, string> = {
  header: 'Turn header',
  timeline: 'Timeline',
  setup: 'Active setup',
  training: 'Training offers',
  skills: 'Skill planner',
  spotlight: 'Events and race previews',
  deck: 'Support deck',
  scenario: 'Scenario',
  details: 'Goals and pace',
  footer: 'Footer',
  speed: CAREER_STAT_LABELS.speed.full,
  stamina: CAREER_STAT_LABELS.stamina.full,
  power: CAREER_STAT_LABELS.power.full,
  guts: CAREER_STAT_LABELS.guts.full,
  wit: CAREER_STAT_LABELS.wit.full
};

export function readTrainingOrder(value: unknown): TrainingSection[] {
  if (!Array.isArray(value) || value.length !== DEFAULT_TRAINING_ORDER.length) {
    return [...DEFAULT_TRAINING_ORDER];
  }

  const order: TrainingSection[] = [];
  for (const id of value) {
    const block = DEFAULT_TRAINING_ORDER.find((item) => item === id);
    if (!block || order.includes(block)) return [...DEFAULT_TRAINING_ORDER];

    order.push(block);
  }

  return order;
}

export function moveTrainingBlock(
  order: TrainingSection[],
  from: TrainingSection,
  to: TrainingSection
) {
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
