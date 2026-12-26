import { plannerCardKind } from '../gacha/planner-paid-banners';
import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
import type { TimelineAnniversary } from '@/lib/timeline/board/timeline-layout';
import {
  bannerKind,
  enabledPlannerTargets,
  findMergedPlannerTarget,
  findPlannerTargetEvent,
  plannerPickupGoals,
  plannerTargetablePickups,
  resolvePlannerPullDate,
  type CaratPlan,
  type PlannerGachaEntry,
  type PlannerTarget,
  type TargetProjection
} from '../carat-planner';
import {
  pickupRarityRank,
  timelinePickup,
  type TimelinePickupCatalog
} from '../../timeline/events/timeline-pickups';
import { normalizeRate } from '../gacha/planner-pull-probability';
import { searchKey } from '../../timeline/board/timeline-search';

/** Include unresolved saved goals so a missing rate never hides an editable goal. */
export function plannerPickupOptions(
  target: PlannerTarget,
  gacha: PlannerGachaEntry | undefined,
  events: TimelineRecord[],
  catalog: TimelinePickupCatalog
) {
  const event = findPlannerTargetEvent(target, events);
  const merged = event ? undefined : findMergedPlannerTarget(target, events)?.merged;
  const published = plannerTargetablePickups(gacha);
  const ids = [
    ...new Set([
      ...(published.length
        ? published.map((pickup) => pickup.pickup_id)
        : (event?.pickupCardIds ?? merged?.pickupCardIds ?? [])),
      ...plannerPickupGoals(target).map((goal) => goal.pickupId)
    ])
  ];

  return ids
    .filter((id) => Number.isFinite(id) && id > 0)
    .map((id, order) => {
      const source = published.find((pickup) => pickup.pickup_id === id);
      const index = event?.pickupCardIds.indexOf(id) ?? -1;
      const kind = plannerCardKind(target, gacha);
      const relatedName = (
        kind === 'support' ? event?.relatedSupportCards : event?.relatedCharacters
      )?.[index];

      const pickup = timelinePickup(id, catalog, relatedName ?? source?.label, kind);
      const rarity = pickup.rarity ?? pickupRarityRank(id, kind, catalog);
      const title = kind === 'support' ? event?.relatedSupportCardNames[index] : undefined;
      const name =
        title &&
        title.toLowerCase() !== pickup.name.toLowerCase() &&
        !/^(?:unknown|support card)[_\s-]*\d+$/i.test(title)
          ? `${pickup.name} - ${title}`
          : pickup.name;

      return {
        option: {
          ...pickup,
          rarity,
          name,
          pickupId: id,
          rate: normalizeRate(source?.rate ?? Number.NaN),
          exchangeable: source?.exchangeable !== false
        },
        rarity,
        order
      };
    })
    .sort((left, right) => right.rarity - left.rarity || left.order - right.order)
    .map((entry) => entry.option);
}

/** Angular's token/name ranking, then upcoming-first and most-recent-past order. */
export function filterPlannerBanners(
  events: readonly TimelineRecord[],
  query: string,
  projectionStart: string,
  today = new Date().toISOString().slice(0, 10)
): TimelineRecord[] {
  const needle = searchKey(query.trim());
  const tokens = query
    .trim()
    .split(/[^\p{L}\p{N}]+/u)
    .map(searchKey)
    .filter(Boolean);

  const reference = [today, projectionStart].sort().at(-1)!;
  const ranks = new Map<string, number>();
  return events
    .filter((event) => {
      const kind = bannerKind(event);
      if (kind !== 'character' && kind !== 'support' && kind !== 'paid') return false;
      if (!needle) return true;
      const rerun = [event.title, event.eventType, event.gachaTypeName, ...event.tags].some(
        (value) => /rerun|re-run|revival|returning|encore/i.test(value ?? '')
      );

      const values = [
        event.title,
        ...event.relatedCharacters,
        ...event.relatedSupportCards,
        ...event.relatedSupportCardNames,
        ...(event.pickups ?? []).flatMap((pickup) => [
          pickup.name,
          pickup.subLabel ?? '',
          ...(pickup.searchTerms ?? [])
        ]),
        ...event.tags,
        event.eventType,
        event.gachaTypeName ?? '',
        event.gachaLabel ?? '',
        kind === 'character' ? 'uma character trainee scout banner' : 'support card scout banner',
        rerun ? 'rerun re-run revival returning encore' : ''
      ].map(searchKey);

      if (
        !values.some((value) => value.includes(needle)) &&
        !tokens.every((token) => values.some((value) => value.includes(token)))
      )
        return false;
      const [title = '', ...participants] = values;
      ranks.set(
        event.id,
        title === needle
          ? 0
          : participants.includes(needle)
            ? 1
            : title.startsWith(needle)
              ? 2
              : participants.some((value) => value.startsWith(needle))
                ? 3
                : 4
      );
      return true;
    })
    .sort((left, right) => {
      const rank = (ranks.get(left.id) ?? 4) - (ranks.get(right.id) ?? 4);
      if (needle && rank) return rank;
      const leftDate = left.date.toISOString().slice(0, 10),
        rightDate = right.date.toISOString().slice(0, 10);

      const leftUpcoming = leftDate >= reference,
        rightUpcoming = rightDate >= reference;

      if (leftUpcoming !== rightUpcoming) return leftUpcoming ? -1 : 1;
      return (
        (leftUpcoming ? leftDate.localeCompare(rightDate) : rightDate.localeCompare(leftDate)) ||
        left.title.toLowerCase().localeCompare(right.title.toLowerCase())
      );
    });
}

