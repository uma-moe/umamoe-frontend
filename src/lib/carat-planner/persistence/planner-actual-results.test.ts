import { expect, it } from 'vitest';
import {
  activePlan,
  createPlan,
  importPlanCollection,
  loadPlanCollection,
  projectPlan,
  sanitizePlan,
  savePlanCollection,
  type PlannerDataBundle
} from '../carat-planner';
import {
  compactPlannerCollectionForCloud,
  compactPlannerPlanForCloudShare,
  expandPlannerCollectionFromCloud,
  expandPlannerPlanFromCloudShare
} from './planner-cloud-codec';
import {
  compactPlannerPlanData,
  decodeCompactPlannerShare,
  encodeCompactPlannerShare,
  expandCompactPlannerPlanData
} from './planner-share-codec';
import { plannerCollectionHash } from './planner-cloud-state';

function fixture() {
  const plan = createPlan();
  plan.projectionStartDate = '2026-01-01';
  plan.balances.freeJewels = 60_000;
  plan.targets = ['2026-01-10', '2026-02-10'].map((date, index) => ({
    id: `target-${index}`,
    eventId: `banner-${index}`,
    title: 'Banner',
    bannerKind: 'support',
    pullTiming: 'custom',
    customPullDate: date,
    plannedPulls: 200,
    desiredCopies: 3,
    pickupGoals: [{ pickupId: 30028, desiredCopies: 3 }],
    useTickets: true,
    allowPaidJewels: false
  }));

  return plan;
}

it('keeps plans intact while actual spending changes later balances, including zero, overruns and clearing', () => {
  const plan = fixture(),
    first = plan.targets[0]!;

  expect(projectPlan(plan).balances.freeJewels).toBe(0);
  first.actualPulls = 50;
  first.actualCopies = { '30028': 4 };

  expect(projectPlan(plan)).toMatchObject({
    plannedPulls: 400,
    balances: { freeJewels: 22_500 },
    targets: [
      { plannedPulls: 200, actualPulls: 50, fundedPulls: 50, pickupGoals: [{ desiredCopies: 3 }] },
      { balanceBefore: { freeJewels: 52_500 }, fundedPulls: 200 }
    ]
  });

  expect(plan.targets.map((target) => target.plannedPulls)).toEqual([200, 200]);
  first.actualPulls = 0;
  expect(projectPlan(plan).balances.freeJewels).toBe(30_000);
  first.actualPulls = 250;
  expect(projectPlan(plan).targets[1]!.shortfallJewels).toBe(7_500);
  delete first.actualPulls;
  expect(projectPlan(plan).balances.freeJewels).toBe(0);
  first.actualPulls = 50;
  plan.projectionStartDate = '2026-01-11';
  expect(projectPlan(plan).targets).toMatchObject([
    { targetId: 'target-1', balanceBefore: { freeJewels: 60_000 } }
  ]);
});

it('uses the existing free-pull, ticket and paid-Carat rules for actual spending, including discounted steps', () => {
  const plan = fixture();
  plan.targets.length = 1;
  const target = plan.targets[0]!;
  target.actualPulls = 50;
  target.pullCompleted = true;
  target.ticketLimit = 20;
  target.allowPaidJewels = true;
  Object.assign(plan.balances, { freeJewels: 1500, paidJewels: 6000, supportTickets: 30 });
  const bundle: PlannerDataBundle = {
    core: {},
    income: { rules: [] },
    rewards: { rewards: [] },
    gachas: [
      {
        event_id: target.eventId,
        gacha_id: 1,
        banner_kind: 'support',
        start_date: '2026-01-01',
        end_date: '2026-01-10',
        free_pulls: 10
      }
    ]
  };

  expect(projectPlan(plan, bundle).targets[0]).toMatchObject({
    freePullsUsed: 10,
    ticketPulls: 20,
    freeJewelPulls: 10,
    paidJewelPulls: 10,
    paidJewelsAfter: 4500,
    shortfallJewels: 0
  });

  bundle.gachas![0]!.step_up = {
    rounds: 1,
    steps: [500, 700, 1000, 1300, 1500].map((cost, index) => ({
      gacha_id: index + 1,
      pulls: 10,
      cost,
      guaranteed_rarity: 3,
      selectable: index === 4
    }))
  };

  target.plannedPulls = 50;
  target.actualPulls = 20;
  target.pullCompleted = true;
  expect(projectPlan(plan, bundle).targets[0]).toMatchObject({
    plannedPulls: 50,
    actualPulls: 20,
    fundedPulls: 20,
    paidJewelsAfter: 4800,
    freeJewelPulls: 0,
    ticketPulls: 0,
    freePullsUsed: 0
  });
});

