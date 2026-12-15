import { fields } from '../../../records/records-data';
import type { Pull, Samples, PoolType } from '../pull-history';
import { bannerName, type PullCatalog, type Banner } from '../pull-data';
import { STANDARD_PREDICTED_GACHA_RATES } from '@/lib/carat-planner/gacha/planner-gacha-rates';

export interface Volume {
  pulls: number;
  free: number;
  carats: number;
}

export interface Activity extends Volume {
  month: string;
  banner: number;
  type: PoolType;
  trainers: number;
}

export type Unit = 'pulls' | 'carats';

// Free flags are incomplete and older syncs have no ticket, discount or payment information.
export const standardPrice = 150;
export function volume(pulls = 0, free = 0): Volume {
  return { pulls, free, carats: (pulls - free) * standardPrice };
}

function add(target: Volume, part: Volume) {
  target.pulls += part.pulls;
  target.free += part.free;
  target.carats += part.carats;
}

function readCount(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid pull volume.');
  return value;
}

export function readActivity(value: unknown): Activity[] {
  if (!Array.isArray(value)) throw new Error('Invalid scout activity.');
  const seen = new Set<string>();
  return value.map((row: unknown) => {
    if (!fields(row)) throw new Error('Missing scout activity.');
    const { month, gacha_type: type } = row;
    const banner = readCount(row.banner_id);
    const trainers = readCount(row.trainers);
    const pulls = readCount(row.pulls);
    const free = readCount(row.free_pulls);
    if (type !== 'character' && type !== 'support') throw new Error('Unknown scout type.');
    if (typeof month !== 'string' || !/^20\d\d-(0[1-9]|1[012])$/.test(month))
      throw new Error('Invalid month.');
    if (!banner || trainers < 10 || trainers > pulls || free > pulls)
      throw new Error('Invalid community sample.');

    const key = [month, type, banner].join('/');
    if (seen.has(key)) throw new Error('Duplicate scout activity.');
    seen.add(key);
    return { month, type, banner, trainers, ...volume(pulls, free) };
  });
}

export function monthlyTotals(rows: Activity[]) {
  const months = new Map<string, Volume>();
  const total = volume();
  for (const row of rows) {
    const value = months.get(row.month) ?? volume();
    add(value, row);
    add(total, row);
    months.set(row.month, value);
  }
  return { total, buckets: orderedBuckets(months, 'month') };
}

export function bannerTotals(rows: Activity[], month: string, unit: Unit) {
  const banners = new Map<string, Volume & { banner: number; type: PoolType }>();
  for (const row of rows) {
    if (month !== 'all' && row.month !== month) continue;
    const key = row.type + '/' + row.banner;
    const current = banners.get(key) ?? { banner: row.banner, type: row.type, ...volume() };
    add(current, row);
    banners.set(key, current);
  }
  return [...banners.values()].sort(
    (a, b) => b[unit] - a[unit] || b.pulls - a.pulls || b.banner - a.banner
  );
}

export function matchedVolume(samples: Samples, catalog: PullCatalog) {
  const total = volume();
  const buckets: Bucket[] = [];
  for (const sample of samples) {
    const row = sample.community;
    if (!row || row.trainers < 10 || (row.metric !== 'support' && row.metric !== 'character'))
      continue;
    const value = volume(row.attempts);
    add(total, value);
    const key = bannerName(row.group, catalog);
    buckets.push({ key, label: key.length > 16 ? key.slice(0, 14) + '...' : key, ...value });
  }
  return { total, buckets: buckets.sort((a, b) => b.pulls - a.pulls) };
}

type Interval = 'day' | 'month';

function bucketLabel(key: string, interval: Interval) {
  const date = interval === 'month' ? key + '-01' : key;
  const format: Intl.DateTimeFormatOptions =
    interval === 'month' ? { month: 'short', year: '2-digit' } : { month: 'short', day: 'numeric' };
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { ...format, timeZone: 'UTC' });
}

