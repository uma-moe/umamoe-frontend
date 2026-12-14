import { describe, expect, it, vi, afterEach } from 'vitest';
import { appHttp } from '@/services/http/app-http';
import { dropLuck, rewardItems } from './drop-luck';
import { raceReceipts, playRewards, type Payout } from './receipts';

const time = '2026-12-01T04:05:06Z';
const run = { run_id: 'r1', created_at: time, completed_at: null, region: 'global' };
const points = { item_id: 110, item_num: 20 };

describe('race drops', () => {
  it('joins a race start to a receipt without counting a repeated event or the archive twice', () => {
    const reward = {
      race_reward: [points, { item_id: 59, item_num: 200 }],
      result_rank: 1,
      campaign_id_array: []
    };
    const result = { data: { single_mode_load_common: { race_reward_info: reward } } };
    const log = {
      progress_log_info: {
        race_history_array: [
          { race_history: { program_id: 1068, turn: 12 }, race_reward_info: reward }
        ]
      },
      turns: [
        {
          turn: 12,
          payload: { events: [{ data: { race_start_info: { program_id: 1068 } } }, result, result] }
        }
      ]
    };

    const races = raceReceipts(run, log);

    expect(races).toHaveLength(1);
    expect(races[0]?.name).toBe('Junior Make Debut');
    expect(races[0]?.items.get(110)).toBe(20);
    expect(races[0]?.chances.get(110)).toBe(0.05);
  });

  it('reads an independent career archive with the saved race history', () => {
    const archive = {
      response: {
        data: {
          progress_log_info: {
            race_history_array: [
              {
                race_history: { turn: 12, program_id: 1068, result_rank: 1 },
                race_reward_info: {
                  campaign_id_array: [],
                  race_reward: [{ item_id: 59, item_num: 200, item_type: 91 }]
                }
              }
            ]
          }
        }
      }
    };
    const races = raceReceipts(run, archive);

    expect(races[0]?.turn).toBe(12);
    expect(races[0]?.items.get(59)).toBe(200);
  });

  it('scores an explicit miss, leaving absent and corrupt results out', () => {
    const races = raceReceipts(
      run,
      [[], null, [{ item_num: 1 }], [{ item_id: 110, item_num: -5 }]].map((race_reward, i) => ({
        turn: i + 1,
        race_reward_info: { program_id: 1068, race_reward }
      }))
    );

    expect(rewardItems(races)).toEqual([110]);
    expect(dropLuck(races, 110)).toMatchObject({
      kind: 'game',
      attempts: 1,
      hits: 0,
      expected: 0.05,
      total: 0
    });
  });

  it('measures unambiguous rolls separately from the received total', () => {
    const races = raceReceipts(
      run,
      [
        { program_id: 1, result_rank: 1 },
        { program_id: 1, result_rank: 2 },
        { program_id: 1068, campaign_id_array: [43] },
        { program_id: 1068, race_reward_limit: {} },
        { program_id: 999999 }
      ].map((details, i) => ({
        turn: i + 1,
        race_reward_info: { ...details, race_reward: [points] }
      }))
    );

    expect(dropLuck(races, 110)).toMatchObject({
      total: 100,
      hits: 5,
      kind: 'game',
      attempts: 1,
      measuredHits: 1,
      expected: 0.05
    });
  });

  it('does not apply Global chances to a JP race', () => {
    const rows = raceReceipts({ ...run, region: 'jp' }, [
      { turn: 3, race_reward_info: { program_id: 1068, race_reward: [points] } }
    ]);
    expect(dropLuck(rows, 110)).toEqual({ kind: 'unrated', total: 20, hits: 1 });
  });
});

describe('personal payout history', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const sample = (n: number): Payout => ({
    source: 'jobs',
    veteran: null,
    time,
    items: new Map(n ? [[59, n]] : [])
  });

  it('retains individual results, including observed empty ones', async () => {
    vi.spyOn(appHttp, 'request').mockResolvedValue([
      { source: 'jobs', region: 'global', observed_at: time, results: [{ 59: 200 }, {}] }
    ]);

    const rows = await playRewards('123', 'global', new AbortController().signal);

    expect(rows).toHaveLength(2);
    expect(dropLuck(rows, 59)).toEqual({ kind: 'unrated', hits: 1, total: 200 });
  });

  it('rejects a payout for another veteran', async () => {
    vi.spyOn(appHttp, 'request').mockResolvedValue([
      {
        source: 'career_finish',
        region: 'global',
        trained_chara_id: 8,
        observed_at: time,
        results: [{ 43: 20 }]
      }
    ]);
    await expect(playRewards('123', 'global', new AbortController().signal, 7)).rejects.toThrow(
      'Unexpected veteran'
    );
  });

  it('ranks the quantity against equally sized older windows with half credit for ties', () => {
    const earlier = Array.from({ length: 11 }, (_, i) => sample(i));
    const selected = [sample(9), sample(0)];

    const result = dropLuck(selected, 59, earlier);

    expect(result).toMatchObject({
      kind: 'history',
      total: 9,
      windows: 10,
      average: 10,
      percentile: 0.45
    });
    expect(dropLuck(selected, 59, earlier.slice(1)).kind).toBe('unrated');
  });

  it('leaves fixed payouts unranked', () => {
    const earlier = Array.from({ length: 18 }, () => sample(200));
    expect(dropLuck([sample(200)], 59, earlier)).toMatchObject({
      kind: 'history',
      percentile: null,
      average: 200
    });
  });
});
