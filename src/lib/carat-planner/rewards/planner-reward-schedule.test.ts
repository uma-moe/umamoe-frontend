import { describe, expect, it } from 'vitest';
import {
  buildPlannerLedger,
  createPlan,
  projectPlan,
  type PlannerDataBundle,
  type PlannerRewardEntry
} from '../carat-planner';
import { plannerRewardBundles } from './planner-reward-currencies';
import {
  remainingPlannerRewardSchedule,
  resolvePlannerRewardSchedule
} from './planner-reward-schedule';

function planWithTargets(
  projectionStartDate: string,
  pullDates: string[]
): ReturnType<typeof createPlan> {
  const plan = createPlan();
  plan.projectionStartDate = projectionStartDate;
  plan.balances.freeJewels = 0;
  plan.targets = pullDates.map((date, index) => ({
    id: `t${index + 1}`,
    eventId: `e${index + 1}`,
    title: `Banner ${index + 1}`,
    bannerKind: 'character',
    bannerStart: date,
    bannerEnd: date,
    pullTiming: 'end',
    plannedPulls: 0,
    desiredCopies: 1,
    useTickets: false,
    allowPaidJewels: false
  }));
  return plan;
}

describe('staggered login reward schedules', () => {
  it('staggers consecutive daily login rewards across each day so early pulls only receive earned days', () => {
    const loginBonus: PlannerRewardEntry = {
      id: 'anni-login',
      event_id: 'anni-campaign',
      label: 'Anniversary Login Bonus',
      currency: 'free_jewels',
      amount: 3_000,
      available_at: '2026-09-01',
      available_until: '2026-09-20',
      default_enabled: true,
      assumption: 'all_login_days_global',
      evidence: '10 days × 300 Carats = 3,000 Carats; claimed login rewards'
    };

    const bundle: PlannerDataBundle = {
      core: {},
      income: { rules: [] },
      rewards: { rewards: [loginBonus] }
    };

    const plan = planWithTargets('2026-09-01', ['2026-09-01', '2026-09-04', '2026-09-10']);
    const projection = projectPlan(plan, bundle);

    expect(projection.targets.map((target) => target.balanceBefore.freeJewels)).toEqual([
      300, 1_200, 3_000
    ]);
    expect(projection.targets.map((target) => target.rewardCaratsGained)).toEqual([
      300, 1_200, 3_000
    ]);

    const ledger = buildPlannerLedger(plan, bundle, '2026-09-15');
    expect(ledger).toHaveLength(10);
    expect(ledger[0]).toMatchObject({ date: '2026-09-01', amount: 300 });
    expect(ledger.at(-1)).toMatchObject({ date: '2026-09-10', amount: 300 });
  });

  it('excludes already-claimed login days when projection starts mid-campaign or after all login days pass', () => {
    const loginBonus: PlannerRewardEntry = {
      id: 'celebration-login',
      label: 'Celebration Login Bonus',
      currency: 'free_jewels',
      amount: 1_500,
      available_at: '2026-09-01',
      available_until: '2026-09-20',
      default_enabled: true,
      evidence: '10 days × 150 Carats = 1,500 Carats'
    };

    const bundle: PlannerDataBundle = {
      core: {},
      income: { rules: [] },
      rewards: { rewards: [loginBonus] }
    };

    // Days 1-4 (Sep 1-4) already collected; days 5-10 (Sep 5-10) remain = 900 Carats.
    const midPlan = planWithTargets('2026-09-05', ['2026-09-06', '2026-09-12']);
    const midProjection = projectPlan(midPlan, bundle);
    expect(midProjection.targets.map((target) => target.balanceBefore.freeJewels)).toEqual([
      300, 900
    ]);

    // After day 10 (Sep 10), even while the grace window stays open until Sep 20, 0 days remain.
    const finishedPlan = planWithTargets('2026-09-11', ['2026-09-15']);
    const finishedProjection = projectPlan(finishedPlan, bundle);
    expect(finishedProjection.targets[0]?.balanceBefore.freeJewels).toBe(0);
  });

  it('spreads periodic login bonuses with listed availability periods across the full window', () => {
    const umayuru: PlannerRewardEntry = {
      id: 'global-news-994-login-bonus',
      label: 'A special Umayuru Celebration has begun!',
      currency: 'free_jewels',
      amount: 3_300,
      available_at: '2030-08-26T22:00:00Z',
      available_until: '2030-12-30T14:59:00Z',
      default_enabled: true,
      evidence: '22 days × 150 Carats = 3300 Carats; 22 listed availability periods'
    };

    const bundle: PlannerDataBundle = {
      core: {},
      income: { rules: [] },
      rewards: { rewards: [umayuru] }
    };

    const plan = planWithTargets('2030-08-26', ['2030-09-15', '2030-11-01', '2030-12-30']);
    const projection = projectPlan(plan, bundle);
    const balances = projection.targets.map((target) => target.balanceBefore.freeJewels);

    // Mid-September should receive only the first few periods, not all 3,300 Carats.
    expect(balances[0]).toBeGreaterThan(150);
    expect(balances[0]).toBeLessThan(1_000);
    expect(balances[1]).toBeGreaterThan(balances[0]!);
    expect(balances[1]).toBeLessThan(3_300);
    expect(balances[2]).toBe(3_300);
  });

  it('staggers login bonuses without evidence across their availability window in clean chunks and milestone ticket days', () => {
    const loginBonus: PlannerRewardEntry = {
      id: 'jp-login-bonus',
      label: 'Spring Login Bonus',
      currency: 'free_jewels',
      amount: 1_000,
      available_at: '2026-10-01',
      available_until: '2026-10-07',
      assumption: 'all_login_days',
      default_enabled: true,
      source_items: [
        { item_category: 90, item_id: 43, amount: 1_000 },
        { item_category: 40, item_id: 111, amount: 2 }
      ]
    };

    const rewardBundle = plannerRewardBundles([loginBonus])[0]!;
    const schedule = resolvePlannerRewardSchedule(rewardBundle, [], '2026-10-01')!;
    expect(schedule.staggered).toBe(true);
    expect(schedule.totalDays).toBe(7);

    const caratGrants = schedule.grants.filter((grant) => grant.currency === 'free_jewels');
    expect(caratGrants).toHaveLength(7);
    expect(caratGrants.every((grant) => grant.amount % 50 === 0)).toBe(true);
    expect(caratGrants.reduce((sum, grant) => sum + grant.amount, 0)).toBe(1_000);

    const ticketGrants = schedule.grants.filter((grant) => grant.currency === 'support_ticket');
    expect(ticketGrants.map((grant) => [grant.date, grant.amount])).toEqual([
      ['2026-10-03', 1],
      ['2026-10-07', 1]
    ]);
  });

  it('honors explicit daily_amounts and schedule arrays for non-uniform login bonuses', () => {
    const nonUniform: PlannerRewardEntry = {
      id: 'special-login',
      label: 'Special Login Bonus',
      currency: 'free_jewels',
      amount: 1_500,
      available_at: '2026-11-01',
      default_enabled: true,
      daily_amounts: [150, 150, 300, 300, 600]
    };

    const bundle: PlannerDataBundle = {
      core: {},
      income: { rules: [] },
      rewards: { rewards: [nonUniform] }
    };

    const plan = planWithTargets('2026-11-01', ['2026-11-02', '2026-11-04', '2026-11-05']);
    const projection = projectPlan(plan, bundle);
    expect(projection.targets.map((target) => target.balanceBefore.freeJewels)).toEqual([
      300, 900, 1_500
    ]);

    const rewardBundle = plannerRewardBundles([nonUniform])[0]!;
    const remaining = remainingPlannerRewardSchedule(
      resolvePlannerRewardSchedule(rewardBundle, [], '2026-11-04')!,
      '2026-11-04'
    );
    expect(remaining.remainingDays).toBe(2);
    expect(remaining.totals.get('free_jewels')).toBe(900);
  });

  it('keeps non-login one-time rewards and 50-day login milestones unsplit', () => {
    const gift: PlannerRewardEntry = {
      id: 'story-gift',
      label: 'Story completion gift',
      currency: 'free_jewels',
      amount: 1_500,
      available_at: '2026-09-01',
      available_until: '2026-09-10',
      default_enabled: true
    };

    const milestone: PlannerRewardEntry = {
      id: 'expected-50-day-login-300',
      label: '50-day login milestone (Day 300)',
      category: 'login_milestone',
      currency: 'free_jewels',
      amount: 150,
      available_at: '2026-09-05',
      available_until: '2026-09-15',
      default_enabled: true
    };

    for (const reward of [gift, milestone]) {
      const schedule = resolvePlannerRewardSchedule(
        plannerRewardBundles([reward])[0]!,
        [],
        '2026-09-01'
      )!;
      expect(schedule.staggered).toBe(false);
      expect(schedule.grants).toHaveLength(1);
    }
  });
});
