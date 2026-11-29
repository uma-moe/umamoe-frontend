import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import {
  raceRunnerKey,
  type MultiRaceAnalysis,
  type MultiRaceCharacterStats
} from '@/lib/race/multi-race-analysis';
import { rate, score } from '../analysis-view';

/**
 * Rates from fewer appearances than this move by 20 points or more on a single result,
 * so the views mark them instead of presenting them as findings.
 */
export const SMALL_SAMPLE = 5;

export const FRONT_RUNNER = 1;
export const RUNAWAY = 5;

/** Win rates, in percent, that every Uma and every team would share if all were equally strong. */
export interface SessionBaseline {
  uma: number;
  team?: number;
}

export interface PlayerRecord {
  /** Races with at least one of the player's runners. */
  races: number;
  /** Races one of the player's runners won. */
  wins: number;
  /** Races where the player's best runner finished in the top three. */
  podiums: number;
}

export interface StyleShare {
  style: number;
  entries: number;
  wins: number;
  fieldShare: number;
  winShare: number;
}

export interface RaceSummary {
  /** Original index into the session's `captures` array for replay navigation. */
  race: number;
  winner: RaceRunner;
  time: number;
  /** Seconds between the winner and the runner-up. */
  margin?: number;
  /** The best finish among the focused team's runners, when identified. */
  playerBest?: number;
}

/** An opposing Uma that finished ahead of every other opponent in a race. */
export interface OpponentRecord {
  key: string;
  name: string;
  cardId?: number;
  races: number;
  wins: number;
  finishTotal: number;
}

export interface ScoreAverages {
  player?: number;
  opponents?: number;
  bestOpponents?: number;
  opponentSamples: number;
  bestOpponentSamples: number;
}

/** How many runners of each running style shared a room, how often that mix came up and which style won it. */
export interface RoomComposition {
  key: string;
  counts: number[];
  races: number;
  wins: number[];
}

export function isSmallSample(appearances: number): boolean {
  return appearances < SMALL_SAMPLE;
}

export function sessionBaseline(analysis: MultiRaceAnalysis): SessionBaseline {
  const teamRaces = analysis.teams.reduce((total, team) => total + team.appearances, 0);

  return {
    uma: rate(analysis.races, analysis.entries.length),
    team: teamRaces ? rate(analysis.races, teamRaces) : undefined
  };
}

export function playerBestFinish(capture: ParsedRaceCapture): number | undefined {
  const finishes = capture.runners
    .filter((runner) => runner.isPlayer)
    .map((runner) => runner.result?.finishOrder)
    .filter((order): order is number => order !== undefined);

  return finishes.length ? Math.min(...finishes) : undefined;
}

export function playerRecord(captures: ParsedRaceCapture[]): PlayerRecord | undefined {
  const record: PlayerRecord = { races: 0, wins: 0, podiums: 0 };

  for (const capture of captures) {
    const best = playerBestFinish(capture);
    if (best === undefined) continue;

    record.races++;
    record.wins += Number(best === 1);
    record.podiums += Number(best <= 3);
  }

  return record.races ? record : undefined;
}

export function styleShares(analysis: MultiRaceAnalysis): StyleShare[] {
  return analysis.strategies
    .filter((row) => row.strategy > 0)
    .map((row) => ({
      style: row.strategy,
      entries: row.races,
      wins: row.wins,
      fieldShare: rate(row.races, analysis.entries.length),
      winShare: rate(row.wins, analysis.races)
    }));
}

/** The styles that won furthest above and below their share of the field, among styles with enough entries. */
export function styleStandouts(shares: StyleShare[]) {
  const gap = (row: StyleShare) => row.winShare - row.fieldShare;
  const ranked = shares
    .filter((row) => !isSmallSample(row.entries))
    .sort((a, b) => gap(b) - gap(a));
  const strongest = ranked[0];
  const weakest = ranked.at(-1);

  return {
    strongest: strongest && gap(strongest) > 0 ? strongest : undefined,
    weakest: weakest && weakest !== strongest && gap(weakest) < 0 ? weakest : undefined
  };
}

/** The best win rate among Umas entered often enough for the rate to mean something. */
export function standoutUma(analysis: MultiRaceAnalysis): MultiRaceCharacterStats | undefined {
  return analysis.characters
    .filter((uma) => uma.wins > 0 && !isSmallSample(uma.races))
    .sort((a, b) => rate(b.wins, b.races) - rate(a.wins, a.races) || b.races - a.races)[0];
}

export function raceSummaries(
  races: { raceIndex: number; capture: ParsedRaceCapture }[]
): RaceSummary[] {
  return races.flatMap(({ raceIndex, capture }) => {
    const winner = capture.runners.find((runner) => runner.result?.finishOrder === 1);
    const time = winner?.result?.finishTime;
    if (!winner || time === undefined) return [];

    const runnerUp = capture.runners.find((runner) => runner.result?.finishOrder === 2);
    const runnerUpTime = runnerUp?.result?.finishTime;

    return [
      {
        race: raceIndex,
        winner,
        time,
        margin: runnerUpTime === undefined ? undefined : runnerUpTime - time,
        playerBest: playerBestFinish(capture)
      }
    ];
  });
}

