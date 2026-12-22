import { fields } from '../../../records/records-data';
import type { Pull, Samples, PoolType } from '../pull-history';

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

export function bannerMonths(rows: Activity[]) {
  const keys = new Set(rows.map((row) => row.month));
  const format = new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
  return [...keys]
    .sort()
    .reverse()
    .map((key) => ({ value: key, label: format.format(new Date(key + '-01T00:00:00Z')) }));
}

interface BannerIdentity {
  banner: number;
  type: PoolType;
}

interface PublishedBanner extends BannerIdentity, Volume {
  source: 'published';
  months: Activity[];
}

interface MatchedBanner extends BannerIdentity {
  source: 'matched';
  trainers: number;
  pulls: number;
  carats: number;
}

export function bannerTotals(rows: Activity[], month: string) {
  const banners = new Map<string, PublishedBanner>();
  for (const row of rows) {
    if (month !== 'all' && row.month !== month) continue;
    const key = row.type + '/' + row.banner;
    let current = banners.get(key);
    if (!current) {
      current = {
        source: 'published',
        banner: row.banner,
        type: row.type,
        months: [],
        ...volume()
      };
      banners.set(key, current);
    }

    add(current, row);
    current.months.push(row);
  }

  for (const banner of banners.values()) {
    banner.months.sort((a, b) => a.month.localeCompare(b.month));
  }

  return [...banners.values()];
}

export function matchedVolume(samples: Samples): MatchedBanner[] {
  const banners: MatchedBanner[] = [];
  for (const { community } of samples) {
    if (!community || community.trainers < 10) continue;
    if (community.metric !== 'support' && community.metric !== 'character') continue;
    if (community.group <= 0) continue;

    banners.push({
      source: 'matched',
      banner: community.group,
      type: community.metric,
      pulls: community.attempts,
      carats: community.attempts * standardPrice,
      trainers: community.trainers
    });
  }

  return banners;
}

export function rankBanners(
  banners: (PublishedBanner | MatchedBanner)[],
  filter: string,
  unit: Unit
) {
  const rows = banners.filter((row) => filter === 'all' || row.type === filter);
  rows.sort((a, b) => b[unit] - a[unit] || b.pulls - a.pulls || b.banner - a.banner);

  const total = rows.reduce((sum, row) => sum + row[unit], 0);
  const largest = rows[0]?.[unit] ?? 0;
  return rows.map((row, index) => ({
    ...row,
    rank: index + 1,
    share: total ? row[unit] / total : null,
    relative: largest ? row[unit] / largest : 0
  }));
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

function dayOfPull(pull: Pull) {
  const date = new Date(pull.date);
  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() < 2000 ||
    date.getUTCFullYear() > 2099
  ) {
    return null;
  }

  return date.toISOString().slice(0, 10);
}

export function personalBanners(rows: Pull[], month: string) {
  const totals = new Map<string, Volume>();
  for (const pull of rows) {
    if (pull.banner === null) continue;
    if (month !== 'all' && dayOfPull(pull)?.slice(0, 7) !== month) continue;

    const key = pull.type + '/' + pull.banner;
    const total = totals.get(key) ?? volume();
    add(total, volume(1, Number(pull.free)));
    totals.set(key, total);
  }

  return totals;
}

function scoutLabel(type: string) {
  if (type === 'character') return 'Trainees';
  if (type === 'support') return 'Supports';
  return 'Other';
}

export function personalVolume(rows: Pull[]) {
  const days = new Map<string, Volume>();
  const byType = { Trainees: volume(), Supports: volume(), Other: volume() };
  const total = volume();
  let undated = 0;
  for (const pull of rows) {
    const next = volume(1, Number(pull.free));
    add(total, next);

    add(byType[scoutLabel(pull.type)], next);

    const key = dayOfPull(pull);
    if (!key) {
      undated++;
      continue;
    }

    const day = days.get(key) ?? volume();
    add(day, next);
    days.set(key, day);
  }

  const breakdown = Object.entries(byType)
    .map(([label, counts]) => ({ label, ...counts }))
    .filter((row) => row.pulls > 0);
  const dates = [...days.keys()].sort();
  const first = dates[0],
    last = dates.at(-1);
  if (!first || !last || Date.parse(last) - Date.parse(first) < 60 * 86400000)
    return {
      total,
      breakdown,
      undated,
      interval: 'day' as const,
      buckets: orderedBuckets(days, 'day')
    };

  const months = new Map<string, Volume>();
  for (const [day, value] of days) {
    const key = day.slice(0, 7);
    const month = months.get(key) ?? volume();
    add(month, value);
    months.set(key, month);
  }
  return {
    total,
    breakdown,
    undated,
    interval: 'month' as const,
    buckets: orderedBuckets(months, 'month')
  };
}

export interface Bucket extends Volume {
  key: string;
  label: string;
}
