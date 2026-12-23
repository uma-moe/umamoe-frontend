import { describe, expect, it } from 'vitest';
import { bestRunSearch, readBoardFilters } from '@/pages/rankings/records/record-boards';
import { summarizeLog } from './log-repository';
import { rankedLog } from './ranked-logs';

describe('ranked training logs', () => {
  const filters = readBoardFilters('?region=all');
  const winner = {
    position: 1,
    total: 48,
    account_id: '12345',
    name: 'Haru',
    share_id: 'race-1',
    full_log: true,
    region: 'jp',
    score: 20000,
    scenario_id: 5,
    card_id: 101101,
    talent_level: 3,
    turn_count: 72,
    completed_at: '2026-03-01',
    final_stats: [1200, 905, 1250, 402, 1101],
    final_skill_ids: [10001, 10002],
    deck: [{ support_card_id: 30028, limit_break_count: 0 }]
  };

  it('uses the normal public run fields and the individual region for analytics', () => {
    const ordinary = summarizeLog(
      { ...winner, reference: winner.share_id, rank_score: winner.score, has_turn_log: true },
      { kind: 'public' }
    );
    const ranked = rankedLog(winner, 0, filters);

    expect(ranked).toMatchObject(ordinary);
    expect(ranked.deck).toEqual([{ id: 30028, lb: 0 }]);
    expect(ranked.potentialLevel).toBe(3);
    expect(ranked.ranking?.analytics).toContain('region=jp');
    expect(ranked.ranking?.rank).toBe(1);
  });

  it('keeps build, date and account details out of anonymous entries, including ties', () => {
    const unclaimed = { ...winner, account_id: null };
    const first = rankedLog(unclaimed, 0, filters);
    const second = rankedLog(unclaimed, 1, filters);

    expect(first).toMatchObject({
      name: null,
      score: 20000,
      turns: null,
      date: null,
      href: null,
      skillIds: null,
      stats: null,
      deck: [],
      hasTurnLog: false,
      trainerAccount: undefined,
      ranking: { analytics: null, rank: 1 }
    });
    expect(first.potentialLevel).toBeUndefined();
    expect(first.key).not.toBe(second.key);
  });

  it('retains shared summary stats without revealing private skills', () => {
    const summary = rankedLog({ ...winner, full_log: false }, 0, filters);

    expect(summary.stats).toEqual(winner.final_stats);
    expect(summary.href).toBe('/run/race-1');
    expect(summary.hasTurnLog).toBe(false);
    expect(summary.skillIds).toBeNull();
    expect(summary.potentialLevel).toBeUndefined();
  });

  it.each([undefined, null, 0, 6, 3.5, '3'])('ignores invalid Potential %s', (talent_level) => {
    const row = rankedLog({ ...winner, talent_level }, 0, filters);

    expect(row.potentialLevel).toBeUndefined();
  });

  it('retains all regions, newest order and support filters in ranking links', () => {
    const selection = readBoardFilters(
      '?region=all&order=recent&support=30028&mode=independent&card=101101&scenario=5&page=3'
    );
    const link = bestRunSearch(selection, selection.page);
    expect(readBoardFilters(link)).toEqual(selection);
  });
});
