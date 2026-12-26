<script
  module
  lang="ts"
>
  const shortDateFormatter = new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC'
  });

  const fullDateFormatter = new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });
</script>

<script lang="ts">
  import { itemIcon } from '@/lib/game-assets/art-links';
  import {
    availableCrystals,
    type PlannerGachaEntry,
    type PlannerTarget,
    type TargetProjection
  } from '@/lib/carat-planner/carat-planner';
  import Icon from '@/components/Icon.svelte';
  import PlannerCaratBreakdown from './PlannerCaratBreakdown.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';

  interface Props {
    target: PlannerTarget;
    bannerDates: string;
    projection: TargetProjection;
    gacha?: PlannerGachaEntry;
    paidOnly: boolean;
    cardKind: 'support' | 'character';
    onupdate?: (mutator: (target: PlannerTarget) => void) => void;
  }

  let { target, projection, bannerDates, gacha, paidOnly, cardKind, onupdate }: Props = $props();

  const stepUp = $derived(gacha?.step_up);
  const ticketKind = $derived(
    (gacha?.ticket_currency ??
      (cardKind === 'support' && !stepUp ? 'support_ticket' : 'uma_ticket')) === 'support_ticket'
      ? 'support'
      : 'uma'
  );

  const ticketCount = $derived(
    projection.balanceBefore[ticketKind === 'support' ? 'supportTickets' : 'umaTickets'] ?? 0
  );

  const ticketIcon = $derived(itemIcon(ticketKind === 'support' ? 111 : 41));
  const hasTicketBalance = $derived(!paidOnly && !projection.completed);

  const sameDayBanner = $derived(
    Boolean(target.bannerStart && (!target.bannerEnd || target.bannerStart === target.bannerEnd))
  );

  function formatDate(value: string, full = false): string {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime())
      ? (full ? fullDateFormatter : shortDateFormatter).format(date)
      : value;
  }

  const shortPullDate = $derived(formatDate(projection.pullDate));
  const fullPullDate = $derived(formatDate(projection.pullDate, true));

  const timingLabel = $derived(
    target.pullTiming === 'custom'
      ? `Pull on ${shortPullDate}`
      : sameDayBanner
        ? `At pull (${shortPullDate})`
        : target.pullTiming === 'start'
          ? `At start (${shortPullDate})`
          : `At end (${shortPullDate})`
  );

  const compactTiming = $derived.by(() => {
    if (target.pullTiming === 'custom') return 'Pull on ' + shortPullDate;
    if (sameDayBanner) return 'Pull date';

    return target.pullTiming === 'start' ? 'Pull at start' : 'Pull at end';
  });

  const timingDescription = $derived(
    target.pullTiming === 'custom'
      ? `custom pull date ${fullPullDate}`
      : sameDayBanner
        ? fullPullDate
        : target.pullTiming === 'start'
          ? `banner start, ${fullPullDate}`
          : `banner end, ${fullPullDate}`
  );

  const ticketLabel = $derived(
    `${ticketCount} ${ticketKind === 'support' ? 'support' : 'Trainee'} tickets available on ${fullPullDate}, ${projection.ticketPulls ? `${projection.ticketPulls} used and ${ticketCount - projection.ticketPulls} remaining` : 'none used'}`
  );

  const caratsBefore = $derived(
    (projection.balanceBefore.freeJewels ?? 0) + (projection.balanceBefore.paidJewels ?? 0)
  );

  const caratsAfter = $derived(
    (projection.freeJewelsAfter ?? 0) + (projection.paidJewelsAfter ?? 0)
  );

  const paidReserved = $derived(
    !paidOnly && !target.allowPaidJewels && projection.balanceBefore.paidJewels > 0
  );
  const caratLabel = $derived(
    `${caratsBefore.toLocaleString()} Carats through ${timingDescription} (${projection.balanceBefore.freeJewels.toLocaleString()} free, ${projection.balanceBefore.paidJewels.toLocaleString()} paid), ${(caratsBefore - caratsAfter).toLocaleString()} spent, ${caratsAfter.toLocaleString()} remaining${paidReserved ? '. Paid Carats are reserved and will not be spent.' : ''}`
  );

  function setPullTiming(value: string): void {
    if (!onupdate || (value !== 'start' && value !== 'end' && value !== 'custom')) return;
    onupdate((item) => {
      item.pullTiming = value;
      if (value === 'custom' && !item.customPullDate) {
        item.customPullDate = item.bannerStart ?? projection.pullDate;
      }
    });
  }
</script>

