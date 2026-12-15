import { fields } from '../records/records-data';

export type Metric = 'character' | 'support' | 'blue' | 'pink';

export interface Sample {
  group: number;
  metric: Metric;
  mode: string;
  region: string;
  hits: number;
  secondHits?: number;
  attempts: number;
  trainers: number;
}

function readCounts(value: Record<string, unknown>) {
  const { attempts, hits, second_hits: secondHits } = value;
  if (!isCount(attempts) || attempts === 0 || !isCount(hits) || hits > attempts)
    throw new Error('Invalid sample size.');

  if (secondHits === undefined) return { attempts, hits };
  if (!isCount(secondHits) || secondHits + hits > attempts)
    throw new Error('Invalid rarity counts.');

  return { attempts, hits, secondHits };
}

function readSample(value: unknown): Sample {
  if (!fields(value)) throw new Error('Invalid sample.');
  const { group_id, metric, mode, region, trainers } = value;
  const counts = readCounts(value);
  if (metric !== 'support' && metric !== 'character' && metric !== 'blue' && metric !== 'pink')
    throw new Error('Unknown outcome.');
  if (
    typeof mode !== 'string' ||
    typeof region !== 'string' ||
    typeof group_id !== 'number' ||
    !Number.isSafeInteger(group_id)
  )
    throw new Error('Invalid comparison group.');
  if (!isCount(trainers) || trainers < 1 || trainers > counts.attempts)
    throw new Error('Invalid sample size.');
  return { group: group_id, metric, mode, region, ...counts, trainers };
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function readLuck(value: unknown) {
  if (!fields(value) || !Array.isArray(value.personal) || !Array.isArray(value.community))
    throw new Error('Invalid luck comparison.');
  const personal = value.personal.map(readSample);
  const community = value.community.map(readSample);
  const matches = new Map(community.map((row) => [groupKey(row), row]));

  return personal.map((row) => ({ ...row, community: matches.get(groupKey(row)) }));
}

export function readPullComparison(value: unknown) {
  const samples = readLuck(value);
  if (!fields(value) || value.community_totals === undefined) return { samples };
  const totals = value.community_totals;
  if (!fields(totals)) throw new Error('Invalid community totals.');

  const population = [];
  for (const metric of ['character', 'support'] as const) {
    const row = totals[metric];
    if (row === undefined) continue;
    if (!fields(row)) throw new Error('Invalid community sample.');
    const counts = readCounts(row);
    if (counts.secondHits === undefined || counts.attempts < 10)
      throw new Error('Incomplete community rates.');
    population.push({ metric, ...counts });
  }
  return { samples, population };
}

export type PullComparison = ReturnType<typeof readPullComparison> & { available: boolean };

function groupKey(row: Sample) {
  return [row.metric, row.group, row.mode, row.region].join('/');
}

export function compareLuck(samples: ReturnType<typeof readLuck>) {
  let hits = 0;
  let attempts = 0;
  let compared = 0;
  let comparedHits = 0;
  let expected = 0;
  let communityAttempts = 0;
  for (const sample of samples) {
    hits += sample.hits;
    attempts += sample.attempts;
    if (!sample.community) continue;

    compared += sample.attempts;
    comparedHits += sample.hits;
    communityAttempts += sample.community.attempts;
    // Weight each rate by this trainer's attempts on that banner or scenario.
    expected += (sample.attempts * sample.community.hits) / sample.community.attempts;
  }

  return { hits, attempts, compared, comparedHits, expected, communityAttempts };
}
