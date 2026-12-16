import { DISTANCE_NAMES, SURFACE_NAMES } from '@/lib/game-data/racing/courses';
import {
  conditionHolds,
  parseConditions,
  type ConditionTerm
} from '@/lib/game-data/skills/skill-conditions';
import { isEvoSkill, type SkillData } from '@/lib/game-data/skills/skills';
import { runningStyleName } from '@/lib/race/replay/race-display';
import { isInheritedUnique } from './skill-offers';

export type ShopRarityFilter = 'white' | 'gold' | 'evolved' | 'inherited';
export type ShopEffectFilter = 'speed' | 'accel' | 'recovery' | 'green' | 'debuff' | 'other';
type ShopFilterGroup =
  'rarity' | 'effect' | 'strategy' | 'distance' | 'surface' | 'location' | 'icon';
export type ShopFilters = Partial<Record<ShopFilterGroup, ReadonlySet<string>>>;

interface ShopFilterOption {
  value: string;
  label: string;
  icon?: string;
}

interface ShopFilterConditions {
  strategy: string[];
  distance: string[];
  surface: string[];
  location: string[];
}

export interface ShopFilterTags {
  rarity: ShopRarityFilter;
  effect: ShopEffectFilter;
  icon: string;
  alternatives: ShopFilterConditions[];
}

const SHOP_RARITY_OPTIONS: ReadonlyArray<{ value: ShopRarityFilter; label: string }> = [
  { value: 'white', label: 'White' },
  { value: 'gold', label: 'Gold' },
  { value: 'evolved', label: 'Evolved' },
  { value: 'inherited', label: 'Inherited' }
];

const SHOP_EFFECT_OPTIONS: ReadonlyArray<{ value: ShopEffectFilter; label: string }> = [
  { value: 'speed', label: 'Speed' },
  { value: 'accel', label: 'Accel' },
  { value: 'recovery', label: 'Recovery' },
  { value: 'green', label: 'Green' },
  { value: 'debuff', label: 'Debuff' },
  { value: 'other', label: 'Other' }
];

function namedOption(id: number, label: string) {
  return { id, label, value: label.toLowerCase() };
}

const strategies = [1, 2, 3, 4].map((id) => namedOption(id, runningStyleName(id, true)));
const distances = Object.entries(DISTANCE_NAMES).map(([id, label]) =>
  namedOption(Number(id), label)
);
const surfaces = Object.entries(SURFACE_NAMES).map(([id, label]) => namedOption(Number(id), label));
const phases = ['Opening', 'Middle', 'Final', 'Spurt'].map((label, id) => namedOption(id, label));

function effectOption(iconId: string, label: string): ShopFilterOption {
  return { value: iconId.slice(0, 4), label, icon: `utx_ico_skill_${iconId}.webp` };
}

const effects = [
  effectOption('10011', 'Passive speed'),
  effectOption('10021', 'Passive stamina'),
  effectOption('10031', 'Passive power'),
  effectOption('10041', 'Passive guts'),
  effectOption('10051', 'Passive wit'),
  effectOption('10061', 'Other passive effects'),
  effectOption('20021', 'Recovery'),
  effectOption('20041', 'Acceleration'),
  effectOption('20011', 'Speed'),
  effectOption('20091', 'Vision'),
  effectOption('20061', 'Start'),
  effectOption('20051', 'Positioning'),
  effectOption('20101', 'Scenario skills'),
  effectOption('30011', 'Speed debuff'),
  effectOption('30021', 'Acceleration debuff'),
  effectOption('30041', 'Rush debuff'),
  effectOption('30051', 'Stamina debuff'),
  effectOption('30071', 'Vision debuff'),
  effectOption('40012', 'Runaway'),
  { value: 'other', label: 'Other' }
];
const effectFamilies = new Set(effects.map((option) => option.value));

export const SHOP_FILTER_GROUPS: readonly {
  key: ShopFilterGroup;
  label: string;
  options: readonly ShopFilterOption[];
}[] = [
  { key: 'rarity', label: 'Rarity', options: SHOP_RARITY_OPTIONS },
  { key: 'strategy', label: 'Strategy', options: strategies },
  { key: 'effect', label: 'Type', options: SHOP_EFFECT_OPTIONS },
  { key: 'distance', label: 'Distance', options: distances },
  { key: 'surface', label: 'Surface', options: surfaces },
  {
    key: 'location',
    label: 'Location',
    options: [
      ...phases,
      { value: 'last-corner', label: 'Last corner' },
      { value: 'last-straight', label: 'Last straight' }
    ]
  },
  { key: 'icon', label: 'Effect icon', options: effects }
];

export function shopSkillRarity(skill: SkillData): ShopRarityFilter {
  if (isEvoSkill(skill)) return 'evolved';
  if (isInheritedUnique(skill)) return 'inherited';
  if (skill.rarity === 2) return 'gold';
  return 'white';
}

