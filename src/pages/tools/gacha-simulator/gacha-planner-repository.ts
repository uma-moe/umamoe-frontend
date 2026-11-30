import {
  activePlan,
  CARAT_PLANNER_STORAGE_KEY,
  loadPlanCollection,
  plannerTargetEvents,
  synchronizePlannerTargets
} from '@/lib/carat-planner/carat-planner';
import { isPlanInUse, type PlannerBudgetSource } from '@/lib/gacha-simulator/planner-budget';
import { withTimelineRewardFallbacks } from '@/lib/timeline/events/timeline-reward-summary';
import { plannerResourceRepository } from '@/pages/carat-planner/planner-resource-repository';
import { timelineRepository } from '@/pages/timeline/timeline-repository';

/**
 * The plan selected in the Carat Planner, prepared the way the planner projects it. Undefined when
 * this browser has no plan in use, which leaves the simulator on its default budget.
 */
export async function loadPlannerBudgetSource(
  storage: Pick<Storage, 'getItem'> = localStorage
): Promise<PlannerBudgetSource | undefined> {
  // Without a saved collection the planner would only hand back a fresh, empty plan.
  if (storage.getItem(CARAT_PLANNER_STORAGE_KEY) === null) return undefined;

  const stored = activePlan(loadPlanCollection(storage));
  if (!isPlanInUse(stored)) return undefined;

  const [timeline, resources] = await Promise.all([
    timelineRepository.load(),
    plannerResourceRepository.initial()
  ]);
  const events = timeline.events;
  const { gachas } = await plannerResourceRepository.loadGachasFor(
    plannerTargetEvents(stored, events),
    resources.core
  );

  return {
    plan: synchronizePlannerTargets(stored, events, gachas),
    bundle: {
      ...resources,
      gachas,
      rewards: withTimelineRewardFallbacks(resources.rewards, events),
      timelineEvents: events
    }
  };
}
