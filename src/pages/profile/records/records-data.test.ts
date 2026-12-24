import profileFixture from '../../../../tests/fixtures/resources/profile_catalog.json';
import { describe, expect, it } from 'vitest';
import { courseLabel, readProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
import {
  readAwards,
  readTrainees,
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
import { profileGroups, profileSection, sectionLinks } from './profile-navigation';

describe('trainer records', () => {
  const catalog = readProfileCatalog(profileFixture);
  it('reads trainee upgrades without assuming that missing data means no upgrades', () => {
    const trainees = readTrainees([
      {
        card_id: 100101,
        talent_level: 3,
        rarity: 5,
        hint_levels: [{ skill_id: 200512, level: 2 }]
      },
      { card_id: 100102, talent_level: 1, rarity: 3, hint_levels: [] },
      { card_id: 101101, talent_level: 2 },
      { card_id: 100201, talent_level: 0, rarity: 8, hint_levels: [{ skill_id: 42, level: -1 }] }
    ]);

    expect(trainees).toEqual([
      { id: 100101, potentialLevel: 3, stars: 5, hints: [{ skillId: 200512, level: 2 }] },
      { id: 100102, potentialLevel: 1, stars: 3, hints: [] },
      { id: 101101, potentialLevel: 2, stars: null, hints: null },
      { id: 100201, potentialLevel: null, stars: null, hints: null }
    ]);
  });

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
    expect(results[0]?.record).toMatchObject({ label: '7W / 3L', rate: '70%' });
    expect(results[0]?.meeting).toMatchObject({ league: 'open', fullEntry: false });
    expect(results[0]?.rounds[0]?.team).toEqual([42]);
    expect(results[1]?.runners[0]?.wins).toBe(1);
    expect(results[1]?.record).toBeNull();
    expect(results[2]?.record?.rate).toBe('0%');
    expect(percent(0, 0)).toBe('-');
  });

  it.each([4, 5, 6])(
    'counts a legacy group %i and its replay as one final in either order',
    (group) => {
      const raw = {
        cm_id: 3,
        round_no: group,
        league: 'graded',
        final_rank: 3,
        wins: 0,
        losses: 1
      };
      const replay = { cm_id: 3, round_no: 3, wins: 0, losses: 1 };
      const otherCup = { ...raw, cm_id: 1 };

      for (const pair of [
        [raw, replay],
        [replay, raw]
      ]) {
        const rounds = readRounds([...pair, otherCup]);
        const cups = meetingResults(rounds, [], catalog.meetings);

        expect(rounds).toHaveLength(2);
        expect(cups[0]?.rounds).toMatchObject([{ round: 3, final: 3, league: 'graded' }]);
        expect(cups[0]?.record).toMatchObject({ races: 1, label: '0W / 1L' });
        expect(cups[1]?.rounds).toMatchObject([{ round: 3 }]);
      }
    }
  );

  it('keeps canonical final results and recovers missing placement without combining totals', () => {
    const rounds = readRounds([
      { cm_id: 3, round_no: 3, wins: 1, losses: 0 },
      { cm_id: 3, round_no: 5, wins: 0, losses: 1, final_rank: 1 }
    ]);

    expect(rounds).toMatchObject([{ round: 3, wins: 1, losses: 0, final: 1 }]);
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
    expect(result?.league).toMatchObject({ score: 24500, rank: 72 });
    expect(result?.record).toBeNull();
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

  it('links the first visible collection page and keeps Rolling luck separate from Runs', () => {
    expect(profileGroups('1', null).map((tab) => tab.id)).toEqual(['results', 'awards']);
    expect(profileGroups('1', []).at(-1)).toMatchObject({
      label: 'Collection',
      href: '/profile/1/collection'
    });
    const hidden = ['trainees', 'support_cards', 'pulls', 'runs', 'replays'];
    expect(profileGroups('1', hidden).at(-1)?.href).toBe('/profile/1/runs?view=luck');
    expect(sectionLinks('1', 'collection', true, hidden).map((tab) => tab.id)).toEqual(['luck']);
    expect(profileGroups('1', [...hidden, 'rolling_luck']).map((tab) => tab.id)).toEqual([
      'results',
      'awards'
    ]);
    expect(profileSection('/profile/1/runs', 'luck').visibility).toBe('rolling_luck');
    expect(profileSection('/profile/1/runs').visibility).toBe('runs');
  });

  it('shares the award visibility key', () => {
    expect(profileSection('/profile/1/titles')).toMatchObject({ visibility: 'achievements' });
    expect(profileSection('/profile/1/achievements')).toMatchObject({ visibility: 'achievements' });
  });

  it('keeps full accessible names and direct destinations on compact profile links', () => {
    const [meeting, league] = sectionLinks('1', 'results', true);
    const luck = sectionLinks('1', 'collection', true).find((item) => item.id === 'luck');

    expect(meeting).toMatchObject({
      label: 'CM',
      ariaLabel: 'Champions Meeting',
      href: '/profile/1/cm'
    });
    expect(league).toMatchObject({
      label: 'LoH',
      ariaLabel: 'League of Heroes',
      href: '/profile/1/loh'
    });
    expect(luck).toMatchObject({
      label: 'Luck',
      ariaLabel: 'Rolling luck',
      href: '/profile/1/runs?view=luck'
    });
  });
});
