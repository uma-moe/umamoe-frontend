import { formatRaceTime, ordinalPlace } from '@/lib/race/replay/race-display';
import type { SessionKpi } from '@/pages/competitive/sessions/session-kpis';
import type { MonteCarloResult } from '../../simulator-repository';
import type { SimulatorUma } from '../../simulator-uma';

/** One sampled race picked to stand for the batch, with the followed runner's result in it. */
export interface RepresentativeRace {
  id: 'fastest' | 'average' | 'slowest';
  label: string;
  /** The race's index in the batch. */
  race: number;
  finishTime: number;
  place: number;
}

/**
 * The three races that show a runner's range without reading a thousand of them: her fastest finish, the finish
 * closest to her typical (median) time, and her slowest. Empty when the batch has no finish times for her.
 */
export function representativeRaces(
  result: MonteCarloResult,
  source: number
): RepresentativeRace[] {
  const finishes = result.finish_times.flatMap((times, race) => {
    const time = times[source];
    return time !== undefined && Number.isFinite(time) ? [{ race, time }] : [];
  });
  if (finishes.length === 0) return [];

  const byTime = [...finishes].sort((a, b) => a.time - b.time || a.race - b.race);
  const fastest = byTime[0]!,
    slowest = byTime.at(-1)!;

  // The lower middle finish is a race she ran, where an averaged median of two may be no race's time.
  const average = byTime[Math.floor((byTime.length - 1) / 2)]!;

  const picks = [
    { id: 'fastest', label: 'Fastest race', pick: fastest },
    { id: 'average', label: 'Average race', pick: average },
    { id: 'slowest', label: 'Slowest race', pick: slowest }
  ] as const;

  // A batch of one or two races has fewer than three to tell apart.
  const distinct = picks.filter(
    ({ pick }, index) => picks.findIndex((other) => other.pick.race === pick.race) === index
  );

  return distinct.map(({ id, label, pick }) => ({
    id,
    label,
    race: pick.race,
    finishTime: pick.time,
    place: (result.finish_order[pick.race]?.indexOf(source) ?? -1) + 1
  }));
}

/** The representative races as tiles of the report's answer strip, each with a button that replays its race. */
export function raceReplayKpis(options: {
  result: MonteCarloResult;
  umas: SimulatorUma[];
  followed: number;
  onwatch: (race: number) => void;
}): SessionKpi[] {
  const { result, umas, followed, onwatch } = options;
  const uma = umas[followed];
  if (!uma) return [];

  return representativeRaces(result, followed).map((entry) => ({
    id: entry.id,
    label: entry.label,
    value: formatRaceTime(entry.finishTime, 2),
    subjects: [{ text: uma.name, cardId: uma.cardId }],
    detail:
      (entry.place > 0 ? ordinalPlace(entry.place) + ' of ' + umas.length + ', ' : '') +
      'race ' +
      (entry.race + 1).toLocaleString('en-US'),
    action: { label: 'Watch', icon: 'play', onselect: () => onwatch(entry.race) }
  }));
}