it('preserves actual results in local storage, JSON imports, cloud sync, and both share formats', async () => {
  const plan = fixture();
  const collection = { version: 1 as const, activePlanId: plan.id, plans: [plan] };

  const initialHash = plannerCollectionHash(collection);
  for (const actualPulls of [undefined, 0, 50]) {
    plan.targets[0]!.actualPulls = actualPulls;
    plan.targets[0]!.actualCopies = { '30028': 4, '30001': 0, chosen: 2 };

    plan.targets[0]!.notes =
      actualPulls === undefined ? undefined : 'Saved pulls for the next banner';
    let stored = '';
    savePlanCollection(collection, { setItem: (_, value) => (stored = value) });
    const restored = [
      activePlan(loadPlanCollection({ getItem: () => stored })),
      activePlan(importPlanCollection(stored, { ...collection, plans: [] })),
      expandPlannerCollectionFromCloud(
        JSON.parse(JSON.stringify(compactPlannerCollectionForCloud(collection)))
      )!.plans[0]!,
      expandPlannerPlanFromCloudShare(compactPlannerPlanForCloudShare(plan))!,
      sanitizePlan((await decodeCompactPlannerShare(await encodeCompactPlannerShare(plan))).plan)!
    ];

    for (const copy of restored) {
      expect(copy.targets[0]!.actualPulls).toBe(actualPulls);
      expect(copy.targets[0]!.actualCopies).toEqual(plan.targets[0]!.actualCopies);
      expect(copy.targets[0]!.pullCompleted).toBe(plan.targets[0]!.pullCompleted);
      expect(copy.targets[0]!.notes).toBe(plan.targets[0]!.notes);
      expect(copy.targets[0]!.plannedPulls).toBe(200);
      expect(copy.targets[0]!.pickupGoals).toEqual([{ pickupId: 30028, desiredCopies: 3 }]);
    }

    expect(plannerCollectionHash(collection)).not.toBe(initialHash);
    expect(plannerCollectionHash({ ...collection, plans: [restored[2]!] })).toBe(
      plannerCollectionHash(collection)
    );
  }

  const oldShare = compactPlannerPlanData(plan) as unknown[][];
  (oldShare[14]![0] as unknown[]).length = 18;
  expect(expandCompactPlannerPlanData(oldShare)!.targets[0]!.notes).toBe(plan.targets[0]!.notes);
  expect(expandCompactPlannerPlanData(oldShare)!.targets[0]!.actualPulls).toBeUndefined();
  (oldShare[14]![0] as unknown[]).length = 17;
  expect(expandCompactPlannerPlanData(oldShare)!.targets[0]!.actualPulls).toBeUndefined();
  expect(expandCompactPlannerPlanData(oldShare)!.targets[0]!.actualCopies).toBeUndefined();
});

it('validates optional result counts without turning blanks or invalid imports into zero', () => {
  const plan = fixture();
  for (const [input, expected] of [
    [null, undefined],
    ['', undefined],
    [' ', undefined],
    [false, undefined],
    [-1, undefined],
    ['bad', undefined],
    [Infinity, undefined],
    [0, 0],
    ['50', 50],
    [4.9, 4],
    [6000, 5000]
  ] as const) {
    const result = sanitizePlan({
      ...plan,
      targets: [
        {
          ...plan.targets[0],
          actualPulls: input,
          actualCopies: { '30028': input, invalid: 4, __proto__: 2 }
        }
      ]
    })!.targets[0]!;

    expect(result.actualPulls).toBe(expected);
    expect(result.actualCopies).toEqual(expected === undefined ? undefined : { '30028': expected });
    expect(result.plannedPulls).toBe(200);
  }
});

