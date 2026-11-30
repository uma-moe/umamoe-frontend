import { toneAgainst, type SessionKpi } from '@/pages/competitive/sessions/session-kpis';
import {
  SPURT_THRESHOLDS,
  STAMINA_THRESHOLDS,
  runnerOutcome,
  type RunnerOutcome
} from '../simulation-comparison';
import { reportMean } from '../simulation-report';
import { runnerBehaviour, type RunnerBehaviour } from '../telemetry/runner-behaviour';
import { simulatorResults, simulatorTeamResults } from '../../simulator-results';
import type { MonteCarloResult } from '../../simulator-repository';
import type { SimulatorUma } from '../../simulator-uma';

/** One runner's results over the batch, as the field table and its headline tiles read them. */
export interface FieldRow {
  source: number;
  wins: number;
  winRate: number;
  top3: number;
  /** Races finished in each place, first place first. */
  places: number[];
  averagePlace?: number;
  outcome: RunnerOutcome;
  /** Mean target speed of the last spurts she ran, in m/s. */
  spurtSpeed?: number;
  behaviour?: RunnerBehaviour;
  /** Seconds her typical finish is behind the fastest typical finish in the field. */
  secondsBehind: number;
}

/**
 * The mood a runner raced every sampled race in: the one she was entered with, unless the batch drew moods per race.
 * Undefined when her mood differed from race to race.
 */
export function runnerMood(
  result: MonteCarloResult,
  source: number,
  entered: number
): number | undefined {
  if (!result.moods?.length) return entered;

  const first = result.moods[0]?.[source];
  const sameEveryRace = result.moods.every((moods) => moods[source] === first);

  return sameEveryRace ? first : undefined;
}

/** Shares read as whole percent, with one decimal only where a whole number would hide a small share. */
export function formatShare(value: number): string {
  const whole = value >= 99.95 || value <= 0.05 || value >= 10;
  return (whole ? value.toFixed(0) : value.toFixed(1)) + '%';
}

/** Every runner of the batch, most wins first. */
export function fieldRows(result: MonteCarloResult, runners: number): FieldRow[] {
  const outcomes = Array.from({ length: runners }, (_, source) => runnerOutcome(result, source));
  const typicalFinishes = outcomes
    .filter((outcome) => outcome.finish.count > 0)
    .map((outcome) => outcome.finish.median);
  const fastest = typicalFinishes.length ? Math.min(...typicalFinishes) : 0;

  return simulatorResults(result, runners).map((standing) => {
    const outcome = outcomes[standing.source]!;
    const diagnostics = result.report?.runners.find(
      (row) => row.source_input_index === standing.source
    )?.diagnostics;

    return {
      source: standing.source,
      wins: standing.wins,
      winRate: standing.winRate,
      top3: standing.top3,
      places: standing.finishes,
      averagePlace: standing.place ?? undefined,
      outcome,
      spurtSpeed: reportMean((diagnostics ?? []).map((row) => row.spurt_target_speed_mps)),
      behaviour: runnerBehaviour(result, standing.source),
      secondsBehind: outcome.finish.count > 0 ? outcome.finish.median - fastest : 0
    };
  });
}

function againstEven(value: number, even: number): NonNullable<SessionKpi['comparison']> {
  const tone = toneAgainst(value, even);
  const direction = tone === 'even' ? 'about' : tone === 'over' ? 'above' : 'below';

  return { tone, text: direction + ' the even ' + formatShare(even) };
}

function favouriteKpi(row: FieldRow, uma: SimulatorUma, runs: number, runners: number): SessionKpi {
  return {
    id: 'favourite',
    label: 'Most wins',
    value: formatShare(row.winRate),
    subjects: [{ text: uma.name, cardId: uma.cardId }],
    comparison: againstEven(row.winRate, 100 / runners),
    detail: row.wins + ' of ' + runs + ' races, top 3 in ' + formatShare(row.top3)
  };
}

function rivalKpi(
  rival: FieldRow,
  favourite: FieldRow,
  umas: SimulatorUma[],
  result: MonteCarloResult
): SessionKpi {
  const aheadOfFavourite = result.finish_order.filter(
    (order) => order.indexOf(rival.source) < order.indexOf(favourite.source)
  ).length;

  return {
    id: 'rival',
    label: 'Closest rival',
    value: formatShare(rival.winRate),
    subjects: [{ text: umas[rival.source]!.name, cardId: umas[rival.source]!.cardId }],
    detail:
      'ahead of ' +
      umas[favourite.source]!.name +
      ' in ' +
      formatShare(result.runs ? (aheadOfFavourite / result.runs) * 100 : 0)
  };
}

function fieldShareKpi(options: {
  id: string;
  label: string;
  rates: number[];
  safe: number;
}): SessionKpi | undefined {
  const { id, label, rates, safe } = options;
  if (!rates.length) return undefined;

  const mean = rates.reduce((sum, rate) => sum + rate, 0) / rates.length;
  const reliable = rates.filter((rate) => rate >= safe).length;

  return {
    id,
    label,
    value: formatShare(mean),
    detail: reliable + ' of ' + rates.length + ' runners at ' + safe + '% or more'
  };
}

const present = (value: number | null): value is number => value !== null;

/** The strip holds one row of tiles. */
const MAX_TILES = 4;

/**
 * The batch's answer in one row of tiles. A field with teams leads with each team's win rate, as a Champions Meeting
 * room is won by the team; any other field leads with its favourite, her closest rival and how the field holds up.
 */
export function fieldKpis(options: {
  rows: FieldRow[];
  result: MonteCarloResult;
  umas: SimulatorUma[];
  teamLabel: (teamId: number, color?: string) => string;
  teamColor: (teamId: number) => string;
}): SessionKpi[] {
  const { rows, result, umas, teamLabel, teamColor } = options;
  const favourite = rows[0];
  if (!favourite) return [];

  const favouriteTile = favouriteKpi(favourite, umas[favourite.source]!, result.runs, rows.length);
  const teams = simulatorTeamResults(result, umas);

  if (teams.length > 1) {
    const teamTiles = teams.slice(0, MAX_TILES).map((team): SessionKpi => {
      const comparison = againstEven(team.winRate, 100 / teams.length);
      const ownColor = umas[team.sources[0]!]!.teamColor;

      return {
        id: 'team-' + team.id,
        label: teamLabel(team.id, ownColor) + ' won',
        value: formatShare(team.winRate),
        color: ownColor ?? teamColor(team.id),
        subjects: team.sources.map((source) => ({
          text: umas[source]!.name,
          cardId: umas[source]!.cardId,
          portraitOnly: true
        })),
        comparison,
        tone: comparison.tone,
        detail: team.wins + ' of ' + result.runs + ' races'
      };
    });

    return teamTiles.length < MAX_TILES ? [...teamTiles, favouriteTile] : teamTiles;
  }

  const rival = rows[1];
  const tiles = [
    favouriteTile,
    rival ? rivalKpi(rival, favourite, umas, result) : undefined,
    fieldShareKpi({
      id: 'full-spurt',
      label: 'Full last spurts',
      rates: rows.map((row) => row.outcome.fullSpurtRate).filter(present),
      safe: SPURT_THRESHOLDS.safe
    }),
    fieldShareKpi({
      id: 'hp-lasts',
      label: 'Finished with HP',
      rates: rows
        .map((row) => row.outcome.exhaustedRate)
        .filter(present)
        .map((exhausted) => 100 - exhausted),
      safe: STAMINA_THRESHOLDS.safe
    })
  ];

  return tiles.filter((tile) => tile !== undefined);
}
