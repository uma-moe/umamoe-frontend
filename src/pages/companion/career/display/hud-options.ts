import { isStatBlock, type BuiltInBlock, type TrainingSection } from './training-layout';
import { cardSlot, familyOf, isHudPart } from './hud-parts';
import { readTrainingDisplay, type TrainingDisplay, type HudDisplay } from './training-display';

type HudSection = {
  label: string;
  readings: { key: keyof HudDisplay['show']; label: string }[];
};

type HudSections = {
  [View in 'stats' | 'partners' | 'deck' | 'skills']: HudSection & {
    modes: { value: HudDisplay[View]; label: string }[];
  };
} & { timeline: HudSection; details: HudSection };

export const HUD_SECTIONS = {
  stats: {
    label: 'Stats',
    modes: [
      { value: 'bars', label: 'Bars' },
      { value: 'numbers', label: 'Numbers' }
    ],
    readings: [
      { key: 'statRanks', label: 'Ranks' },
      { key: 'statCaps', label: 'Stat caps' },
      { key: 'statChanges', label: 'Projected gains' }
    ]
  },
  timeline: {
    label: 'Timeline',
    readings: [
      { key: 'timelineYears', label: 'Year labels' },
      { key: 'timelineRemaining', label: 'Turns left' },
      { key: 'timelineGoal', label: 'Next goal' },
      { key: 'timelineCamps', label: 'Summer camps' },
      { key: 'timelineScenario', label: 'Scenario events' },
      { key: 'timelineFans', label: 'Fan targets' }
    ]
  },
  details: {
    label: 'Race schedule',
    readings: [
      { key: 'raceBanners', label: 'Race banners' },
      { key: 'raceCourse', label: 'Course' },
      { key: 'raceAptitudes', label: 'Aptitudes' },
      { key: 'raceRewards', label: 'Rewards' },
      { key: 'raceRequirements', label: 'Goal requirements' }
    ]
  },
  partners: {
    label: 'Training partners',
    modes: [
      { value: 'portraits', label: 'Portraits' },
      { value: 'initials', label: 'Initials' },
      { value: 'count', label: 'Count' }
    ],
    readings: [
      { key: 'trainingIcons', label: 'Stat split icons' },
      { key: 'partnerBonds', label: 'Partner bonds' },
      { key: 'evBars', label: 'EV bars' },
      { key: 'hintMarkers', label: 'Hint markers' },
      { key: 'rainbowMarkers', label: 'Rainbow markers' }
    ]
  },
  deck: {
    label: 'Support deck',
    modes: [
      { value: 'list', label: 'List' },
      { value: 'grid', label: 'Grid' },
      { value: 'strip', label: 'Strip' }
    ],
    readings: [
      { key: 'deckArt', label: 'Card art' },
      { key: 'deckIcons', label: 'Stat icons' },
      { key: 'deckHints', label: 'Hint markers' },
      { key: 'deckRainbows', label: 'Rainbow markers' },
      { key: 'locations', label: 'Training location' },
      { key: 'bondValues', label: 'Bond values' },
      { key: 'bondBars', label: 'Bond bars' },
      { key: 'limitBreaks', label: 'Limit breaks' },
      { key: 'chains', label: 'Event chains' },
      { key: 'deckBonuses', label: 'Race and fan bonuses' },
      { key: 'staff', label: 'Staff' },
      { key: 'fanFest', label: 'Fan Fest' }
    ]
  },
  skills: {
    label: 'Skill hints',
    modes: [
      { value: 'auto', label: 'Auto' },
      { value: 'list', label: 'List' },
      { value: 'columns', label: 'Columns' }
    ],
    readings: [
      { key: 'sparkChance', label: 'Spark chances' },
      { key: 'hintLevels', label: 'Hint levels' },
      { key: 'hintPips', label: 'Hint pips' },
      { key: 'eventSources', label: 'Event sources' },
      { key: 'learned', label: 'Learned skills' }
    ]
  }
} satisfies HudSections;

function options<Key extends string>(labels: Record<Key, string>) {
  const items: { key: Key; label: string }[] = [];
  for (const key in labels) items.push({ key, label: labels[key] });

  return items;
}

export const panels = options<keyof TrainingDisplay['panels']>({
  training: 'Training offers',
  skills: 'Skill planner',
  deck: 'Support deck',
  timeline: 'Timeline',
  setup: 'Active setup',
  scenario: 'Scenario',
  goals: 'Goals and races',
  pace: 'Run pace',
  events: 'Event choices',
  preRace: 'Pre-race preview',
  inspiration: 'Inspiration results',
  projections: 'Hover previews'
});

export const header = options<keyof TrainingDisplay['header']>({
  calendar: 'Date',
  mood: 'Mood',
  conditions: 'Conditions',
  energy: 'Energy',
  skillPoints: 'Skill points',
  fans: 'Fans',
  rating: 'Rating',
  stats: 'Stats',
  endingBonus: 'Ending bonus',
  paceBadge: 'Pace badge',
  advisory: 'Training advice'
});

