import profileFixture from '../../../../tests/fixtures/resources/profile_catalog.json';
import { describe, expect, it } from 'vitest';
import { courseLabel, readProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
import {
  readAwards,
  readHighlights,
  readScouts,
  readRounds,
  readRunners,
  readLeagues,
  readEvents,
  percent,
  recordDate
} from './records-data';
import { meetingResults, leagueResults } from '../results/results';
import { profileTabs, profileSection } from './profile-navigation';

describe('trainer records', () => {
  const catalog = readProfileCatalog(profileFixture);
  it('decodes both types of award and keeps unique winner IDs', () => {
    const results = readAwards([
      { kind: 'trophy', item_id: 1019, meta_json: { chara_ids: [1011, 1011, 0, 1088, -1, null] } },
      { kind: 'title', item_id: 100102, meta_json: { step: 2 } },
      { kind: 'unknown', item_id: 7 }
    ]);

    expect(results).toHaveLength(2);
    expect(results[0]?.winners).toEqual([1011, 1088]);
    expect(results[1]?.step).toBe(2);
    expect(catalog.titles.get(100102)?.name).toBe('Trusted Trainer');
    expect(catalog.trophies.get(1019)?.name).toBe('Japan Cup');
    expect(courseLabel(catalog.meetings.get(1))).toBe('Tokyo Turf 2,400 m');
  });

  it('keeps hidden sections empty and distinguishes zero from absent training totals', () => {
    const hidden = readHighlights({});
    expect(hidden.awards).toEqual([]);
    expect(hidden.meetings).toEqual([]);
    expect(hidden.training).toBeNull();

    const zero = readHighlights({ companion_summary: { manual_runs: 0, total_sparks_3star: 0 } });
    expect(zero.training).toEqual({ manual: 0, sparks: 0, best: null, independent: null });
  });

  it('groups rounds in play order, including runner-only meetings', () => {
    const rounds = readRounds([
      { cm_id: 3, round_no: 2, league: 'open', wins: 3, losses: 2, final_rank: 1 },
      { cm_id: 3, round_no: 1, league: 'open', wins: 4, losses: 1, team_json: [42] },
      { cm_id: 1, round_no: 1, wins: 0, losses: 5 }
    ]);
    const runners = readRunners(
      [{ cm_id: 2, trained_chara_id: 8, win_count: 1, race_count: 4 }],
      'cm'
    );

    const results = meetingResults(rounds, runners, catalog.meetings);

    expect(results.map((r) => r.id)).toEqual([3, 2, 1]);
    expect(results[0]?.score).toBe('7W / 3L');
    expect(results[0]?.outcome).toBe('Final won');
    expect(results[0]?.finalRank).toBe(1);
    expect(results[1]?.outcome).toBe('No final result');
    expect(results[0]?.rounds[0]?.team).toEqual([42]);
    expect(results[1]?.runners[0]?.wins).toBe(1);
    expect(results[1]?.score).toBe('-');
    expect(results[2]?.outcome).toBe('No final result');
    expect(percent(0, 0)).toBe('-');
  });

  it('counts unplaced finishes in League of Heroes race totals', () => {
    const records = readLeagues([{ heroes_id: 7, league_score: 24500, ranking: 72 }]);
    const runners = readRunners(
      [
        {
          heroes_id: 7,
          trained_chara_id: 12,
          rank_count_1: 3,
          rank_count_2: 2,
          rank_count_3: 1,
          rank_count_unplaced: 4
        }
      ],
      'loh'
    );

    const result = leagueResults(records, runners)[0];
    expect(result?.runners[0]?.races).toBe(10);
    expect(result?.score).toBe('24,500 pts');
    expect(result?.outcome).toBe('#72');
  });

  it('preserves zero event scores, missing ranks and partial scout records', () => {
    const events = readEvents([{ event_id: 21, event_type: 'raid', score: 0 }]);
    const scouts = readScouts({
      summary: { total_pulls: 60 },
      pulls: [{ pull_uid: 'p1', pity_count: 0, is_free: true }]
    });

    expect(events[0]?.score).toBe(0);
    expect(events[0]?.rank).toBeNull();
    expect(scouts.total).toBe(60);
    expect(scouts.pulls[0]?.pity).toBe(0);
    expect(scouts.pulls[0]?.free).toBe(true);
    expect(recordDate('bad date')).toBe('-');
    expect(() => readScouts({})).toThrow();
  });

  it('only links private pages for owners and shares the award visibility key', () => {
    expect(profileTabs('1', false).map((tab) => tab.id)).toEqual(['overview', 'results', 'awards']);
    expect(profileTabs('1', true).at(-1)?.href).toBe('/profile/1/collection');
    expect(profileSection('/profile/1/titles')).toMatchObject({ visibility: 'achievements' });
    expect(profileSection('/profile/1/achievements')).toMatchObject({ visibility: 'achievements' });
  });
});
