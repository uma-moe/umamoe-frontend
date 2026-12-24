import type { Runner } from '../../records/records-data';
import { averageFinish, type FinishPosition } from '../finish-position';
import type { Entrant, Field } from '../race-fields';
import type { RaceResult } from '../results';

export interface RunnerStart {
  race: Field;
  entry: Entrant;
  label: string;
}

export function runnerStarts(
  event: RaceResult,
  runner: Runner,
  card: number | undefined
): RunnerStart[] {
  const starts: RunnerStart[] = [];
  if (event.id !== runner.event) return starts;

  // A trainer can start several veterans in the same outfit during a single cup.
  const unambiguous =
    card != null &&
    event.runners.every(
      (other) => other.veteran === runner.veteran || (other.card != null && other.card !== card)
    );
  for (const race of event.fields) {
    const own = race.entrants.filter((entry) => entry.own);
    const exact = own.find((entry) => entry.veteran === runner.veteran);
    const candidates = own.filter((entry) => entry.card === card);
    let entry = exact;
    if (!entry && unambiguous && candidates.length === 1 && candidates[0]?.veteran == null) {
      entry = candidates[0];
    }
    if (!entry || (card != null && entry.card !== card)) continue;

    const label = 'Race ' + race.number;
    let stage = '';
    if (race.round != null) {
      stage = (event.kind === 'loh' ? 'Set ' : 'Round ') + race.round;
      if (event.kind === 'cm' && race.round === 3) stage = 'Final';
    }

    starts.push({ race, entry, label: stage ? stage + ' / ' + label : label });
  }

  return starts;
}

export function runnerFinish(
  runner: Runner,
  starts: readonly RunnerStart[]
): FinishPosition | undefined {
  const lineup = averageFinish(starts.map((start) => start.entry.rank));
  if (runner.finishes.length <= (lineup?.count ?? 0)) return lineup;

  // Per-runner history can overlap with visible lineups, so use the more complete source.
  const history = averageFinish(runner.finishes);
  return (history?.count ?? 0) > (lineup?.count ?? 0) ? history : lineup;
}
