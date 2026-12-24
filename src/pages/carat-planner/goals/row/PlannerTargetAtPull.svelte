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
    projection: TargetProjection;
    gacha?: PlannerGachaEntry;
    paidOnly: boolean;
    cardKind: 'support' | 'character';
    onupdate?: (mutator: (target: PlannerTarget) => void) => void;
  }

  let { target, projection, gacha, paidOnly, cardKind, onupdate }: Props = $props();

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

<div
  class="at-pull"
  aria-label={`Projected balance through ${timingDescription}: ${caratLabel}${paidOnly ? '' : ', ' + ticketLabel}`}
>
  {#if onupdate}
    <InspectPopover
      label={`Pull date for ${target.title}`}
      align="start"
    >
      {#snippet trigger()}
        <span
          class="pull-date-trigger"
          title={`Projected through ${timingDescription}. Click to change pull date.`}
        >
          <span>{timingLabel}</span>
          <Icon
            name="chevron"
            size={11}
          />
        </span>
      {/snippet}
      <div class="pull-date-popover">
        <strong>Pull date</strong>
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
    <small>{timingLabel}</small>
  {/if}
  <InspectPopover label={'Carat breakdown for ' + target.title}>
    {#snippet trigger()}
      <span
        class="carat-balance"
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
        <span>left</span>
        <Icon
          name="chevron"
          size={12}
        />
      </span>
    {/snippet}
    <PlannerCaratBreakdown
      {projection}
      {fullPullDate}
      {paidOnly}
      {paidReserved}
    />
  </InspectPopover>
  {#if !paidOnly}
    <span title={ticketLabel}>
      <img
        src={itemIcon(ticketKind === 'support' ? 111 : 41)}
        width="18"
        height="18"
        alt=""
      />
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
  {/if}
</div>

<style>
  .at-pull {
    grid-column: 1/-1;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    --inspect-popover-width: 360px;
    --inspect-popover-padding: 10px;
  }
  .at-pull > small {
    text-transform: uppercase;
    color: var(--text-secondary);
    font-weight: 700;
    font-size: 9px;
    white-space: nowrap;
  }
  .pull-date-trigger {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 6px;
    border: 1px solid var(--factor-field-border);
    border-radius: var(--radius-sm);
    background: var(--factor-field-bg);
    color: var(--text-secondary);
    font-size: 11px;
    min-height: 28px;
    font-weight: 700;
    line-height: 1.25;
    white-space: nowrap;
    transition:
      border-color var(--duration-fast),
      color var(--duration-fast);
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
  .carat-balance {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 28px;
    padding: 2px 6px;
    border: 1px solid var(--factor-field-border);
    border-radius: var(--radius-sm);
    background: var(--factor-field-bg);
    white-space: nowrap;
    font-size: 12px;
  }
  .carat-balance:hover {
    border-color: var(--border-secondary);
  }
  .carat-balance > span {
    color: var(--text-secondary);
    font-size: 11px;
  }
  .carat-balance b {
    font-weight: 500;
    color: var(--text-secondary);
  }
  .carat-balance em {
    font-weight: 700;
    color: var(--text-primary);
  }
  .at-pull > span {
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
  }
  @media (max-width: 767px) {
    .at-pull {
      grid-column: 1/-1;
      grid-row: 2;
      margin-top: 2px;
    }
    .at-pull :global(.inspect .trigger) {
      min-width: 0;
      min-height: var(--touch-target);
    }
    .carat-balance,
    .pull-date-trigger {
      gap: 3px;
      padding-inline: 4px;
      min-height: var(--touch-target);
    }
  }
</style>
