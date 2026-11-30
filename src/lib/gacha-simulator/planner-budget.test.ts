import { describe, expect, it } from 'vitest';
import { createPlan, type CaratPlan } from '@/lib/carat-planner/carat-planner';
import { isPlanInUse, plannerBudgetAt, type PlannerBudgetSource } from './planner-budget';

function utc(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

/** A plan from 1 January with 100 Carats a day and one ten-draw on a support banner ending 5 January. */
function plannedSource(): PlannerBudgetSource {
  const plan: CaratPlan = createPlan('Winter');
  plan.projectionStartDate = '2026-01-01';
  plan.balances.freeJewels = 1000;
  plan.balances.paidJewels = 200;
  plan.balances.supportTickets = 5;
  plan.enabledIncomeRuleIds = ['daily'];
  plan.targets = [
    {
      id: 'target-planned',
      eventId: 'planned',
      title: 'Planned banner',
      bannerKind: 'support',
      bannerStart: '2026-01-03',
      bannerEnd: '2026-01-05',
      pullTiming: 'end',
      plannedPulls: 10,
      desiredCopies: 1,
      useTickets: true,
      allowPaidJewels: false
    }
  ];

  return {
    plan,
    bundle: {
      core: {},
      income: {
        rules: [
          {
            id: 'daily',
            label: 'Daily',
            currency: 'free_jewels',
            amount: 100,
            cadence: 'daily',
            start_date: '2026-01-01'
          }
        ]
      },
      rewards: { rewards: [] },
      timelineEvents: []
    }
  };
}

describe('plannerBudgetAt', () => {
  it('reads a planned banner at its own pull date, before its pulls are spent', () => {
    const source = plannedSource();
    const banner = { id: 'planned', date: utc('2026-01-03'), estimatedEndDate: utc('2026-01-05') };

    const budget = plannerBudgetAt(source, banner);

    expect(budget).toEqual({
      tickets: { character: 0, support: 5 },
      freeCarats: 1500,
      paidCarats: 200,
      planName: 'Winter',
      date: '2026-01-05'
    });
  });

  it('reads an unplanned banner on its first day, after earlier targets have spent', () => {
    const source = plannedSource();
    const banner = { id: 'later', date: utc('2026-01-08'), estimatedEndDate: utc('2026-01-12') };

    const budget = plannerBudgetAt(source, banner);

    // 1,000 + 8 days of income, less the 750 Carats the five draws past the tickets cost.
    expect(budget).toMatchObject({
      tickets: { character: 0, support: 0 },
      freeCarats: 1050,
      paidCarats: 200,
      date: '2026-01-08'
    });
  });

  it('reads a banner that is already running on the first day of the projection', () => {
    const source = plannedSource();
    const banner = { id: 'running', date: utc('2025-12-28'), estimatedEndDate: utc('2026-01-02') };

    const budget = plannerBudgetAt(source, banner);

    expect(budget).toMatchObject({ freeCarats: 1100, date: '2026-01-01' });
  });

  it('has no figure for a banner that ended before the projection starts', () => {
    const source = plannedSource();
    const banner = { id: 'past', date: utc('2025-12-01'), estimatedEndDate: utc('2025-12-10') };

    expect(plannerBudgetAt(source, banner)).toBeUndefined();
  });
});

describe('isPlanInUse', () => {
  it('ignores a fresh plan with nothing owned or planned', () => {
    expect(isPlanInUse(createPlan())).toBe(false);
  });

  it('counts a plan that owns currency or plans a pull', () => {
    const owning = createPlan();
    owning.balances.supportTickets = 1;

    expect(isPlanInUse(owning)).toBe(true);
    expect(isPlanInUse(plannedSource().plan)).toBe(true);
  });
});