function orderedBuckets(values: Map<string, Volume>, interval: Interval) {
  const keys = [...values.keys()].sort();
  const start = keys[0];
  const end = keys.at(-1);
  const buckets: Bucket[] = [];
  if (!start || !end) return buckets;
  const cursor = new Date(start + (interval === 'month' ? '-01' : '') + 'T00:00:00Z');
  let key = start;
  while (key <= end) {
    buckets.push({ key, label: bucketLabel(key, interval), ...(values.get(key) ?? volume()) });
    if (interval === 'month') cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCDate(cursor.getUTCDate() + 1);
    key = cursor.toISOString().slice(0, start.length);
  }
  return buckets;
}

export function personalVolume(rows: Pull[]) {
  const days = new Map<string, Volume>();
  const total = volume();
  let undated = 0;
  for (const pull of rows) {
    const next = volume(1, Number(pull.free));
    add(total, next);
    const date = new Date(pull.date);
    if (
      !Number.isFinite(date.getTime()) ||
      date.getUTCFullYear() < 2000 ||
      date.getUTCFullYear() > 2099
    ) {
      undated++;
      continue;
    }
    const key = date.toISOString().slice(0, 10);
    const day = days.get(key) ?? volume();
    add(day, next);
    days.set(key, day);
  }
  const dates = [...days.keys()].sort();
  const first = dates[0],
    last = dates.at(-1);
  if (!first || !last || Date.parse(last) - Date.parse(first) < 60 * 86400000)
    return { total, undated, interval: 'day' as const, buckets: orderedBuckets(days, 'day') };

  const months = new Map<string, Volume>();
  for (const [day, value] of days) {
    const key = day.slice(0, 7);
    const month = months.get(key) ?? volume();
    add(month, value);
    months.set(key, month);
  }
  return { total, undated, interval: 'month' as const, buckets: orderedBuckets(months, 'month') };
}

export interface Bucket extends Volume {
  key: string;
  label: string;
}

interface Outcome {
  hit: number;
  rate: number | null;
  date: string;
}

export function pullTrend(
  rows: Pull[],
  samples: Samples,
  banners: ReadonlyMap<number, Banner>,
  rolling: boolean
) {
  const rates = new Map<string, number>();
  for (const row of samples) {
    if (row.community)
      rates.set(row.metric + '/' + row.group, row.community.hits / row.community.attempts);
  }

  const outcomes: Outcome[] = [];
  let base = 0;
  let community = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (!row || (row.rarity !== 1 && row.rarity !== 2 && row.rarity !== 3)) continue;
    const rate = rates.get(row.type + '/' + row.banner);
    const standard = row.banner !== null && banners.get(row.banner)?.standard;
    let reference: number | null = null;
    if (rate !== undefined) {
      reference = rate;
      community++;
    } else if (standard) {
      reference = STANDARD_PREDICTED_GACHA_RATES.topRarityRate;
      base++;
    }
    outcomes.push({ hit: Number(row.rarity === 3), rate: reference, date: row.date });
  }

  const size = rolling && outcomes.length > 50 ? 50 : outcomes.length;
  const points = [];
  let hits = 0;
  let expected = 0;
  let unknown = 0;
  for (const [i, outcome] of outcomes.entries()) {
    hits += outcome.hit;
    expected += outcome.rate ?? 0;
    if (outcome.rate === null) unknown++;
    const expired = outcomes[i - size];
    if (expired) {
      hits -= expired.hit;
      expected -= expired.rate ?? 0;
      if (expired.rate === null) unknown--;
    }
    const count = Math.min(size, i + 1);
    if (rolling && count < size) continue;
    points.push({
      pull: i + 1,
      date: outcome.date,
      count,
      hits,
      expected: unknown === 0 ? expected : null
    });
  }
  return { points, base, community, known: outcomes.length };
}
export type Trend = ReturnType<typeof pullTrend>;
