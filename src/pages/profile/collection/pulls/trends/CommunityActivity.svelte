<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import { recordsRepository } from '../../../records/records-repository';
  import Card from '@/components/cards/Card.svelte';
  import PickupImages from '@/components/cards/PickupImages.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { bannerName, type PullCatalog } from '../pull-data';
  import type { Pull, Samples } from '../pull-history';
  import {
    bannerMonths,
    bannerTotals,
    matchedVolume,
    personalBanners,
    rankBanners,
    standardPrice,
    type Activity,
    type Unit
  } from './pull-stats';

  interface Props {
    catalog: PullCatalog;
    samples: Samples;
    pulls: Pull[];
    select: (banner: number) => void;
  }
  let { catalog, samples, pulls, select }: Props = $props();
  const pageSize = 12;
  const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
  let attempt = $state(0);
  let filter = $state('all');
  let month = $state('all');
  let query = $state('');
  const search = $derived(query.trim().toLowerCase());
  let unit = $state<Unit>('carats');
  let limit = $state(pageSize);
  let expanded = $state<string>();

  const personal = $derived(personalBanners(pulls, month));
  const request = $derived.by(() => {
    attempt;
    return recordsRepository.scoutActivity(getAbortSignal());
  });

  function resetList() {
    limit = pageSize;
    expanded = undefined;
  }

  function changeMetric(value: string) {
    unit = value === 'pulls' ? 'pulls' : 'carats';
    resetList();
  }

  function changeMonth(value: string) {
    month = value;
    resetList();
  }

  function retry() {
    resetList();
    attempt++;
  }

  function shareLabel(share: number | null) {
    if (share === null) return '-';
    if (share > 0 && share < 0.0005) return '<0.1%';
    return percent.format(share);
  }
</script>

