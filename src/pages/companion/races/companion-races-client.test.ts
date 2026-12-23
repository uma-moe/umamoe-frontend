import * as pako from 'pako';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RaceReplayRow } from '../companion-repository';
import {
  fetchCompanionRacePayload,
  listCompanionRaces,
  mergeRecordedRaces,
  type LocalRaceArchiveEntry
} from './companion-races-client';

function makeCloudReplay(overrides: Partial<RaceReplayRow> = {}): RaceReplayRow {
  return {
    replay_id: 'replay-1',
    account_id: '123456789012',
    race_kind: 'cm',
    race_id: 7001,
    cm_id: 24,
    r2_key: 'replays/123456789012/replay-1.json.gz',
    r2_size_bytes: 2048,
    summary: {
      course_id: 10601,
      rounds: 1,
      total_score: 0,
      opponent: 'Gold Ship'
    },
    share_id: null,
    visibility: 'private',
    redact_trainer: false,
    recorded_at: '2026-12-20T12:00:00.000Z',
    created_at: '2026-12-20T12:00:01.000Z',
    updated_at: '2026-12-20T12:00:01.000Z',
    ...overrides
  };
}

describe('companion-races-client HTTP helpers', () => {
  beforeEach(() => {
    window.localStorage?.clear?.();
    window.sessionStorage?.clear?.();
  });

  it('lists and normalizes local race archives from GET /api/races', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            races: [
              {
                kind: 'cm',
                fileName: 'cm_20261220.json.gz',
                sizeBytes: 4096,
                modifiedAtMs: 1766232000000
              },
              {
                race_kind: 'team_trials',
                file_name: 'tt_20261220.json',
                size_bytes: 8192,
                modified_at_ms: 1766232050000
              },
              {
                kind: 'cm',
                fileName: '../escape.json',
                sizeBytes: 128,
                modifiedAtMs: 1766232060000
              },
              {
                kind: 'career',
                fileName: 'career.json',
                sizeBytes: 128,
                modifiedAtMs: 1766232060000
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );

    const entries = await listCompanionRaces('http://127.0.0.1:42420', { fetcher });

    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:42420/api/races',
      expect.objectContaining({ method: 'GET' })
    );
    expect(entries).toEqual([
      {
        kind: 'cm',
        fileName: 'cm_20261220.json.gz',
        sizeBytes: 4096,
        modifiedAtMs: 1766232000000
      },
      {
        kind: 'tt',
        fileName: 'tt_20261220.json',
        sizeBytes: 8192,
        modifiedAtMs: 1766232050000
      }
    ]);
  });

  it('returns null when GET /api/races fails or returns non-OK', async () => {
    const fetcher = vi.fn(async () => new Response('Unavailable', { status: 503 }));

    const entries = await listCompanionRaces('http://127.0.0.1:42420', { fetcher });

    expect(entries).toBeNull();
  });

  it('fetches and parses both plain JSON and gzipped payloads from /api/races/:kind/:fileName', async () => {
    const plainPayload = { race_id: 1001, runners: [1, 2, 3] };
    const gzPayload = { race_id: 2002, rounds: 5 };
    const gzBytes = pako.gzip(JSON.stringify(gzPayload));

    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('.gz')) {
        return new Response(gzBytes, { status: 200 });
      }
      return new Response(JSON.stringify(plainPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });

    const plainResult = await fetchCompanionRacePayload(
      'room_match',
      'room 1.json',
      'http://127.0.0.1:42420',
      { fetcher }
    );
    const gzResult = await fetchCompanionRacePayload(
      'tt',
      'tt_match.json.gz',
      'http://127.0.0.1:42420',
      { fetcher }
    );

    expect(fetcher).toHaveBeenNthCalledWith(
      1,
      'http://127.0.0.1:42420/api/races/room_match/room%201.json',
      expect.objectContaining({ method: 'GET' })
    );
    expect(plainResult).toEqual(plainPayload);
    expect(gzResult).toEqual(gzPayload);
  });

  it('rejects path traversal file names before issuing a request', async () => {
    const fetcher = vi.fn();

    await expect(
      fetchCompanionRacePayload('cm', '../secret.json', 'http://127.0.0.1:42420', { fetcher })
    ).rejects.toThrow('Invalid race archive file name.');
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('mergeRecordedRaces', () => {
  it('merges local and cloud races newest-first and deduplicates matching timestamps within 10s', () => {
    const baseMs = Date.parse('2026-12-20T12:00:00.000Z');
    const local: LocalRaceArchiveEntry[] = [
      {
        kind: 'cm',
        fileName: 'cm_match.json.gz',
        sizeBytes: 2048,
        modifiedAtMs: baseMs + 4000
      },
      {
        kind: 'room_match',
        fileName: 'room_only.json.gz',
        sizeBytes: 1024,
        modifiedAtMs: baseMs + 60_000
      }
    ];
    const cloud: RaceReplayRow[] = [
      makeCloudReplay({
        replay_id: 'rep-cm-1',
        race_kind: 'cm',
        recorded_at: new Date(baseMs).toISOString(),
        race_id: 7001,
        cm_id: 24,
        summary: {
          course_id: 10601,
          rounds: 1,
          total_score: 0,
          opponent: 'Oguri Cap'
        }
      }),
      makeCloudReplay({
        replay_id: 'rep-tt-old',
        race_kind: 'tt',
        recorded_at: new Date(baseMs - 120_000).toISOString(),
        race_id: null,
        cm_id: null,
        summary: {
          rounds: 5,
          total_score: 540000,
          opponent: 'Trainer A'
        }
      })
    ];

    const merged = mergeRecordedRaces(local, cloud);

    expect(merged).toHaveLength(3);
    expect(merged[0]).toMatchObject({
      source: 'local',
      kind: 'room_match',
      recordedAtMs: baseMs + 60_000,
      localEntry: local[1],
      courseId: null,
      opponent: null
    });
    expect(merged[1]).toEqual({
      id: 'rep-cm-1',
      source: 'both',
      kind: 'cm',
      recordedAtMs: baseMs,
      localEntry: local[0],
      cloudRow: cloud[0],
      courseId: 10601,
      raceId: 7001,
      cmId: 24,
      rounds: 1,
      totalScore: 0,
      opponent: 'Oguri Cap'
    });
    expect(merged[2]).toMatchObject({
      id: 'rep-tt-old',
      source: 'cloud',
      kind: 'tt',
      recordedAtMs: baseMs - 120_000,
      rounds: 5,
      totalScore: 540000,
      opponent: 'Trainer A'
    });
  });

  it('keeps different replay IDs separate even if recorded at the same time', () => {
    const cloud = makeCloudReplay({ replay_id: 'other-race' });
    const recording: LocalRaceArchiveEntry = {
      kind: 'cm',
      fileName: 'cm_match.json.gz',
      sizeBytes: 1200,
      replayId: 'local-race',
      modifiedAtMs: Date.parse(cloud.recorded_at)
    };

    const items = mergeRecordedRaces([recording], [cloud]);

    expect(items.map((item) => item.source).sort()).toEqual(['cloud', 'local']);
  });

  it('deduplicates by matching replay_id even when timestamps are more than 10 seconds apart', () => {
    const baseMs = Date.parse('2026-12-20T12:00:00.000Z');
    const local: LocalRaceArchiveEntry[] = [
      {
        kind: 'tt',
        fileName: 'tt_rep-uuid-99.json.gz',
        sizeBytes: 3000,
        modifiedAtMs: baseMs + 60_000
      }
    ];
    const cloud: RaceReplayRow[] = [
      makeCloudReplay({
        replay_id: 'rep-uuid-99',
        race_kind: 'tt',
        recorded_at: new Date(baseMs).toISOString()
      })
    ];

    const merged = mergeRecordedRaces(local, cloud);

    expect(merged).toHaveLength(1);
    expect(merged[0]?.source).toBe('both');
    expect(merged[0]?.id).toBe('rep-uuid-99');
  });

  it('keeps local and cloud races separate when race_kind differs or timestamp delta exceeds 10s', () => {
    const baseMs = Date.parse('2026-12-20T12:00:00.000Z');
    const local: LocalRaceArchiveEntry[] = [
      {
        kind: 'cm',
        fileName: 'cm_far.json.gz',
        sizeBytes: 1000,
        modifiedAtMs: baseMs + 15_000
      }
    ];
    const cloud: RaceReplayRow[] = [
      makeCloudReplay({
        replay_id: 'rep-cm-base',
        race_kind: 'cm',
        recorded_at: new Date(baseMs).toISOString()
      })
    ];

    const merged = mergeRecordedRaces(local, cloud);

    expect(merged).toHaveLength(2);
    expect(merged.map((item) => item.source)).toEqual(['local', 'cloud']);
  });
});
