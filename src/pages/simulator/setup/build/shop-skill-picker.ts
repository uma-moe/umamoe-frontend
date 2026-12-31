import { fuzzyFilter } from '@/lib/fuzzy-search';
import type { RaceCourse } from '@/lib/game-data/racing/courses';
import { conditionHolds, parseConditions } from '@/lib/game-data/skills/skill-conditions';
import { supersededByOwned, whiteHintSiblings } from '@/lib/game-data/skills/skill-groups';
import { compareByGameOrder } from '@/lib/game-data/skills/skill-order';
import { skillSearchKeywords, type SkillData } from '@/lib/game-data/skills/skills';
import {
  runningStyleValue,
  silentReason,
  type HpRaceFacts
} from '../../reports/outcomes/hp/hp-untriggered';
import { isBuyableOfferSkill, isFreeEvoOffer, type PricedOffer } from './skill-offers';
import {
  matchesShopFilters,
  shopFilterTags,
  type ShopFilters,
  type ShopFilterTags,
  type ShopRarityFilter
} from './shop-skill-filters';

export type ShopSort = 'rarity' | 'alpha' | 'shop';

export const SHOP_SORT_OPTIONS: ReadonlyArray<{ value: ShopSort; label: string }> = [
  { value: 'rarity', label: 'Rarity' },
  { value: 'alpha', label: 'A-Z' },
  { value: 'shop', label: 'Game' }
];

export interface ShopCourseContext {
  course?: RaceCourse;
  runningStyle?: string;
  teamTrials?: boolean;
  ground?: number;
  weather?: number;
  season?: number;
}

export interface ShopSkillEntry {
  skill: SkillData;
  tags: ShopFilterTags;
  active: boolean;
  inactiveReason?: string;
  searchKeywords: string;
}

export interface SelectedChainNode {
  offer: PricedOffer;
  depth: number;
  active: boolean;
  inactiveReason?: string;
  /** True for a nested ○ skill whose hint is controlled by its parent ◎ row. */
  sharesParentHint: boolean;
  /** True when the row has its own editable hint digit (excludes 0-SP evos and shared ○ rows). */
  takesHint: boolean;
}

export interface SelectedChainGroup {
  rootSkillId: number;
  active: boolean;
  nodes: SelectedChainNode[];
}

const RARITY_ORDER: Record<ShopRarityFilter, number> = {
  evolved: 0,
  gold: 1,
  inherited: 2,
  white: 3
};

const TEAM_TRIALS_STYLE_LABELS: Record<number, string> = {
  1: 'Front Runner',
  2: 'Pace Chaser',
  3: 'Late Surger',
  4: 'End Closer'
};

const TEAM_TRIALS_DISTANCE_LABELS: Record<number, string> = {
  1: 'Sprint',
  2: 'Mile',
  3: 'Medium',
  4: 'Long'
};

const TEAM_TRIALS_SURFACE_LABELS: Record<number, string> = {
  1: 'Turf',
  2: 'Dirt'
};

/** Checks whether a skill can activate for the current course and runner setup. */
export function canSkillActivateHere(
  skill: SkillData,
  context: ShopCourseContext
): { active: boolean; reason?: string } {
  const conditions = skill.conditions?.trim();
  const course = context.course;
  if (!conditions || !course) return { active: true };

  const style = context.runningStyle ? runningStyleValue(context.runningStyle) : 0;
  if (context.teamTrials) {
    const settled: Record<string, number> = {
      distance_type: course.distance_type,
      ground_type: course.surface,
      ...(style > 0 ? { running_style: style } : {})
    };
    const alternatives = parseConditions(conditions);
    const failedKeys = new Set<string>();

    for (const terms of alternatives) {
      const failed = terms.filter(
        (term) => settled[term.key] !== undefined && !conditionHolds(term, settled[term.key]!)
      );
      if (failed.length === 0) return { active: true };
      for (const term of failed) failedKeys.add(term.key);
    }

    const parts: string[] = [];
    if (failedKeys.has('running_style')) {
      parts.push(`Another running style (not ${TEAM_TRIALS_STYLE_LABELS[style] ?? 'hers'})`);
    }
    if (failedKeys.has('distance_type')) {
      parts.push(
        `Another distance (not ${TEAM_TRIALS_DISTANCE_LABELS[course.distance_type] ?? 'this'})`
      );
    }
    if (failedKeys.has('ground_type')) {
      parts.push(`Another surface (not ${TEAM_TRIALS_SURFACE_LABELS[course.surface] ?? 'this'})`);
    }

    return { active: false, reason: parts.join(', ') || 'Other races only' };
  }

  const facts: HpRaceFacts = {
    runningStyle: style,
    distanceType: course.distance_type,
    surface: course.surface,
    rotation: course.turn,
    ground: context.ground ?? 1,
    weather: context.weather ?? 1,
    season: context.season ?? 1,
    trackId: course.race_track_id,
    distance: course.distance
  };

  // Without a known running style, ignore running_style terms so skills are not falsely ruled out.
  const alternatives = parseConditions(conditions);
  if (style === 0) {
    const hasMatch = alternatives.some((terms) =>
      terms.every((term) => {
        if (term.key === 'running_style') return true;
        const settled = cmFactValue(term.key, facts);
        return settled === undefined || conditionHolds(term, settled);
      })
    );
    return hasMatch ? { active: true } : { active: false, reason: 'Other courses only' };
  }

  const verdict = silentReason(conditions, facts);
  if (verdict.kind === 'missed') return { active: true };
  return { active: false, reason: verdict.text };
}

