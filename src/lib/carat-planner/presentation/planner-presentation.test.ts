import { timelineBanner, umaPortrait } from '@/lib/game-assets/art-links';
import { describe, expect, it } from 'vitest';
import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
import {
  createPlan,
  findGacha,
  findMergedPlannerTarget,
  findPlannerTargetEvent,
  plannerPickupGoals,
  plannerTargetEvents,
  projectPlan,
  resolvePlannerPullDate,
  sanitizePlan,
  synchronizePlannerTargets,
  type PlannerGachaEntry,
  type PlannerTarget
} from '../carat-planner';
import {
  filterPlannerBanners,
  plannerEraSummaries,
  plannerPickupOptions,
  plannerPullPlanItems
} from './planner-presentation';

function event(
  id: string,
  title: string,
  date: string,
  extra: Partial<TimelineRecord> = {}
): TimelineRecord {
  return {
    id,
    title,
    date: new Date(date),
    typeLabel: 'Character scout',
    dateLabel: date,
    eventType: 'character_banner',
    gachaIds: [],
    pickupCardIds: [],
    relatedCharacters: [],
    relatedSupportCards: [],
    relatedSupportCardNames: [],
    tags: [],
    plannerRewardAvailable: false,
    ...extra
  };
}

function target(
  id: string,
  start: string,
  end = start,
  extra: Partial<PlannerTarget> = {}
): PlannerTarget {
  return {
    id,
    eventId: id,
    title: id,
    bannerStart: start,
    bannerEnd: end,
    bannerKind: 'character',
    plannedPulls: 10,
    desiredCopies: 1,
    pullTiming: 'end',
    useTickets: false,
    allowPaidJewels: false,
    ...extra
  };
}