/** Hakuraku's "best placing opponent": in each race with player runners, the opponent that finished first among the rest. */
export function bestPlacingOpponents(captures: ParsedRaceCapture[]) {
  const opponents = new Map<string, OpponentRecord>();
  let races = 0;

  for (const capture of captures) {
    if (!capture.runners.some((runner) => runner.isPlayer)) continue;

    const best = capture.runners
      .filter((runner) => !runner.isPlayer && runner.result !== undefined)
      .sort((a, b) => (a.result?.finishOrder ?? 0) - (b.result?.finishOrder ?? 0))[0];
    const finish = best?.result?.finishOrder;
    if (!best || finish === undefined) continue;

    const key = raceRunnerKey(best);
    const record = opponents.get(key) ?? {
      key,
      name: best.name,
      cardId: best.cardId,
      races: 0,
      wins: 0,
      finishTotal: 0
    };

    races++;
    record.races++;
    record.wins += Number(finish === 1);
    record.finishTotal += finish;
    opponents.set(key, record);
  }

  return {
    races,
    rows: [...opponents.values()].sort((a, b) => b.races - a.races || b.wins - a.wins)
  };
}

function mean(values: number[]): number | undefined {
  return values.length
    ? values.reduce((total, value) => total + value, 0) / values.length
    : undefined;
}

/** Average training scores of the player's runners, their opponents and the best-placed opponent per race. */
export function scoreAverages(captures: ParsedRaceCapture[]): ScoreAverages {
  const player: number[] = [];
  const opponents: number[] = [];
  const bestOpponents: number[] = [];

  for (const capture of captures) {
    if (!capture.runners.some((runner) => runner.isPlayer)) continue;

    const rated = capture.runners.filter((runner) => score(runner) > 0);
    player.push(...rated.filter((runner) => runner.isPlayer).map(score));

    const rivals = rated
      .filter((runner) => !runner.isPlayer)
      .sort((a, b) => (a.result?.finishOrder ?? 99) - (b.result?.finishOrder ?? 99));
    opponents.push(...rivals.map(score));
    if (rivals[0]) bestOpponents.push(score(rivals[0]));
  }

  return {
    player: mean(player),
    opponents: mean(opponents),
    bestOpponents: mean(bestOpponents),
    opponentSamples: opponents.length,
    bestOpponentSamples: bestOpponents.length
  };
}

export function roomCompositions(
  captures: ParsedRaceCapture[],
  styles: number[]
): RoomComposition[] {
  const rooms = new Map<string, RoomComposition>();

  for (const capture of captures) {
    const counts = styles.map(
      (style) => capture.runners.filter((runner) => runner.result?.runningStyle === style).length
    );
    const key = counts.join('-');
    const room = rooms.get(key) ?? { key, counts, races: 0, wins: styles.map(() => 0) };
    const winnerStyle = capture.runners.find((runner) => runner.result?.finishOrder === 1)?.result
      ?.runningStyle;
    const winnerIndex = winnerStyle === undefined ? -1 : styles.indexOf(winnerStyle);

    room.races++;
    if (winnerIndex >= 0) room.wins[winnerIndex] = (room.wins[winnerIndex] ?? 0) + 1;
    rooms.set(key, room);
  }

  return [...rooms.values()].sort((a, b) => b.races - a.races || a.key.localeCompare(b.key));
}

/** Runners of each style in the average room, in the order of `styles`. */
export function averageRoom(rooms: RoomComposition[], styles: number[]): number[] {
  const races = rooms.reduce((total, room) => total + room.races, 0);

  return styles.map((_, index) =>
    races
      ? rooms.reduce((total, room) => total + (room.counts[index] ?? 0) * room.races, 0) / races
      : 0
  );
}

/** Races without a Front Runner or Runaway, where a Pace Chaser promotes to pacemaker. */
export function pacePromotionRooms(captures: ParsedRaceCapture[]): number {
  return captures.filter(
    (capture) =>
      !capture.runners.some(
        (runner) =>
          runner.result?.runningStyle === FRONT_RUNNER || runner.result?.runningStyle === RUNAWAY
      )
  ).length;
}

/** How often each running style was used by one Uma, most used first. */
export function umaStyleMix(analysis: MultiRaceAnalysis) {
  const mix = new Map<string, Map<number, number>>();
  for (const entry of analysis.entries) {
    const styles = mix.get(entry.charaKey) ?? new Map<number, number>();
    styles.set(entry.strategy, (styles.get(entry.strategy) ?? 0) + 1);
    mix.set(entry.charaKey, styles);
  }

  return new Map(
    [...mix].map(([key, styles]) => [
      key,
      [...styles]
        .map(([strategy, entries]) => ({ strategy, entries }))
        .sort((a, b) => b.entries - a.entries)
    ])
  );
}

export const formatRate = (value: number): string => value.toFixed(1) + '%';

/** How many times the neutral rate a rate is, so "1.6×" reads the same for styles and Umas. */
export function timesNeutral(value: number, neutral: number): number | undefined {
  return neutral > 0 ? value / neutral : undefined;
}
