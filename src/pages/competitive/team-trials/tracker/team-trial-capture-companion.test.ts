import { describe, expect, it, vi } from 'vitest';
import {
  COMPANION_HTTP_ORIGIN_STORAGE_KEY,
  companionCandidateOrigins,
  discoverCompanionTeamTrials,
  fetchCompanionVeterans,
  probeCompanionHttpOrigin,
  resolveCaptureCourses
} from '@/lib/race/capture/companion-team-trials';
import { parseRaceCaptures } from '@/lib/race/capture/race-capture-parser';
import {
  consumePendingTeamTrialsFiles,
  peekPendingTeamTrialsFiles,
  setPendingTeamTrialsFiles
} from '../team-trials-handoff';

vi.mock('@/pages/competitive/race-analysis/replay/replay-course', () => ({
  resolveReplayCourses: vi.fn(
    async (captures: Array<{ courseId?: number; raceInstanceId?: number }>) => {
      for (const capture of captures) {
        if (!capture.courseId && capture.raceInstanceId === 610182) {
          capture.courseId = 10811;
        }
      }
    }
  ),
  loadReplayCourses: vi.fn(async () => ({
    courses: {
      10811: {
        raceTrackId: 10008,
        distance: 3000,
        surface: 1,
        turn: 1,
        corners: [],
        straights: [],
        slopes: []
      }
    },
    names: { 10008: 'Kyoto' }
  }))
}));

describe('Team Trials metadata extraction and course resolution', () => {
  it('extracts supportCardBonus, selfEvaluate, opponentEvaluate, teamMemberId, and resolves missing course/distanceType', async () => {
    const payload = {
      support_card_bonus: 202,
      race_start_params_array: [
        {
          round: 2,
          race_instance_id: 610182,
          self_evaluate: 140636,
          opponent_evaluate: 150302,
          race_horse_data_array: [
            {
              team_id: 1,
              team_member_id: 1,
              trained_chara_id: 184,
              frame_order: 1,
              trainer_name: 'Player',
              card_id: 103801,
              speed: 1200,
              stamina: 900,
              pow: 1100,
              guts: 600,
              wiz: 950,
              running_style: 2,
              skill_array: []
            },
            {
              team_id: 2,
              team_member_id: 1,
              trained_chara_id: 99,
              frame_order: 2,
              trainer_name: 'Rival',
              card_id: 100201,
              speed: 1100,
              stamina: 800,
              pow: 1000,
              guts: 550,
              wiz: 850,
              running_style: 1,
              skill_array: []
            }
          ]
        }
      ],
      race_result_array: [
        {
          round: 2,
          win_type: 1,
          team_total_score: 72000,
          race_scenario: 'bm90IGEgc2NlbmFyaW8=',
          chara_result_array: [
            {
              team_id: 1,
              trained_chara_id: 184,
              frame_order: 1,
              finish_order: 1,
              score_array: [{ raw_score_id: 60, num: 1, score: 18000, bonus_array: [] }]
            }
          ]
        }
      ]
    };

    const captures = parseRaceCaptures(payload, 'TT-20261209_104334_531.json', 0);
    expect(captures).toHaveLength(1);
    expect(captures[0]?.raceInstanceId).toBe(610182);
    expect(captures[0]?.teamTrial).toMatchObject({
      round: 2,
      supportCardBonus: 202,
      selfEvaluate: 140636,
      opponentEvaluate: 150302
    });
    expect(captures[0]?.runners[0]?.teamMemberId).toBe(1);

    await resolveCaptureCourses(captures);
    expect(captures[0]?.courseId).toBe(10811);
    expect(captures[0]?.raceDistance).toBe(3000);
    expect(captures[0]?.teamTrial?.distanceType).toBe(4);
    expect(captures[0]?.teamTrial?.surface).toBe('Turf');
  });
});

describe('Companion origin probing and veterans endpoint', () => {
  it('probes 127.0.0.1:42420..=42429, remembers active origin, and fetches /api/veterans', async () => {
    const store = new Map<string, string>();
    const prevWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        sessionStorage: { getItem: () => null },
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, value: string) => store.set(key, value)
        }
      }
    });

    try {
      expect(companionCandidateOrigins()).toHaveLength(10);
      expect(companionCandidateOrigins()[0]).toBe('http://127.0.0.1:42420');
      expect(companionCandidateOrigins()[9]).toBe('http://127.0.0.1:42429');

      const fetcher = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === 'http://127.0.0.1:42423/api/team-trials') {
          return new Response(
            JSON.stringify({
              matches: [
                {
                  fileName: 'TT-20261209_104334_531.json',
                  sizeBytes: 120,
                  modifiedAtMs: 1796813014531
                }
              ]
            }),
            { status: 200 }
          );
        }
        if (url === 'http://127.0.0.1:42423/api/veterans') {
          return new Response(
            JSON.stringify({
              veterans: [{ trained_chara_id: 42, card_id: 100101, speed: 1200 }]
            }),
            { status: 200 }
          );
        }
        throw new TypeError('Connection refused');
      }) as unknown as typeof fetch;

      const discovered = await discoverCompanionTeamTrials({ fetcher, timeoutMs: 200 });
      expect(discovered?.origin).toBe('http://127.0.0.1:42423');
      expect(discovered?.matches).toHaveLength(1);
      expect(store.get(COMPANION_HTTP_ORIGIN_STORAGE_KEY)).toBe('http://127.0.0.1:42423');

      const probed = await probeCompanionHttpOrigin({ fetcher, timeoutMs: 200 });
      expect(probed).toBe('http://127.0.0.1:42423');

      const veterans = await fetchCompanionVeterans(undefined, { fetcher, timeoutMs: 200 });
      expect(veterans).toEqual([{ trained_chara_id: 42, card_id: 100101, speed: 1200 }]);
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
    }
  });

  it('leaves borrowed parents out of the own veterans', async () => {
    const own = { trained_chara_id: 1, card_id: 100101, use_type: 0 };
    const borrowed = { trained_chara_id: 2, card_id: 100201, use_type: 1 };
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ veterans: [own, borrowed] }));

    const veterans = await fetchCompanionVeterans('http://127.0.0.1:42420', { fetcher });

    expect(veterans).toEqual([own]);
  });
});

describe('team-trials-handoff', () => {
  it('stores and consumes pending files once', () => {
    const file = new File(['{}'], 'TT-20261209_104334_531.json', { type: 'application/json' });
    setPendingTeamTrialsFiles([file]);
    expect(peekPendingTeamTrialsFiles()).toHaveLength(1);
    expect(consumePendingTeamTrialsFiles()).toEqual([file]);
    expect(consumePendingTeamTrialsFiles()).toEqual([]);
  });
});
