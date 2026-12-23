import { beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from '../../../../tests/fixtures/resources/training_catalog.json';
import { readTrainingCatalog } from '@/lib/game-data/training-catalog';
import { appHttp } from '@/services/http/app-http';
import type { TrainingRunRow } from '@/pages/companion/companion-repository';
import { exampleRun } from '@/pages/training/logs/example';
import type { RaceReceipt } from '@/pages/training/report/rewards/receipts';
import { careerLuck, type CareerLuck } from './career-luck';
import { collectLuck, expandCompactLuckLog } from './history-logs';

vi.mock('@/pages/training/logs/log-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/pages/training/logs/log-repository')>();
  return {
    ...actual,
    loadCatalog: vi.fn(async () => ({
      characters: new Map(),
      skills: new Map(),
      supports: new Map(),
      types: new Map<number, number>(),
      incomplete: false,
      training: readTrainingCatalog(fixture)
    }))
  };
});

function makeRunRow(runId: string): TrainingRunRow {
  const base = exampleRun('a', readTrainingCatalog(fixture).global);
  return {
    ...base,
    run_id: runId,
    scenario_id: 2,
    region: 'global',
    has_turn_log: true
  };
}

describe('collectLuck derived fast path', () => {
  const owner = { account: '280420104509', viewer: 'owner' } as const;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('only requests public history with share tokens for visitors', async () => {
    const run = makeRunRow('public-share');
    const request = vi.spyOn(appHttp, 'request').mockResolvedValue({ [run.run_id]: { turns: [] } });
    const signal = new AbortController().signal;

    await collectLuck(
      { account: owner.account, viewer: 'visitor' },
      [run],
      new Map(),
      signal,
      vi.fn()
    );

    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/api/v4/companion/training-history/public/280420104509', {
      cache: 'no-store',
      query: { ids: 'public-share' },
      signal
    });
  });

  it('expands compact luck_summary and race_receipts identically to raw turn logs without hitting training-history', async () => {
    const run = makeRunRow('11111111-1111-4111-8111-111111111111');
    const compactLuck = {
      v: 1,
      turns: [
        {
          t: 1,
          a: 'speed',
          f: false,
          s: [300, 250, 260, 210, 240],
          e: 80,
          m: 4,
          b: [
            [1, 85],
            [2, 85]
          ],
          cmds: [
            [101, 10, [1], [1], [25, 0, 10, 0, 0]],
            [105, 0, [], [], [0, 15, 0, 0, 0]],
            [102, 0, [2], [], [0, 0, 20, 0, 0]],
            [103, 0, [], [], [0, 0, 0, 15, 0]],
            [106, 0, [], [], [0, 0, 0, 0, 15]]
          ],
          sc: {
            team_data_set: {
              command_info_array: [
                {
                  command_id: 101,
                  guide_event_partner_array: [1],
                  soul_event_partner_array: []
                }
              ]
            }
          }
        },
        {
          t: 2,
          a: 'speed',
          f: true,
          s: [325, 250, 270, 210, 240],
          e: 60,
          m: 4,
          b: [
            [1, 90],
            [2, 85]
          ],
          cmds: [
            [101, 20, [1], [], [25, 0, 10, 0, 0]],
            [105, 0, [], [], [0, 15, 0, 0, 0]],
            [102, 0, [], [], [0, 0, 20, 0, 0]],
            [103, 0, [], [], [0, 0, 0, 15, 0]],
            [106, 0, [], [], [0, 0, 0, 0, 15]]
          ],
          sc: {
            team_data_set: {
              command_info_array: [
                {
                  command_id: 101,
                  guide_event_partner_array: [],
                  soul_event_partner_array: []
                }
              ]
            }
          }
        }
      ]
    };

    const requestSpy = vi.spyOn(appHttp, 'request').mockResolvedValueOnce({
      [run.run_id]: {
        run_id: run.run_id,
        schema_version: 1,
        luck_summary: compactLuck,
        race_receipts: [
          {
            turn: 16,
            program_id: 1001,
            result_rank: 1,
            items: { '59': 750, '110': 100 },
            restricted: false
          }
        ],
        updated_at: '2026-12-23T08:00:00Z'
      }
    });

    const cache = new Map<string, CareerLuck>();
    const races = new Map<string, RaceReceipt[]>();
    const progress = vi.fn();

    await collectLuck(owner, [run], cache, new AbortController().signal, progress, races);

    expect(requestSpy).toHaveBeenCalledTimes(1);
    expect(requestSpy.mock.calls[0]?.[0]).toBe('/api/v4/companion/training-derived/280420104509');
    expect(progress).toHaveBeenCalledTimes(1);

    const expanded = expandCompactLuckLog(compactLuck);
    const direct = careerLuck(
      { ...run, turn_log: expanded },
      { training: readTrainingCatalog(fixture), types: new Map() }
    );
    expect(cache.get(run.run_id)).toEqual(direct);
    expect(cache.get(run.run_id)?.get('Spirit training')).toMatchObject({ hits: 1, attempts: 2 });
    expect(cache.get(run.run_id)?.get('Failures')).toMatchObject({ hits: 1, attempts: 2 });
    expect(races.get(run.run_id)?.[0]).toMatchObject({
      source: 'races',
      runId: run.run_id,
      turn: 16
    });
    expect(races.get(run.run_id)?.[0]?.items.get(59)).toBe(750);
  });

  it('falls back to training-history only for missing or truncated derived runs', async () => {
    const compacted = makeRunRow('11111111-1111-4111-8111-111111111111');
    const uncompacted = makeRunRow('22222222-2222-4222-8222-222222222222');
    const truncated = makeRunRow('33333333-3333-4333-8333-333333333333');

    const flatFacilities = Array.from({ length: 5 }, (_, facility) => [facility, 0, []]);
    const requestSpy = vi
      .spyOn(appHttp, 'request')
      .mockResolvedValueOnce({
        [compacted.run_id]: {
          run_id: compacted.run_id,
          schema_version: 1,
          luck_summary: {
            v: 1,
            turns: [{ t: 1, flat: true, a: 'speed', facs: flatFacilities }]
          },
          race_receipts: [],
          updated_at: '2026-12-23T08:00:00Z'
        },
        [truncated.run_id]: {
          run_id: truncated.run_id,
          schema_version: 1,
          luck_summary: { v: 1, truncated: true, turns: [] },
          race_receipts: [],
          updated_at: '2026-12-23T08:00:00Z'
        }
      })
      .mockResolvedValueOnce({
        [uncompacted.run_id]: { turns: [] },
        [truncated.run_id]: { turns: [] }
      });

    const cache = new Map<string, CareerLuck>();
    await collectLuck(
      owner,
      [compacted, uncompacted, truncated],
      cache,
      new AbortController().signal,
      vi.fn()
    );

    expect(requestSpy).toHaveBeenCalledTimes(2);
    expect(requestSpy.mock.calls[0]?.[0]).toBe('/api/v4/companion/training-derived/280420104509');
    expect(requestSpy.mock.calls[1]?.[0]).toBe('/api/v4/companion/training-history/280420104509');
    expect(requestSpy.mock.calls[1]?.[1]?.query).toEqual({
      ids: `${uncompacted.run_id},${truncated.run_id}`
    });
  });

  it('falls back gracefully when training-derived returns 404', async () => {
    const run = makeRunRow('44444444-4444-4444-8444-444444444444');
    const requestSpy = vi
      .spyOn(appHttp, 'request')
      .mockRejectedValueOnce({ status: 404, message: 'Not found' })
      .mockResolvedValueOnce({ [run.run_id]: { turns: [] } });

    const cache = new Map<string, CareerLuck>();
    await collectLuck(owner, [run], cache, new AbortController().signal, vi.fn());

    expect(requestSpy).toHaveBeenCalledTimes(2);
    expect(requestSpy.mock.calls[1]?.[0]).toBe('/api/v4/companion/training-history/280420104509');
  });
});
