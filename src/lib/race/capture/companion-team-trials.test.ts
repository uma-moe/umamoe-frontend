import * as pako from 'pako';
import { describe, expect, it, vi } from 'vitest';
import {
  COMPANION_HTTP_ORIGIN_STORAGE_KEY,
  fetchCompanionTeamTrialCaptures,
  httpOriginFromLoopbackWs,
  listCompanionTeamTrials,
  normalizeCompanionTeamTrialNotice,
  rememberCompanionHttpOrigin,
  resolveCompanionHttpOrigin
} from './companion-team-trials';

const sampleMatch = {
  race_start_params_array: [
    {
      round: 1,
      race_instance_id: 610191,
      race_horse_data_array: [
        {
          team_id: 1,
          trained_chara_id: 184,
          frame_order: 1,
          trainer_name: 'Tunnelblick',
          card_id: 103801,
          speed: 1200,
          stamina: 800,
          pow: 1100,
          guts: 600,
          wiz: 900,
          running_style: 2,
          skill_array: []
        },
        {
          team_id: 2,
          trained_chara_id: 99,
          frame_order: 2,
          trainer_name: 'Kino',
          card_id: 100201,
          speed: 1000,
          stamina: 700,
          pow: 900,
          guts: 500,
          wiz: 800,
          running_style: 1,
          skill_array: []
        }
      ]
    }
  ],
  race_result_array: [
    {
      round: 1,
      win_type: 1,
      team_total_score: 80812,
      distance_type: 1,
      race_scenario: 'bm90IGEgc2NlbmFyaW8=',
      chara_result_array: [
        {
          team_id: 1,
          trained_chara_id: 184,
          frame_order: 1,
          finish_order: 1,
          score_array: [{ raw_score_id: 60, num: 1, score: 19099, bonus_array: [] }]
        }
      ]
    }
  ]
};

describe('companion Team Trials client', () => {
  it('converts only loopback WebSocket endpoints to HTTP origins', () => {
    expect(httpOriginFromLoopbackWs('ws://127.0.0.1:42420/ws')).toBe('http://127.0.0.1:42420');
    expect(httpOriginFromLoopbackWs('ws://localhost:42421/ws')).toBe('http://localhost:42421');
    expect(httpOriginFromLoopbackWs('wss://evil.example/ws')).toBeNull();
    expect(httpOriginFromLoopbackWs('http://127.0.0.1:42420')).toBeNull();
  });

  it('lists archived matches and filters out invalid file names', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            matches: [
              {
                fileName: 'TT-20261209_104334_531.json',
                sizeBytes: 220737,
                modifiedAtMs: 1796813014531
              },
              {
                fileName: '../escape.json',
                sizeBytes: 10,
                modifiedAtMs: 1
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    ) as unknown as typeof fetch;

    const list = await listCompanionTeamTrials('http://127.0.0.1:42420', { fetcher });
    expect(list).toEqual([
      {
        fileName: 'TT-20261209_104334_531.json',
        sizeBytes: 220737,
        modifiedAtMs: 1796813014531
      }
    ]);
  });

  it('returns null when the local companion is unreachable', async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;

    await expect(
      listCompanionTeamTrials('http://127.0.0.1:42420', { fetcher })
    ).resolves.toBeNull();
  });

  it('fetches and parses plain JSON and gzipped Team Trials replays', async () => {
    const jsonBytes = new TextEncoder().encode(JSON.stringify(sampleMatch));
    const gzBytes = pako.gzip(jsonBytes);
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      return new Response(url.endsWith('.gz') ? gzBytes : jsonBytes, { status: 200 });
    }) as unknown as typeof fetch;

    const plain = await fetchCompanionTeamTrialCaptures(
      'http://127.0.0.1:42420',
      {
        fileName: 'TT-20261209_104334_531.json',
        sizeBytes: jsonBytes.length,
        modifiedAtMs: 1796813014531
      },
      { fetcher }
    );
    expect(plain).toHaveLength(1);
    expect(plain[0]?.teamTrial).toMatchObject({
      round: 1,
      opponent: 'Kino',
      matchDate: '2026-12-09',
      dateSource: 'capture',
      unmatchedTeam: false
    });

    const gzipped = await fetchCompanionTeamTrialCaptures(
      'http://127.0.0.1:42420',
      {
        fileName: 'TT-20261209_104334_531.json.gz',
        sizeBytes: gzBytes.length,
        modifiedAtMs: 1796813014531
      },
      { fetcher }
    );
    expect(gzipped).toHaveLength(1);
    expect(gzipped[0]?.runners.find((r) => r.isPlayer)?.teamTrialScores?.[0]?.score).toBe(19099);
  });

  it('normalizes live team_trials.match notifications', () => {
    expect(
      normalizeCompanionTeamTrialNotice({
        fileName: 'TT-20261209_104334_531.json',
        sizeBytes: 220737,
        modifiedAtMs: 1796813014531,
        rounds: 5,
        totalScore: 349353,
        opponent: 'Kino'
      })
    ).toEqual({
      fileName: 'TT-20261209_104334_531.json',
      sizeBytes: 220737,
      modifiedAtMs: 1796813014531,
      rounds: 5,
      totalScore: 349353,
      opponent: 'Kino'
    });
    expect(normalizeCompanionTeamTrialNotice({ fileName: '../bad.json' })).toBeNull();
  });

  it('preserves verified loopback origins across tabs and rejects remote origins', () => {
    expect(
      normalizeCompanionTeamTrialNotice(
        {
          fileName: 'TT-20261209_104334_531.json',
          sizeBytes: 120,
          modifiedAtMs: 1796813014531,
          rounds: 5,
          totalScore: 340000
        },
        'http://127.0.0.1:42423'
      )
    ).toMatchObject({
      origin: 'http://127.0.0.1:42423'
    });

    expect(
      normalizeCompanionTeamTrialNotice(
        {
          fileName: 'TT-20261209_104334_531.json',
          sizeBytes: 120,
          modifiedAtMs: 1796813014531,
          rounds: 5,
          totalScore: 340000
        },
        'https://evil.example.com'
      )?.origin
    ).toBeUndefined();

    const store = new Map<string, string>();
    const prevWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        sessionStorage: { getItem: () => null },
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v)
        }
      }
    });
    try {
      rememberCompanionHttpOrigin('http://127.0.0.1:42424/');
      expect(store.get(COMPANION_HTTP_ORIGIN_STORAGE_KEY)).toBe('http://127.0.0.1:42424');
      expect(resolveCompanionHttpOrigin()).toBe('http://127.0.0.1:42424');
      rememberCompanionHttpOrigin('https://evil.example.com');
      expect(resolveCompanionHttpOrigin()).toBe('http://127.0.0.1:42424');
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
    }
  });
});
