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
    expanded: boolean;
    target: PlannerTarget;
    bannerDates: string;
    projection: TargetProjection;
    gacha?: PlannerGachaEntry;
    paidOnly: boolean;
    cardKind: 'support' | 'character';
    onupdate?: (mutator: (target: PlannerTarget) => void) => void;
  }

  let { expanded, target, projection, bannerDates, gacha, paidOnly, cardKind, onupdate }: Props =
    $props();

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
  class:expanded
  aria-label={`Projected balance through ${timingDescription}: ${caratLabel}${paidOnly ? '' : ', ' + ticketLabel}`}
>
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
  <InspectPopover label={'Carat breakdown for ' + target.title}>
    {#snippet trigger()}
      <span class="balance-trigger">
        <span class="balance-label">Carats before and after</span>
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
            src={itemIcon(ticketKind === 'support' ? 111 : 41)}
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

<style>
  .at-pull {
    grid-area: balance;
    min-width: 0;
    display: grid;
    grid-template-columns: var(--timing-columns);
    align-items: center;
    gap: 8px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    --inspect-popover-width: 360px;
    --inspect-popover-padding: 10px;
  }
  .pull-date-trigger,
  .pull-date-readonly {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    align-content: space-evenly;
    column-gap: 6px;
    min-height: var(--row-control-height);
    width: 100%;
    box-sizing: border-box;
    font-size: 10px;
    line-height: 10px;
    text-align: center;
  }
  .pull-timing {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    white-space: nowrap;
    font-weight: 700;
    font-size: 11px;
  }
  .banner-range {
    color: var(--text-secondary);
    font-weight: 400;
    text-wrap: balance;
  }
  .at-pull > :global(.inspect:first-child .trigger) {
    width: 100%;
  }
  .pull-date-trigger {
    border: 1px solid var(--factor-field-border);
    border-radius: var(--radius-sm);
    background: var(--factor-field-bg);
    color: var(--text-primary);
    transition:
      border-color var(--duration-fast),
      color var(--duration-fast);
  }
  .timing-short {
    display: none;
  }
  .pull-date-trigger:hover {
    border-color: var(--border-secondary);
    color: var(--text-primary);
  }
  .pull-date-popover {
    display: grid;
    gap: 8px;
  }
  .pull-date-popover strong {
    font-size: 12px;
  }
  .pull-date-popover small {
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.35;
  }
  .balance-trigger {
    display: grid;
    gap: 3px;
  }
  .balance-label {
    color: var(--text-secondary);
    font-size: 11px;
  }
  .resource-details {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 6px;
  }
  .carat-balance:hover {
    color: var(--accent-primary);
  }
  .carat-balance,
  .resource-details > span {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 4px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    white-space: nowrap;
  }
  .at-pull img {
    object-fit: contain;
  }
  .at-pull em {
    font-style: normal;
    font-weight: 700;
  }
  .carat-balance {
    font-size: 12px;
    padding: 1px 0;
    row-gap: 0;
    line-height: 1.15;
    text-align: right;
    background: transparent;
  }
  .carat-balance b {
    color: var(--text-secondary);
    font-weight: 500;
  }
  @container planner-targets (700px <= width < 870px) or (width >= 1160px) {
    .balance-label {
      display: none;
    }
  }
  @container planner-targets (width < 870px) or (1160px <= width < 1248px) {
    .timing-long {
      display: none;
    }
    .timing-short {
      display: inline;
    }
    .carat-balance {
      font-size: 11px;
    }
    .carat-balance img {
      width: 14px;
      height: 14px;
    }
  }
  @container planner-targets (1160px <= width < 1248px) {
    .carat-balance {
      display: grid;
    }
  }
  .carat-balance.large {
    display: grid;
  }
  .carat-balance img,
  .carat-balance :global(svg) {
    grid-row: 1 / 3;
  }
  .carat-balance em {
    grid-area: 2 / 2;
  }
  @container planner-targets (width < 1160px) {
    .at-pull {
      display: contents;
    }
    .at-pull > :global(:first-child) {
      grid-area: title;
      justify-self: end;
      width: var(--pull-date-width);
    }
    .at-pull > :global(:last-child) {
      grid-area: balance;
      justify-self: start;
    }
  }
  @container planner-targets (width < 700px) {
    .at-pull:not(.expanded) > :global(:last-child) {
      display: none;
    }
    .at-pull.expanded > :global(:last-child) {
      grid-area: auto;
      grid-column: 1 / -1;
      justify-self: stretch;
      border-top: 1px solid var(--border-subtle);
      margin-top: 2px;
    }
    .balance-trigger {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .balance-trigger .carat-balance {
      display: inline-flex;
    }
    .at-pull :global(.inspect .trigger) {
      width: 100%;
      min-width: 0;
      min-height: var(--row-control-height);
    }
  }
</style>
