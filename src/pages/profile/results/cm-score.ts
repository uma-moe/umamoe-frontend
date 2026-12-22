import type { CompetitionRegion } from '@/lib/game-data/profile/profile-catalog';
import { parseRank } from '@/pages/training/turn-pace';
import { fields } from '../records/records-data';
import type { TeamRecord } from './team-record';

interface Cohort {
  trainers: number;
  cutoffs: number[];
}

type Benchmarks = ReadonlyMap<string, Cohort>;

function cohortKey(event: number, league: string, region: CompetitionRegion = 'global') {
  return region + '/' + event + '/' + league.trim();
}

function cutoff(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 1_000_000)
    throw new Error('Invalid CM score cutoff');

  return value;
}

export function readCmScores(snapshot: unknown): Benchmarks {
  if (!fields(snapshot) || snapshot.schema_version !== 1 || !Array.isArray(snapshot.events))
    throw new Error('Invalid CM scores');

  const benchmarks = new Map<string, Cohort>();
  for (const row of snapshot.events) {
    if (!fields(row)) throw new Error('Invalid CM event');

    const { event, league, sample_trainers: trainers } = row;
    const region = row.region ?? 'global';
    if (region !== 'global' && region !== 'jp') throw new Error('Invalid CM region');
    if (
      typeof event !== 'number' ||
      !Number.isSafeInteger(event) ||
      event <= 0 ||
      typeof league !== 'string'
    )
      throw new Error('Invalid CM cohort');

    if (typeof trainers !== 'number' || !Number.isSafeInteger(trainers) || trainers < 10)
      throw new Error('Invalid CM sample');

    if (!Array.isArray(row.cutoffs) || row.cutoffs.length !== 101)
      throw new Error('Incomplete CM scores');

    const cutoffs = row.cutoffs.map(cutoff);
    if (cutoffs.some((point, index) => point < (cutoffs[index - 1] ?? 0)))
      throw new Error('Unordered CM scores');

    benchmarks.set(cohortKey(event, league, region), { trainers, cutoffs });
  }

  return benchmarks;
}

// Match the statistics worker's 95% Wilson lower bound, rounded to millionths.
export function adjustedWinRate({ wins, races }: TeamRecord) {
  const z = 1.96;
  const margin = z * Math.sqrt(wins * (1 - wins / races) + z ** 2 / 4);
  const lower = (wins + z ** 2 / 2 - margin) / (races + z ** 2);
  return Math.round(Math.max(0, lower) * 1_000_000);
}

interface Meeting {
  region?: CompetitionRegion;
  event: number;
  league: string;
  record: TeamRecord | null;
  fullEntry: boolean;
}

export function cmStanding(
  { event, league, record, fullEntry, region }: Meeting,
  benchmarks?: Benchmarks
) {
  if (!record || record.races > 81) return null;

  const cohort = benchmarks?.get(cohortKey(event, league, region));
  if (fullEntry && record.races >= 80 && record.losses === 0)
    return { rank: 100, trainers: cohort?.trainers, provisional: false };

  if (!cohort) return null;

  const rank = parseRank(adjustedWinRate(record), { anchors: [], percentiles: cohort.cutoffs });
  if (rank == null) return null;

  return { rank: Math.min(99, rank), trainers: cohort.trainers, provisional: record.races < 10 };
}
