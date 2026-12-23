import type { Segment } from '@/components/controls/SegmentedControl.svelte';
import type { IconName } from '@/components/icon-types';
import { companionRepository, type RaceReplayRow } from '@/pages/companion/companion-repository';
import { recordLabel } from '../../records/records-data';

interface ReplaySource {
  value: string;
  label: string;
  short: string;
  icon: IconName;
  alias?: string;
}

const commonSources: ReplaySource[] = [
  {
    value: 'cm',
    label: 'Champions Meeting',
    short: 'CM',
    alias: 'champions_meeting',
    icon: 'trophy'
  },
  {
    value: 'league_of_heroes',
    label: 'League of Heroes',
    short: 'LoH',
    alias: 'loh',
    icon: 'rankings'
  },
  {
    value: 'team_trials',
    label: 'Team Trials',
    short: 'TT',
    alias: 'team_stadium',
    icon: 'stadium'
  },
  { value: 'room_match', label: 'Room Match', short: 'Room', icon: 'users' }
];

export function replaySourceName(kind: string): ReplaySource {
  const match = commonSources.find((source) => source.value === kind || source.alias === kind);
  if (match) return match;

  const label = recordLabel(kind);
  return { value: kind, label, short: label, icon: 'race' };
}

export function replaySources(
  kinds: ReadonlySet<string>,
  completeHistory?: Pick<RaceReplayRow, 'race_kind'>[]
) {
  const options: Segment[] = [{ value: '', label: 'All sources', short: 'All' }];
  const other = new Set(kinds);

  for (const { value, alias, label, short } of commonSources) {
    options.push({ value, label, short });
    other.delete(value);
    if (alias) other.delete(alias);
  }

  for (const value of other) {
    if (value) options.push({ value, label: recordLabel(value) });
  }

  if (!completeHistory?.length) return options;

  const counts = new Map<string, number>();

  for (const row of completeHistory) {
    const key = replaySourceName(row.race_kind).value;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return options.map((option) => {
    const count = option.value ? (counts.get(option.value) ?? 0) : completeHistory.length;
    return {
      ...option,
      title: option.label,
      label: option.label + ' (' + count + ')',
      short: option.short && option.short + ' ' + count
    };
  });
}

interface ReplayHistory {
  accountId: string;
  first: Promise<RaceReplayRow[]>;
  pageSize: number;
  source: string;
}

export function replayPages({ accountId, first, pageSize, source }: ReplayHistory) {
  function load(kind: string, offset: number) {
    const query = { limit: pageSize + 1, offset, race_kind: kind || undefined };
    return companionRepository.listReplays(accountId, query);
  }

  return replayPagesBySource({ first, source, pageSize, load });
}

interface SourcePages<T> {
  first: Promise<T[]>;
  source: string;
  pageSize: number;
  load: (kind: string, offset: number) => Promise<T[]>;
}

export function replayPagesBySource<T extends Pick<RaceReplayRow, 'race_kind' | 'recorded_at'>>({
  first,
  source,
  pageSize,
  load
}: SourcePages<T>) {
  // The API accepts one exact source key. Merge both spellings before cutting a page.
  const { alias } = replaySourceName(source);
  const pages: T[][] = [];
  let consumed = 0;
  let aliasConsumed = 0;
  let hasMore = true;
  let hasMoreAliases = true;

  async function nextPage(alternate: string) {
    const [main, other] = await Promise.all([
      hasMore ? load(source, consumed) : [],
      hasMoreAliases ? load(alternate, aliasConsumed) : []
    ]);
    const merged = [...main, ...other].sort(
      (a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at)
    );
    const visible = Math.min(merged.length, pageSize);
    let primaryCount = 0;
    for (let i = 0; i < visible; i++) {
      if (merged[i]?.race_kind === source) primaryCount++;
    }

    const aliasCount = visible - primaryCount;

    consumed += primaryCount;
    aliasConsumed += aliasCount;
    hasMore = primaryCount < main.length;
    hasMoreAliases = aliasCount < other.length;
    pages.push(merged.slice(0, pageSize + 1));
  }

  return async (offset: number) => {
    const latest = await first;
    if (latest.length <= pageSize) {
      return source
        ? latest.filter((row) => replaySourceName(row.race_kind).value === source)
        : latest;
    }

    if (!source && !offset) return latest;
    if (!alias) return load(source, offset);

    const index = offset / pageSize;
    while (pages.length <= index && (hasMore || hasMoreAliases)) {
      await nextPage(alias);
    }

    return pages[index] ?? [];
  };
}
