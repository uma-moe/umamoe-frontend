<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import LuckComparison from './LuckComparison.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import DataTable from '@/components/data/DataTable.svelte';
  import { ownerRunPath } from '@/pages/training/run-links';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { loadProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
  import { companionRepository } from '@/pages/companion/companion-repository';
  import { recordDate, recordLabel } from '../records/records-data';
  import RecordError from '../records/RecordError.svelte';

  interface Props {
    accountId: string;
    mode: 'runs' | 'replays';
    characters: ReadonlyMap<number, CharacterData>;
  }
  let { accountId, mode, characters }: Props = $props();
  const pageSize = 25;
  let offset = $state(0);
  let attempt = $state(0);

  const request = $derived.by(() => {
    attempt;
    const page = { limit: pageSize + 1, offset };
    if (mode === 'runs')
      return companionRepository
        .listRuns(accountId, page)
        .then((rows) => ({ rows, meetings: null }));

    return Promise.all([
      companionRepository.listReplays(accountId, page),
      loadProfileCatalog()
    ]).then(([rows, catalog]) => ({ rows, meetings: catalog.meetings }));
  });
  const totals = $derived.by(() => {
    attempt;
    return mode === 'runs' ? companionRepository.getAnalytics(accountId) : null;
  });
</script>

<div class="history-sections">
  {#if totals}
    <LuckComparison
      {accountId}
      kind="training"
      refresh={attempt}
    />
    {#await totals}
      <Spinner
        centered
        label="Loading training totals"
      />
    {:then analytics}
      {@const breakdown = [...analytics.manual, ...analytics.independent]}
      {#if breakdown.length}
        <Card padding="sm">
          <h2>Training by scenario</h2>
          <DataTable
            compact
            caption="Training by scenario"
            columns={[
              { key: 'scenario', label: 'Scenario' },
              { key: 'mode', label: 'Mode' },
              { key: 'count', label: 'Runs', numeric: true },
              { key: 'best', label: 'Best', numeric: true },
              { key: 'average', label: 'Average', numeric: true },
              { key: 'sparks', label: '3★ sparks', numeric: true }
            ]}
            rows={breakdown.map((row) => ({
              scenario: scenarioLabel(row.scenario_id) ?? 'Scenario #' + row.scenario_id,
              mode: recordLabel(row.run_mode),
              count: row.run_count,
              best: row.best_rank_score.toLocaleString(),
              average: Math.round(row.avg_rank_score).toLocaleString(),
              sparks: row.total_sparks_3star
            }))}
          />
        </Card>
      {/if}
    {:catch}
      <p class="muted">Training totals are unavailable.</p>
    {/await}
  {/if}
  <Card padding="sm">
    <div class="toolbar">
      <h2>{mode === 'runs' ? 'Training runs' : 'Race replays'}</h2>
      {#if mode === 'runs'}<Button
          size="sm"
          variant="ghost"
          href="/training"
          icon="trophy"
        >
          Training Logs
        </Button>{/if}
      <Button
        variant="secondary"
        size="sm"
        icon="refresh"
        onclick={() => attempt++}
      >
        Refresh
      </Button>
    </div>

    {#await request}
      <Spinner
        centered
        label="Loading history"
      />
    {:then history}
      {@const rows = history.rows}
      {#if rows.length}
        <div class="list">
          {#each rows.slice(0, pageSize) as item}
            <article class="line">
              {#if 'run_id' in item}
                {@const name = characters.get(item.card_id ?? 0)?.name ?? 'Unknown trainee'}
                <Artwork
                  src={item.card_id ? umaPortrait(item.card_id) : undefined}
                  size="sm"
                  shape="circle"
                  alt=""
                />
                <div class="name">
                  <strong title={name}>{name}</strong>
                  <small>
                    {scenarioLabel(item.scenario_id) ?? 'Scenario #' + item.scenario_id} / {recordLabel(
                      item.run_mode
                    )}
                  </small>
                  <small>
                    {recordDate(item.completed_at ?? item.created_at)} / {recordLabel(
                      item.status
                    )}{item.has_turn_log ? ' / ' + item.turn_count + ' turns' : ''}
                  </small>
                </div>
                {#if item.rank_score != null}
                  <div class="measure">
                    <RankBadge
                      size="sm"
                      score={item.rank_score}
                    />
                    <strong>{item.rank_score.toLocaleString()}</strong>
                  </div>
                {/if}
                <Button
                  size="sm"
                  variant="secondary"
                  href={ownerRunPath(accountId, item.run_id)}
                >
                  Details
                </Button>
              {:else}
                {@const meeting = item.cm_id && history.meetings?.get(item.cm_id)}
                <div class="name">
                  <strong>
                    {meeting ? meeting.name : recordLabel(item.race_kind)}{item.race_id != null
                      ? ' #' + item.race_id
                      : ''}
                  </strong>
                  <small>{recordDate(item.recorded_at)} / {recordLabel(item.visibility)}</small>
                </div>
                {#if item.r2_size_bytes != null}<span class="measure">
                    {Math.ceil(item.r2_size_bytes / 1024)} KB
                  </span>{/if}
              {/if}
            </article>
          {/each}
        </div>
      {:else}
        <EmptyState
          icon="activity"
          description="Your synced history appears here."
          title={offset ? 'No more records' : 'No ' + mode + ' synced yet'}
        />
      {/if}
      {#if offset > 0 || rows.length > pageSize}
        <div class="more">
          <Button
            size="sm"
            variant="secondary"
            disabled={!offset}
            onclick={() => (offset -= pageSize)}
          >
            Previous
          </Button>
          <span class="muted">Page {offset / pageSize + 1}</span>
          <Button
            size="sm"
            variant="secondary"
            disabled={rows.length <= pageSize}
            onclick={() => (offset += pageSize)}
          >
            Next
          </Button>
        </div>
      {/if}
    {:catch error}
      <RecordError
        {error}
        retry={() => attempt++}
      />
    {/await}
  </Card>
</div>

<style>
  @import '../records/records.css';
  @import '../records/record-list.css';
  .muted {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--font-xs);
  }

  .history-sections {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }
  .toolbar {
    justify-content: flex-start;
    flex-wrap: nowrap;
    margin-bottom: var(--space-2);
  }
  .toolbar h2 {
    margin-right: auto;
  }
  .toolbar :global(.ui-button) {
    min-height: 32px;
    padding: 4px 8px;
  }
  @container (max-width:365px) {
    .toolbar :global(.ui-button) {
      font-size: var(--font-xs);
      padding: 4px 6px;
    }
    .toolbar :global(.ui-button svg) {
      display: none;
    }
    .toolbar h2 {
      font-size: var(--font-sm);
    }
  }
</style>
