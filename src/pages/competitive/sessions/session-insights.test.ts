import { describe, expect, it } from 'vitest';
import { analyzeMultiRace } from '@/lib/race/multi-race-analysis';
import { makeDemoRaces } from '../demo-races';
import { kpiText, opponentScoreKpi, playerKpi, styleKpi, umaKpi } from './session-kpis';
import {
  averageRoom,
  bestPlacingOpponents,
  FRONT_RUNNER,
  pacePromotionRooms,
  playerRecord,
  raceSummaries,
  roomCompositions,
  RUNAWAY,
  scoreAverages,
  sessionBaseline,
  SMALL_SAMPLE,
  standoutUma,
  styleShares,
  styleStandouts,
  type StyleShare
} from './session-insights';

const races = makeDemoRaces(24);
const analysis = analyzeMultiRace(races);

function share(style: number, entries: number, fieldShare: number, winShare: number): StyleShare {
  return { style, entries, wins: 0, fieldShare, winShare };
}

describe('session baselines and player summaries', () => {
  it('derives the neutral Uma and team rates from nine-runner, three-team rooms', () => {
    const baseline = sessionBaseline(analysis);

    expect(baseline.uma).toBeCloseTo(100 / 9);
    expect(baseline.team).toBeCloseTo(100 / 3);
  });

  it('counts the races the player runners won and placed in', () => {
    const expectedWins = races.filter((capture) =>
      capture.runners.some((runner) => runner.isPlayer && runner.result?.finishOrder === 1)
    ).length;

    const record = playerRecord(races);

    expect(record?.races).toBe(24);
    expect(record?.wins).toBe(expectedWins);
    expect(record?.podiums).toBeGreaterThanOrEqual(expectedWins);
  });

  it('lists race summaries with original race index, margin and player best finish', () => {
    const summaries = raceSummaries(races.map((capture, raceIndex) => ({ raceIndex, capture })));
    const first = summaries[0]!;
    const runnerUp = races[0]!.runners.find((runner) => runner.result?.finishOrder === 2)!;

    expect(first.race).toBe(0);
    expect(first.winner.result?.finishOrder).toBe(1);
    expect(first.margin).toBeCloseTo(runnerUp.result!.finishTime - first.time);
    expect(first.playerBest).toBe(
      Math.min(
        ...races[0]!.runners
          .filter((runner) => runner.isPlayer)
          .map((runner) => runner.result!.finishOrder)
      )
    );
  });
});

describe('field standouts, rooms and opponent metrics', () => {
  it('picks styles furthest above and below field share while ignoring small samples', () => {
    const shares = [
      share(1, 40, 25, 10),
      share(2, 60, 30, 30),
      share(3, 50, 30, 50),
      share(4, SMALL_SAMPLE - 1, 2, 40)
    ];

    const { strongest, weakest } = styleStandouts(shares);

    expect(strongest?.style).toBe(3);
    expect(weakest?.style).toBe(1);
  });

  it('never leads with an Uma entered fewer than the small-sample threshold', () => {
    const lucky = { ...analysis.characters[0]!, key: 'lucky', races: SMALL_SAMPLE - 1, wins: 4 };
    const standout = standoutUma({ ...analysis, characters: [...analysis.characters, lucky] });

    expect(standout?.key).not.toBe('lucky');
  });

  it('counts pace promotion rooms only when neither Front Runner nor Runaway is present', () => {
    const sample = races[0]!;
    const withFront = {
      ...sample,
      runners: sample.runners.map((runner, index) => ({
        ...runner,
        result: { ...runner.result!, runningStyle: index === 0 ? FRONT_RUNNER : 2 }
      }))
    };
    const withRunaway = {
      ...sample,
      runners: sample.runners.map((runner, index) => ({
        ...runner,
        result: { ...runner.result!, runningStyle: index === 0 ? RUNAWAY : 2 }
      }))
    };
    const paceOnly = {
      ...sample,
      runners: sample.runners.map((runner) => ({
        ...runner,
        result: { ...runner.result!, runningStyle: 2 }
      }))
    };

    expect(pacePromotionRooms([withFront, withRunaway, paceOnly])).toBe(1);
  });

  it('aggregates room compositions, average room counts, best-placed opponents and score averages', () => {
    const styles = styleShares(analysis).map((row) => row.style);
    const rooms = roomCompositions(races, styles);
    const average = averageRoom(rooms, styles);
    const opponents = bestPlacingOpponents(races);
    const scores = scoreAverages(races);

    expect(rooms.reduce((sum, room) => sum + room.races, 0)).toBe(24);
    expect(average.reduce((sum, count) => sum + count, 0)).toBeCloseTo(9);
    expect(opponents.races).toBe(24);
    expect(opponents.rows.reduce((sum, row) => sum + row.races, 0)).toBe(24);
    expect(scores.opponents).toBeGreaterThan(0);
    expect(scores.bestOpponents).toBeGreaterThan(0);

    const kpi = opponentScoreKpi(scores);
    expect(kpi && kpiText(kpi)).toContain('Average opponent score');
    expect(kpiText(playerKpi(playerRecord(races)!, sessionBaseline(analysis)))).toContain('won');
    expect(kpiText(styleKpi(styleShares(analysis)[0]!, 'Best running style'))).toContain('wins');
    expect(
      kpiText(umaKpi(analysis.characters[0]!, sessionBaseline(analysis), 'Top Uma'))
    ).toContain('Top Uma');
  });
});