it('keeps remaining planned pulls budgeted during partial pulls on an active banner instead of freeing later carats', () => {
  const plan = createPlan();
  plan.projectionStartDate = '2026-12-03';
  plan.balances.freeJewels = 60_000;
  plan.targets = [
    {
      id: 'ramonu',
      eventId: 'ramonu',
      title: 'Mejiro Ramonu + Progenitors',
      bannerKind: 'support',
      bannerStart: '2026-12-01',
      bannerEnd: '2026-12-25',
      pullTiming: 'end',
      plannedPulls: 460,
      actualPulls: 30,
      desiredCopies: 5,
      pickupGoals: [{ pickupId: 30134, desiredCopies: 5 }],
      useTickets: false,
      allowPaidJewels: false
    },
    {
      id: 'next',
      eventId: 'next',
      title: 'Next Banner',
      bannerKind: 'character',
      bannerStart: '2027-01-10',
      bannerEnd: '2027-01-20',
      pullTiming: 'end',
      plannedPulls: 200,
      desiredCopies: 1,
      useTickets: false,
      allowPaidJewels: false
    }
  ];

  const bundle: PlannerDataBundle = {
    core: {},
    income: { rules: [] },
    rewards: {
      rewards: [],
      free_pull_campaigns: [
        {
          id: 'ramonu-free',
          label: '120 Free Pulls',
          total_pulls: 120,
          pulls_per_day: 10,
          default_allocations: [{ event_id: 'ramonu', pulls: 120 }]
        }
      ]
    }
  };

  // 30 pulls done across 3 days of 10/day free pulls: 430 pulls left, 90 free pulls left -> 340 from Carats (51,000).
  const dayThree = projectPlan(plan, bundle);
  expect(dayThree.targets[0]).toMatchObject({
    actualPulls: 30,
    remainingPulls: 430,
    freePullsUsed: 90,
    freeJewelPulls: 340,
    fundedPulls: 460,
    freeJewelsAfter: 9_000,
    completed: false
  });
  expect(dayThree.targets[1]!.balanceBefore.freeJewels).toBe(9_000);

  // If the player also did 100 Carat pulls (130 total) and updated their current balance by -15,000 -> 45,000:
  plan.targets[0]!.actualPulls = 130;
  plan.balances.freeJewels = 45_000;
  const afterCaratPulls = projectPlan(plan, bundle);
  expect(afterCaratPulls.targets[0]).toMatchObject({
    actualPulls: 130,
    remainingPulls: 330,
    freePullsUsed: 90,
    freeJewelPulls: 240,
    fundedPulls: 460,
    freeJewelsAfter: 9_000,
    completed: false
  });
  expect(afterCaratPulls.targets[1]!.balanceBefore.freeJewels).toBe(9_000);

  // If projectionStartDate was never updated past bannerStart, still budget the full 460 pulls.
  plan.projectionStartDate = '2026-11-15';
  plan.balances.freeJewels = 60_000;
  plan.targets[0]!.actualPulls = 30;
  const preBannerStart = projectPlan(plan, bundle);
  expect(preBannerStart.targets[0]).toMatchObject({
    actualPulls: 30,
    remainingPulls: 430,
    freePullsUsed: 120,
    freeJewelPulls: 340,
    fundedPulls: 460,
    freeJewelsAfter: 9_000,
    completed: false
  });
});

