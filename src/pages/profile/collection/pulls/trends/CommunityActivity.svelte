<script lang="ts">
  import type { Samples } from '../pull-history';
  import { getAbortSignal } from 'svelte';
  import { recordsRepository } from '../../../records/records-repository';
  import Button from '@/components/controls/Button.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Card from '@/components/cards/Card.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import { type PullCatalog, bannerName } from '../pull-data';
  import VolumeChart from './VolumeChart.svelte';
  import { monthlyTotals, bannerTotals, matchedVolume, type Unit } from './pull-stats';

  let { catalog, samples }: { catalog: PullCatalog; samples: Samples } = $props();
  let attempt = $state(0);
  let filter = $state('all');
  let month = $state('all');
  let limit = $state(8);
  let unit = $state<Unit>('pulls');
  const request = $derived.by(() => {
    attempt;
    return recordsRepository.scoutActivity(getAbortSignal());
  });

  function changeMonth(key: string) {
    month = key;
    limit = 8;
  }

  function changeType(value: string) {
    filter = value;
    changeMonth('all');
  }
</script>

{#await request}
  <Spinner
    centered
    label="Loading community activity"
  />
{:then rows}
  {#if !rows.length}
    <EmptyState
      title="No monthly groups yet"
      description="A banner needs 10 participating trainers in the same month and scout type before its totals appear."
    />
  {:else}
    {@const filtered = rows.filter((r) => filter === 'all' || r.type === filter)}
    {@const activity = monthlyTotals(filtered)}
    {@const ranked = bannerTotals(filtered, month, unit)}
    <div class="scope">
      <strong>Community activity</strong>
      <SegmentedControl
        compact
        label="Community scout type"
        options={[
          { value: 'all', label: 'All' },
          { value: 'character', label: 'Trainees' },
          { value: 'support', label: 'Supports' }
        ]}
        value={filter}
        onchange={changeType}
      />
    </div>
    {#if filtered.length}
      <VolumeChart
        buckets={activity.buckets}
        total={activity.total}
        period="month"
        bind:unit
        selectMonth={changeMonth}
      />
      <Card padding="sm">
        <section aria-label="Community banners">
          <header>
            <h3>Top banners</h3>
            <div class="month">
              <SelectField
                id="activity-month"
                label="Banner month"
                hideLabel
                options={[
                  { value: 'all', label: 'All months' },
                  ...activity.buckets
                    .filter((bucket) => bucket.pulls > 0)
                    .map((b) => ({ value: b.key, label: b.label }))
                    .reverse()
                ]}
                value={month}
                onchange={changeMonth}
              />
            </div>
          </header>
          <div class="entry labels">
            <span>Banner</span>
            <span class="meter"></span>
            <span>Pulls</span>
            <span class="free">Free</span>
            <span>Est. carats</span>
          </div>
          {#each ranked.slice(0, limit) as row}
            {@const name = bannerName(row.banner, catalog)}
            {@const image = catalog.banners.get(row.banner)?.image}
            <div class="entry">
              <div class="identity">
                {#if image}<img
                    src={image}
                    alt=""
                    loading="lazy"
                    onerror={(e) => e.currentTarget.setAttribute('hidden', '')}
                  />{/if}
                <div>
                  <strong title={name}>{name}</strong>
                  <small>
                    {row.type === 'character' ? 'Trainee' : 'Support'}{#if image}
                      / #{row.banner}{/if}
                  </small>
                </div>
              </div>
              <div
                class="meter"
                aria-hidden="true"
              >
                <div
                  class:carats={unit === 'carats'}
                  style:width={(100 * row[unit]) / Math.max(1, ranked[0]?.[unit] ?? 0) + '%'}
                ></div>
              </div>
              <span class:active={unit === 'pulls'}>{row.pulls.toLocaleString()}</span>
              <span class="free">{row.free.toLocaleString()}</span>
              <span class:active={unit === 'carats'}>{row.carats.toLocaleString()}</span>
            </div>
          {/each}
          {#if ranked.length > limit}<Button
              size="sm"
              variant="secondary"
              onclick={() => (limit += 12)}
            >
              Show {Math.min(ranked.length - limit, 12)} more
            </Button>{/if}
        </section>
      </Card>
    {:else}
      <EmptyState
        title="No monthly groups for this scout type"
        description="Try all scouts to see other banners."
      />
    {/if}
    <p>
      Monthly totals include groups of 10 or more participating trainers per banner and scout type.
      Carats are estimates, excluding reported free pulls. Select a month to filter the rankings.
    </p>
  {/if}
{:catch}
  {@const matched = matchedVolume(samples, catalog)}
  {#if matched.buckets.length}
    <VolumeChart
      buckets={matched.buckets}
      total={matched.total}
      period="banner"
      bind:unit
    />
    <p>
      Only community results for banners you pulled on are available. Full-price value includes free
      pulls, tickets and discounts.
    </p>
  {/if}
  <div
    class="scope"
    role="status"
  >
    Monthly totals unavailable. <Button
      size="sm"
      variant="secondary"
      onclick={() => attempt++}
    >
      Retry
    </Button>
  </div>
{/await}

<style>
  @import './community.css';
</style>
