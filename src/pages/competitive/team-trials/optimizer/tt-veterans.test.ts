import { describe, expect, it } from 'vitest';
import type { CharacterData } from '@/lib/game-data/characters';
import type { VeteranRecord } from '@/lib/veterans/generated/veteran-record';
import { HttpError } from '@/services/http/http-client';
import type { ProfileResponse } from '@/pages/profile/profile-repository';
import {
  candidateFromRawRecord,
  mergeVeteranSources,
  resolveCharaId,
  veteranToRunnerInput
} from './tt-veterans';

function makeCharacters(): Map<number, CharacterData> {
  return new Map<number, CharacterData>([
    [
      100901,
      {
        id: '100901',
        name: 'Daiwa Scarlet',
        image: '',
        subtitle: 'Peak Trajectory'
      }
    ],
    [
      100902,
      {
        id: '100902',
        name: 'Daiwa Scarlet',
        image: '',
        subtitle: 'Crimson'
      }
    ],
    [
      109901,
      {
        id: '109901',
        name: 'Custom Catalog Uma',
        image: '',
        chara_id: 2042
      } as CharacterData & { chara_id: number }
    ]
  ]);
}

describe('tt-veterans', () => {
  it('resolves charaId via character catalog first and falls back to floor(cardId / 100)', () => {
    const characters = makeCharacters();
    expect(resolveCharaId(109901, characters)).toBe(2042);
    expect(resolveCharaId(100902, characters)).toBe(1009);
    expect(resolveCharaId(104101, characters)).toBe(1041);
  });

  it('merges companion, profile, and local veterans with deduplication and handles 403 profile_hidden', async () => {
    const characters = makeCharacters();

    const hiddenProfileLoader = async (): Promise<ProfileResponse> => {
      throw new HttpError(
        403,
        'Forbidden',
        '/api/v4/user/profile/123',
        { error: 'profile_hidden' },
        new Response(null, { status: 403 })
      );
    };

    const companionVeterans: Record<string, unknown>[] = [
      {
        trained_chara_id: 101,
        card_id: 100901,
        speed: 1200,
        stamina: 900,
        power: 1000,
        guts: 650,
        wiz: 950,
        fans: 250000,
        wins: -1,
        race_result_list: [{ result_rank: 1 }, { result_rank: 1 }],
        running_style: 1,
        proper_distance_short: 3,
        proper_distance_mile: 7,
        proper_distance_middle: 7,
        proper_distance_long: 6,
        proper_ground_turf: 7,
        proper_ground_dirt: 1,
        proper_running_style_nige: 7,
        proper_running_style_senko: 7,
        proper_running_style_sashi: 3,
        proper_running_style_oikomi: 1,
        skill_array: [
          { skill_id: 10091, level: 2 },
          { skill_id: 200361, level: 1 }
        ]
      }
    ];

    const localVeterans: VeteranRecord[] = [
      {
        schemaVersion: 1,
        recordId: 'trained-101',
        trainedCharaId: 101,
        cardId: 100901,
        name: 'Daiwa Scarlet',
        stats: { speed: 1200, stamina: 900, power: 1000, guts: 650, wisdom: 950 },
        skills: [{ id: 10091, level: 2 }],
        factors: [],
        parents: []
      },
      {
        schemaVersion: 1,
        recordId: 'local-only',
        trainedCharaId: null,
        cardId: 100902,
        name: 'Daiwa Scarlet',
        stats: { speed: 1150, stamina: 850, power: 980, guts: 600, wisdom: 900 },
        skills: [{ id: 10092, level: 1 }],
        factors: [],
        parents: [],
        rawSource: {
          running_style: 5,
          proper_distance_mile: 7,
          proper_ground_turf: 7,
          proper_running_style_nige: 7
        }
      }
    ];

    const result = await mergeVeteranSources({
      accountId: '123',
      companionOrigin: 'http://127.0.0.1:42420',
      workspaceId: 'local',
      characters,
      profileLoader: hiddenProfileLoader,
      companionLoader: async () => companionVeterans,
      localLoader: async () => localVeterans
    });

    expect(result.profile).toBeNull();
    expect(result.sourceCounts).toEqual({ profile: 0, companion: 1, local: 2 });
    expect(result.veterans).toHaveLength(2);

    const merged101 = result.veterans.find((v) => v.trainedCharaId === 101)!;
    expect(merged101.sources).toEqual(['companion', 'indexeddb']);
    expect(merged101.skills).toHaveLength(2);
    expect(merged101.wins).toBe(2);

    const localOnly = result.veterans.find((v) => v.cardId === 100902)!;
    expect(localOnly.runningStyle).toBe(5);
    expect(localOnly.charaId).toBe(1009);
  });

  it('maps veteran to exact RunnerInput wire shape with default 160_000 fan_count and Oonige support', () => {
    const candidate = candidateFromRawRecord(
      {
        trained_chara_id: 55,
        card_id: 100201,
        speed: 1250,
        stamina: 800,
        power: 1100,
        guts: 700,
        wiz: 900,
        fans: 0,
        running_style: 5,
        proper_distance_short: 5,
        proper_distance_mile: 7,
        proper_distance_middle: 7,
        proper_distance_long: 4,
        proper_ground_turf: 7,
        proper_ground_dirt: 1,
        proper_running_style_nige: 7,
        proper_running_style_senko: 5,
        proper_running_style_sashi: 4,
        proper_running_style_oikomi: 1,
        skill_array: [
          { skill_id: 200361, level: 1 },
          { skill_id: 200361, level: 2 },
          { skill_id: 100021, level: 3 }
        ]
      },
      'companion',
      makeCharacters()
    )!;

    const wire = veteranToRunnerInput(candidate, 4);
    expect(wire).toEqual({
      source_input_index: 4,
      team_member_id: null,
      has_viewer_id: false,
      frame_order: 1,
      popularity: 0,
      stats: { speed: 1250, stamina: 800, power: 1100, guts: 700, wisdom: 900 },
      running_style: 'Oonige',
      motivation: 3,
      team_id: 1,
      single_mode_team_rank: 0,
      single_mode_win_count: 0,
      fan_count: 160_000,
      aptitudes: {
        distance: [5, 7, 7, 4],
        running_style: [7, 5, 4, 1],
        ground: [7, 1]
      },
      skills: [
        { skill_id: 100021, level: 3 },
        { skill_id: 200361, level: 2 }
      ]
    });
  });
});
