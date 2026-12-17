import { assert, describe, expect, it } from 'vitest';
import { makeDemoRaces } from '../../demo-races';
import { buildSessionTeamContext, scopeToTeamFocus } from '../team/session-team-focus';
import {
  buildUmaRecords,
  largestSwing,
  median,
  moodCounts,
  recoveryScenarios,
  runConditions,
  shareOf,
  splitBy,
  spotStruggleAnalysis,
  survivedRun,
  type UmaRun
} from './session-uma-records';

const races = makeDemoRaces(12);
const context = buildSessionTeamContext(races);
const scope = scopeToTeamFocus(context, context.defaultSelection);
const condition = (id: string, tolerance = 0) =>
  runConditions(tolerance).find((item) => item.id === id)!;

function run(finishOrder: number, changes: Partial<UmaRun> = {}): UmaRun {
  return {
    raceIndex: 0,
    fileName: 'race.json',
    runner: races[0]!.runners[0]!,
    finishOrder,
    rushed: false,
    dueled: false,
    spotStruggle: false,
    dodgingDangerEarly: false,
    hpEvents: [],
    ...changes
  };
}

describe('focused Uma records', () => {
  it('groups focused runners by build and preserves every run', () => {
    const records = buildUmaRecords(scope.races);
    const totalFocused = scope.races.reduce((sum, race) => sum + race.focusedRunners.length, 0);
    const recordedRuns = records.reduce((sum, record) => sum + record.runs.length, 0);

    expect(recordedRuns).toBe(totalFocused);
    expect(records[0]!.runs.length).toBeGreaterThanOrEqual(records.at(-1)!.runs.length);
  });

  it('separates different stat builds of the same character into distinct rows', () => {
    const base = races[0]!;
    const runnerA = base.runners[0]!;
    const runnerB = {
      ...runnerA,
      stats: { ...runnerA.stats, stamina: (runnerA.stats.stamina ?? 800) + 150 }
    };

    const records = buildUmaRecords([
      { raceIndex: 0, capture: base, focusedRunners: [runnerA] },
      { raceIndex: 1, capture: base, focusedRunners: [runnerB] }
    ]);

    expect(records).toHaveLength(2);
  });

  it('evaluates HP survival with a configurable finish distance tolerance', () => {
    const diedLate = run(2, { finishHp: 0, exhaustedBeforeFinish: 25 });
    const diedEarly = run(6, { finishHp: 0, exhaustedBeforeFinish: 180 });
    const finishedWithHp = run(1, { finishHp: 120 });

    expect(survivedRun(diedLate, 0)).toBe(false);
    expect(survivedRun(diedLate, 30)).toBe(true);
    expect(survivedRun(diedEarly, 30)).toBe(false);
    expect(survivedRun(finishedWithHp, 0)).toBe(true);
  });

  it('groups recovery scenarios by pre-late vs late timing and optional debuff splits', () => {
    const runs = [
      run(1, {
        spurt: 'full',
        finishHp: 150,
        hpEvents: [
          { skillId: 200006, name: 'Swinging Maestro', timing: 'pre-late', kind: 'recovery' }
        ]
      }),
      run(3, {
        spurt: 'short',
        finishHp: 20,
        rushed: true,
        hpEvents: [
          { skillId: 200006, name: 'Swinging Maestro', timing: 'pre-late', kind: 'recovery' }
        ]
      }),
      run(5, {
        spurt: 'short',
        finishHp: 0,
        exhaustedBeforeFinish: 80,
        hpEvents: [{ skillId: 200001, name: 'Corner Recovery ○', timing: 'late', kind: 'recovery' }]
      })
    ];

    const split = recoveryScenarios(runs);
    expect(split).toHaveLength(3);
    const rushedRow = split.find((row) => row.rushed);
    expect(rushedRow).toMatchObject({
      recoveryLabel: 'Swinging Maestro (pre-late)',
      drains: 0,
      rushed: true
    });
    expect(rushedRow?.label).toContain('Rushed');

    const grouped = recoveryScenarios(runs, { includeDebuffs: false });
    expect(grouped).toHaveLength(2);
    expect(grouped[0]).toMatchObject({
      label: 'Swinging Maestro (pre-late)',
      runs: 2,
      wins: 1,
      winRate: 50,
      fullSpurtRate: 50,
      survivalRate: 100
    });
    expect(grouped[1]).toMatchObject({
      label: 'Corner Recovery ○ (late)',
      runs: 1,
      survivalRate: 0
    });
  });

  it('names scenarios by how many recoveries fired, keeping the skill mixes as detail', () => {
    const recovery = (name: string, timing: 'pre-late' | 'late') =>
      ({ skillId: 1, name, timing, kind: 'recovery' }) as const;

    const runs = [
      run(1, { hpEvents: [recovery('Gourmand', 'pre-late'), recovery('Shake It Out', 'late')] }),
      run(2, { hpEvents: [recovery('Triple 7s', 'pre-late'), recovery('Shake It Out', 'late')] }),
      run(2, { hpEvents: [recovery('Triple 7s', 'pre-late'), recovery('Shake It Out', 'late')] }),
      run(4, { hpEvents: [recovery('Gourmand', 'pre-late'), recovery('Triple 7s', 'pre-late')] }),
      run(6)
    ];

    const byCount = recoveryScenarios(runs, { includeDebuffs: false, naming: 'count' });

    expect(byCount.map((row) => [row.recoveryLabel, row.runs])).toEqual([
      ['2 recoveries (1 late)', 3],
      ['2 recoveries', 1],
      ['No recoveries', 1]
    ]);
    expect(byCount[0]!.detail).toBe(
      '2 races: Triple 7s (pre-late), Shake It Out (late)\n' +
        '1 race: Gourmand (pre-late), Shake It Out (late)'
    );
  });

  it('sums spot struggle spans and keeps event-only triggers without inventing a time', () => {
    const [base] = races;
    assert.isDefined(base);

    const focusedRunners = base.runners.slice(0, 1);
    const spans = [
      { startTime: 7, endTime: 9, mask: 64 },
      { startTime: 9, endTime: 11, mask: 0 },
      { startTime: 11, endTime: 12.5, mask: 64 }
    ];
    const measured = {
      ...base,
      events: [],
      detailed: {
        engineBuild: 'test',
        seed: 1,
        replay: { data: '' },
        annotations: {
          schemaVersion: 7,
          flags: { spotStruggle: 64 },
          horses: [{ horseIndex: 0, spans }]
        }
      }
    };
    const eventOnly = { ...base, events: [{ frameTime: 7, type: 4, params: [0] }] };

    const [record] = buildUmaRecords([
      { raceIndex: 0, capture: measured, focusedRunners },
      { raceIndex: 1, capture: eventOnly, focusedRunners }
    ]);

    expect(record?.runs[0]).toMatchObject({ spotStruggle: true, spotStruggleSeconds: 3.5 });
    expect(record?.runs[1]?.spotStruggle).toBe(true);
    expect(record?.runs[1]?.spotStruggleSeconds).toBeUndefined();
  });

  it('splits spot struggle analysis by early Dodging Danger when learned', () => {
    const runs = [
      run(1, { spotStruggle: true, dodgingDangerEarly: true }),
      run(2, { spotStruggle: false, dodgingDangerEarly: true }),
      run(5, { spotStruggle: true, dodgingDangerEarly: false }),
      run(3, { spotStruggle: false, dodgingDangerEarly: false })
    ];

    const rows = spotStruggleAnalysis(runs, true);
    expect(rows.map((row) => row.id)).toEqual(['overall', 'dodging-yes', 'dodging-no']);
    expect(rows[0]!.rate).toBe(50);
    expect(rows[1]!.winWith?.rate).toBe(100);
    expect(rows[2]!.winWith?.rate).toBe(0);
  });

  it('computes condition splits, swings, moods and medians', () => {
    const dueling = Array.from({ length: 4 }, () =>
      run(1, { dueled: true, mood: 5, finishTime: 120 })
    );
    const quiet = Array.from({ length: 4 }, (_, index) =>
      run(index ? 5 : 1, { mood: 3, finishTime: 122 + index })
    );
    const all = [...dueling, ...quiet];

    expect(splitBy(all, condition('dueled'))).toEqual({
      with: { runs: 4, wins: 4 },
      without: { runs: 4, wins: 1 }
    });
    expect(shareOf(all, condition('dueled'))?.rate).toBe(50);
    expect(largestSwing(all, 4)?.condition.id).toBe('dueled');
    expect(moodCounts(all)).toEqual([
      { mood: 5, count: 4 },
      { mood: 3, count: 4 }
    ]);
    expect(median([125, 120, 122])).toBe(122);
    expect(median([120, 122, 124, 126])).toBe(123);
  });
});
