import { reportMean } from '../simulation-report';
import type { MonteCarloResult } from '../../simulator-repository';

type TimedState = 'blocked_seconds' | 'rushed_seconds' | 'spot_struggle_seconds' | 'duel_seconds';

/** From this start delay a start counts as late, as the race results flag it. */
const LATE_START_SECONDS = 0.08;

/** How one runner's races play out besides speed and stamina, over every sampled race. */
export interface RunnerBehaviour {
  source: number;
  /** Mean start delay in seconds. */
  start?: number;
  /** Share of races she starts late in, in percent. */
  lateStarts: number;
  /** Mean place when the mid race and the late race start. */
  mid?: number;
  late?: number;
  /** Share of races with the state, in percent, and its mean length in those races. */
  blocked: number;
  blockedFor?: number;
  rushed: number;
  rushedFor?: number;
  /** Mean seconds in downhill mode. */
  downhill?: number;
  fights: number;
  duels: number;
  duelFor?: number;
}

export function runnerBehaviour(
  result: MonteCarloResult,
  source: number
): RunnerBehaviour | undefined {
  const diagnostics = result.report?.runners.find(
    (row) => row.source_input_index === source
  )?.diagnostics;

  if (!diagnostics?.length) return undefined;

  const shareWith = (key: TimedState) =>
    (diagnostics.filter((row) => row[key] > 0).length / diagnostics.length) * 100;

  const lengthWhenPresent = (key: TimedState) =>
    reportMean(diagnostics.filter((row) => row[key] > 0).map((row) => row[key]));

  return {
    source,
    start: reportMean(diagnostics.map((row) => row.start_delay_seconds)),
    lateStarts:
      (diagnostics.filter((row) => row.start_delay_seconds >= LATE_START_SECONDS).length /
        diagnostics.length) *
      100,
    mid: reportMean(diagnostics.map((row) => row.mid_place ?? undefined)),
    late: reportMean(diagnostics.map((row) => row.late_place ?? undefined)),
    blocked: shareWith('blocked_seconds'),
    blockedFor: lengthWhenPresent('blocked_seconds'),
    rushed: shareWith('rushed_seconds'),
    rushedFor: lengthWhenPresent('rushed_seconds'),
    downhill: reportMean(diagnostics.map((row) => row.downhill_seconds)),
    fights: shareWith('spot_struggle_seconds'),
    duels: shareWith('duel_seconds'),
    duelFor: lengthWhenPresent('duel_seconds')
  };
}
