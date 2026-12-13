import type { CompanionStageLayout } from '../../companion-scale';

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

export type TrainingBlock = (typeof DEFAULT_TRAINING_ORDER)[number];

export const TRAINING_BLOCK_LABELS: Record<TrainingBlock, string> = {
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

export function readTrainingOrder(value: unknown): TrainingBlock[] {
  if (!Array.isArray(value) || value.length !== DEFAULT_TRAINING_ORDER.length) {
    return [...DEFAULT_TRAINING_ORDER];
  }

  const order: TrainingBlock[] = [];
  for (const id of value) {
    const block = DEFAULT_TRAINING_ORDER.find((item) => item === id);
    if (!block || order.includes(block)) return [...DEFAULT_TRAINING_ORDER];

    order.push(block);
  }

  return order;
}

export function moveTrainingBlock(order: TrainingBlock[], from: TrainingBlock, to: TrainingBlock) {
  if (from === to) return order;

  const result = order.filter((block) => block !== from);
  result.splice(order.indexOf(to), 0, from);
  return result;
}

export function usesCompactTrainingLayout(layout: CompanionStageLayout, order: TrainingBlock[]) {
  return layout === 'tall' && order.every((item, index) => item === DEFAULT_TRAINING_ORDER[index]);
}

function isFullWidth(block: TrainingBlock, layout: CompanionStageLayout) {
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
  order: TrainingBlock[];
  layout: CompanionStageLayout;
  editing?: boolean;
  visible: (block: TrainingBlock) => boolean;
}): TrainingBlock[][] {
  // The original docked layout stacks the deck and detail tabs beside the skill planner.
  if (!editing && usesCompactTrainingLayout(layout, order)) {
    const rows: TrainingBlock[][] = [
      ['header'],
      ['timeline'],
      ['setup'],
      ['training'],
      ['spotlight'],
      ['deck', 'details', 'skills'],
      ['footer']
    ];

    return rows.map((row) => row.filter(visible)).filter((row) => row.length > 0);
  }

  const rows: TrainingBlock[][] = [];
  let row: TrainingBlock[] = [];
  for (const block of order) {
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
