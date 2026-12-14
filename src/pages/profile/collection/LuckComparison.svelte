<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import RewardHistory from './rewards/RewardHistory.svelte';
  import RollingSparks from './RollingSparks.svelte';
  import { companionRepository } from '@/pages/companion/companion-repository';
  import Button from '@/components/controls/Button.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { recordsRepository } from '../records/records-repository';
  import { percent, recordLabel } from '../records/records-data';
  import { compareLuck, bannerOptions, type Metric } from './luck';

  type Props = { accountId: string; refresh: number } & (
    { kind: 'training' } | { kind: 'pulls'; banner?: number; filter: (id?: number) => void }
  );
  let props: Props = $props();
  let showGroups = $state(false);
  let attempt = $state(0);
  const training = $derived(props.kind === 'training');
  const metrics = $derived<Metric[]>(training ? ['blue', 'pink'] : ['character', 'support']);
  const names: Record<Metric, string> = {
    character: '3★ trainees',
    support: 'SSR supports',
    blue: '3★ blue sparks',
    pink: '3★ pink sparks'
  };
  const request = $derived.by(() => {
    attempt;
    props.refresh;
    return recordsRepository.luck(props.accountId, props.kind);
  });

  const history = $derived.by(() => {
    attempt;
    props.refresh;
    if (!training) return null;
    return companionRepository
      .listRuns(props.accountId, { status: 'completed', limit: 100 })
      .catch(() => null);
  });

  function selectBanner(value: string) {
    if (props.kind === 'pulls') props.filter(value === 'all' ? undefined : Number(value));
  }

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
          {recent}
          {samples}
          accountId={props.accountId}
        />
      {:else}
        <RewardHistory
          account={props.accountId}
          recent={[]}
        />
      {/if}
    {/await}
  {/if}
{/snippet}

{#await request}
  <p role="status">Loading {training ? 'training' : 'pull'} luck...</p>
{:then samples}
  {@const banner = props.kind === 'pulls' ? props.banner : undefined}
  {@const selection = samples.filter((row) => banner == null || row.group === banner)}
  {#if training}
    {@render rolling(samples)}
  {/if}
  {#if samples.length}
    <Card padding="sm">
      <section aria-label={training ? 'All recorded sparks' : 'Pull luck'}>
        <div
          class="toolbar"
          class:expanded={showGroups}
        >
          <h2>{training ? 'All recorded sparks' : 'Pull luck'}</h2>
          <InspectPopover label="How community rates are calculated">
            {#snippet trigger()}<InfoIcon />{/snippet}
            <strong>Community rates</strong>
            <p>
              Expected counts use community rates weighted by your {training
                ? 'runs in each region, scenario and mode'
                : 'pulls on each banner and card type'}. Only groups with at least 10 participating
              trainers are compared. {training
                ? 'Spark outcomes also depend on your build.'
                : 'These are synced results, including guaranteed pulls.'}
            </p>
          </InspectPopover>
          {#if !training}
            <div class="banners">
              <SelectField
                id="pull-banner"
                label="Pull banner"
                hideLabel
                options={bannerOptions(samples)}
                value={banner == null ? 'all' : String(banner)}
                onchange={selectBanner}
              />
            </div>
          {/if}
          <Button
            size="sm"
            variant="secondary"
            icon="chevron"
            ariaExpanded={showGroups}
            ariaControls={'compare-' + props.kind}
            onclick={() => (showGroups = !showGroups)}
          >
            {training ? 'Rates by scenario' : 'Rates by banner'}
          </Button>
        </div>
        <div class="comparisons">
          {#each metrics as metric}
            {@const group = selection.filter((row) => row.metric === metric)}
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
                    {training ? 'runs' : 'pulls'}
                  </small>
                </div>
                <div>
                  <b class="rate">{percent(stats.hits, stats.attempts)}</b>
                  <small>Your rate</small>
                </div>
                {#if stats.compared}
                  <div>
                    <strong>{stats.comparedHits} / {stats.expected.toFixed(1)}</strong>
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
                {:else}
                  <span class="basis">Waiting for 10 trainers in a matching group</span>
                {/if}
              </div>
            {/if}
          {/each}
        </div>

        {#if showGroups}<div id={'compare-' + props.kind}>
            <div class="detail">
              <span>Group</span>
              <span>You</span>
              <span>Community</span>
            </div>
            {#each selection as row}
              <div class="detail">
                <span>
                  <strong>
                    {training
                      ? (scenarioLabel(row.group) ?? 'Scenario #' + row.group)
                      : 'Banner #' + row.group}
                  </strong>
                  <small>
                    {names[row.metric]}{training
                      ? ' / ' + recordLabel(row.mode) + ' / ' + row.region.toUpperCase()
                      : ''}
                  </small>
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
                      {training ? 'runs' : 'pulls'}
                    </small>
                  {:else}
                    -
                  {/if}
                </span>
              </div>
            {/each}
          </div>{/if}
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
