<script lang="ts">
  import { statIcon, statusRankIcon } from '@/lib/game-assets/art-links';
  import {
    computeEndingOvercapWaste,
    type CareerStatBarData
  } from '@/pages/companion/career/career-planner';
  import { CAREER_STAT_LABELS } from './career-types';
  import type {
    CardPreferences,
    HudDisplay
  } from '@/pages/companion/career/display/training-display';
  import type { NumberStyle } from '@/pages/companion/career/display/hud-numbers';

  interface Props {
    bar: CareerStatBarData;
    hud: HudDisplay;
    numberStyle: NumberStyle;
    projectedDelta?: number;
    projectedRawDelta?: number;
    endingBonus: boolean;
    endingBreakdownSummary?: string;
    standalone?: boolean;
    preferences?: CardPreferences;
  }

  let {
    bar,
    hud,
    numberStyle,
    projectedDelta,
    projectedRawDelta,
    endingBonus,
    endingBreakdownSummary,
    preferences,
    standalone = false
  }: Props = $props();

  let failedRankSrc = $state<string>();
  let statIconFailed = $state(false);

  const label = $derived(CAREER_STAT_LABELS[bar.key].full);
  const rankSrc = $derived(statusRankIcon(bar.rank.iconIndex));
  const showGains = $derived(preferences?.statChanges ?? hud.show.statChanges);
  const showCaps = $derived(preferences?.statCaps ?? hud.show.statCaps);
  const showRank = $derived(preferences?.statRanks ?? hud.show.statRanks);
  const showIcon = $derived(preferences?.statIcons ?? hud.show.statIcons);
  const names = $derived(standalone ? (preferences?.label ?? 'full') : hud.statNames);
  const delta = $derived(showGains ? (projectedRawDelta ?? projectedDelta ?? 0) : 0);
  const numbers = $derived(!(preferences?.statBar ?? hud.stats === 'bars'));
  const signedDelta = $derived(delta > 0 ? `+${delta}` : String(delta));
  const previewValue = $derived(
    delta === 0 ? bar.value : Math.min(bar.cap, Math.max(0, bar.value + delta))
  );
  const previewFillPct = $derived(Math.min(100, Math.round((previewValue / bar.cap) * 100)));
  const reserveWidthPct = $derived(Math.max(0, 100 - bar.safeCapPct));
  const showEndingBonus = $derived(endingBonus && bar.endingBonusRaw > 0);
  const projectedWaste = $derived(
    showEndingBonus ? computeEndingOvercapWaste(previewValue, bar.cap, bar.endingBonusRaw) : 0
  );
  const overSafeCap = $derived(projectedWaste > 0);
  const nearSafeCap = $derived(
    showEndingBonus &&
      !overSafeCap &&
      (delta === 0 ? bar.nearOvercap : previewValue >= bar.safeCap - 25)
  );

  const tooltip = $derived.by(() => {
    const parts = [
      `${bar.shortLabel} ${bar.value.toLocaleString('en-US')} / ${bar.cap.toLocaleString('en-US')} (${bar.rank.label}, ${bar.ratingPoints} pts)`
    ];
    if (delta !== 0) parts.push(`Preview ${signedDelta}`);

    if (showEndingBonus) {
      const ceiling = `Safe ceiling ${bar.safeCap.toLocaleString('en-US')} before ~+${bar.endingBonusEffective}`;
      parts.push(
        endingBreakdownSummary
          ? `${ceiling} end bonus (${endingBreakdownSummary})`
          : `${ceiling} end-of-career bonus`
      );
      if (overSafeCap) parts.push(`Overcaps by ${projectedWaste} after career ending`);
    }

    return parts.join('\n');
  });
</script>

<div
  class="stat-cell"
  data-part={standalone ? undefined : bar.key}
  class:standalone
  class:show-gains={showGains}
  data-align={preferences?.align ?? 'left'}
  data-names={names}
  data-position={numberStyle.position}
  class:numbers
  class:large-value={numberStyle.size > 130}
  style:--stat-scale={numberStyle.size / 100}
  class:is-previewing={delta !== 0}
  class:is-overcap-warn={nearSafeCap}
  class:is-overcap-danger={overSafeCap}
  style:--bar-color={`var(--stat-${bar.key})`}
  data-stat={bar.key}
  role="group"
  aria-label={label}
  title={tooltip}