{#snippet rankings(activity: Activity[] | null)}
  {@const matched = activity === null}
  {@const metric = matched ? 'pulls' : unit}
  {@const months = activity ? bannerMonths(activity) : []}
  {@const labels = new Map(months.map((m) => [m.value, m.label]))}
  {@const banners = activity ? bannerTotals(activity, month) : matchedVolume(samples)}
  {@const ranked = rankBanners(banners, filter, metric)}
  {@const matches = search
    ? ranked.filter(
        (row) =>
          bannerName(row.banner, catalog).toLowerCase().includes(search) ||
          String(row.banner) === search
      )
    : ranked}
  {@const carats = metric === 'carats'}
  {@const caratLabel = matched ? 'Full price' : 'Est. carats'}
  {#if !matched || banners.length}
    <Card padding="sm">
      <section
        aria-label="Community banners"
        class:carats
      >
        <header>
          <div class="title">
            <h3>{matched ? 'Matched banners' : 'Banner rankings'}</h3>
            <InspectPopover label="About banner rankings">
              {#snippet trigger()}<InfoIcon />{/snippet}
              {#if matched}
                <p>
                  These are community pulls on your banners only. Full price counts all pulls at {standardPrice}
                  carats, including free pulls and tickets.
                </p>
              {:else}
                <p>
                  Estimated carats count {standardPrice} per pull after removing reported free pulls.
                  Tickets, discounts and missing free flags can raise the estimate.
                </p>
                <p>
                  Each banner needs 10 participating trainers per scout type and month. Months use
                  UTC.
                </p>
              {/if}
              <p>
                Share uses all banners for the selected month and scout type. Searching keeps the
                original ranks and shares. Bars compare each banner with the top one.
              </p>
            </InspectPopover>
          </div>
          {#if !matched}
            <SegmentedControl
              compact
              label="Rank banners by"
              options={[
                { value: 'carats', label: 'Carats' },
                { value: 'pulls', label: 'Pulls' }
              ]}
              value={metric}
              onchange={changeMetric}
            />
          {/if}
          <div class="search">
            <TextField
              id="community-banner-search"
              label="Search community banners"
              hideLabel
              type="search"
              prefixIcon="search"
              placeholder="Find a banner"
              bind:value={query}
              oninput={resetList}
            />
          </div>
          <div class="filters">
            <SegmentedControl
              compact
              label="Community scout type"
              options={[
                { value: 'all', label: 'All' },
                { value: 'character', label: 'Trainees' },
                { value: 'support', label: 'Supports' }
              ]}
              bind:value={filter}
              onchange={resetList}
            />
            {#if months.length > 1}
              <div class="month">
                <SelectField
                  id="activity-month"
                  label="Banner month"
                  hideLabel
                  options={[{ value: 'all', label: 'All months' }, ...months]}
                  value={month}
                  onchange={changeMonth}
                />
              </div>
            {/if}
          </div>
        </header>
        {#if ranked.length && !matches.length}
          <EmptyState
            compact
            title="No matching banners"
            description="Try another banner name or clear the search."
          />
        {:else if !ranked.length}
          <EmptyState
            compact
            title="No published banners for this selection"
            description="Try another month or scout type."
          />
        {:else}
          <div
            class="entry labels table-heading"
            aria-hidden="true"
          >
            <span>#</span>
            <span>Banner</span>
            <span class="share">Share</span>
            <span class="extra">{matched ? 'Trainers' : 'Free'}</span>
            <span class="secondary">{carats ? 'Pulls' : caratLabel}</span>
            <span class="primary">{carats ? caratLabel : 'Pulls'}</span>
          </div>
          <ol>
            {#each matches.slice(0, limit) as row (row.type + '/' + row.banner)}
              {@const key = row.type + '/' + row.banner}
              {@const name = bannerName(row.banner, catalog)}
              {@const mine = personal.get(key)}
              {@const banner = catalog.banners.get(row.banner)}
              {@const isOpen = expanded === key}
              {@const pickup = banner?.pickups?.[0]}
              {@const publishedMonths = row.source === 'published' ? row.months : []}
              {@const start = publishedMonths[0]?.month}
              {@const end = publishedMonths.at(-1)?.month}
              <li>
                <button
                  class="entry"
                  type="button"
                  aria-label={'Details for ' + name}
                  aria-expanded={isOpen}
                  onclick={() => (expanded = isOpen ? undefined : key)}
                >
                  <span class="rank">{row.rank}</span>
                  <span class="identity">
                    {#if banner?.image}
                      <img
                        src={banner.image}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        onerror={(e) => e.currentTarget.setAttribute('hidden', '')}
                      />
                    {/if}
                    {#if pickup}
                      <img
                        class="pickup"
                        src={pickup.image}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        onerror={(e) => e.currentTarget.setAttribute('hidden', '')}
                      />
                    {/if}
                    <span class="copy">
                      <strong title={name}>{name}</strong>
                      <small>
                        {row.type === 'character' ? 'Trainee' : 'Support'}
                        {#if mine}
                          <span class="personal">You pulled {mine.pulls.toLocaleString()}</span>
                        {/if}
                        <span class="meta">
                          {#if row.source === 'matched'}{row.trainers.toLocaleString()} trainers
                          {:else if carats}{row.pulls.toLocaleString()} pulls
                          {:else}{row.free.toLocaleString()} free{/if}
                        </span>
                        {#if start}
                          <span class="period">
                            {#if end && start !== end}
                              {labels.get(start)} - {labels.get(end)}
                            {:else}
                              {labels.get(start)}
                            {/if}
                          </span>
                        {/if}
                      </small>
                    </span>
                  </span>
                  <span class="share">
                    <span
                      class="meter"
                      aria-hidden="true"
                    >
                      <span style:width={row.relative * 100 + '%'}></span>
                    </span>
                    <span>
                      <span class="sr-only">Share of {metric}</span>
                      {shareLabel(row.share)}
                    </span>
                  </span>
                  <span class="extra">
                    <span class="sr-only">{matched ? 'Trainers' : 'Free pulls'}</span>
                    {(row.source === 'matched' ? row.trainers : row.free).toLocaleString()}
                  </span>
                  <span class="secondary">
                    <span class="sr-only">{carats ? 'Pulls' : caratLabel}</span>
                    {(carats ? row.pulls : row.carats).toLocaleString()}
                  </span>
                  <strong class="primary">
                    <span class="sr-only">{carats ? caratLabel : 'Pulls'}</span>
                    {row[metric].toLocaleString()}
                  </strong>
                  <span class="detail-action">
                    <Icon
                      name="chevron"
                      size={16}
                    />
                  </span>
                </button>
                {#if isOpen}
                  <div class="detail">
                    <div class="about">
                      {#if banner?.image}<img
                          src={banner.image}
                          alt=""
                          loading="lazy"
                          onerror={(e) => e.currentTarget.setAttribute('hidden', '')}
                        />{/if}
                      <div>
                        {#if !mine}<strong>{name}</strong>{/if}
                        {#if mine}
                          <div class="my-pulls">
                            <span>
                              {mine.pulls.toLocaleString()}
                              {mine.pulls === 1 ? 'pull' : 'pulls'} / {mine.carats.toLocaleString()} est.
                              carats
                            </span>
                            <Button
                              size="sm"
                              variant="secondary"
                              ariaLabel={'View my pulls on ' + name}
                              onclick={() => select(row.banner)}
                            >
                              My pulls
                            </Button>
                          </div>
                        {/if}
                        {#if banner?.pickups?.length}<PickupImages
                            items={banner.pickups}
                            wrap
                          />{/if}
                      </div>
                    </div>
                    {#if row.source === 'matched'}
                      <div class="matched">
                        {row.trainers.toLocaleString()} trainers / {row.carats.toLocaleString()} carats
                        at full price
                      </div>
                    {:else}
                      <table aria-label={'Monthly pulls for ' + name}>
                        <thead>
                          <tr class="table-heading">
                            <th>Month</th>
                            <th>Trainers</th>
                            <th>Pulls</th>
                            <th>Free</th>
                            <th>Est. carats</th>
                          </tr>
                        </thead>
                        <tbody>
                          {#each row.months as part}
                            <tr>
                              <th scope="row">
                                {labels.get(part.month)}
                              </th>
                              <td>{part.trainers.toLocaleString()}</td>
                              <td>
                                {part.pulls.toLocaleString()}
                                <span class="mean">
                                  {(part.pulls / part.trainers).toLocaleString('en-US', {
                                    maximumFractionDigits: 1
                                  })} per trainer
                                </span>
                              </td>
                              <td>{part.free.toLocaleString()}</td>
                              <td>{part.carats.toLocaleString()}</td>
                            </tr>
                          {/each}
                        </tbody>
                      </table>
                    {/if}
                  </div>
                {/if}
              </li>
            {/each}
          </ol>
          {#if matches.length > limit}
            <Button
              size="sm"
              variant="secondary"
              onclick={() => (limit += pageSize)}
            >
              Show {Math.min(matches.length - limit, pageSize)} more
            </Button>
          {/if}
        {/if}
      </section>
    </Card>
  {/if}
{/snippet}

{#await request}
  <Spinner
    centered
    label="Loading community banners"
  />
{:then rows}
  {#if rows.length}
    {@render rankings(rows)}
  {:else}
    <EmptyState
      title="No banners published yet"
      description="A banner needs 10 participating trainers in the same month and scout type."
    />
  {/if}
{:catch}
  <div
    class="notice"
    role="status"
  >
    <span>
      Community rankings unavailable.{#if samples.some((row) => row.community)}
        Showing only banners you pulled on.{/if}
    </span>
    <Button
      size="sm"
      variant="secondary"
      onclick={retry}
    >
      Retry
    </Button>
  </div>
  {@render rankings(null)}
{/await}

<style>
  @import './community.css';
  @import '@/components/data/table-heading.css';
</style>
