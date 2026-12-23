import { describe, expect, it } from 'vitest';
import type { LobbyOutcome } from '../../results/meetings/win-rates';
import { replaySummary } from './replay-summary';

const row = { account_id: '42', replay_id: 'race', race_kind: 'cm', cm_id: 2, summary: {} };
const outcome: LobbyOutcome = {
  meeting: 2,
  round: 3,
  race: 1,
  won: false,
  teamWins: 1000,
  canDrawMoods: false,
  detailsVisible: true,
  replayId: 'race',
  field: {
    round: 3,
    number: 1,
    entrants: [
      { team: 1, own: true, card: 100101, rank: 3 },
      { team: 2, own: false, card: 100601, rank: 1 },
      { team: 3, own: false, card: 100601, rank: 2 }
    ]
  }
};
const outcomes = new Map([['race', outcome]]);

describe('profile replay lineups', () => {
  it('uses the recorded finish order for a matching replay, including repeated outfits', () => {
    const linked = replaySummary({ row, outcomes });
    const anotherCup = replaySummary({ outcomes, row: { ...row, cm_id: 1 } });
    const anotherReplay = replaySummary({ outcomes, row: { ...row, replay_id: 'different' } });

    expect(linked.winner).toBe(100601);
    expect(linked.lineup).toEqual([
      { card: 100601, rank: 1 },
      { card: 100601, rank: 2 },
      { card: 100101, rank: 3 }
    ]);
    expect(linked.ownerBest).toEqual({ rank: 3, card: 100101 });
    expect(anotherCup.ownerBest).toBeUndefined();
    expect(linked.averageFinishMs).toBeUndefined();
    expect(anotherCup.lineup).toEqual([]);
    expect(anotherReplay.winner).toBeUndefined();
  });

  it('prefers the recording and displays only five runners alongside the winner', () => {
    const overview = {
      winner_card_id: 100101,
      lineup_card_ids: [100601, 100201, 100301, 100401, 100501, 100701],
      lineup_ranks: [2, 3, 4, 5, 6, 7],
      best_rank: 1,
      best_card_id: 100101,
      average_finish_ms: 129754
    };
    const result = replaySummary({ row: { ...row, summary: { overview } }, outcomes });

    expect(result.lineup.map((runner) => runner.card)).toEqual([
      100101, 100601, 100201, 100301, 100401, 100501
    ]);
    expect(result.lineup.map((runner) => runner.rank)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.ownerBest?.rank).toBe(1);
    expect(result.winner).toBe(100101);
    expect(result.averageFinishMs).toBe(129754);
  });

  it('uses the owner account and takes the best finish across all of their runners', () => {
    const summary = {
      race_num: 1,
      runners: [
        { card_id: 100101, team_id: 1, trainer_id: '13', rank: 1, is_self: true },
        { card_id: 100601, team_id: 2, trainer_id: '42', rank: 7 },
        { card_id: 100201, team_id: 2, trainer_id: '42', rank: 4 }
      ]
    };

    const result = replaySummary({ row: { ...row, summary }, outcomes: new Map() });

    expect(result.ownerBest).toEqual({ rank: 4, card: 100201 });
  });

  it('keeps positions aligned when some outfits or placements are missing', () => {
    const overview = {
      lineup_card_ids: [null, 100601, 100101],
      lineup_ranks: [2, 3, null],
      best_rank: 8,
      best_card_id: 100201
    };

    const result = replaySummary({ row: { ...row, summary: { overview } }, outcomes: new Map() });

    expect(result.lineup).toEqual([
      { card: 100601, rank: 3 },
      { card: 100101, rank: undefined }
    ]);
    expect(result.ownerBest).toEqual({ rank: 8, card: 100201 });
  });

  it('leaves the best portrait empty without an unambiguous recorded runner', () => {
    const overview = { best_rank: 3, lineup_card_ids: [100101, 100201], lineup_ranks: [3, 3] };
    const result = replaySummary({ row: { ...row, summary: { overview } }, outcomes: new Map() });

    expect(result.ownerBest?.rank).toBe(3);
    expect(result.ownerBest?.card).toBeUndefined();
  });

  it('does not infer medals from list order or a best finish from an incomplete team', () => {
    const summary = {
      race_num: 1,
      runners: [
        { card_id: 100101, team_id: 1, trainer_id: '42', rank: 3 },
        { card_id: 100201, team_id: 1, trainer_id: '42' }
      ],
      overview: { lineup_card_ids: [100101, 100201], lineup_ranks: [2], best_rank: 19 }
    };

    const result = replaySummary({ row: { ...row, summary }, outcomes: new Map() });

    expect(result.lineup.every((runner) => runner.rank == null)).toBe(true);
    expect(result.ownerBest).toBeUndefined();
  });

  it('shows a winner and clock only for single-race Team Trials recordings', () => {
    const trials = { ...row, race_kind: 'team_stadium', cm_id: null };
    const overview = {
      rounds: 1,
      lineup_ranks: [2],
      best_rank: 2,
      lineup_card_ids: [100101],
      winner_card_id: 100601,
      average_finish_ms: 91000
    };
    const single = replaySummary({ outcomes, row: { ...trials, summary: { overview } } });
    const bundle = replaySummary({
      outcomes,
      row: { ...trials, summary: { overview: { ...overview, rounds: 5 } } }
    });

    expect(single).toMatchObject({ winner: 100601, averageFinishMs: 91000 });
    expect(single.ownerBest).toEqual({ rank: 2, card: 100101 });
    expect(bundle.lineup).toEqual([{ card: 100101, rank: undefined }]);
    expect(bundle.ownerBest).toBeUndefined();
    expect(bundle.winner).toBeUndefined();
    expect(bundle.averageFinishMs).toBeUndefined();
  });

  it('does not infer a clock from a margin or show malformed runner IDs', () => {
    const overview = {
      lineup_card_ids: [null, 100201, -2, '100101'],
      winner_card_id: [],
      average_finish_ms: 0,
      margin_ms: 125
    };
    const result = replaySummary({ outcomes: new Map(), row: { ...row, summary: { overview } } });

    expect(result.lineup).toEqual([{ card: 100201, rank: undefined }]);
    expect(result.winner).toBeUndefined();
    expect(result.averageFinishMs).toBeUndefined();
  });
});
