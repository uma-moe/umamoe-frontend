import { describe, expect, it } from 'vitest';
import {
  availableCrystals,
  createPlan,
  projectPlan,
  type PlannerDataBundle,
  type PlannerTarget,
  type PlanProjection
} from '../carat-planner';

const resources: PlannerDataBundle = {
  core: {},
  income: { rules: [] },
  supportCardRarities: { '30028': 3, '20066': 2 },
  rewards: {
    rewards: [
      {
        id: 'rainbow-shard',
        label: 'Rainbow shard',
        currency: 'rainbow_crystal',
        amount: 1,
        available_at: '2027-01-04T22:00:00Z'
      },
      {
        id: 'gold-crystals',
        label: 'Gold crystals',
        currency: 'gold_full_crystal',
        amount: 2,
        available_at: '2027-01-04T22:00:00Z'
      }
    ]
  }
};

function overlappingBanners() {
  const plan = createPlan();
  plan.projectionStartDate = '2027-01-01';
  plan.balances.rainbowFullCrystals = 1;
  plan.balances.rainbowCrystals = 39;
  plan.balances.goldFullCrystals = 1;
  plan.balances.goldCrystals = 25;

  const first: PlannerTarget = {
    id: 'a',
    eventId: 'banner-a',
    title: 'First support banner',
    bannerKind: 'support',
    bannerStart: '2027-01-02',
    bannerEnd: '2027-01-06',
    pullTiming: 'start',
    plannedPulls: 100,
    desiredCopies: 3,
    pickupGoals: [
      { pickupId: 30028, desiredCopies: 3 },
      { pickupId: 20066, desiredCopies: 2 }
    ],
    useTickets: false,
    allowPaidJewels: false,
    rainbowCrystalsPlanned: 2,
    goldCrystalsPlanned: 1
  };

  const second: PlannerTarget = {
    ...first,
    id: 'b',
    eventId: 'banner-b',
    title: 'Second support banner',
    bannerEnd: '2027-01-04',
    pullTiming: 'end'
  };

  plan.targets = [second, first];
  return { plan, first, second };
}

function availableAtPull(projection: PlanProjection) {
  return projection.targets.map(({ targetId, balanceBefore }) => ({
    targetId,
    ssr: availableCrystals(balanceBefore.rainbowFullCrystals, balanceBefore.rainbowCrystals),
    sr: availableCrystals(balanceBefore.goldFullCrystals, balanceBefore.goldCrystals)
  }));
}

describe('Uncap Crystals available at each pull', () => {
  it('includes rewards earned on the pull day after deducting earlier banner usage', () => {
    const { plan } = overlappingBanners();

    const projection = projectPlan(plan, resources);
    const available = availableAtPull(projection);

    expect(available).toEqual([
      { targetId: 'a', ssr: 2, sr: 2 },
      { targetId: 'b', ssr: 1, sr: 3 }
    ]);
    expect(projection.targets).toMatchObject([
      { rainbowCrystalsUsed: 2, goldCrystalsUsed: 1 },
      { rainbowCrystalsUsed: 1, goldCrystalsUsed: 1 }
    ]);
    expect(projection.balances).toMatchObject({
      rainbowFullCrystals: 0,
      rainbowCrystals: 0,
      goldFullCrystals: 1,
      goldCrystals: 25
    });
  });

  it('reserves crystals once across same-day banners before later rewards arrive', () => {
    const { plan, second } = overlappingBanners();
    second.pullTiming = 'start';

    const projection = projectPlan(plan, resources);
    const available = availableAtPull(projection);

    expect(available).toEqual([
      { targetId: 'a', ssr: 2, sr: 2 },
      { targetId: 'b', ssr: 0, sr: 1 }
    ]);
    expect(projection.targets[1]?.balanceBefore).toMatchObject({
      rainbowFullCrystals: 0,
      rainbowCrystals: 19,
      goldFullCrystals: 0,
      goldCrystals: 25
    });
  });

  it('recomputes availability in pull order when the first banner moves past the second', () => {
    const { plan, first } = overlappingBanners();
    const original = projectPlan(plan, resources);

    first.pullTiming = 'custom';
    first.customPullDate = '2027-01-05';
    const revised = projectPlan(plan, resources);

    expect(availableAtPull(original)).toEqual([
      { targetId: 'a', ssr: 2, sr: 2 },
      { targetId: 'b', ssr: 1, sr: 3 }
    ]);
    expect(availableAtPull(revised)).toEqual([
      { targetId: 'b', ssr: 3, sr: 4 },
      { targetId: 'a', ssr: 1, sr: 3 }
    ]);
  });
});
