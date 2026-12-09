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

  it('starts a new run and completes the previous run when turn resets backwards', async () => {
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
        status: 'completed',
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
});
