import { fields } from '../records/records-data';

export type Metric = 'character' | 'support' | 'blue' | 'pink';

export interface Sample {
  group: number;
  metric: Metric;
  mode: string;
  region: string;
  hits: number;
  attempts: number;
  trainers: number;
}

function readSample(value: unknown): Sample {
  if (!fields(value)) throw new Error('Invalid sample.');
  const { group_id, metric, mode, region, hits, attempts, trainers } = value;
  if (metric !== 'support' && metric !== 'character' && metric !== 'blue' && metric !== 'pink')
    throw new Error('Unknown outcome.');
  if (
    typeof mode !== 'string' ||
    typeof region !== 'string' ||
    typeof group_id !== 'number' ||
    !Number.isSafeInteger(group_id)
  )
    throw new Error('Invalid comparison group.');
  if (
    !isCount(hits) ||
    !isCount(attempts) ||
    !isCount(trainers) ||
    attempts < hits ||
    trainers < 1 ||
    trainers > attempts
  )
    throw new Error('Invalid sample size.');

  return { group: group_id, metric, mode, region, hits, attempts, trainers };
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

export function bannerOptions(samples: Sample[]) {
  const counts = new Map<number, number>();
  for (const sample of samples)
    counts.set(sample.group, (counts.get(sample.group) ?? 0) + sample.attempts);

  return [
    { value: 'all', label: 'All banners' },
    ...Array.from(counts, ([id, count]) => ({
      value: String(id),
      label: 'Banner #' + id,
      description: count.toLocaleString() + ' pulls'
    }))
  ];
}
