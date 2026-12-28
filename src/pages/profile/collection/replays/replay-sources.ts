import type { Segment } from '@/components/controls/SegmentedControl.svelte';
import type { IconName } from '@/components/icon-types';
import { companionRepository, type RaceReplayRow } from '@/pages/companion/companion-repository';
import { recordLabel } from '../../records/records-data';

interface ReplaySource {
  value: string;
  label: string;
  short: string;
  icon: IconName;
  /** Other keys that stored replays of this source can have. */
  aliases?: string[];
}

const commonSources: ReplaySource[] = [
  {
    value: 'cm',
    label: 'Champions Meeting',
    short: 'CM',
    aliases: ['champions_meeting'],
    icon: 'trophy'
  },
  {
    value: 'league_of_heroes',
    label: 'League of Heroes',
    short: 'LoH',
    aliases: ['loh'],
    icon: 'rankings'
  },
  {
    value: 'team_trials',
    label: 'Team Trials',
    short: 'TT',
    aliases: ['tt', 'team_stadium'],
    icon: 'stadium'
  },
  { value: 'room_match', label: 'Room Match', short: 'Room', icon: 'users' }
];

export function replaySourceName(kind: string): ReplaySource {
  const match = commonSources.find(
    (source) => source.value === kind || source.aliases?.includes(kind)
  );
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

  for (const { value, aliases = [], label, short } of commonSources) {
    options.push({ value, label, short });
    other.delete(value);
    for (const alias of aliases) other.delete(alias);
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
  // The API accepts one exact source key. Merge all spellings before cutting a page.
  const { aliases = [] } = replaySourceName(source);
  const lists = [source, ...aliases].map((kind) => ({ kind, consumed: 0, hasMore: true }));
  const pages: T[][] = [];

  async function nextPage() {
    const loaded = await Promise.all(
      lists.map(async (list) => ({
        list,
        rows: list.hasMore ? await load(list.kind, list.consumed) : []
      }))
    );
    const merged = loaded
      .flatMap(({ list, rows }) => rows.map((row) => ({ list, row })))
      .sort((a, b) => Date.parse(b.row.recorded_at) - Date.parse(a.row.recorded_at));
    const visible = merged.slice(0, pageSize);

    for (const { list, rows } of loaded) {
      const shown = visible.filter((entry) => entry.list === list).length;
      list.consumed += shown;
      list.hasMore = shown < rows.length;
    }

    pages.push(merged.slice(0, pageSize + 1).map(({ row }) => row));
  }

  return async (offset: number) => {
    const latest = await first;
    if (latest.length <= pageSize) {
      return source
        ? latest.filter((row) => replaySourceName(row.race_kind).value === source)
        : latest;
    }

    if (!source && !offset) return latest;
    if (!aliases.length) return load(source, offset);

    const index = offset / pageSize;
    while (pages.length <= index && lists.some((list) => list.hasMore)) {
      await nextPage();
    }

    return pages[index] ?? [];
  };
}
