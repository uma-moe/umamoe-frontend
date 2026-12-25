import { describe, expect, it } from 'vitest';
import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
import { createPlan, projectPlan, type PlannerDataBundle } from '../carat-planner';
import {
  buildPlannerForecast,
  buildPlannerForecastOption,
  findNearestForecastBanner,
  formatCompactCarats
} from './planner-forecast-chart';

describe('Carat forecast chart builder', () => {
  it('builds sawtooth peaks, vertical drops, deficit tracking, and recovery tail', () => {
    const plan = createPlan();
    plan.projectionStartDate = '2026-09-01';
    plan.balances.freeJewels = 25_000;
    plan.balances.umaTickets = 10;
    plan.balances.supportTickets = 5;
    plan.enabledIncomeRuleIds = ['daily'];
    plan.targets = [
      {
        id: 'funded',
        eventId: 'e1',
        title: 'First Banner',
        bannerKind: 'character',
        bannerStart: '2026-09-05',
        bannerEnd: '2026-09-10',
        pullTiming: 'end',
        plannedPulls: 100,
        desiredCopies: 1,
        useTickets: true,
        allowPaidJewels: false
      },
      {
        id: 'short',
        eventId: 'e2',
        title: 'Short Banner',
        bannerKind: 'support',
        bannerStart: '2026-09-15',
        bannerEnd: '2026-09-20',
        pullTiming: 'end',
        plannedPulls: 200,
        desiredCopies: 1,
        useTickets: true,
        allowPaidJewels: false
      }
    ];

    const bundle: PlannerDataBundle = {
      core: { jewel_cost_per_pull: 150, default_spark_pulls: 200 },
      income: {
        rules: [
          {
            id: 'daily',
            label: 'Daily',
            currency: 'free_jewels',
            amount: 500,
            cadence: 'daily',
            start_date: '2026-09-01',
            default_enabled: true
          }
        ]
      },
      rewards: { rewards: [] }
    };

    const projection = projectPlan(plan, bundle);
    const forecast = buildPlannerForecast(plan, bundle, projection, [])!;

    expect(forecast.startDate).toBe('2026-09-01');
    expect(forecast.endDate).toBe('2026-10-20'); // 30-day recovery tail past Sep 20
    expect(forecast.banners).toHaveLength(2);

    // Sep 1..Sep 10 = 10 days * 500 = +5,000 -> 30,000 Carats + 10 Uma tickets.
    // 100 pulls uses 10 tickets + 90 * 150 (13,500 Carats) -> 16,500 left.
    expect(forecast.banners[0]).toMatchObject({
      targetId: 'funded',
      freeBefore: 30_000,
      freeSpend: 13_500,
      ticketPulls: 10,
      freeAfter: 16_500,
      isShort: false
    });

    // Sep 11..Sep 20 = +5,000 -> 21,500 Carats + 5 Support tickets.
    // 200 pulls uses 5 tickets + 195 * 150 (29,250 Carats) -> drops to -7,750 (deficit!).
    expect(forecast.banners[1]).toMatchObject({
      targetId: 'short',
      freeBefore: 21_500,
      freeSpend: 29_250,
      ticketPulls: 5,
      freeAfter: -7_750,
      isShort: true
    });

    expect(forecast.hasDeficit).toBe(true);
    expect(forecast.firstShortfall?.targetId).toBe('short');
    expect(forecast.shortfallBannerCount).toBe(1);
    // 30 days of +500/day after Sep 20 recovers from -7,750 to +7,250.
    expect(forecast.ending.freeCarats).toBe(7_250);
    expect(forecast.ending.umaPulls).toBe(Math.trunc(7_250 / 150));

    // Clicking near the second banner resolves to 'short'.
    expect(findNearestForecastBanner(forecast, forecast.banners[1]!.timestamp)?.targetId).toBe(
      'short'
    );
  });

  it('excludes completed active banners, tracks paid banners, and filters in-range milestones', () => {
    const plan = createPlan();
    plan.projectionStartDate = '2026-09-15';
    plan.balances.freeJewels = 30_000;
    plan.balances.paidJewels = 1_500;
    plan.targets = [
      {
        id: 'done-active',
        eventId: 'active-1',
        title: 'Done Active Banner',
        bannerKind: 'character',
        bannerStart: '2026-09-10',
        bannerEnd: '2026-09-20',
        pullTiming: 'end',
        plannedPulls: 200,
        desiredCopies: 1,
        pullCompleted: true,
        useTickets: false,
        allowPaidJewels: false
      },
      {
        id: 'step-up',
        eventId: 'paid-1',
        gachaId: 50001,
        title: 'Paid Step-Up',
        bannerKind: 'paid',
        bannerStart: '2026-10-01',
        bannerEnd: '2026-10-10',
        pullTiming: 'end',
        plannedPulls: 20,
        desiredCopies: 1,
        useTickets: false,
        allowPaidJewels: true
      }
    ];

    const bundle: PlannerDataBundle = {
      core: { jewel_cost_per_pull: 150 },
      income: { rules: [] },
      rewards: { rewards: [] },
      gachas: [
        {
          event_id: 'paid-1',
          gacha_id: 50001,
          banner_kind: 'paid',
          start_date: '2026-10-01',
          end_date: '2026-10-10',
          step_up: {
            rounds: 1,
            steps: [
              { gacha_id: 50001, pulls: 10, cost: 500, guaranteed_rarity: 3, selectable: false },
              { gacha_id: 50001, pulls: 10, cost: 1_500, guaranteed_rarity: 3, selectable: true }
            ]
          }
        }
      ]
    };

    const events = [
      {
        id: 'sc-1',
        eventType: 'scenario_release',
        title: 'Grandmasters',
        date: new Date('2026-10-05T00:00:00Z')
      }
    ] as TimelineRecord[];

    const projection = projectPlan(plan, bundle);
    const forecast = buildPlannerForecast(plan, bundle, projection, events)!;

    expect(forecast.banners).toHaveLength(1);
    expect(forecast.banners[0]).toMatchObject({
      targetId: 'step-up',
      paidOnly: true,
      paidBefore: 1_500,
      paidSpend: 2_000,
      paidAfter: -500,
      isShort: true
    });
    expect(forecast.hasPaidActivity).toBe(true);
    expect(forecast.ending.freeCarats).toBe(30_000);
    expect(forecast.milestones.map((m) => m.label)).toEqual(['Grandmasters']);

    const caratsOption = buildPlannerForecastOption({
      forecast,
      mode: 'carats',
      dark: true,
      compact: false,
      showFree: true,
      showPaid: true,
      showUma: true,
      showSupport: true,
      showLabels: true,
      showMilestones: true
    });

    const pullsOption = buildPlannerForecastOption({
      forecast,
      mode: 'pulls',
      dark: false,
      compact: true,
      showFree: true,
      showPaid: false,
      showUma: true,
      showSupport: true,
      showLabels: false,
      showMilestones: false
    });

    expect(Array.isArray(caratsOption.series)).toBe(true);
    expect((caratsOption.series as unknown[]).length).toBe(3); // Free, Paid, Banners
    expect((pullsOption.series as unknown[]).length).toBe(3); // Uma, Support, Banners

    // Only the negative Paid Carats series uses piecewise visualMap, with finite pieces around 0.
    const caratsVisualMaps = caratsOption.visualMap as Array<{
      seriesIndex: number;
      pieces: Array<{ gte?: number; lt?: number; lte?: number }>;
    }>;
    expect(caratsVisualMaps).toHaveLength(1);
    expect(caratsVisualMaps[0]!.seriesIndex).toBe(1);
    expect(
      caratsVisualMaps[0]!.pieces.filter(
        (piece) =>
          typeof piece.gte === 'number' &&
          (typeof piece.lt === 'number' || typeof piece.lte === 'number')
      )
    ).toHaveLength(2);
    expect(pullsOption.visualMap).toEqual([]);

    expect(formatCompactCarats(52_200)).toBe('52.2K');
    expect(formatCompactCarats(-9_385)).toBe('-9.4K');
  });
});
