import { it, expect } from 'vitest';
import fixture from '../../../../tests/fixtures/resources/training_catalog.json';
import { readTrainingCatalog } from '@/lib/game-data/training-catalog';
import { exampleRun } from '@/pages/training/logs/example';
import { aggregateTrainingLuck, careerLuck, summarizeRuns, type CareerLuck } from './career-luck';

const training = readTrainingCatalog(fixture);
const catalog = { training, types: new Map<number, number>() };

it('uses the same Grandmasters and training opportunities as the career report', () => {
  const run = exampleRun('gm', training.global);
  const result = careerLuck(run, catalog);
  expect(result.get('Byerley Turk ties')).toMatchObject({ hits: 2, attempts: 3, expected: 1.5 });
  expect(result.get('Byerley Turk shards')?.attempts).toBeGreaterThan(0);
  expect(result.get('Friendship')?.attempts).toBeGreaterThan(0);
  expect(result.get('Failures')?.expected).toBeGreaterThan(0);
  expect(result.get('Hint offers')?.expected).toBeNull();
  expect(result.get('On-stat hints')?.attempts).toBeGreaterThan(0);
  for (const entry of result.values()) {
    if (entry.expected === null) continue;
    expect(entry.trials).toHaveLength(entry.attempts);
    expect(entry.trials.filter((roll) => roll.hit)).toHaveLength(entry.hits);
    expect(entry.trials.reduce((sum, t) => sum + t.chance, 0)).toBeCloseTo(entry.expected);
  }
});

it('does not count missing hint arrays or missing turn logs as bad luck', () => {
  const run = exampleRun('gm', training.global);
  const facilities = Array.from({ length: 5 }, (_, facility) => ({ facility, partners: [] }));
  const snapshot = {
    ...run,
    scenario_id: 1,
    turn_log: { turns: [{ turn: 1, action: 'speed', facilities }] }
  };
  const measured = careerLuck(snapshot, catalog);
  expect(measured.has('Hint offers')).toBe(false);
  expect(measured.has('On-stat hints')).toBe(false);
  expect(careerLuck({ ...run, turn_log: null }, catalog).size).toBe(0);
});

it('pools opportunities for only the selected logs, stat and scenario', () => {
  const miss = { turn: 1, chance: 0.25, hit: false };
  const hit = { turn: 2, chance: 0.5, hit: true };
  const first: CareerLuck = new Map([
    [
      'Preferred Speed',
      {
        trials: [miss, { ...miss, turn: 2 }],
        hits: 0,
        attempts: 2,
        expected: 0.5,
        percentile: 0.25
      }
    ],
    [
      'Preferred Wit',
      {
        trials: [{ ...miss, chance: 0.2 }, hit],
        hits: 1,
        attempts: 2,
        expected: 0.7,
        percentile: 0.8
      }
    ]
  ]);
  const second: CareerLuck = new Map([
    [
      'Preferred Speed',
      {
        trials: [miss, hit, { ...hit, turn: 3, chance: 0.25 }],
        hits: 2,
        attempts: 3,
        expected: 1,
        percentile: 0.85
      }
    ],
    ['Byerley Turk ties', { trials: [hit], hits: 1, attempts: 1, expected: 0.5, percentile: 0.75 }]
  ]);
  const data = new Map([
    ['a', first],
    ['b', second],
    ['older', first]
  ]);
  const rows = summarizeRuns(data, ['a', 'missing', 'b'], 'Speed');
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    metric: 'Preferred Speed',
    median: 0.55,
    hits: 2,
    attempts: 5,
    expected: 1.5,
    best: { id: 'b' },
    worst: { id: 'a' }
  });
  expect(rows[1]?.points).toHaveLength(1);
});

it('counts available Unity boards even when no spirit training is offered', () => {
  const run = exampleRun('a', training.global);
  const facilities = Array.from({ length: 5 }, (_, facility) => ({ facility, partners: [] }));
  const turns = [1, 2].map((turn) => ({
    turn,
    action: 'speed',
    facilities,
    team_data_set: {
      command_info_array: [
        {
          command_id: 101,
          guide_event_partner_array: turn === 1 ? [1] : [],
          soul_event_partner_array: []
        }
      ]
    }
  }));
  const metrics = careerLuck({ ...run, scenario_id: 2, turn_log: { turns } }, catalog);
  expect(metrics.get('Spirit training')).toMatchObject({ hits: 1, attempts: 2, expected: null });
  expect(metrics.get('Spirit bursts')).toMatchObject({ trials: null, hits: 0, attempts: 2 });
});

it('averages observed careers without counting overlapping luck measures twice', () => {
  const reading = (percentile: number) => ({
    hits: 1,
    attempts: 1,
    expected: 0.5,
    percentile,
    trials: [{ turn: 1, chance: 0.5, hit: true }]
  });
  const logs = new Map<string, CareerLuck>([
    [
      'a',
      new Map([
        ['Friendship', reading(0.8)],
        ['Stacked friendship', reading(1)],
        ['Failures', reading(0.6)]
      ])
    ],
    ['b', new Map([['On specialty', reading(0.1)]])],
    ['c', new Map([['Off specialty', reading(0.5)]])]
  ]);
  const aggregate = aggregateTrainingLuck(logs, ['missing', 'a', 'b', 'c']);
  expect(aggregate?.average).toBeCloseTo(40);
  expect(aggregate?.above).toBe(1);
  expect(aggregate?.best.id).toBe('a');
  expect(aggregate?.best.breakdown).toEqual([
    { name: 'Friendship', percentile: 0.8, hits: 1, expected: 0.5 },
    { name: 'Failures', percentile: 0.6, hits: 1, expected: 0.5 }
  ]);
  expect(aggregate?.worst.id).toBe('b');
  expect(aggregateTrainingLuck(logs, ['missing', 'c'])).toBeNull();
});