function cmFactValue(key: string, race: HpRaceFacts): number | undefined {
  switch (key) {
    case 'distance_type':
      return race.distanceType;
    case 'ground_type':
      return race.surface;
    case 'rotation':
      return race.rotation;
    case 'ground_condition':
      return race.ground;
    case 'weather':
      return race.weather;
    case 'season':
      return race.season;
    case 'track_id':
      return race.trackId;
    case 'is_basis_distance':
      return race.distance % 400 === 0 ? 1 : 0;
    default:
      return undefined;
  }
}

/** Builds all shop-eligible skills with precomputed filter metadata. */
export function buildShopCatalog({
  skillLookup,
  released,
  owned,
  context
}: {
  skillLookup: ReadonlyMap<number, SkillData>;
  released?: ReadonlySet<number>;
  owned: ReadonlyArray<number>;
  context: ShopCourseContext;
}): ShopSkillEntry[] {
  const excluded = supersededByOwned(owned, skillLookup);
  const entries: ShopSkillEntry[] = [];

  for (const skill of skillLookup.values()) {
    if (excluded.has(skill.skill_id)) continue;
    if (!isBuyableOfferSkill(skill, skillLookup, released)) continue;

    const activation = canSkillActivateHere(skill, context);
    entries.push({
      skill,
      tags: shopFilterTags(skill),
      active: activation.active,
      inactiveReason: activation.reason,
      searchKeywords: skillSearchKeywords(skill, skillLookup)
    });
  }

  return entries;
}

/** Filters and sorts shop catalog entries for the grid. */
export function filterShopCatalog({
  entries,
  query,
  filters,
  showAll,
  sort
}: {
  entries: ReadonlyArray<ShopSkillEntry>;
  query: string;
  filters: ShopFilters;
  showAll: boolean;
  sort: ShopSort;
}): ShopSkillEntry[] {
  const needle = query.trim().toLocaleLowerCase();
  const searched = fuzzyFilter(entries, query, ({ skill, searchKeywords }) => ({
    label: skill.name,
    keywords: searchKeywords
  }));
  const filtered = searched.filter(
    (entry) => (showAll || entry.active) && matchesShopFilters(entry.tags, filters)
  );

  return filtered.toSorted((left, right) => {
    // An evolution also matches its base by keyword. Enter should select the name the user typed.
    if (needle) {
      const leftExact = left.skill.name.toLocaleLowerCase() === needle;
      const rightExact = right.skill.name.toLocaleLowerCase() === needle;

      if (leftExact !== rightExact) return leftExact ? -1 : 1;
    }

    if (sort === 'shop') return compareByGameOrder(left.skill, right.skill);
    if (sort === 'alpha') return left.skill.name.localeCompare(right.skill.name);
    return (
      RARITY_ORDER[left.tags.rarity] - RARITY_ORDER[right.tags.rarity] ||
      left.skill.name.localeCompare(right.skill.name)
    );
  });
}

/**
 * Groups selected priced offers into upgrade trees (`Evo -> Gold -> ◎ -> ○`) ordered by game shop order, and splits
 * chains that can activate here from ones ruled out by the current course.
 */
export function groupSelectedOffers(
  priced: ReadonlyArray<PricedOffer>,
  skillLookup: ReadonlyMap<number, SkillData>,
  context: ShopCourseContext
): { active: SelectedChainGroup[]; inactive: SelectedChainGroup[] } {
  const byId = new Map(priced.map((offer) => [offer.skillId, offer]));
  const childByParent = new Map<number, number>();
  const hasParent = new Set<number>();

  for (const offer of priced) {
    const lower =
      offer.buildsOn && !offer.buildsOn.owned ? byId.get(offer.buildsOn.skill.skill_id) : undefined;
    if (!lower) continue;
    childByParent.set(offer.skillId, lower.skillId);
    hasParent.add(lower.skillId);
  }

  const roots = priced
    .filter((offer) => !hasParent.has(offer.skillId))
    .toSorted((left, right) => compareByGameOrder(left.skill, right.skill));

  const claimed = new Set<number>();
  const active: SelectedChainGroup[] = [];
  const inactive: SelectedChainGroup[] = [];

  for (const root of roots) {
    const nodes: SelectedChainNode[] = [];
    let current: PricedOffer | undefined = root;
    let depth = 0;

    while (current && !claimed.has(current.skillId)) {
      claimed.add(current.skillId);
      const activation = canSkillActivateHere(current.skill, context);
      const previous = nodes[nodes.length - 1]?.offer;
      const sharesParentHint = Boolean(
        previous &&
        whiteHintSiblings(current.skill, skillLookup).some(
          (sibling) => sibling.skill_id === previous.skillId
        )
      );
      const takesHint = !isFreeEvoOffer(current) && !sharesParentHint;

      nodes.push({
        offer: current,
        depth,
        active: activation.active,
        inactiveReason: activation.reason,
        sharesParentHint,
        takesHint
      });

      const nextId = childByParent.get(current.skillId);
      current = nextId !== undefined ? byId.get(nextId) : undefined;
      depth += 1;
    }

    if (nodes.length === 0) continue;
    const groupActive = nodes.some((node) => node.active);
    const group: SelectedChainGroup = {
      rootSkillId: root.skillId,
      active: groupActive,
      nodes
    };
    if (groupActive) active.push(group);
    else inactive.push(group);
  }

  return { active, inactive };
}