export type PlannerEraMode = 'anniversary' | 'scenario' | 'both';

export interface PlannerMilestone {
  id: string;
  kind: 'anniversary' | 'scenario';
  date: string;
  label: string;
}

export interface PlannerEraHeader {
  id: string;
  kind: 'anniversary' | 'scenario' | 'era';
  date: string;
  label: string;
  targetIds: string[];
}

export interface PlannerPullTargetItem {
  id: string;
  kind: 'target';
  date: string;
  target: PlannerTarget;
  past: boolean;
  completed: boolean;
  eraId?: string;
}

export type PlannerPullPlanItem = PlannerEraHeader | PlannerPullTargetItem;

export interface PlannerPullPlanOptions {
  mode?: PlannerEraMode;
  anniversaries?: readonly TimelineAnniversary[];
  completedTargetIds?: ReadonlySet<string>;
  includeTarget?: (target: PlannerTarget) => boolean;
}

export interface PlannerEraSummary {
  id: string;
  kind: PlannerEraHeader['kind'];
  label: string;
  date: string;
  bannerCount: number;
  pulls: number;
  shortfallJewels: number;
  endingFreeCarats: number;
  endingPaidCarats: number;
}

function anniversaryNumber(label: string): number | undefined {
  if (/\bhalf[-\s]+anniversary\b/i.test(label)) return 0.5;
  const match = label.match(
    /\b(\d+(?:\.\d+)?)\s*(?:st|nd|rd|th)?(?:\s*-?\s*year)?\s+anniversary\b/i
  );

  const value = Number(match?.[1]);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function anniversaryLabel(value: number): string {
  const remainder = value % 100;
  const suffix =
    remainder >= 11 && remainder <= 13
      ? 'th'
      : value % 10 === 1
        ? 'st'
        : value % 10 === 2
          ? 'nd'
          : value % 10 === 3
            ? 'rd'
            : 'th';

  return Number.isInteger(value) ? `${value}${suffix} Anniversary` : `${value}-Year Anniversary`;
}

export function plannerAnniversaryMilestones(
  events: readonly TimelineRecord[],
  anniversaries?: readonly TimelineAnniversary[]
): PlannerMilestone[] {
  if (anniversaries?.length) {
    const unique = new Map<string, PlannerMilestone>();
    for (const item of anniversaries) {
      const date = item.date.toISOString().slice(0, 10);
      const number = anniversaryNumber(item.label);
      const id = number !== undefined ? `anniversary:${number}` : `anniversary:${date}`;
      const existing = unique.get(id);
      if (existing && existing.date <= date) continue;
      unique.set(id, { id, kind: 'anniversary', date, label: item.label });
    }

    return [...unique.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  const milestones = new Map<number, PlannerMilestone>();
  for (const event of events) {
    const value = anniversaryNumber(event.title);
    if (value === undefined) continue;
    const date = event.date.toISOString().slice(0, 10);
    if ((milestones.get(value)?.date ?? '9999') <= date) continue;
    milestones.set(value, {
      id: `anniversary:${value}`,
      kind: 'anniversary',
      date,
      label: anniversaryLabel(value)
    });
  }

  return [...milestones.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function plannerScenarioMilestones(events: readonly TimelineRecord[]): PlannerMilestone[] {
  const milestones = new Map<string, PlannerMilestone>();
  for (const event of events) {
    if (event.eventType !== 'scenario_release') continue;
    const date = event.date.toISOString().slice(0, 10);
    const key = searchKey(event.title) || event.id;
    const existing = milestones.get(key);
    if (existing && existing.date <= date) continue;
    milestones.set(key, {
      id: `scenario:${event.id}`,
      kind: 'scenario',
      date,
      label: event.title
    });
  }

  return [...milestones.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function latestMilestone(
  milestones: readonly PlannerMilestone[],
  date: string
): PlannerMilestone | undefined {
  let latest: PlannerMilestone | undefined;
  for (const milestone of milestones) {
    if (milestone.date <= date) latest = milestone;
    else break;
  }

  return latest;
}

function eraForTarget(
  date: string,
  mode: PlannerEraMode,
  anniversaries: readonly PlannerMilestone[],
  scenarios: readonly PlannerMilestone[]
): Omit<PlannerEraHeader, 'targetIds'> | undefined {
  const anniversary =
    mode === 'anniversary' || mode === 'both' ? latestMilestone(anniversaries, date) : undefined;
  const scenario =
    mode === 'scenario' || mode === 'both' ? latestMilestone(scenarios, date) : undefined;

  if (anniversary && scenario) {
    return {
      id: `era:${anniversary.id}+${scenario.id}`,
      kind: 'era',
      date: anniversary.date >= scenario.date ? anniversary.date : scenario.date,
      label: `${anniversary.label} / ${scenario.label}`
    };
  }

  if (anniversary) return anniversary;
  if (scenario) return scenario;
  return undefined;
}

export function plannerPullPlanItems(
  plan: CaratPlan,
  events: readonly TimelineRecord[],
  today = new Date().toISOString().slice(0, 10),
  options?: PlannerPullPlanOptions
): PlannerPullPlanItem[] {
  const mode = options?.mode ?? 'anniversary';
  const anniversaries = plannerAnniversaryMilestones(events, options?.anniversaries);
  const scenarios = plannerScenarioMilestones(events);
  const completedIds = options?.completedTargetIds;

  const enabled = enabledPlannerTargets(plan);
  const visible = options?.includeTarget ? enabled.filter(options.includeTarget) : enabled;

  const targets: PlannerPullTargetItem[] = visible
    .map((target) => {
      const date = resolvePlannerPullDate(target, today);
      const past = Boolean(plan.projectionStartDate && date < plan.projectionStartDate);
      const completed = Boolean(completedIds?.has(target.id));
      return {
        id: `target:${target.id}`,
        kind: 'target' as const,
        date,
        target,
        past,
        completed
      };
    })
    .sort((a, b) => {
      const aArchived = Number(a.past || a.completed);
      const bArchived = Number(b.past || b.completed);
      return (
        aArchived - bArchived ||
        (aArchived ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) ||
        a.target.id.localeCompare(b.target.id)
      );
    });

  const items: PlannerPullPlanItem[] = [];
  let currentHeader: PlannerEraHeader | undefined;
  for (const item of targets) {
    if (!item.past && !item.completed) {
      const era = eraForTarget(item.date, mode, anniversaries, scenarios);
      if (era) {
        if (currentHeader?.id !== era.id) {
          currentHeader = { ...era, targetIds: [] };
          items.push(currentHeader);
        }

        currentHeader.targetIds.push(item.target.id);
        item.eraId = currentHeader.id;
      } else {
        item.eraId = 'era:initial';
      }
    }

    items.push(item);
  }

  return items;
}

export function plannerEraSummaries(
  items: readonly PlannerPullPlanItem[],
  projectionByTarget: ReadonlyMap<string, TargetProjection>
): PlannerEraSummary[] {
  const targetItems = items.filter(
    (item): item is PlannerPullTargetItem => item.kind === 'target' && !item.past && !item.completed
  );

  if (!targetItems.length) return [];

  const headerById = new Map<string, PlannerEraHeader>();
  for (const item of items) {
    if (item.kind !== 'target') headerById.set(item.id, item);
  }

  const order: string[] = [];
  const grouped = new Map<string, PlannerPullTargetItem[]>();
  for (const item of targetItems) {
    const id = item.eraId ?? 'era:initial';
    if (!grouped.has(id)) {
      order.push(id);
      grouped.set(id, []);
    }

    grouped.get(id)!.push(item);
  }

  const firstHeader = items.find((item): item is PlannerEraHeader => item.kind !== 'target');
  return order.map((id) => {
    const header = headerById.get(id);
    const group = grouped.get(id)!;
    let pulls = 0;
    let shortfallJewels = 0;
    let endingFreeCarats = 0;
    let endingPaidCarats = 0;

    for (const item of group) {
      const projection = projectionByTarget.get(item.target.id);
      pulls += projection?.remainingPulls ?? item.target.plannedPulls;
      shortfallJewels += projection?.shortfallJewels ?? 0;
      if (projection) {
        endingFreeCarats = projection.freeJewelsAfter;
        endingPaidCarats = projection.paidJewelsAfter;
      }
    }

    return {
      id,
      kind: header?.kind ?? 'era',
      label: header?.label ?? (firstHeader ? `Before ${firstHeader.label}` : 'Current period'),
      date: header?.date ?? group[0]!.date,
      bannerCount: group.length,
      pulls,
      shortfallJewels,
      endingFreeCarats,
      endingPaidCarats
    };
  });
}
