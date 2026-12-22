import fixture from '../../../../tests/fixtures/resources/training_catalog.json';
import { readTrainingCatalog } from '@/lib/game-data/training-catalog';
import { describe, expect, it } from 'vitest';
import { analyzeTrainingRun } from '../training-analysis';
import {
  alignDecks,
  leadChanges,
  groupGains,
  compareTurns,
  biggestSwing,
  valueAt
} from './compare';
import { exampleRun } from './example';
import { logKey, parseLogKey, comparisonPath } from './log-repository';

function report(turns: unknown[]) {
  return analyzeTrainingRun({ ...exampleRun('a'), turn_log: { turns } }, null);
}

function snapshot(turn: number, speed: number, action?: string) {
  return { turn, action, stats: [speed, 40, 40, 40, 40] };
}

it('lines up shared supports despite slot and limit break changes', () => {
  const a = [
    { id: 1, lb: 2 },
    { id: 2, lb: 4 },
    { id: 3, lb: 1 }
  ];
  const b = [
    { id: 3, lb: 4 },
    { id: 4, lb: null },
    { id: 1, lb: 2 }
  ];

  const aligned = alignDecks(a, b);

  expect(aligned.shared).toBe(2);
  expect(aligned.a).toEqual([a[0], a[2], a[1]]);
  expect(aligned.b).toEqual([b[2], b[0], b[1]]);
  expect(alignDecks(a, [])).toEqual({ a, b: [], shared: 0 });
});

describe('Training decisions', () => {
  it('attaches gains to the choice before a change, even if the other run started stronger', () => {
    const a = report([snapshot(1, 90, 'speed'), snapshot(2, 120, 'wit'), snapshot(3, 120, 'rest')]);
    const b = report([
      snapshot(1, 150, 'speed'),
      snapshot(2, 162, 'speed'),
      snapshot(3, 200, 'rest')
    ]);

    const rows = compareTurns(a, b);

    expect(rows[0]?.different).toBe(false);
    expect(rows[0]?.a.gain('Speed')).toBe(30);
    expect(rows[0]?.swing).toBe(18);
    expect(rows.find((row) => row.different)?.turn).toBe(2);
    expect(biggestSwing(rows)).toMatchObject({ turn: 2, swing: -38 });
    expect(rows[2]?.swing).toBeNull();
  });

  it('aligns by turn, keeping the latest duplicate without bridging missing turns', () => {
    const a = report([snapshot(1, 80), snapshot(3, 100), snapshot(3, 190), snapshot(4, 200)]);
    const b = report([snapshot(2, 80), snapshot(3, 110, 'rest')]);

    const rows = compareTurns(a, b);

    expect(rows.map((row) => row.turn)).toEqual([1, 2, 3, 4]);
    expect(rows[0]?.a.action).toBeNull();
    expect(rows[0]?.a.gain('Stats')).toBeNull();
    expect(rows[1]?.different).toBe(false);
    expect(rows[2]?.a.row?.inferred).toBe(true);
    expect(rows[2]?.a.gain('Stats')).toBe(10);
    expect(rows[2]?.different).toBe(true);
    expect(biggestSwing(rows)).toBeUndefined();
  });

  it('does not replace missing stats, SP, or energy with zero or a default', () => {
    const a = report([
      { turn: 1, energy: 0, skill_points: 0 },
      { ...snapshot(2, 30), energy: 18, skill_points: 4 }
    ]);
    const b = report([snapshot(1, 30), snapshot(2, 50)]);

    const [first] = compareTurns(a, b);

    expect(valueAt(first?.a.row, 'Energy')).toBe(0);
    expect(first?.a.gain('Energy')).toBe(18);
    expect(first?.a.gain('SP')).toBe(4);
    expect(first?.b.gain('SP')).toBeNull();
    expect(first?.a.gain('Stats')).toBeNull();
    expect(first?.a.action).toBeNull();
    expect(first?.different).toBe(false);
  });

  it('groups only measured gains by the decision and year of the starting turn', () => {
    const a = report([
      snapshot(24, 80, 'speed'),
      snapshot(25, 92, 'rest'),
      snapshot(27, 98, 'power')
    ]);
    const b = report([snapshot(24, 50, 'rest'), snapshot(25, 50, 'race')]);
    const rows = compareTurns(a, b);

    const byChoice = groupGains(rows, 'choice');
    const byYear = groupGains(rows, 'phase');

    expect(byChoice.map((row) => row.name)).toEqual(['Speed', 'Rest']);
    expect(byChoice[0]?.runs[0]?.values.get('Speed')).toBe(12);
    expect(byChoice[1]?.runs[0]?.total).toBeNull();
    expect(byChoice[1]?.runs[1]?.total).toBe(0);
    expect(byYear).toMatchObject([
      {
        name: 'Junior',
        runs: [
          { count: 1, total: 12 },
          { count: 1, total: 0 }
        ]
      }
    ]);
  });

  it('counts shared training once for each participating support and ignores unchosen options', () => {
    const option = { facility: 0, partners: [{ chara_id: 1 }, { chara_id: 1 }, { chara_id: 2 }] };
    const other = { facility: 1, partners: [{ chara_id: 3 }] };
    const run = report([
      { ...snapshot(1, 80, 'speed'), facilities: [option, other] },
      snapshot(2, 100)
    ]);

    const groups = groupGains(compareTurns(run, report([])), 'support');

    expect(groups.map((g) => g.name)).toEqual([30028, 30010]);
    expect(groups[0]?.runs[0]).toMatchObject({ total: 20, count: 1 });
  });

  it('includes learned skills from compact training records', () => {
    const run = report([{ ...snapshot(1, 100), skills: [{ skill_id: 200012, level: 2 }, null] }]);

    expect(run.learnedSkills).toEqual([{ skillId: 200012, level: 2 }]);
  });

  it('ties the example to the report parser and keeps swap direction consistent', () => {
    const training = readTrainingCatalog(fixture);
    const left = analyzeTrainingRun(exampleRun('a', training.global), null, undefined, training);
    const right = analyzeTrainingRun(exampleRun('b', training.global), null, undefined, training);

    const rows = compareTurns(left, right);

    expect(rows).toHaveLength(72);
    expect(rows.find((row) => row.different)?.turn).toBe(9);
    expect(biggestSwing(rows)).toMatchObject({ turn: 37, swing: 79 });
    expect(biggestSwing(compareTurns(right, left))?.swing).toBe(-79);
  });
});

describe('Report links', () => {
  it('uses typed references and rejects malformed or unrelated targets', () => {
    const target = { kind: 'owner', account: '123', run: 'abc-def' } as const;

    expect(parseLogKey(logKey(target))).toEqual(target);
    expect(comparisonPath(undefined, 'public.valid_key')).toBe('/training?b=public.valid_key');
    expect(parseLogKey('mine.x.run')).toBeNull();
    expect(parseLogKey('public.a/b')).toBeNull();
    expect(parseLogKey('example.c')).toBeNull();
  });
});
it('attributes a lead change to the action and skips gaps', () => {
  const a = report([snapshot(1, 90), snapshot(2, 120), snapshot(4, 180)]);
  const b = report([snapshot(1, 100), snapshot(2, 110), snapshot(4, 190)]);
  const rows = compareTurns(a, b);
  expect(leadChanges(rows).map((r) => r.turn)).toEqual([1]);
  expect(rows[0]).toMatchObject({ lead: -10, swing: 20, after: 10 });
  expect(rows[1]?.after).toBeNull();
});
