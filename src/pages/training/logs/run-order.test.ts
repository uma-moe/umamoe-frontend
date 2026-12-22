import { expect, it } from 'vitest';
import { summarizeLog } from './log-repository';
import { orderedRuns } from './run-order';

function run(reference: string, fields: Record<string, unknown>) {
  return summarizeLog({ reference, scenario_id: 1, turn_count: 72, ...fields }, { kind: 'public' });
}

const data = {
  catalog: { characters: new Map(), skills: new Map(), supports: new Map() },
  scores: {
    scenario(id: number) {
      const anchors = [10, 25, 50, 75, 90, 95, 99].map((value) => value * id * 100);
      return { status: 'ready', scenario: { id, runs: 80, rating: { anchors }, turns: new Map() } };
    }
  }
};

it('sorts log scores by scenario percentile with unfinished runs last', () => {
  const abandoned = run('abandoned', { status: 'abandoned', rank_score: 20000 });
  const highRating = run('high-rating', { scenario_id: 2, rank_score: 10000 });
  const highPercentile = run('high-percentile', { rank_score: 9000 });
  const aboveRange = run('above', { rank_score: 10001 });
  const belowRange = run('below', { rank_score: 900 });
  const rows = [abandoned, belowRange, highRating, aboveRange, highPercentile];

  const ordered = orderedRuns(rows, { column: 'Log score', direction: 'descending' }, data);

  expect(ordered).toEqual([aboveRange, highPercentile, highRating, belowRange, abandoned]);
});

it('groups identical support lineups regardless of slot order without reordering cards', () => {
  const first = run('first', { deck: [3, 1] });
  const other = run('other', { deck: [1, 4] });
  const same = run('same', { deck: [1, 3] });

  const ordered = orderedRuns(
    [first, other, same],
    { column: 'Support deck', direction: 'ascending' },
    data
  );

  expect(ordered).toEqual([first, same, other]);
  expect(first.deck.map((card) => card.id)).toEqual([3, 1]);
});

it('orders dates by instant and leaves invalid and missing dates at the end', () => {
  const later = run('later', { completed_at: '2026-03-05T23:00:00Z' });
  const earlier = run('earlier', { completed_at: '2026-03-06T00:10:00+02:00' });
  const unknown = run('unknown', { completed_at: 'unknown' });
  const missing = run('missing', {});

  const ordered = orderedRuns(
    [unknown, later, missing, earlier],
    { column: 'Completed', direction: 'ascending' },
    data
  );

  expect(ordered).toEqual([earlier, later, unknown, missing]);
});
