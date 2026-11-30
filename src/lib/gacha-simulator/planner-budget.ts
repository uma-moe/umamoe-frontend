import {
  enabledPlannerTargets,
  findPlannerTargetEvent,
  projectPlan,
  type CaratPlan,
  type PlannerBalances,
  type PlannerDataBundle,
  type PlannerTarget
} from '@/lib/carat-planner/carat-planner';
import { plannerDayKey, plannerUtcDay } from '@/lib/carat-planner/planner-calendar';
import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
import type { GachaKind } from './gacha-draw';

/** The active Carat Planner plan with the resources its projection reads. */
export interface PlannerBudgetSource {
  plan: CaratPlan;
  bundle: PlannerDataBundle;
}

/** What the plan expects the wallet to hold when a banner is pulled. */
export interface PlannerBudget {
  tickets: Record<GachaKind, number>;
  freeCarats: number;
  paidCarats: number;
  planName: string;
  /** The day the projection was read, as YYYY-MM-DD. */
  date: string;
}

type PlannerBanner = Pick<TimelineRecord, 'id' | 'date' | 'estimatedEndDate'>;

/** Stands in for a banner the plan does not pull on, so the projection reports the wallet that day. */
const PROBE_TARGET_ID = 'gacha-simulator-probe';

/** A plan with nothing planned and nothing owned would only project income from zero. */
export function isPlanInUse(plan: CaratPlan): boolean {
  const ownsAnything = Object.values(plan.balances).some((amount) => amount > 0);
  return ownsAnything || enabledPlannerTargets(plan).length > 0;
}

/**
 * The plan's wallet before a banner's pull. A banner the plan pulls on is read at its own pull date,
 * after the targets before it have spent. Any other banner still running in the projection is read
 * on its first day there. Banners that ended before the projection starts have no figure.
 */
export function plannerBudgetAt(
  source: PlannerBudgetSource,
  banner: PlannerBanner
): PlannerBudget | undefined {
  const planned = plannedTarget(source, banner);
  const plannedBudget = planned ? projectedBudget(source, planned.id) : undefined;
  if (plannedBudget) return plannedBudget;

  const date = firstProjectedDay(source.plan, banner);
  if (date === undefined) return undefined;

  return projectedBudget(source, PROBE_TARGET_ID, probeTarget(date));
}

function plannedTarget(
  { plan, bundle }: PlannerBudgetSource,
  banner: PlannerBanner
): PlannerTarget | undefined {
  const events = bundle.timelineEvents ?? [];

  return enabledPlannerTargets(plan).find(
    (target) =>
      target.eventId === banner.id || findPlannerTargetEvent(target, events)?.id === banner.id
  );
}

function firstProjectedDay(plan: CaratPlan, banner: PlannerBanner): string | undefined {
  const projectionStart = plannerUtcDay(plan.projectionStartDate);
  const bannerStart = plannerUtcDay(banner.date);
  const bannerEnd = plannerUtcDay(banner.estimatedEndDate ?? banner.date);
  if (projectionStart === undefined || bannerStart === undefined || bannerEnd === undefined)
    return undefined;
  if (bannerEnd < projectionStart) return undefined;

  return plannerDayKey(Math.max(bannerStart, projectionStart));
}

/** A pull of nothing on the given day, which spends nothing and leaves later targets as planned. */
function probeTarget(date: string): PlannerTarget {
  return {
    id: PROBE_TARGET_ID,
    eventId: PROBE_TARGET_ID,
    title: 'Gacha Simulator',
    bannerKind: 'other',
    pullTiming: 'custom',
    customPullDate: date,
    plannedPulls: 0,
    desiredCopies: 1,
    useTickets: false,
    allowPaidJewels: false
  };
}

function projectedBudget(
  { plan, bundle }: PlannerBudgetSource,
  targetId: string,
  extraTarget?: PlannerTarget
): PlannerBudget | undefined {
  const projectedPlan = extraTarget ? { ...plan, targets: [...plan.targets, extraTarget] } : plan;
  const projection = projectPlan(projectedPlan, bundle).targets.find(
    (target) => target.targetId === targetId
  );
  if (!projection) return undefined;

  return walletBudget(projection.balanceBefore, plan.name, projection.pullDate);
}

function walletBudget(balances: PlannerBalances, planName: string, date: string): PlannerBudget {
  return {
    tickets: { character: balances.umaTickets, support: balances.supportTickets },
    freeCarats: balances.freeJewels,
    paidCarats: balances.paidJewels,
    planName,
    date
  };
}