describe('Angular Planner search and pull-plan presentation', () => {
  it('offers paid banners even while their master data is unavailable', () => {
    const ready = event('step-up', 'SSR Support Select Step-Up', '2026-09-01', {
      eventType: 'paid_banner',
      gachaType: 14,
      canPlan: true
    });

    const missing = event('future-step-up', 'Select Step-Up', '2026-10-01', {
      eventType: 'support_card_banner',
      gachaType: 14,
      canPlan: false
    });

    expect(filterPlannerBanners([ready, missing], 'step up', '2026-08-01', '2026-08-01')).toEqual([
      ready,
      missing
    ]);
  });

  it('searches banner labels and tags regardless of spaces or hyphens', () => {
    const events = [
      event('step', 'Premium banner', '2026-09-01', {
        eventType: 'paid_banner',
        gachaType: 14,
        gachaLabel: 'Select step-up',
        canPlan: true
      }),
      event('pick', 'Support selection', '2026-09-01', {
        eventType: 'support_card_banner',
        gachaType: 12,
        gachaLabel: 'Pick 2'
      }),
      event('return', 'Oguri Cap', '2026-09-01', { tags: ['rerun-banner'] }),
      event('jp', 'オグリキャップ', '2026-09-01')
    ];

    for (const [id, queries] of [
      ['step', ['stepup', 'step up', 'step-up']],
      ['pick', ['pick2', 'pick 2', 'pick-2']],
      ['return', ['rerun', 're-run']],
      ['jp', ['オグリキャップ']]
    ] as const) {
      for (const query of queries)
        expect(
          filterPlannerBanners(events, query, '2026-08-01', '2026-08-01').map((item) => item.id)
        ).toEqual([id]);
    }
  });

  it('keeps all rate-up options and saved goals within Angular’s 20-goal storage boundary', () => {
    const item = target('banner', '2026-09-01', '2026-09-02', {
      pickupId: 999,
      desiredCopies: 7,
      pickupGoals: Array.from({ length: 22 }, (_, index) => ({
        pickupId: 101301 + index,
        desiredCopies: index + 1
      }))
    });

    const plan = createPlan();
    plan.targets = [item];
    const saved = sanitizePlan(plan)!.targets[0]!;
    expect(saved.pickupGoals).toHaveLength(20);
    expect(saved.pickupId).toBe(101301);
    expect(saved.desiredCopies).toBe(1);
    const empty = { ...item, pickupGoals: [] };

    plan.targets = [empty];
    expect(plannerPickupGoals(sanitizePlan(plan)!.targets[0]!)).toEqual([]);
    const gacha: PlannerGachaEntry = {
      event_id: 'banner',
      gacha_id: 1,
      banner_kind: 'character',
      start_date: '2026-09-01',
      end_date: '2026-09-02',
      pickups: Array.from({ length: 13 }, (_, index) => ({
        pickup_id: 101301 + index,
        rate: index === 0 ? 0.75 : 0.001
      }))
    };

    const options = plannerPickupOptions(
      saved,
      gacha,
      [
        event('banner', 'Banner', '2026-09-01', {
          pickupCardIds: [101301],
          relatedCharacters: ['Mejiro McQueen']
        })
      ],
      { characters: { 1013: { name: 'Mejiro McQueen', skins: {} } }, supports: new Map() }
    );

    expect(options).toHaveLength(20);
    expect(options[0]).toMatchObject({
      name: 'Mejiro McQueen',
      image: umaPortrait(101301),
      rate: 0.75
    });

    expect(options.at(-1)!.rate).toBeUndefined();
    plan.targets = [{ ...item, pickupGoals: [item.pickupGoals![0]!, item.pickupGoals![0]!] }];
    expect(sanitizePlan(plan)!.targets[0]!.pickupGoals).toHaveLength(1);
  });

  it('offers lower-rarity featured trainees alongside the top-rarity rate-up', () => {
    const mrCb = { pickup_id: 105701, rate: 0.0075 };
    const twinTurbo = { pickup_id: 106601, rate: 0.0225 };
    const gacha: PlannerGachaEntry = {
      event_id: 'banner',
      gacha_id: 30150,
      banner_kind: 'character',
      start_date: '2026-12-01',
      end_date: '2026-12-09',
      pickups: [mrCb],
      featured_pickups: [mrCb, twinTurbo]
    };

    const banner = event('banner', 'Mr. C.B. + 1 more', '2026-12-01', {
      pickupCardIds: [105701, 106601],
      relatedCharacters: ['Mr. C.B.', 'Twin Turbo']
    });

    const options = plannerPickupOptions(
      target('banner', '2026-12-01', '2026-12-09'),
      gacha,
      [banner],
      { characters: {}, supports: new Map() }
    );

    expect(options.map((option) => [option.name, option.rate])).toEqual([
      ['Mr. C.B.', 0.0075],
      ['Twin Turbo', 0.0225]
    ]);
  });

  it('links banners that older saved plans kept as site files to the bucket', () => {
    const plan = createPlan();
    plan.targets = [
      target('character-1', '2026-09-01', '2026-10-01', {
        imagePath: '/assets/timeline-images/jp/events/champions-meeting/1271.webp'
      })
    ];

    const saved = sanitizePlan(plan)?.targets[0];

    expect(saved?.imagePath).toBe(
      timelineBanner('assets/timeline-images/events/champions-meeting/1271.webp')
    );
  });

  it('refreshes resource-owned metadata, including disabled targets, without changing user choices or timestamps', () => {
    const plan = createPlan();
    plan.targets = [
      target(' Character__1 ', '2026-09-01', '2026-10-01', {
        imagePath: '/old.webp',
        gachaId: 1,
        gachaIds: [1],
        plannedPulls: 345,
        pullTiming: 'custom',
        customPullDate: '2026-10-04',
        pickupGoals: [{ pickupId: 101, desiredCopies: 3 }],
        allowPaidJewels: true,
        ticketLimit: 4
      })
    ];

    plan.disabledEventIds = [plan.targets[0]!.eventId];
    const current = [
      event('character-1', 'Updated banner', '2026-09-20', {
        eventType: 'support_card_banner',
        gachaId: 2
      })
    ];

    const synced = synchronizePlannerTargets(plan, current);
    expect(synced.targets[0]).toEqual({
      ...plan.targets[0],
      title: 'Updated banner',
      bannerKind: 'support',
      bannerStart: '2026-09-20',
      bannerEnd: '2026-09-20',
      gachaId: 2,
      imagePath: undefined,
      gachaIds: undefined
    });

    expect(synced.updatedAt).toBe(plan.updatedAt);
    expect(plan.targets[0]!.bannerStart).toBe('2026-09-01');
    expect(synchronizePlannerTargets(synced, current)).toBe(synced);
    expect(plannerTargetEvents(synced, current)).toEqual([]);
  });

  it('loads imported targets by gacha IDs or saved schedule and pickup goals, with Angular resource date precedence', () => {
    const plan = createPlan();
    const current = [event('character-1', 'Current title', '2026-09-20')];
    plan.targets = [
      target('CHARACTER_1', '2026-09-01', '2026-12-01', { pickupId: 123 }),
      target('imported', '2026-08-01', '2026-08-10', {
        gachaIds: [7],
        pickupGoals: [{ pickupId: 456, desiredCopies: 2 }]
      }),
      target('undated', 'invalid', 'invalid', { gachaId: 8 })
    ];

    const references = plannerTargetEvents(plan, current);
    expect(references[0]).toMatchObject({
      id: 'character-1',
      date: new Date('2026-09-20'),
      estimatedEndDate: undefined,
      pickupCardIds: [123]
    });

    expect(references[1]).toMatchObject({
      id: 'imported',
      gachaIds: [7],
      pickupCardIds: [456],
      date: new Date('2026-08-01')
    });

    expect(references[2]!.date).toBeUndefined();
    const gachas: PlannerGachaEntry[] = [
      {
        gacha_id: 7,
        banner_kind: 'character',
        start_date: '2026-09-25T18:00:00-07:00',
        end_date: '2026-10-03'
      },
      { gacha_id: 8, banner_kind: 'character', start_date: '2026-10-10', end_date: '2026-10-15' },
      {
        event_id: 'character-1',
        gacha_id: 9,
        banner_kind: 'character',
        start_date: '2026-09-21',
        end_date: '2026-09-30'
      }
    ];

    expect(findGacha(plan.targets[0]!, { gachas })).toBe(gachas[2]);
    expect(
      synchronizePlannerTargets(plan, current, gachas).targets.map((item) => [
        item.bannerStart,
        item.bannerEnd
      ])
    ).toEqual([
      ['2026-09-20', '2026-09-30'],
      ['2026-09-26', '2026-10-03'],
      ['2026-10-10', '2026-10-15']
    ]);
  });

  it('ranks full titles and participant names before prefixes, with token and rerun aliases', () => {
    const events = [
      event('prefix', 'Oguri Cap rerun', '2026-08-01'),
      event('participant', 'Autumn pickup', '2026-10-01', { relatedCharacters: ['Oguri Cap'] }),
      event('exact', 'Oguri Cap', '2026-10-20'),
      event('support', 'Summer support', '2026-09-01', {
        eventType: 'support_card_banner',
        pickups: [
          {
            id: '30028',
            name: 'Kitasan Black',
            image: '',
            kind: 'support',
            subLabel: 'SSR Stamina Support',
            searchTerms: ['support', 'stamina']
          }
        ]
      }),
      event('paid', 'Oguri Cap', '2026-08-01', { eventType: 'paid_banner' }),
      event('variant', 'Summer pickup', '2026-09-05', {
        pickups: [
          {
            id: '101302',
            name: 'Mejiro McQueen [End of Sky]',
            image: '',
            kind: 'character',
            subLabel: 'End of Sky variant',
            searchTerms: ['Mejiro McQueen', 'End of Sky']
          }
        ]
      })
    ];

    const find = (query: string) =>
      filterPlannerBanners(events, query, '2026-09-01', '2026-08-29').map((item) => item.id);

    expect(find('Oguri Cap')).toEqual(['exact', 'paid', 'participant', 'prefix']);
    expect(find('ré-vivál')).toEqual(['prefix']);
    expect(find('kitasan stamina')).toEqual(['support']);
    expect(find('End of Sky')).toEqual(['variant']);
    expect(find('')).toEqual(['support', 'variant', 'participant', 'exact', 'paid', 'prefix']);
    expect(
      filterPlannerBanners(events, '', '2026-09-01', '2026-10-05').map((item) => item.id)
    ).toEqual(['exact', 'participant', 'variant', 'support', 'paid', 'prefix']);
    expect(events[0]!.id).toBe('prefix');
  });

  it('uses Angular date fallbacks in both the row order and funding projection', () => {
    const plan = createPlan();
    plan.projectionStartDate = '2026-09-05';
    const custom = target('custom', '2026-09-01', '2026-09-10', { pullTiming: 'custom' });
    expect(resolvePlannerPullDate(custom, '2026-09-20')).toBe('2026-09-01');
    expect(resolvePlannerPullDate({ ...custom, customPullDate: 'invalid' }, '2026-09-20')).toBe(
      '2026-09-01'
    );

    expect(resolvePlannerPullDate({ ...custom, bannerStart: undefined }, '2026-09-20')).toBe(
      '2026-09-20'
    );

    expect(
      resolvePlannerPullDate({ ...custom, pullTiming: 'end', bannerEnd: 'invalid' }, '2026-09-20')
    ).toBe('2026-09-01');

    plan.targets = [custom];
    expect(projectPlan(plan).targets).toEqual([]);
    plan.targets[0]!.customPullDate = '2026-09-06';
    expect(projectPlan(plan).targets[0]?.pullDate).toBe('2026-09-06');
  });

  it('interleaves the latest anniversary before each upcoming pull and keeps past targets last', () => {
    const plan = createPlan();
    plan.projectionStartDate = '2026-09-01';
    plan.targets = [
      target('later', '2026-09-01', '2026-09-30'),
      target('past-old', '2026-08-01'),
      target('first', '2026-09-05'),
      target('past-new', '2026-08-30'),
      target('hidden', '2026-09-01'),
      target('same-day', '2026-09-05')
    ];
    plan.disabledEventIds = ['hidden'];
    const events = [
      event('half', 'Half-Anniversary campaign', '2026-09-02'),
      event('half-part2', '0.5-Year Anniversary', '2026-09-03'),
      event('first-year', '1st Anniversary', '2026-09-20'),
      event('old', '11th Anniversary', '2026-08-01')
    ];

    const items = plannerPullPlanItems(plan, events, '2026-08-29');
    expect(items.map((item) => item.id)).toEqual([
      'anniversary:0.5',
      'target:first',
      'target:same-day',
      'anniversary:1',
      'target:later',
      'target:past-new',
      'target:past-old'
    ]);
    expect(items[0]).toMatchObject({ label: '0.5-Year Anniversary', date: '2026-09-02' });
    expect(items[3]).toMatchObject({ label: '1st Anniversary' });
    expect(items.at(-1)).toMatchObject({ past: true });
  });

  it('resolves renamed banners by gachaId and keeps merged banners hydrated without deleting them', () => {
    const plan = createPlan();
    plan.targets = [
      {
        id: 'renamed',
        eventId: 'umapyoi-gacha-30433',
        gachaId: 30433,
        title: 'umapyoi-gacha-30433',
        bannerKind: 'support',
        pullTiming: 'end',
        plannedPulls: 400,
        desiredCopies: 5,
        pickupId: 30298,
        pickupGoals: [{ pickupId: 30298, desiredCopies: 5 }],
        useTickets: true,
        allowPaidJewels: false
      },
      {
        id: 'merged',
        eventId: 'support-banner-2023_30155',
        gachaId: 30155,
        title: 'support-banner-2023_30155',
        bannerKind: 'support',
        pullTiming: 'end',
        plannedPulls: 200,
        desiredCopies: 1,
        pickupId: 30137,
        pickupGoals: [{ pickupId: 30137, desiredCopies: 1 }],
        useTickets: true,
        allowPaidJewels: false
      }
    ];

    const current = [
      event('support-banner-2023_30151', 'Mejiro Ramonu + 9 more', '2026-12-01T22:00:00Z', {
        eventType: 'support_card_banner',
        gachaId: 30151,
        preliminary: true,
        pickupCardIds: [30134, 30137],
        preliminaryChanges: {
          addedPickupCardIds: [30137],
          removedPickupCardIds: [],
          mergedEvents: [
            {
              eventId: 'support-banner-2023_30155',
              gachaId: 30155,
              title: 'Progenitors and Guides + 1 more',
              estimatedReleaseDate: new Date('2026-12-17T22:00:00Z'),
              pickupCardIds: [30137, 20055]
            }
          ]
        }
      }),
      event('support-banner-30433', 'Agnes Digital + 1 more', '2029-01-11T22:00:00Z', {
        eventType: 'support_card_banner',
        gachaId: 30433,
        image: 'https://assets.uma.moe/en/art/timeline/support/banner/2026_30433.webp',
        estimatedEndDate: new Date('2029-01-22T22:00:00Z'),
        pickupCardIds: [30298]
      })
    ];

    expect(findPlannerTargetEvent(plan.targets[0]!, current)?.id).toBe('support-banner-30433');
    expect(findPlannerTargetEvent(plan.targets[1]!, current)).toBeUndefined();
    expect(findMergedPlannerTarget(plan.targets[1]!, current)?.destination.id).toBe(
      'support-banner-2023_30151'
    );

    const synced = synchronizePlannerTargets(plan, current);
    expect(synced.targets).toHaveLength(2);
    expect(synced.targets[0]).toMatchObject({
      eventId: 'umapyoi-gacha-30433',
      title: 'Agnes Digital + 1 more',
      bannerStart: '2029-01-11',
      bannerEnd: '2029-01-22',
      imagePath: 'https://assets.uma.moe/en/art/timeline/support/banner/2026_30433.webp'
    });
    expect(synced.targets[1]).toMatchObject({
      eventId: 'support-banner-2023_30155',
      title: 'Progenitors and Guides + 1 more',
      bannerStart: '2026-12-17',
      bannerEnd: '2026-12-17'
    });
    expect(synchronizePlannerTargets(synced, current)).toBe(synced);

    const gachaRefs = plannerTargetEvents(plan, current);
    expect(gachaRefs[0]).toMatchObject({
      id: 'support-banner-30433',
      gachaId: 30433,
      date: new Date('2029-01-11T22:00:00Z')
    });
    expect(gachaRefs[1]).toMatchObject({
      id: 'support-banner-2023_30155',
      gachaId: 30155,
      date: undefined
    });
  });

  it('groups upcoming targets by anniversary, scenario, or both and computes per-era summaries', () => {
    const plan = createPlan();
    plan.projectionStartDate = '2026-12-01';
    plan.balances.freeJewels = 60_000;
    plan.targets = [
      target('t1', '2026-12-10', '2026-12-15', { plannedPulls: 200 }),
      target('t2', '2027-03-01', '2027-03-10', { plannedPulls: 200 }),
      target('t3', '2027-06-01', '2027-06-10', { plannedPulls: 200 }),
      target('done', '2026-11-28', '2026-12-12', { plannedPulls: 200, pullCompleted: true })
    ];

    const events = [
      event('sc-gl', 'Grand Concert', '2026-10-01', { eventType: 'scenario_release' }),
      event('sc-gm', 'Grandmasters', '2027-02-24', { eventType: 'scenario_release' }),
      event('sc-larc', "Project L'Arc", '2027-05-20', { eventType: 'scenario_release' })
    ];

    const anniversaries = [
      { date: new Date('2026-08-24T00:00:00Z'), label: '1.5-Year Anniversary', predicted: false },
      { date: new Date('2027-02-24T00:00:00Z'), label: '2nd Anniversary', predicted: true }
    ];

    const completedTargetIds = new Set(['done']);
    const byScenario = plannerPullPlanItems(plan, events, '2026-12-01', {
      mode: 'scenario',
      anniversaries,
      completedTargetIds
    });

    expect(byScenario.map((item) => item.id)).toEqual([
      'scenario:sc-gl',
      'target:t1',
      'scenario:sc-gm',
      'target:t2',
      'scenario:sc-larc',
      'target:t3',
      'target:done'
    ]);

    const byAnniversary = plannerPullPlanItems(plan, events, '2026-12-01', {
      mode: 'anniversary',
      anniversaries,
      completedTargetIds
    });

    expect(byAnniversary.map((item) => item.id)).toEqual([
      'anniversary:1.5',
      'target:t1',
      'anniversary:2',
      'target:t2',
      'target:t3',
      'target:done'
    ]);

    const byBoth = plannerPullPlanItems(plan, events, '2026-12-01', {
      mode: 'both',
      anniversaries,
      completedTargetIds
    });

    expect(byBoth.map((item) => (item.kind === 'target' ? item.id : item.label))).toEqual([
      '1.5-Year Anniversary / Grand Concert',
      'target:t1',
      '2nd Anniversary / Grandmasters',
      'target:t2',
      "2nd Anniversary / Project L'Arc",
      'target:t3',
      'target:done'
    ]);

    const projection = projectPlan(plan);
    const summaries = plannerEraSummaries(
      byBoth,
      new Map(projection.targets.map((item) => [item.targetId, item]))
    );

    expect(summaries).toMatchObject([
      {
        label: '1.5-Year Anniversary / Grand Concert',
        bannerCount: 1,
        pulls: 200,
        shortfallJewels: 0,
        endingFreeCarats: 30_000
      },
      {
        label: '2nd Anniversary / Grandmasters',
        bannerCount: 1,
        pulls: 200,
        shortfallJewels: 0,
        endingFreeCarats: 0
      },
      {
        label: "2nd Anniversary / Project L'Arc",
        bannerCount: 1,
        pulls: 200,
        shortfallJewels: 30_000,
        endingFreeCarats: 0
      }
    ]);
  });
});
