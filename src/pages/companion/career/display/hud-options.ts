import type { HudDisplay } from './training-display';

type HudView = Exclude<keyof HudDisplay, 'show'>;
type HudMode = {
  [View in HudView]: {
    view: View;
    modes: { value: HudDisplay[View]; label: string }[];
  };
}[HudView];

type HudSection = {
  label: string;
  readings: { key: keyof HudDisplay['show']; label: string }[];
} & (HudMode | { view: 'timeline'; modes?: never });

export const HUD_SECTIONS = [
  {
    view: 'stats',
    label: 'Stats',
    modes: [
      { value: 'bars', label: 'Bars' },
      { value: 'numbers', label: 'Numbers' }
    ],
    readings: [
      { key: 'statIcons', label: 'Stat icons' },
      { key: 'statRanks', label: 'Ranks' },
      { key: 'statCaps', label: 'Stat caps' },
      { key: 'statChanges', label: 'Projected gains' }
    ]
  },
  {
    view: 'timeline',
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
  {
    view: 'partners',
    label: 'Training partners',
    modes: [
      { value: 'portraits', label: 'Portraits' },
      { value: 'initials', label: 'Initials' },
      { value: 'count', label: 'Count' }
    ],
    readings: [
      { key: 'partnerBonds', label: 'Partner bonds' },
      { key: 'evBars', label: 'EV bars' },
      { key: 'hintMarkers', label: 'Hint markers' },
      { key: 'rainbowMarkers', label: 'Rainbow markers' }
    ]
  },
  {
    view: 'deck',
    label: 'Support deck',
    modes: [
      { value: 'list', label: 'List' },
      { value: 'grid', label: 'Grid' }
    ],
    readings: [
      { key: 'deckArt', label: 'Card art' },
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
  {
    view: 'skills',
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
] satisfies HudSection[];