export const rows = options<keyof TrainingDisplay['rows']>({
  evScore: 'EV score',
  recommendation: 'Best offer',
  totalGain: 'Total gain',
  statBreakdown: 'Stat split',
  skillPoints: 'SP gain',
  energy: 'Energy change',
  failRate: 'Failure rate',
  rainbows: 'Bonus and shards',
  partners: 'Partners',
  levels: 'Facility levels',
  raceCallout: 'Race shortcut',
  actions: 'Other actions',
  viewSwitches: 'View switches',
  hideOnGoalTurns: 'Hide trainings on goal race turns'
});

export const footer = options<keyof TrainingDisplay['footer']>({
  counters: 'Run counters',
  levels: 'Level progress',
  fans: 'Fan warnings',
  inspiration: 'Inspiration timer'
});

export const trainingModes = [
  { value: 'matrix', label: 'Matrix' },
  { value: 'tiles', label: 'Cards' }
];
export const gainModes = [
  { value: 'compensated', label: 'Overcap' },
  { value: 'raw', label: 'Raw' }
];
export const nameModes = [
  { value: 'auto', label: 'Auto' },
  { value: 'full', label: 'Full' },
  { value: 'hidden', label: 'Hidden' }
];

export function panelOptions(card: TrainingSection) {
  return panels.filter(({ key }) => {
    if (card === 'details') return key === 'goals' || key === 'pace';
    if (card === 'spotlight') return key === 'events' || key === 'preRace' || key === 'inspiration';
    if (card === 'training') return key === 'training' || key === 'projections';
    return key === card;
  });
}

/** Gives every stat, training or support card the details, size and style of `block`. */
export function copyToFamily(draft: TrainingDisplay, block: BuiltInBlock) {
  for (const part of familyOf(block)?.parts ?? []) {
    if (part === block) continue;

    const card = draft.cards[block];
    if (card) draft.cards[part] = { ...card };
    else delete draft.cards[part];

    const { slots, splitStats } = draft.numbers;
    const from = cardSlot(block);
    const to = cardSlot(part);
    if (from && to) {
      const style = slots[from];
      if (style) slots[to] = { ...style };
      else delete slots[to];
    } else if (isStatBlock(block) && isStatBlock(part)) {
      const style = splitStats[block];
      if (style) splitStats[part] = { ...style };
      else delete splitStats[part];
    }
  }
}

export function resetPanel(draft: TrainingDisplay, card: BuiltInBlock) {
  const defaults = readTrainingDisplay(null);
  delete draft.cards[card];
  if (isStatBlock(card)) {
    draft.stats[card] = true;
    delete draft.numbers.splitStats[card];
    return;
  }

  const slot = cardSlot(card);
  if (slot) delete draft.numbers.slots[slot];
  if (card === 'rating') draft.numbers.rating = defaults.numbers.rating;
  if (isHudPart(card)) return;

  for (const { key } of panelOptions(card)) draft.panels[key] = defaults.panels[key];

  function resetReadings(section: keyof typeof HUD_SECTIONS) {
    for (const { key } of HUD_SECTIONS[section].readings)
      draft.hud.show[key] = defaults.hud.show[key];
  }

  switch (card) {
    case 'deck':
      resetReadings('deck');
      draft.hud.deck = defaults.hud.deck;
      draft.hud.deckNames = defaults.hud.deckNames;
      draft.hud.deckColumns = defaults.hud.deckColumns;
      draft.hud.hideMaxed = defaults.hud.hideMaxed;
      draft.numbers.bond = defaults.numbers.bond;
      draft.numbers.slots = {};
      draft.supports = defaults.supports;
      break;
    case 'header':
      resetReadings('stats');
      draft.hud.show.statIcons = defaults.hud.show.statIcons;
      draft.hud.statNames = defaults.hud.statNames;
      draft.hud.stats = defaults.hud.stats;
      draft.header = defaults.header;
      draft.headerOrder = defaults.headerOrder;
      draft.stats = defaults.stats;
      draft.numbers.stat = defaults.numbers.stat;
      draft.numbers.rating = defaults.numbers.rating;
      break;
    case 'training':
      resetReadings('partners');
      draft.hud.show.offerIcons = defaults.hud.show.offerIcons;
      draft.hud.offerNames = defaults.hud.offerNames;
      draft.hud.partners = defaults.hud.partners;
      draft.hud.training = defaults.hud.training;
      draft.hud.gains = defaults.hud.gains;
      draft.rows = defaults.rows;
      draft.offers = defaults.offers;
      draft.numbers.matrix = defaults.numbers.matrix;
      draft.look.failWarn = defaults.look.failWarn;
      draft.look.failDanger = defaults.look.failDanger;
      break;
    case 'details':
      resetReadings('details');
      break;
    case 'timeline':
      resetReadings('timeline');
      break;
    case 'skills':
      resetReadings('skills');
      draft.hud.skills = defaults.hud.skills;
      break;
    case 'footer':
      draft.footer = defaults.footer;
      break;
  }
}