/** Classifies a skill for shop filtering using its game icon family with text fallback. */
export function shopSkillEffect(
  skill: SkillData,
  family = effectFamily(skill.icon)
): ShopEffectFilter {
  if (family !== 'other') {
    if (family.startsWith('10')) return 'green';
    if (family === '2001') return 'speed';
    if (family === '2002') return 'recovery';
    if (family === '2004') return 'accel';
    if (family.startsWith('30')) return 'debuff';
    if (family === '2005' || family === '2006' || family === '2009') return 'other';
  }

  const text = `${skill.effect ?? ''} ${skill.description ?? ''}`.toLowerCase();
  if (
    /debuff|hesitat|intimidat|disorient|drain|decrease.*speed|speed down|fatigue.*opponent/.test(
      text
    )
  ) {
    return 'debuff';
  }

  if (
    /stamina recovery|recover.*stamina|recover endurance|restore.*stamina|decrease fatigue/.test(
      text
    )
  ) {
    return 'recovery';
  }

  if (/acceleration/.test(text)) return 'accel';
  if (/target speed|current speed|velocity|speed\b/.test(text) && !/stat up/.test(text)) {
    return 'speed';
  }

  if (/stat up|stat\s*\+/.test(text)) return 'green';
  return 'other';
}

function effectFamily(icon: string): string {
  const family = /_(\d{4})\d/i.exec(icon)?.[1];
  if (!family) return 'other';

  // Scenario icons vary by event as well as rarity.
  if (/^20[123]/.test(family)) return '2010';

  return effectFamilies.has(family) ? family : 'other';
}

function matchingOptions(
  terms: ConditionTerm[],
  options: { id: number; value: string }[]
): string[] {
  if (!terms.length) return [];

  return options
    .filter((option) => terms.every((term) => conditionHolds(term, option.id)))
    .map((option) => option.value);
}

const phaseKeys = new Set([
  'phase',
  'phase_random',
  'phase_firsthalf_random',
  'phase_laterhalf_random'
]);

function locationTags(terms: ConditionTerm[]): string[] {
  const phaseTerms = terms.filter((term) => phaseKeys.has(term.key));
  const locations = matchingOptions(phaseTerms, phases);
  const requires = (key: string, value = 1) =>
    terms.some((term) => term.key === key && term.op === '==' && term.value === value);

  const spurt = requires('is_lastspurt') || requires('lastspurt') || requires('lastspurt', 2);
  if (spurt && !locations.includes('spurt')) locations.push('spurt');

  // is_finalcorner stays true on the home straight, where corner is zero.
  const finalCorner = requires('is_finalcorner');
  const onStraight = requires('corner', 0);
  const cornerOnly = requires('is_finalcorner_random') || requires('is_finalcorner_laterhalf');
  const straightOnly = requires('is_last_straight_onetime') || requires('last_straight_random');

  if (cornerOnly || (finalCorner && !onStraight)) locations.push('last-corner');
  if (straightOnly || (finalCorner && onStraight)) locations.push('last-straight');

  return locations;
}

export function shopFilterTags(skill: SkillData): ShopFilterTags {
  const alternatives = parseConditions(skill.conditions ?? '').map((terms) => ({
    strategy: matchingOptions(
      terms.filter((term) => term.key === 'running_style'),
      strategies
    ),
    distance: matchingOptions(
      terms.filter((term) => term.key === 'distance_type'),
      distances
    ),
    surface: matchingOptions(
      terms.filter((term) => term.key === 'ground_type'),
      surfaces
    ),
    location: locationTags(terms)
  }));

  const icon = effectFamily(skill.icon);
  return {
    rarity: shopSkillRarity(skill),
    effect: shopSkillEffect(skill, icon),
    icon,
    alternatives
  };
}

function matchesGroup(values: string[], selected?: ReadonlySet<string>): boolean {
  return !selected?.size || values.some((value) => selected.has(value));
}

export function matchesShopFilters(tags: ShopFilterTags, filters: ShopFilters): boolean {
  if (filters.rarity?.size && !filters.rarity.has(tags.rarity)) return false;
  if (filters.effect?.size && !filters.effect.has(tags.effect)) return false;
  if (filters.icon?.size && !filters.icon.has(tags.icon)) return false;

  const hasRaceFilters =
    filters.strategy?.size ||
    filters.distance?.size ||
    filters.surface?.size ||
    filters.location?.size;
  if (!hasRaceFilters) return true;

  // A single activation alternative must satisfy all selected groups.
  return tags.alternatives.some(
    (alternative) =>
      matchesGroup(alternative.strategy, filters.strategy) &&
      matchesGroup(alternative.distance, filters.distance) &&
      matchesGroup(alternative.surface, filters.surface) &&
      matchesGroup(alternative.location, filters.location)
  );
}
