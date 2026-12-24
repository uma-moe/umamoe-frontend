import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientEnvelope } from '@/services/client/generated/client-envelope';
import { CompanionIngestForwarder, type IngestPoster } from './companion-ingest-forwarder';

function makeEnvelope(
  partial: Partial<ClientEnvelope> & Pick<ClientEnvelope, 'type' | 'payload'>
): ClientEnvelope {
  return {
    protocolVersion: 1,
    messageId: partial.messageId ?? `tag-${partial.sequence ?? 0}`,
    sequence: partial.sequence ?? 0,
    timestamp: partial.timestamp ?? '2026-12-02T15:00:00.000Z',
    source: partial.source ?? 'training-tracker',
    region: partial.region ?? 'global',
    mode: partial.mode ?? 'event',
    ...partial
  };
}

describe('CompanionIngestForwarder', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('uploads every manual turn into a persistent run_id without dropping >50 turns and finalizes on veteran delta', async () => {
    const poster = vi.fn<IngestPoster>(async () => ({
      status: 'ok',
      skipped: false,
      inserted: 1,
      updated: 0,
      deleted: 0,
      total: 1
    }));
    const forwarder = new CompanionIngestForwarder({ poster, retryDelayMs: 0 });
    forwarder.setAccountId('123456789012');

    // Simulate a full 78-turn manual run (exceeds UI display log cap of 50!)
    for (let t = 1; t <= 78; t++) {
      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: t,
          messageId: `runA-${t}`,
          type: 'training.turn',
          payload: {
            capture_id: `cap-${t}`,
            turn: t,
            month: 1,
            card_id: 100101,
            scenario_id: 2,
            stats: [400 + t, 300, 350, 200, 250],
            fans: t * 1000,
            skill_points: t * 10,
            energy: 80,
            max_energy: 100,
            mood: 5,
            deck: [{ slot: 1, support_card_id: 30028 }]
          }
        })
      );
    }

    // Matching veteran delta finalizes the active manual run automatically.
    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 79,
        messageId: 'runA-79',
        type: 'veterans.delta',
        payload: {
          capture_id: 'vet-79',
          veterans: [
            {
              trained_chara_id: 999001,
              card_id: 100101,
              rank_score: 26500,
              speed: 1200,
              stamina: 1000,
              power: 1100,
              guts: 650,
              wiz: 1050,
              factor_info_array: [{ factor_id: 1, rarity: 3 }]
            }
          ]
        }
      })
    );

    await forwarder.flush();

    const turnCalls = poster.mock.calls.filter(([path]) => path === '/ingest/training-run/turn');
    expect(turnCalls).toHaveLength(78);

    const runIds = new Set(turnCalls.map(([, , body]) => (body as Record<string, unknown>).run_id));
    expect(runIds.size).toBe(1);
    const activeRunId = [...runIds][0];

    expect(poster).toHaveBeenCalledWith(
      '/ingest/veteran/append',
      '123456789012',
      expect.any(Array)
    );
    expect(poster).toHaveBeenCalledWith(
      '/ingest/training-run',
      '123456789012',
      expect.objectContaining({
        run_id: activeRunId,
        run_mode: 'manual',
        status: 'completed',
        trained_chara_id: 999001,
        rank_score: 26500,
        sparks_3star_count: 1,
        turn_count: 78,
        last_turn: 78
      })
    );
    expect(forwarder.snapshot().activeRun).toBeNull();
  });

  it('keeps independent runs separate from an in-progress manual run', async () => {
    const poster = vi.fn<IngestPoster>(async () => ({
      status: 'ok',
      skipped: false,
      inserted: 1,
      updated: 0,
      deleted: 0,
      total: 1
    }));
    const forwarder = new CompanionIngestForwarder({ poster, retryDelayMs: 0 });
    forwarder.setAccountId('123456789012');

    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 1,
        type: 'training.turn',
        payload: {
          capture_id: 'm-1',
          turn: 10,
          card_id: 100101,
          scenario_id: 2,
          stats: [500, 400, 400, 300, 350]
        }
      })
    );

    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 2,
        source: 'idle-export',
        type: 'training.run',
        payload: {
          scenario_id: 2,
          card_id: 100201,
          rank_score: 21000,
          auto: true,
          turn_log: { shouldBeStripped: true }
        }
      })
    );

    await forwarder.flush();

    expect(forwarder.snapshot().activeRun).not.toBeNull();
    expect(poster).toHaveBeenCalledWith(
      '/ingest/training-run',
      '123456789012',
      expect.objectContaining({
        run_mode: 'independent',
        card_id: 100201,
        status: 'completed'
      })
    );
    const indCall = poster.mock.calls.find(([path]) => path === '/ingest/training-run');
    expect((indCall?.[2] as Record<string, unknown>).turn_log).toBeUndefined();
  });

  it('starts a new run and abandons the previous run when turn resets backwards', async () => {
    const poster = vi.fn<IngestPoster>(async () => ({
      status: 'ok',
      skipped: false,
      inserted: 1,
      updated: 0,
      deleted: 0,
      total: 1
    }));
    const forwarder = new CompanionIngestForwarder({ poster, retryDelayMs: 0 });
    forwarder.setAccountId('123456789012');

    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 1,
        type: 'training.turn',
        payload: {
          capture_id: 'a-1',
          turn: 35,
          card_id: 100101,
          scenario_id: 2,
          stats: [1, 2, 3, 4, 5]
        }
      })
    );
    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 2,
        type: 'training.turn',
        payload: {
          capture_id: 'b-1',
          turn: 1,
          card_id: 100101,
          scenario_id: 2,
          stats: [1, 2, 3, 4, 5]
        }
      })
    );

    await forwarder.flush();

    const turnCalls = poster.mock.calls.filter(([path]) => path === '/ingest/training-run/turn');
    expect(turnCalls).toHaveLength(2);
    const firstId = (turnCalls[0]?.[2] as Record<string, unknown>).run_id;
    const secondId = (turnCalls[1]?.[2] as Record<string, unknown>).run_id;
    expect(firstId).not.toBe(secondId);

    expect(poster).toHaveBeenCalledWith(
      '/ingest/training-run',
      '123456789012',
      expect.objectContaining({
        run_id: firstId,
        run_mode: 'manual',
        status: 'abandoned',
        last_turn: 35
      })
    );
  });

  it('coalesces queued jobs into batchPoster and retries only retryable 5xx failures', async () => {
    let callCount = 0;
    const batchPoster = vi.fn(async (items: Array<{ type: string; payload: unknown }>) => {
      callCount += 1;
      if (callCount === 1) {
        return {
          status: 'partial' as const,
          total: items.length,
          succeeded: 1,
          skipped: 0,
          failed: items.length - 1,
          results: [
            { index: 0, type: items[0]!.type, ok: true, status: 200 },
            { index: 1, type: items[1]!.type, ok: false, status: 503, error: 'Temporary outage' }
          ]
        };
      }
      return {
        status: 'ok' as const,
        total: items.length,
        succeeded: items.length,
        skipped: 0,
        failed: 0,
        results: items.map((item, index) => ({ index, type: item.type, ok: true, status: 200 }))
      };
    });

    const forwarder = new CompanionIngestForwarder({ batchPoster, retryDelayMs: 0 });
    forwarder.setAccountId('123456789012');

    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 1,
        type: 'profile.sync',
        payload: { account_id: '123456789012', trainer_name: 'Tester' }
      })
    );
    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 2,
        type: 'training.turn',
        payload: {
          capture_id: 'm-batch-1',
          turn: 3,
          card_id: 100101,
          scenario_id: 2,
          stats: [200, 200, 200, 200, 200]
        }
      })
    );

    await forwarder.flush();

    expect(batchPoster).toHaveBeenCalledTimes(2);
    expect(batchPoster.mock.calls[0]?.[0]).toHaveLength(2);
    expect(batchPoster.mock.calls[1]?.[0]).toHaveLength(1);
    expect(forwarder.snapshot().uploadedCount).toBe(2);
    expect(forwarder.snapshot().failedCount).toBe(0);
    expect(forwarder.snapshot().detectedAccountId).toBe('123456789012');
  });

  it('records accountNotLinked when batch item returns 403 account_not_linked', async () => {
    const batchPoster = vi.fn(async (items: Array<{ type: string }>) => ({
      status: 'error' as const,
      total: items.length,
      succeeded: 0,
      skipped: 0,
      failed: items.length,
      results: [
        {
          index: 0,
          type: items[0]!.type,
          ok: false,
          status: 403,
          code: 'account_not_linked',
          account_id: '280420104509',
          error: 'No verified linked account.'
        }
      ]
    }));

    const forwarder = new CompanionIngestForwarder({ batchPoster, retryDelayMs: 0 });
    forwarder.setAccountId('280420104509');
    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 1,
        type: 'profile.sync',
        payload: { account_id: '280420104509' }
      })
    );

    await forwarder.flush();

    expect(batchPoster).toHaveBeenCalledTimes(1);
    expect(forwarder.snapshot().failedCount).toBe(1);
    expect(forwarder.snapshot().accountNotLinked).toEqual({
      accountId: '280420104509',
      message: 'No verified linked account.'
    });

    forwarder.clearAccountNotLinked();
    expect(forwarder.snapshot().accountNotLinked).toBeNull();
  });

  it('compacts achievement meta_json and chunks batches larger than 2000 items', async () => {
    const poster = vi.fn<IngestPoster>(async () => ({
      status: 'ok',
      skipped: false,
      inserted: 1,
      updated: 0,
      deleted: 0,
      total: 1
    }));
    const forwarder = new CompanionIngestForwarder({ poster, retryDelayMs: 0 });
    forwarder.setAccountId('123456789012');

    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 1,
        messageId: 'titles-1',
        type: 'titles.snapshot',
        payload: [
          { title_id: 10, step: 0, unlocked_at: '2026-01-01T00:00:00Z', extra: 'drop' },
          { title_id: 11, step: 3, unlocked_at: null, extra: 'drop' }
        ]
      })
    );

    const trophies = Array.from({ length: 2005 }, (_, i) => ({
      trophy_id: i + 1,
      chara_ids: i === 0 ? [1005, 0, -2, 1001, 1005] : [],
      extra_blob: 'ignored'
    }));

    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 2,
        messageId: 'trophies-1',
        type: 'achievements.snapshot',
        payload: trophies
      })
    );

    await forwarder.flush();

    const achCalls = poster.mock.calls.filter(([path]) => path === '/ingest/achievements');
    expect(achCalls).toHaveLength(3);

    const titleBody = achCalls[0]?.[2] as { items: Array<Record<string, unknown>> };
    expect(titleBody.items).toEqual([
      { kind: 'title', item_id: 10, meta_json: {}, unlocked_at: '2026-01-01T00:00:00Z' },
      { kind: 'title', item_id: 11, meta_json: { step: 3 }, unlocked_at: undefined }
    ]);

    const trophyBatch1 = achCalls[1]?.[2] as { items: Array<Record<string, unknown>> };
    const trophyBatch2 = achCalls[2]?.[2] as { items: Array<Record<string, unknown>> };
    expect(trophyBatch1.items).toHaveLength(2000);
    expect(trophyBatch2.items).toHaveLength(5);
    expect(trophyBatch1.items[0]?.meta_json).toEqual({ chara_ids: [1001, 1005] });
    expect(trophyBatch1.items[1]?.meta_json).toEqual({});
  });

  it.each([
    ['veterans.delta', '/ingest/veteran/append'],
    ['veterans.snapshot', '/ingest/veteran']
  ] as const)('leaves borrowed parents out of %s uploads', async (type, path) => {
    const poster = vi.fn<IngestPoster>(async () => ({
      status: 'ok',
      skipped: false,
      inserted: 1,
      updated: 0,
      deleted: 0,
      total: 1
    }));
    const forwarder = new CompanionIngestForwarder({ poster, retryDelayMs: 0 });
    forwarder.setAccountId('123456789012');
    const own = { trained_chara_id: 1, card_id: 100201, use_type: 0 };
    const borrowed = { trained_chara_id: 2, card_id: 100301, use_type: 1 };

    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 1,
        messageId: 'mixed',
        type,
        payload: { capture_id: 'mixed', veterans: [own, borrowed] }
      })
    );
    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 2,
        messageId: 'borrowed-only',
        type,
        payload: { capture_id: 'borrowed-only', veterans: [borrowed] }
      })
    );
    await forwarder.flush();

    expect(poster.mock.calls).toEqual([[path, '123456789012', [own]]]);
  });

  it('finalizes runs from veterans.delta with structured sparks, 3-star level counts, and parent star summaries', async () => {
    const poster = vi.fn<IngestPoster>(async () => ({
      status: 'ok',
      skipped: false,
      inserted: 1,
      updated: 0,
      deleted: 0,
      total: 1
    }));
    const forwarder = new CompanionIngestForwarder({ poster, retryDelayMs: 0 });
    forwarder.setAccountId('123456789012');

    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 1,
        messageId: 'turn-1',
        type: 'training.turn',
        payload: {
          capture_id: 'turn-1',
          turn: 72,
          scenario_id: 5,
          card_id: 103801,
          stats: [1200, 800, 1000, 500, 900],
          deck: [{ slot: 1, support_card_id: 30028 }]
        }
      })
    );

    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 2,
        messageId: 'vet-1',
        type: 'veterans.delta',
        payload: {
          capture_id: 'vet-1',
          veterans: [
            {
              trained_chara_id: 9001,
              card_id: 103801,
              rank_score: 24800,
              speed: 1200,
              stamina: 800,
              power: 1000,
              guts: 500,
              wiz: 900,
              factor_info_array: [
                { factor_id: 103, level: 3 },
                { factor_id: 3202, level: 2 },
                { factor_id: 10060103, level: 3 },
                { factor_id: 2003302, level: 2 }
              ],
              succession_chara_array: [
                {
                  position_id: 10,
                  card_id: 106701,
                  rarity: 4,
                  rank: 19200,
                  talent_level: 5,
                  factor_id_array: [103, 3202, 2003302]
                }
              ]
            }
          ]
        }
      })
    );

    await forwarder.flush();

    const runCall = poster.mock.calls.find(([path]) => path === '/ingest/training-run');
    expect(runCall).toBeDefined();
    const body = runCall![2] as Record<string, unknown>;
    expect(body.sparks_3star_count).toBe(2);
    expect(body.final_stats).toEqual({
      speed: 1200,
      stamina: 800,
      power: 1000,
      guts: 500,
      wit: 900
    });
    expect(body.sparks).toMatchObject({
      blue_stat: 'Speed',
      blue_stars: 3,
      pink_type: 'Mile',
      pink_stars: 2,
      green_stars: 3,
      white_count: 1,
      total_3star_count: 2
    });
    expect(body.parents).toMatchObject([
      {
        card_id: 106701,
        rank_score: 19200,
        blue_stars: 3,
        pink_stars: 2,
        green_stars: 0,
        white_count: 1
      }
    ]);
  });

  it('does not open a run for a late turn of a career its veteran already finished', async () => {
    const poster = vi.fn<IngestPoster>(async () => ({
      status: 'ok',
      skipped: false,
      inserted: 1,
      updated: 0,
      deleted: 0,
      total: 1
    }));
    const forwarder = new CompanionIngestForwarder({ poster, retryDelayMs: 0 });
    forwarder.setAccountId('123456789012');
    const finalTurn = (sequence: number, turn: number) =>
      makeEnvelope({
        sequence,
        messageId: `turn-${sequence}`,
        type: 'training.turn',
        payload: {
          capture_id: `turn-${sequence}`,
          turn,
          scenario_id: 5,
          card_id: 103801,
          stats: [1200, 800, 1000, 500, 900]
        }
      });

    forwarder.ingestEnvelope(finalTurn(1, 78));
    forwarder.ingestEnvelope(
      makeEnvelope({
        sequence: 2,
        messageId: 'vet-1',
        type: 'veterans.delta',
        payload: { veterans: [{ trained_chara_id: 9001, card_id: 103801, speed: 1200 }] }
      })
    );
    forwarder.ingestEnvelope(finalTurn(3, 78));
    await forwarder.flush();

    const uploadedTurns = poster.mock.calls.filter(
      ([path]) => path === '/ingest/training-run/turn'
    );
    expect(uploadedTurns).toHaveLength(1);
    expect(forwarder.snapshot().activeRun).toBeNull();

    forwarder.ingestEnvelope(finalTurn(4, 1));
    expect(forwarder.snapshot().activeRun?.lastTurn).toBe(1);
  });

  describe('inventory snapshots', () => {
    type InventorySource = ClientEnvelope['inventorySource'];

    function rosterEnvelope(
      sequence: number,
      cardCount: number,
      inventorySource?: InventorySource
    ) {
      const cards = Array.from({ length: cardCount }, (_, index) => ({
        support_card_id: 30000 + index,
        limit_break: 4
      }));
      return makeEnvelope({
        sequence,
        messageId: `roster-${sequence}`,
        type: 'support_roster.snapshot',
        inventorySource,
        payload: cards
      });
    }

    function traineesEnvelope(
      sequence: number,
      traineeCount: number,
      inventorySource?: InventorySource
    ) {
      const trainees = Array.from({ length: traineeCount }, (_, index) => ({
        card_id: 100100 + index,
        talent_level: 3
      }));
      return makeEnvelope({
        sequence,
        messageId: `trainees-${sequence}`,
        type: 'characters.snapshot',
        inventorySource,
        payload: trainees
      });
    }

    function uploadedBodies(poster: ReturnType<typeof vi.fn<IngestPoster>>, endpoint: string) {
      return poster.mock.calls
        .filter(([path]) => path === endpoint)
        .map(([, , body]) => body as Record<string, unknown>);
    }

    function createForwarder() {
      const poster = vi.fn<IngestPoster>(async () => ({
        status: 'ok',
        skipped: false,
        inserted: 1,
        updated: 0,
        deleted: 0,
        total: 1
      }));
      const forwarder = new CompanionIngestForwarder({ poster, retryDelayMs: 0 });
      forwarder.setAccountId('123456789012');
      return { poster, forwarder };
    }

    it('uploads nothing for an empty roster or character list', async () => {
      const { poster, forwarder } = createForwarder();

      forwarder.ingestEnvelope(rosterEnvelope(1, 0, 'memory'));
      forwarder.ingestEnvelope(traineesEnvelope(2, 0, 'memory'));
      await forwarder.flush();

      expect(poster).not.toHaveBeenCalled();
    });

    it('passes on where the companion read the inventory, and treats an untagged read as login', async () => {
      const { poster, forwarder } = createForwarder();

      forwarder.ingestEnvelope(rosterEnvelope(1, 40, 'memory'));
      forwarder.ingestEnvelope(rosterEnvelope(2, 40));
      forwarder.ingestEnvelope(traineesEnvelope(3, 20, 'memory'));
      forwarder.ingestEnvelope(traineesEnvelope(4, 20, 'login'));
      await forwarder.flush();

      const rosterSources = uploadedBodies(poster, '/ingest/support-roster').map(
        (body) => body.source
      );
      const traineeSources = uploadedBodies(poster, '/ingest/trainees').map((body) => body.source);
      expect(rosterSources).toEqual(['memory', 'login']);
      expect(traineeSources).toEqual(['memory', 'login']);
    });

    it('tells ingest which server the inventory belongs to and isolates high-water marks per region', async () => {
      const { poster, forwarder } = createForwarder();

      forwarder.ingestEnvelope({ ...rosterEnvelope(1, 40, 'memory'), region: 'global' });
      forwarder.ingestEnvelope({ ...rosterEnvelope(2, 10, 'memory'), region: 'JP' });
      forwarder.ingestEnvelope({ ...traineesEnvelope(3, 20, 'memory'), region: undefined });
      await forwarder.flush();

      const rosters = uploadedBodies(poster, '/ingest/support-roster');
      const [trainees] = uploadedBodies(poster, '/ingest/trainees');
      expect(rosters[0]?.region).toBe('global');
      expect(rosters[0]?.replace_all).toBe(true);
      expect(rosters[1]?.region).toBe('jp');
      expect(rosters[1]?.replace_all).toBe(true);
      expect(trainees?.region).toBe('global');
    });

    it('sanitizes null levels and deduplicates support cards and trainees', async () => {
      const { poster, forwarder } = createForwarder();

      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 1,
          messageId: 'roster-sanitize',
          type: 'support_roster.snapshot',
          inventorySource: 'login',
          payload: [
            { support_card_id: 30010, limit_break: 2, level: null, experience: 100 },
            { support_card_id: 30010, limit_break: 4, level: 50, experience: 5000 },
            { support_card_id: 30020, limit_break: 1, level: null, experience: 0 },
            { support_card_id: 0, limit_break: 0, level: 1, experience: 0 }
          ]
        })
      );
      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 2,
          messageId: 'trainees-dedupe',
          type: 'characters.snapshot',
          payload: [
            { card_id: 100101, talent_level: 0 },
            { card_id: 100102, talent_level: 2 },
            { card_id: 100102, talent_level: 4 }
          ]
        })
      );
      await forwarder.flush();

      const [roster] = uploadedBodies(poster, '/ingest/support-roster');
      expect(roster?.cards).toEqual([
        { support_card_id: 30010, limit_break: 4, level: 50, experience: 5000 },
        { support_card_id: 30020, limit_break: 1, experience: 0 }
      ]);
      const [trainees] = uploadedBodies(poster, '/ingest/trainees');
      expect(trainees?.trainees).toEqual([{ card_id: 100102, talent_level: 4 }]);
    });

    it('forwards trainee upgrades and distinguishes empty hints from unknown hints', async () => {
      const { poster, forwarder } = createForwarder();
      const hints = [
        { skill_id: 200512, level: 0 },
        { skill_id: 201352, level: 5 }
      ];
      const trainees = [
        { card_id: 100101, talent_level: 1, rarity: 5, hint_levels: hints },
        { card_id: 100102, talent_level: 5, rarity: 1, hint_levels: [] },
        { card_id: 100103, talent_level: 3 }
      ];

      forwarder.ingestEnvelope(makeEnvelope({ type: 'characters.snapshot', payload: trainees }));
      await forwarder.flush();

      const [upload] = uploadedBodies(poster, '/ingest/trainees');
      expect(upload?.trainees).toStrictEqual(trainees);
    });

    it('omits an invalid upgrade without losing the other upgrades or the trainee', async () => {
      const { poster, forwarder } = createForwarder();
      const hint = { skill_id: 200512, level: 3 };
      const trainees = [
        { card_id: 100101, talent_level: 1, rarity: 2, hint_levels: [hint, hint] },
        { card_id: 100102, talent_level: 4, rarity: 2.5, hint_levels: [hint] },
        { card_id: 100103, talent_level: 2, rarity: null, hint_levels: null },
        { card_id: 100104, talent_level: 3.5 },
        { card_id: 100105.1, talent_level: 3 }
      ];

      forwarder.ingestEnvelope(makeEnvelope({ type: 'characters.snapshot', payload: trainees }));
      await forwarder.flush();

      const [upload] = uploadedBodies(poster, '/ingest/trainees');
      expect(upload?.trainees).toStrictEqual([
        { card_id: 100101, talent_level: 1, rarity: 2 },
        { card_id: 100102, talent_level: 4, hint_levels: [hint] },
        { card_id: 100103, talent_level: 2 }
      ]);
    });

    it('does not send a read that lost more than half the known items as complete', async () => {
      const { poster, forwarder } = createForwarder();

      forwarder.ingestEnvelope(rosterEnvelope(1, 40, 'memory'));
      forwarder.ingestEnvelope(rosterEnvelope(2, 19, 'memory'));
      forwarder.ingestEnvelope(rosterEnvelope(3, 20, 'memory'));
      forwarder.ingestEnvelope(traineesEnvelope(4, 30, 'memory'));
      forwarder.ingestEnvelope(traineesEnvelope(5, 14, 'memory'));
      await forwarder.flush();

      const rosterReplaceAll = uploadedBodies(poster, '/ingest/support-roster').map(
        (body) => body.replace_all
      );
      const traineeReplaceAll = uploadedBodies(poster, '/ingest/trainees').map(
        (body) => body.replace_all
      );
      expect(rosterReplaceAll).toEqual([true, false, true]);
      expect(traineeReplaceAll).toEqual([true, false]);
    });
  });

  describe('expanded telemetry forwarding and gacha rarity inference', () => {
    it('routes economy, play rewards, missions, CM stats, LoH, TT cutoffs, events, and races through batch ingest with exact schemas', async () => {
      const batchPoster = vi.fn(async (items: Array<{ type: string; payload: unknown }>) => ({
        status: 'ok' as const,
        total: items.length,
        succeeded: items.length,
        skipped: 0,
        failed: 0,
        results: items.map((item, index) => ({ index, type: item.type, ok: true, status: 200 }))
      }));
      const forwarder = new CompanionIngestForwarder({ batchPoster, batchWindowMs: 0 });
      forwarder.setAccountId('280420104509');

      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 1,
          type: 'account.economy',
          payload: {
            capture_id: 'eco-1',
            day: '2026-12-23',
            observed_at: '2026-12-23T09:00:00Z',
            kind: 'delta',
            source: 'gacha',
            deltas: { carats_free: -1500, monies: 2500 },
            balances: { carats_free: 10500, monies: 502500 }
          }
        })
      );
      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 2,
          type: 'account.play_rewards',
          payload: {
            capture_id: 'pr-1',
            source: 'team_trials',
            results: [{ '59': 200 }]
          }
        })
      );
      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 3,
          type: 'account.missions',
          payload: [{ mission_id: 901, completed: true, progress: 5 }]
        })
      );
      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 4,
          type: 'cm.chara_stats',
          payload: {
            cm_id: 22,
            stats: [{ trained_chara_id: 1001, win_count: 3, race_count: 5 }]
          }
        })
      );
      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 5,
          type: 'loh.result',
          payload: { heroes_id: 4, league_score: 18500 }
        })
      );
      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 6,
          type: 'loh.rankings',
          payload: {
            heroes_id: 4,
            borders: [{ ranking_range_id: 96, league_score: 31200 }],
            ranking_entries: [{ rank: 1, viewer_id: 999, league_score: 33000, snapshot_id: 1 }]
          }
        })
      );
      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 7,
          type: 'team_trials.cutoff',
          payload: { term_id: 145, team_class: 6, promotion_point: 520000 }
        })
      );
      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 8,
          type: 'events.record',
          payload: { event_type: 'story_event', event_id: 401, score: 90000 }
        })
      );
      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 9,
          type: 'race.data',
          payload: {
            capture_id: 'race-cap-1',
            race_kind: 'cm',
            active: true,
            captured_at_ms: 1798000000000,
            replay_id: '08d78028-5df6-5314-af28-41095ddeec2f',
            race_id: 600027,
            cm_id: 23,
            course_id: 10504,
            summary: { round_no: 2, race_num: 3, room_id: 777, random_seed: 42 },
            payload: { race_horse_data_array: [{ frame_order: 1, card_id: 100101 }] }
          }
        })
      );

      await forwarder.flush();

      const sentItems = batchPoster.mock.calls.flatMap(([items]) => items);
      expect(sentItems.map((i) => i.type)).toEqual([
        'economy',
        'play_rewards',
        'achievements',
        'cm_chara_stats',
        'loh_result',
        'loh_rankings',
        'tt_cutoff',
        'event_record',
        'race_replay'
      ]);

      const eco = sentItems[0]?.payload as Record<string, unknown>;
      expect(eco.capture_id).toBe('eco-1');
      expect(eco.kind).toBe('daily_delta');
      expect(eco.totals).toEqual({ carats_free_out: 1500, monies_in: 2500 });
      expect(Array.isArray(eco.carat_deltas)).toBe(true);

      const ach = sentItems[2]?.payload as { items: Array<Record<string, unknown>> };
      expect(ach.items[0]).toMatchObject({
        kind: 'achievement',
        item_id: 901,
        meta_json: { category: 'mission', completed: true, progress: 5 }
      });

      const cmStats = sentItems[3]?.payload as Record<string, unknown>;
      expect(Array.isArray(cmStats.stats)).toBe(true);
      expect(cmStats.entries).toBeUndefined();

      const lohRank = sentItems[5]?.payload as Record<string, unknown>;
      expect(Array.isArray(lohRank.borders)).toBe(true);
      expect(Array.isArray(lohRank.ranking_entries)).toBe(true);
      expect(lohRank.entries).toBeUndefined();

      const race = sentItems[8]?.payload as Record<string, unknown>;
      expect(race.replay_id).toBe('08d78028-5df6-5314-af28-41095ddeec2f');
      expect(race.race_kind).toBe('cm');
      expect(race.cm_id).toBe(23);
      expect(race.round_no).toBe(2);
      expect(race.race_num).toBe(3);
      expect(race.course_id).toBe(10504);
      expect(race.random_seed).toBe(42);
    });

    it('infers support rarity from card ID tier and never inflates unknown character rarity to 3', async () => {
      const poster = vi.fn<IngestPoster>(async () => ({
        status: 'ok',
        skipped: false,
        inserted: 3,
        updated: 0,
        deleted: 0,
        total: 3
      }));
      const forwarder = new CompanionIngestForwarder({ poster, retryDelayMs: 0 });
      forwarder.setAccountId('280420104509');

      forwarder.ingestEnvelope(
        makeEnvelope({
          sequence: 1,
          type: 'gacha.pull',
          payload: {
            capture_id: 'g-rarity',
            gacha_id: 30071,
            cards: [
              { card_id: 100101, card_type: 1 },
              { card_id: 30028, card_type: 2, pity_count: 10 },
              { card_id: 20015, card_type: 2 }
            ]
          }
        })
      );

      await forwarder.flush();

      const body = poster.mock.calls[0]?.[2] as { pulls: Array<Record<string, unknown>> };
      expect(body.pulls[0]?.rarity).toBe(1);
      expect(body.pulls[1]?.rarity).toBe(3);
      expect(body.pulls[1]?.pity_count).toBe(10);
      expect(body.pulls[2]?.rarity).toBe(2);
    });
  });
});
