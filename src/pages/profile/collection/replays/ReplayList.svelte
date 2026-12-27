<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import { sharedRaceAnalysisHref } from '@/pages/competitive/race-analysis/race-handoff';
  import Artwork from '@/components/game/Artwork.svelte';
  import { formatRaceTime, ordinalPlace } from '@/lib/race/replay/race-display';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { LobbyOutcome } from '../../results/meetings/win-rates';
  import { replayCourses, replaySummary, type ReplayListEntry } from './replay-summary';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import { courseLabel, type MeetingCatalog } from '@/lib/game-data/profile/profile-catalog';
  import { completion } from '@/pages/training/logs/completion';
  import { recordLabel } from '../../records/records-data';
  import { meetingReplayLabel } from './public-replays';
  import { replaySourceName } from './replay-sources';
  import RecordVisibility from '../../records/RecordVisibility.svelte';
  import type { ReplaySharing } from './replay-access.svelte';
  import { isReplayVisibility, replayLink } from './replay-sharing';

  interface Props {
    rows: ReplayListEntry[];
    cupView?: boolean;
    loadingId?: string;
    deleteCloud?: (id: string) => void;
    sharing?: ReplaySharing;
    meetings: MeetingCatalog;
    characters: ReadonlyMap<number, CharacterData>;
    outcomes?: ReadonlyMap<string, LobbyOutcome>;
    open?: (id: string, title: string) => void;
    search?: string;
    clear?: () => void;
    sortKey: string;
    sortDirection: 'ascending' | 'descending';
  }

  let {
    rows,
    cupView = false,
    loadingId,
    deleteCloud,
    meetings,
    sharing,
    open,
    characters,
    outcomes = new Map(),
    search = '',
    clear,
    sortKey = $bindable(),
    sortDirection = $bindable()
  }: Props = $props();

  let courses = $state.raw<ReadonlyMap<string, string>>(new Map());

  const storageLabels = { local: '', cloud: 'Cloud', both: 'Local + cloud' };
  const verificationLabels = { verified: 'Verified', unchecked: '', unverified: 'Unverified' };

  const summaries = $derived(
    rows.map((row) => ({ row, ...replaySummary({ row, outcomes, cupView }) }))
  );

  const replays = $derived(
    summaries.map((summary, index) => {
      const { row: item, meetingId, lineup, runners, winner, averageFinishMs, distance } = summary;
      const source = replaySourceName(item.race_kind);
      const winnerName = winner == null ? '' : (characters.get(winner)?.name ?? 'Unknown');
      const lineupNames = lineup.map(({ card }) => characters.get(card)?.name).join(' ');
      const best = summary.ownerBest;
      const bestName = best?.card != null ? characters.get(best.card)?.name : undefined;
      const bestTitle = best
        ? [bestName, ordinalPlace(best.rank) + ' place'].filter(Boolean).join(', ')
        : '';
      const meeting = meetingId == null ? undefined : meetings.get(meetingId);
      const name = meetingId == null ? source.label : (meeting?.name ?? 'CM ' + meetingId);
      const race = item.race_id == null ? '' : ' #' + item.race_id;
      const when = completion(item.recorded_at);
      const course = courses.get(item.replay_id) || courseLabel(meeting) || distance;
      const change = sharing?.changes.get(item.replay_id);
      const access = change?.visibility ?? item.visibility;
      const visibility = access == null ? 'Local' : recordLabel(access);
      const storage = item.storage ? storageLabels[item.storage] : '';
      const verification = item.verification ? verificationLabels[item.verification] : '';
      const title = cupView ? meetingReplayLabel(item) : name + race;
      const compactSource =
        meetingId == null &&
        (item.storage != null || source.short === 'CM' || source.short === 'LoH');
      const terms = [
        title,
        lineupNames,
        bestName,
        runners.map((card) => characters.get(card)?.name).join(' '),
        winnerName,
        item.race_kind,
        source.label,
        source.short,
        course,
        when?.day,
        when?.time,
        visibility,
        storage,
        verification
      ]
        .join(' ')
        .toLowerCase();

      return {
        id: item.replay_id,
        kind: item.race_kind,
        title,
        shortTitle: compactSource ? source.short + race : title,
        name,
        index,
        lineup: lineupNames,
        winner: winnerName,
        best: best?.rank ?? Number.NaN,
        bestTitle,
        average: averageFinishMs ?? Number.NaN,
        details: [storage, verification, course].filter(Boolean).join(' / '),
        visibility,
        access: access ?? 'local',
        link: access === 'private' ? '' : (replayLink(item.replay_id) ?? ''),
        shortDate: when?.day.replace(/ \d{4}$/, '') ?? '-',
        date: when?.day ?? '-',
        time: when?.time ?? '',
        recorded: when ? Date.parse(when.dateTime) : Number.NaN,
        terms
      };
    })
  );
  const query = $derived(search.trim().toLowerCase().split(/\s+/).filter(Boolean));
  const matches = $derived(
    query.length
      ? replays.filter((row) => query.every((term) => row.terms.includes(term)))
      : replays
  );
  const columns = $derived.by(() => {
    const result: TableColumn[] = [{ key: 'title', label: 'Race' }];
    if (summaries.some((row) => row.lineup.length)) {
      result.push({ key: 'lineup', label: 'Lineup', sortable: false });
    }

    if (summaries.some((row) => row.winner != null)) {
      result.push({ key: 'winner', label: 'Winner' });
    }

    if (summaries.some((row) => row.ownerBest != null)) {
      result.push({
        key: 'best',
        label: sharing ? 'Your best' : 'Best finish',
        short: 'Best',
        numeric: true
      });
    }

    if (!cupView && summaries.some((row) => row.averageFinishMs != null)) {
      result.push({ key: 'average', label: 'Avg. finish', short: 'Avg.', numeric: true });
    }

    result.push({ key: 'recorded', label: 'Recorded', short: 'Date', numeric: true });
    if (sharing) {
      result.push(
        { key: 'visibility', label: 'Visibility', short: 'Access' },
        { key: 'share', label: 'Share', sortable: false }
      );
    }

    result.push({ key: 'play', label: 'Play', sortable: false });
    return result;
  });

  function runnerLabel(name: string, rank?: number) {
    if (rank == null) return name;
    if (rank === 1) return 'Winner, ' + name;

    return name + ', ' + ordinalPlace(rank) + ' place';
  }

  function watch(row: Record<string, string | number>) {
    if (open) {
      open(String(row.id), String(row.title));
      return;
    }

    window.open(sharedRaceAnalysisHref(String(row.id)), '_blank', 'noopener,noreferrer');
  }

  async function share(row: Record<string, string | number>) {
    if (!sharing) return;

    const target = { id: String(row.id), title: String(row.title) };
    if (row.link) {
      await sharing.copy(target, String(row.link));
      return;
    }

    sharing.prompt = { ...target, kind: 'enable' };
  }

  $effect(() => {
    if (cupView) return;

    const signal = getAbortSignal();
    void replayCourses(rows)
      .then((labels) => {
        if (!signal.aborted) courses = labels;
      })
      .catch(() => {
        // The meeting catalog or recorded distance still identifies the course offline.
        if (!signal.aborted) courses = new Map();
      });
  });