>
  {#snippet statIconImage()}
    {#if showIcon && !statIconFailed}
      <img
        class="stat-icon-img"
        src={statIcon(bar.key)}
        alt=""
        width="16"
        height="16"
        decoding="async"
        onerror={() => (statIconFailed = true)}
      />
    {/if}
  {/snippet}
  {#snippet rankImage()}
    {#if showRank}
      <span class="stat-cell-right">
        {#if failedRankSrc !== rankSrc}
          <img
            class="stat-rank-img"
            src={rankSrc}
            alt={bar.rank.label}
            width="18"
            height="18"
            decoding="async"
            onerror={() => (failedRankSrc = rankSrc)}
          />
        {:else}
          <span
            class="stat-rank"
            style:color={bar.rank.colorToken}
          >
            {bar.rank.label}
          </span>
        {/if}
      </span>
    {/if}
  {/snippet}
  {#snippet gain()}
    {#if delta !== 0}
      <span
        class="stat-preview"
        class:is-down={delta < 0}
        class:is-waste={overSafeCap && delta > 0}
      >
        {signedDelta}
      </span>
    {/if}
  {/snippet}
  {#snippet cap()}
    {#if overSafeCap}
      <span class="stat-overcap-tag">
        -{projectedWaste}
        <span>{' overcap'}</span>
      </span>
    {:else if nearSafeCap}
      <span class="stat-safe-tag">≤{bar.safeCap}</span>
    {/if}
    {#if showCaps && (standalone || !(overSafeCap || nearSafeCap))}
      <span class="stat-cap-inline">/{bar.cap}</span>
    {/if}
  {/snippet}
  {#snippet statName()}
    {#if names !== 'hidden' || (showIcon && statIconFailed)}
      <span class="stat-name">
        {#if names !== 'full'}
          <b>{bar.shortLabel}</b>
        {/if}
        {#if names !== 'short'}
          <span>{label}</span>
        {/if}
      </span>
    {/if}
  {/snippet}
  {#if standalone}
    <div class="tile-meta">
      {@render statIconImage()}
      {@render statName()}
      {@render rankImage()}
      {@render cap()}
    </div>
    <div class="tile-value">
      {#if showIcon || names !== 'hidden'}
        <span
          class="tile-tag"
          aria-hidden="true"
        >
          {#if showIcon && !statIconFailed}
            {@render statIconImage()}
          {:else}
            {bar.shortLabel}
          {/if}
        </span>
      {/if}
      <strong
        class="stat-val"
        class:separate={numberStyle.position !== 'inline'}
      >
        {bar.value}
      </strong>
      {@render gain()}
    </div>
  {:else}
    {#if numberStyle.position === 'start'}
      <strong class="stat-val separate">{bar.value}</strong>
    {/if}
    <div class="stat-cell-row">
      <span class="stat-cell-left">
        {#if numbers}
          {@render statIconImage()}
          {@render statName()}
        {/if}
        {#if numberStyle.position === 'inline'}
          <strong class="stat-val">{bar.value}</strong>
        {/if}
        {@render gain()}
      </span>
      {@render rankImage()}
    </div>
  {/if}

  {#if !numbers}
    <div class="stat-track">
      {#if previewFillPct > bar.fillPct}
        <span
          class="stat-track-preview"
          class:is-waste={overSafeCap}
          style:left={`${bar.fillPct}%`}
          style:width={`${previewFillPct - bar.fillPct}%`}
        ></span>
      {/if}
      <span
        class="stat-track-fill"
        style:width={`${bar.fillPct}%`}
      ></span>
      {#if endingBonus && reserveWidthPct > 0}
        <span
          class="stat-ending-reserve"
          class:is-warn={nearSafeCap}
          class:is-danger={overSafeCap}
          style:width={`max(5px, ${reserveWidthPct}%)`}
        ></span>
      {/if}
    </div>
  {/if}

  {#if !standalone}
    {#if !numbers || showCaps || overSafeCap || nearSafeCap}
      <div class="stat-cell-foot">
        {#if !numbers}
          <span class="stat-cell-label">
            {@render statIconImage()}
            {@render statName()}
          </span>
        {/if}
        {@render cap()}
      </div>
    {/if}
    {#if numberStyle.position === 'end'}
      <strong class="stat-val separate">{bar.value}</strong>
    {/if}
  {/if}
</div>

<style>
  @import './career-stat-cell.css';
</style>