it('stops deducting pulls on an active banner when all goals are met (>=) or Done pulling is checked, regardless of pull timing', () => {
  const makePlan = (pullTiming: 'start' | 'end' | 'custom') => {
    const plan = createPlan();
    plan.projectionStartDate = '2026-12-18';
    plan.balances.freeJewels = 30_000;
    plan.targets = [
      {
        id: 'active',
        eventId: 'active',
        title: 'Active Banner',
        bannerKind: 'support',
        bannerStart: '2026-12-01',
        bannerEnd: '2026-12-25',
        pullTiming,
        customPullDate: pullTiming === 'custom' ? '2026-12-20' : undefined,
        plannedPulls: 200,
        actualPulls: 120,
        actualCopies: { '30028': 3 },
        desiredCopies: 3,
        pickupGoals: [{ pickupId: 30028, desiredCopies: 3 }],
        useTickets: false,
        allowPaidJewels: false
      },
      {
        id: 'later',
        eventId: 'later',
        title: 'Future Banner',
        bannerKind: 'character',
        bannerStart: '2027-01-10',
        bannerEnd: '2027-01-20',
        pullTiming: 'end',
        plannedPulls: 200,
        desiredCopies: 1,
        useTickets: false,
        allowPaidJewels: false
      }
    ];
    return plan;
  };

  for (const copies of [3, 5]) {
    const endPlan = makePlan('end');
    endPlan.targets[0]!.actualCopies = { '30028': copies };
    const startPlan = makePlan('start');
    startPlan.targets[0]!.actualCopies = { '30028': copies };
    const customPlan = makePlan('custom');
    customPlan.targets[0]!.actualCopies = { '30028': copies };

    const endProjection = projectPlan(endPlan);
    const startProjection = projectPlan(startPlan);
    const customProjection = projectPlan(customPlan);

    expect(endProjection.balances.freeJewels).toBe(0);
    expect(endProjection.totalShortfallJewels).toBe(0);
    expect(endProjection.plannedPulls).toBe(200);
    expect(endProjection.targets[0]).toMatchObject({
      targetId: 'active',
      completed: true,
      allGoalsMet: true,
      freeJewelPulls: 0,
      shortfallJewels: 0,
      freeJewelsAfter: 30_000
    });
    expect(endProjection.targets[1]!.balanceBefore.freeJewels).toBe(30_000);
    expect(endProjection.balances).toEqual(startProjection.balances);
    expect(endProjection.balances).toEqual(customProjection.balances);
    expect(endProjection.plannedPulls).toBe(startProjection.plannedPulls);
  }

  // Explicit pullCompleted stops spending on an active banner even when goals are not met.
  const manualDone = makePlan('end');
  manualDone.targets[0]!.actualCopies = { '30028': 1 };
  manualDone.targets[0]!.pullCompleted = true;
  const manualProjection = projectPlan(manualDone);
  expect(manualProjection.targets[0]).toMatchObject({
    completed: true,
    allGoalsMet: false,
    freeJewelPulls: 0,
    freeJewelsAfter: 30_000
  });
  expect(manualProjection.targets[1]!.balanceBefore.freeJewels).toBe(30_000);

  // Completed active banner keeps goal met even after planned Uncap Crystals were spent from balance.
  const crystalPlan = makePlan('end');
  crystalPlan.balances.rainbowFullCrystals = 0;
  crystalPlan.targets[0]!.rainbowCrystalsPlanned = 2;
  crystalPlan.targets[0]!.actualCopies = { '30028': 1 };
  const crystalProjection = projectPlan(crystalPlan);
  expect(crystalProjection.targets[0]).toMatchObject({
    completed: true,
    allGoalsMet: true,
    freeJewelPulls: 0,
    rainbowCrystalsUsed: 0
  });
});

it('round-trips pullCompleted through storage, JSON import, cloud sync, and compact share links', async () => {
  const plan = fixture();
  plan.targets[0]!.pullCompleted = true;
  const collection = { version: 1 as const, activePlanId: plan.id, plans: [plan] };

  let stored = '';
  savePlanCollection(collection, { setItem: (_, value) => (stored = value) });
  const restored = [
    activePlan(loadPlanCollection({ getItem: () => stored })),
    activePlan(importPlanCollection(stored, { ...collection, plans: [] })),
    expandPlannerCollectionFromCloud(
      JSON.parse(JSON.stringify(compactPlannerCollectionForCloud(collection)))
    )!.plans[0]!,
    expandPlannerPlanFromCloudShare(compactPlannerPlanForCloudShare(plan))!,
    sanitizePlan((await decodeCompactPlannerShare(await encodeCompactPlannerShare(plan))).plan)!
  ];

  for (const copy of restored) expect(copy.targets[0]!.pullCompleted).toBe(true);
  expect(plannerCollectionHash({ ...collection, plans: [restored[2]!] })).toBe(
    plannerCollectionHash(collection)
  );
});