</script>

{#snippet portrait(card: number, rank: number | undefined, label: string)}
  <span
    class="runner"
    title={label}
    data-place={rank}
  >
    <Artwork
      src={umaPortrait(card)}
      size="xs"
      shape="circle"
      alt={label}
    />
  </span>
{/snippet}

{#if matches.length}
  <div
    class="replays"
    class:archive={!!deleteCloud}
    class:visitor={!sharing}
    class:cup={cupView}
  >
    <DataTable
      plain
      compact
      caption="Race replays"
      {columns}
      rows={matches}
      bind:sortKey
      bind:sortDirection
      onrowclick={watch}
    >
      {#snippet cell(row, column)}
        {#if column.key === 'title' && cupView}
          <strong>{row.title}</strong>
        {:else if column.key === 'title'}
          {@const source = replaySourceName(String(row.kind))}
          <div class="race">
            <span
              class="source"
              title={source.label}
            >
              <Icon
                name={source.icon}
                size={17}
              />
              {#if source.label !== row.name}
                <span class="sr-only">{source.label}</span>
              {/if}
            </span>
            <div
              class="race-info"
              title={String(row.title)}
            >
              {#if row.shortTitle === row.title}
                <strong>{row.title}</strong>
              {:else}
                <strong class="full">{row.title}</strong>
                <strong class="short">{row.shortTitle}</strong>
              {/if}
              {#if row.details}
                <span
                  class="course"
                  title={String(row.details)}
                >
                  {row.details}
                </span>
              {/if}
            </div>
          </div>
        {:else if column.key === 'lineup'}
          {@const lineup = summaries[Number(row.index)]?.lineup ?? []}
          {#if lineup.length}
            <div class="lineup">
              {#each lineup as runner}
                {@const name = characters.get(runner.card)?.name ?? 'Runner'}
                {@render portrait(runner.card, runner.rank, runnerLabel(name, runner.rank))}
              {/each}
            </div>
          {:else}
            <span class="missing">-</span>
          {/if}
        {:else if column.key === 'winner'}
          {@const winner = summaries[Number(row.index)]?.winner}
          {#if winner != null}
            <span
              class="winner"
              title={String(row.winner)}
            >
              {@render portrait(winner, 1, String(row.winner))}
              <strong aria-hidden="true">{row.winner}</strong>
            </span>
          {:else}
            <span class="missing">-</span>
          {/if}
        {:else if column.key === 'best'}
          {@const best = summaries[Number(row.index)]?.ownerBest}
          {#if best}
            <span
              class="best"
              title={String(row.bestTitle)}
            >
              <span
                class="best-label"
                aria-hidden="true"
              >
                {sharing ? 'Your best' : 'Best'}
              </span>
              <span class="sr-only">{sharing ? 'Your best finish' : 'Best finish'}</span>
              {#if best.card != null}
                {@render portrait(
                  best.card,
                  best.rank,
                  characters.get(best.card)?.name ?? 'Runner'
                )}
              {/if}
              <strong>{ordinalPlace(best.rank)}</strong>
            </span>
          {:else}
            <span class="missing">-</span>
          {/if}
        {:else if column.key === 'average'}
          {#if Number.isFinite(row.average)}
            <span
              class="average"
              title="Average finish time for all runners"
            >
              <span class="average-label">Avg</span>
              {formatRaceTime(Number(row.average) / 1000)}
            </span>
          {:else}
            <span class="missing">-</span>
          {/if}
        {:else if column.key === 'recorded'}
          <span
            class="recorded"
            title={row.date + ' ' + row.time}
          >
            <span class="full-date">{row.date}</span>
            <span class="short-date">{row.shortDate}</span>
            {#if row.time}
              <span class="time">{row.time}</span>
            {/if}
          </span>
        {:else if column.key === 'visibility' && row.access === 'local'}
          <span
            class="local"
            title="Only on this device"
          >
            Local
          </span>
        {:else if column.key === 'visibility' && sharing && isReplayVisibility(row.access)}
          <RecordVisibility
            title={String(row.title)}
            visibility={row.access}
            pending={sharing.pending.has(String(row.id))}
            change={(visibility) =>
              sharing?.change({ id: String(row.id), title: String(row.title), visibility })}
          />
        {:else if column.key === 'share' && sharing && row.access !== 'local'}
          {@const label = (row.link ? 'Copy link for ' : 'Share ') + row.title}
          <Button
            size="sm"
            variant="row"
            icon={row.link ? 'copy' : 'share'}
            ariaLabel={label}
            title={label}
            disabled={sharing.pending.has(String(row.id))}
            onclick={() => share(row)}
          />
        {:else if column.key === 'play'}
          <div class="play-actions">
            <span data-replay-id={row.id}>
              <Button
                size="sm"
                variant="row-accent"
                icon="play"
                loading={row.id === loadingId}
                ariaLabel={'Open replay for ' + row.title}
                title={'Open ' + row.title + ' in Race Analysis'}
                href={open ? undefined : sharedRaceAnalysisHref(String(row.id))}
                target={open ? undefined : '_blank'}
                onclick={open ? () => watch(row) : undefined}
              />
            </span>
            {#if sharing && deleteCloud && row.access !== 'local'}
              <Button
                size="sm"
                variant="row"
                icon="trash"
                disabled={sharing.pending.has(String(row.id)) || row.id === loadingId}
                title={'Delete cloud replay for ' + row.title}
                ariaLabel={'Delete cloud replay for ' + row.title}
                onclick={() => deleteCloud?.(String(row.id))}
              />
            {/if}
          </div>
        {/if}
      {/snippet}
    </DataTable>
  </div>
{:else if clear}
  <EmptyState
    compact
    title="No matches on this page"
    icon="search"
  >
    {#snippet actions()}
      <Button
        size="sm"
        variant="secondary"
        onclick={clear}
      >
        Clear search
      </Button>
    {/snippet}
  </EmptyState>
{/if}

<style>
  @import './replay-list.css';
</style>
