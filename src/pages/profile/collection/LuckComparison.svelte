<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import { publicLuckRuns } from './history-logs';
  import type { CollectionViewer } from './collection-access';
  import type { CharacterData } from '@/lib/game-data/characters';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Card from '@/components/cards/Card.svelte';
  import RewardHistory from './rewards/RewardHistory.svelte';
  import RollingSparks from './RollingSparks.svelte';
  import { companionRepository } from '@/pages/companion/companion-repository';
  import Button from '@/components/controls/Button.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { recordsRepository } from '../records/records-repository';
  import { percent, recordLabel } from '../records/records-data';
  import { compareLuck, type Metric } from './luck';

  let {
    accountId,
    viewer = 'owner',
    characters
  }: {
    viewer?: CollectionViewer;
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
  } = $props();
  let showGroups = $state(false);
  let attempt = $state(0);
  const metrics: Metric[] = ['blue', 'pink'];
  const names: Record<Metric, string> = {
    character: '3★ trainees',
    support: 'SSR supports',
    blue: '3★ blue sparks',
    pink: '3★ pink sparks'
  };
  const request = $derived.by(() => {
    attempt;
    return recordsRepository.luck(accountId, 'training', getAbortSignal(), viewer);
  });

  const history = $derived.by(() => {
    attempt;
    if (viewer === 'visitor') return publicLuckRuns(accountId, getAbortSignal()).catch(() => null);

    return companionRepository
      .listRuns(accountId, { status: 'completed', limit: 100 })
      .catch(() => null);
  });

  function difference(value: number) {
    const rounded = Math.round(value * 10) / 10;
    if (rounded === 0) return 'At average';
    return Math.abs(rounded).toLocaleString('en-US') + (rounded > 0 ? ' above' : ' below');
  }
</script>

{#snippet rolling(samples: Awaited<ReturnType<typeof recordsRepository.luck>>)}
  {#if history}
    {#await history}
      <p role="status">Loading recent runs...</p>
    {:then recent}
      {#if recent === null}
        <p>
          Recent runs are unavailable. <Button
            variant="ghost"
            size="sm"
            onclick={() => attempt++}
          >
            Retry
          </Button>
        </p>
      {:else if recent.length}
        <RollingSparks
          {characters}
          {recent}
          {viewer}
          {samples}
          {accountId}
          refresh={() => attempt++}
        />
      {:else}
        <EmptyState
          compact
          icon="activity"
          title={viewer === 'owner' ? 'No completed runs yet' : 'No public runs'}
          description={viewer === 'owner'
            ? 'Finish a career and sync it to see your training and spark trends.'
            : 'There are no shared runs to compare.'}
        >
          {#snippet actions()}
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              onclick={() => attempt++}
            >
              Refresh
            </Button>
          {/snippet}
        </EmptyState>
        {#if viewer === 'owner'}
          <RewardHistory
            account={accountId}
            recent={[]}
          />
        {/if}
      {/if}
    {/await}
  {/if}
{/snippet}

{#await request}
  <p role="status">Loading training luck...</p>
{:then samples}
  {@render rolling(samples)}
  {#if samples.length}
    <Card padding="sm">
      <section aria-label="Blue and pink sparks across all runs">
        <div
          class="toolbar"
          class:expanded={showGroups}
        >
          <h2>{viewer === 'visitor' ? 'Public run 3★ rates' : 'Lifetime 3★ rates'}</h2>
          <InspectPopover label="How community rates are calculated">
            {#snippet trigger()}<InfoIcon />{/snippet}
            <strong>Community rates</strong>
            <p>
              Expected counts use community rates weighted by the recorded runs in each region,
              scenario and mode. Only groups with at least 10 participating trainers are compared.
              Spark outcomes also depend on the build. The bar shows the 3★ rate in matched runs.
              The marker shows the expected rate for those runs.
            </p>
          </InspectPopover>

          <Button
            size="sm"
            variant="secondary"
            icon="chevron"
            ariaLabel="Rates by scenario"
            ariaExpanded={showGroups}
            ariaControls="compare-training"
            onclick={() => (showGroups = !showGroups)}
          >
            <span class="full-label">Rates by scenario</span>
            <span class="short-label">Scenarios</span>
          </Button>
        </div>
        <div class="comparisons">
          {#each metrics as metric}
            {@const group = samples.filter((row) => row.metric === metric)}
            {@const stats = compareLuck(group)}
            {#if stats.attempts}
              <div
                class="outcome"
                class:pink={metric === 'pink'}
              >
                <div>
                  <strong>{names[metric]}</strong>
                  <small>
                    {stats.hits.toLocaleString()} of {stats.attempts.toLocaleString()}
                    runs
                  </small>
                </div>
                <div>
                  <b class="rate">{percent(stats.hits, stats.attempts)}</b>
                  <small>Your rate</small>
                </div>
                {#if stats.compared}
                  <div>
                    <strong>
                      {stats.comparedHits.toLocaleString()} / {stats.expected.toFixed(1)}
                    </strong>
                    <small>Seen / expected</small>
                  </div>
                  <div>
                    <strong
                      class:positive={stats.comparedHits > stats.expected}
                      class:negative={stats.comparedHits < stats.expected}
                    >
                      {difference(stats.comparedHits - stats.expected)}
                    </strong>
                    <small>{stats.compared.toLocaleString()} matched</small>
                  </div>
                  <div
                    class="matched-rates"
                    aria-hidden="true"
                    title={'Matched runs, ' +
                      percent(stats.comparedHits, stats.compared) +
                      ' seen / ' +
                      percent(stats.expected, stats.compared) +
                      ' expected'}
                  >
                    <span style:width={(100 * stats.comparedHits) / stats.compared + '%'}></span>
                    <i style:left={(100 * stats.expected) / stats.compared + '%'}></i>
                  </div>
                {:else}
                  <span class="basis">Waiting for 10 trainers in a matching group</span>
                {/if}
              </div>
            {/if}
          {/each}
        </div>

        {#if showGroups}
          <div id="compare-training">
            <div class="detail">
              <span>Group</span>
              <span>You</span>
              <span>Community</span>
            </div>
            {#each samples as row}
              {@const scenario = scenarioLabel(row.group) ?? 'Scenario #' + row.group}
              {@const mode = recordLabel(row.mode) + ' / ' + row.region.toUpperCase()}
              <div class="detail">
                <span>
                  <strong title={scenario}>{scenario}</strong>
                  <small>{names[row.metric]}</small>
                  <small>{mode}</small>
                </span>
                <span>
                  {percent(row.hits, row.attempts)}
                  <small>{row.hits} / {row.attempts}</small>
                </span>
                <span>
                  {#if row.community}
                    {percent(row.community.hits, row.community.attempts)}
                    <small>{row.community.trainers.toLocaleString()} trainers</small>
                    <small>
                      {row.community.attempts.toLocaleString()}
                      runs
                    </small>
                  {:else}
                    -
                  {/if}
                </span>
              </div>
            {/each}
          </div>
        {/if}
      </section>
    </Card>
  {/if}
{:catch}
  <p>
    Luck comparison unavailable. <Button
      variant="ghost"
      size="sm"
      onclick={() => attempt++}
    >
      Retry
    </Button>
  </p>
  {@render rolling([])}
{/await}

<style>
  @import '../records/record-toolbar.css';
  @import './luck.css';
</style>