{#snippet pullDate()}
  <span class="pull-timing">
    <span class="timing-long">{timingLabel}</span>
    <span class="timing-short">{compactTiming}</span>
    {#if onupdate}
      <Icon
        name="chevron"
        size={10}
      />
    {/if}
  </span>
  <span class="banner-range">{bannerDates}</span>
{/snippet}

<div
  class="at-pull"
  aria-label={`Projected balance through ${timingDescription}: ${caratLabel}${paidOnly ? '' : ', ' + ticketLabel}`}
>
  <span
    class="pull-date-label"
    aria-hidden="true"
  >
    Pull date
  </span>
  {#if onupdate}
    <InspectPopover
      label={`Pull date for ${target.title}`}
      description={timingDescription + '. Banner dates ' + bannerDates}
      align="start"
    >
      {#snippet trigger()}
        <span
          class="pull-date-trigger"
          title={`Projected through ${timingDescription}. Click to change pull date.`}
        >
          {@render pullDate()}
        </span>
      {/snippet}
      <div class="pull-date-popover">
        <strong>Pull date</strong>
        <small>{bannerDates}</small>
        <SegmentedControl
          label={`Pull timing for ${target.title}`}
          compact
          options={[
            { value: 'start', label: 'Banner start', short: 'Start' },
            { value: 'end', label: 'Banner end', short: 'End' },
            { value: 'custom', label: 'Custom date', short: 'Custom' }
          ]}
          value={target.pullTiming}
          onchange={setPullTiming}
        />
        {#if target.pullTiming === 'custom'}
          <TextField
            id={`at-pull-date-${target.id}`}
            label="Pull date"
            type="date"
            value={target.customPullDate ?? target.bannerStart ?? projection.pullDate}
            oninput={(event) =>
              onupdate?.(
                (item) => (item.customPullDate = (event.currentTarget as HTMLInputElement).value)
              )}
          />
        {/if}
        <small>Includes income and rewards through {fullPullDate}.</small>
      </div>
    </InspectPopover>
  {:else}
    <span class="pull-date-readonly">{@render pullDate()}</span>
  {/if}
  <div class="pull-balance">
    <InspectPopover
      label={'Carat breakdown for ' + target.title}
      description={hasTicketBalance ? caratLabel + ', ' + ticketLabel : caratLabel}
    >
      {#snippet trigger()}
        <span
          class="carat-balance"
          class:large={caratsBefore >= 100000}
          title={caratLabel}
        >
          <img
            src={itemIcon(43)}
            width="18"
            height="18"
            alt="Carats"
          />
          <b>{caratsBefore.toLocaleString()}</b>
          <em>→ {caratsAfter.toLocaleString()}</em>
          <Icon
            name="chevron"
            size={12}
          />
        </span>
        <span
          class="ticket-balance"
          title={hasTicketBalance ? ticketLabel : undefined}
        >
          {#if hasTicketBalance}
            <span
              class="ticket-label"
              aria-hidden="true"
            >
              Tickets
            </span>
            <span
              class="ticket-count"
              aria-hidden="true"
            >
              <img
                src={ticketIcon}
                width="16"
                height="16"
                alt=""
              />
              <strong>{projection.ticketPulls}</strong>
              <span>/ {ticketCount}</span>
            </span>
          {:else}
            <span>Tickets -</span>
          {/if}
        </span>
      {/snippet}
      <PlannerCaratBreakdown
        {projection}
        {fullPullDate}
        {paidOnly}
        {paidReserved}
      />
      {#if !paidOnly}
        <div class="resource-details">
          <span title={ticketLabel}>
            <img
              src={ticketIcon}
              width="18"
              height="18"
              alt=""
            />
            <span>{ticketKind === 'support' ? 'Support' : 'Trainee'} tickets</span>
            <b>{ticketCount}</b>
            {#if projection.ticketPulls}
              <em>→ {ticketCount - projection.ticketPulls}</em>
            {/if}
          </span>
          {#if cardKind === 'support' && !stepUp}
            {#each ['rainbow', 'gold'] as kind}
              <span
                title={`${kind === 'rainbow' ? 'Rainbow' : 'Gold'} Uncap Crystals available on ${fullPullDate}`}
              >
                <img
                  src={itemIcon(kind === 'rainbow' ? 144 : 145)}
                  width="18"
                  height="18"
                  alt=""
                />
                <b>
                  {kind === 'rainbow'
                    ? availableCrystals(
                        projection.balanceBefore.rainbowFullCrystals,
                        projection.balanceBefore.rainbowCrystals
                      )
                    : availableCrystals(
                        projection.balanceBefore.goldFullCrystals,
                        projection.balanceBefore.goldCrystals
                      )}
                </b>
              </span>
            {/each}
          {/if}
        </div>
      {/if}
    </InspectPopover>
  </div>
</div>

<style>
  @import './planner-target-at-pull.css';
</style>
