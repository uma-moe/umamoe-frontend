<script lang="ts">
  import { fitScenarioLogo } from '@/lib/game-assets/fit-scenario-logo';
  import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
  import type { Snippet } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import {
    statIcon,
    supportCardHalf,
    umaOutfitIcon,
    umaPortrait,
    scenarioLogo
  } from '@/lib/game-assets/art-links';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { scoreDifference } from '@/pages/rankings/records/record-boards';
  import { completion } from './completion';
  import { getParseTier } from '../training-analysis';
  import { ratingBound } from '../turn-pace';
  import { formatLockDate, resolveLogScore } from './log-score-state';
  import type { LogScores } from './log-scores.svelte';
  import { effectiveSp, spExplanation } from '../report/effective-sp';
  import { statNames } from './compare';
  import { nextOrder, orderIndicator, type RunColumn, type RunSorting } from './run-order';
  import type { Catalog, RunSummary } from './log-repository';

  let {
    catalog,
    profileHistory = false,
    ownerActions = false,
    sorting,
    picked = false,
    comparisonScore,
    item,
    side,
    scores,
    sharing,
    children
  }: {
    catalog: Pick<Catalog, 'characters' | 'supports' | 'skills'>;
    profileHistory?: boolean;
    ownerActions?: boolean;
    sorting?: RunSorting;
    picked?: boolean;
    comparisonScore?: number | null;
    item?: RunSummary;
    side?: string;
    scores?: LogScores;
    sharing?: Snippet;
    children?: Snippet;
  } = $props();
  const trainee = $derived(item?.card ? catalog.characters.get(item.card) : null);
  const traineeName = $derived(trainee?.name ?? item?.fallback);
  const scenario = $derived(
    item ? (scenarioLabel(item.scenario) ?? 'Scenario ' + item.scenario) : ''
  );
  const example = $derived(item?.key.startsWith('example.') ?? false);
  const reference = $derived(item && scores ? scores.scenario(item.scenario, example) : null);
  const resolvedScore = $derived(
    item
      ? resolveLogScore({
          score: item.score,
          scenario: reference?.scenario,
          stored: item,
          example
        })
      : null
  );
  const bound = $derived(resolvedScore ? null : ratingBound(item?.score, reference?.scenario));
  const scoreLabel = $derived(resolvedScore ? 'P' + resolvedScore.rank : (bound?.label ?? '-'));
  const lockedDate = $derived(formatLockDate(resolvedScore?.lockedAt ?? null));
  const scoreSublabel = $derived.by(() => {
    if (!resolvedScore || example) return null;
    if (resolvedScore.preliminary) return 'Prelim';
    if (
      resolvedScore.locked &&
      resolvedScore.historicalRank !== null &&
      resolvedScore.historicalRank !== resolvedScore.rank
    ) {
      return 'Was P' + resolvedScore.historicalRank;
    }
    return null;
  });
  const skillCost = $derived(item ? effectiveSp(catalog.skills, item.skillIds) : null);
  const summaryOnly = $derived(Boolean(item?.href) && item?.hasTurnLog === false);
  const ranking = $derived(item?.ranking);
  const ratingGap = $derived(
    comparisonScore != null && item?.score != null && !picked
      ? scoreDifference(item.score, comparisonScore) + ' vs run A'
      : null
  );
  const sharedSummary = $derived(Boolean(ranking && summaryOnly));
  const rankingOnly = $derived(Boolean(ranking && !item?.href));
  const runDetails = $derived(
    [item?.region, item?.turns == null ? null : item.turns + ' turns'].filter(Boolean).join(' / ')
  );
  const courseDetails = $derived([scenario, runDetails].filter(Boolean).join(' / '));
  const analyticsLabel = $derived('Analytics for ' + traineeName + ' in ' + scenario);
  const publicSummary = $derived(summaryOnly && Boolean(item?.trainerAccount));
  const summaryDescription = $derived(publicSummary ? 'Summary only' : 'No turn log recorded');
  const openTitle = $derived(summaryOnly ? 'Open summary / ' + summaryDescription : 'Open run');
  const scoreName = $derived(ranking ? 'rank ' + ranking.rank : traineeName);
  const completed = $derived(completion(item?.date ?? null));
  const total = $derived(item?.stats?.reduce((sum, value) => sum + value, 0));
  const reportTitle = $derived.by(() => {
    if (!item) return '';

    const outfit = [traineeName, trainee?.subtitle].filter(Boolean).join(' / ');
    const action = 'Open ' + outfit + ' career report';

    const date = completed ? [completed.day, completed.time].filter(Boolean).join(' ') : null;
    const coverage = summaryOnly ? summaryDescription : runDetails;
    return [action, scenario, item.name, coverage, date].filter(Boolean).join(' / ');
  });
</script>

{#snippet heading(column: RunColumn, label: string = column, image?: string)}
  {#snippet content()}
    {#if image}
      <img
        src={image}
        alt={column}
        width="16"
        height="16"
      />
    {/if}
    <span class="heading-text">{label}</span>
  {/snippet}
  {#if sorting}
    {@const direction = sorting.order.column === column ? sorting.order.direction : null}
    {@const hint = nextOrder(sorting.order, column).direction}
    <button
      type="button"
      class="sort"
      class:active={direction !== null}
      aria-label={'Sort by ' + column + (direction ? ', currently ' + direction : '')}
      title={'Sort this page by ' + column + ' (' + hint + ')'}
      onclick={() => sorting.toggle(column)}
    >
      {@render content()}
      <span
        class="sort-arrow"
        aria-hidden="true"
      >
        {orderIndicator(sorting.order, column)}
      </span>
    </button>
  {:else}
    {@render content()}
  {/if}
{/snippet}

{#snippet logo(scenarioId: number)}
  {#if scenarioId > 0}
    <img
      onload={fitScenarioLogo}
      src={scenarioLogo(scenarioId)}
      alt={scenario}
      loading="lazy"
    />
  {:else}
    -
  {/if}
{/snippet}

{#snippet finished()}
  {#if completed}
    <time datetime={completed.dateTime}>
      <span class="sr-only">Completed</span>
      <span>{completed.day}</span>
      {#if completed.time}
        <small>{completed.time}</small>
      {/if}
    </time>
  {:else}
    <span class="sr-only">Completion date unavailable</span>
    -
  {/if}
{/snippet}

<div
  class="line parse-colors"
  class:header={!item}
  class:owner-actions={ownerActions}
  class:table-heading={!item}
  class:summary-only={summaryOnly}
  class:ranking-only={rankingOnly}
  class:picked
  class:selected={side}
  class:second={side === 'B'}
>
  {#if item}
    <div class="identity">
      {#if side}
        <b class="side">{side}</b>
      {/if}
      <Artwork
        src={item.card ? umaOutfitIcon(item.card, outfitFrame(item.potentialLevel)) : undefined}
        unframed
        fallbackSrc={item.card ? umaPortrait(item.card) : undefined}
        size="sm"
        alt=""
      />
      <div>
        {#if item.href}
          <a
            class="trainee"
            title={reportTitle}
            href={item.href}
          >
            {traineeName}
            {#if summaryOnly}
              <span class="sr-only">{summaryDescription}</span>
            {/if}
          </a>
        {:else}
          <strong
            class="trainee"
            title={traineeName}
          >
            {traineeName}
          </strong>
        {/if}
        {#if profileHistory && trainee?.subtitle && trainee.subtitle !== 'Original'}
          <small
            class="outfit"
            title={trainee.subtitle}
          >
            {trainee.subtitle}
          </small>
        {/if}
        {#if !profileHistory}
          <small
            class="trainer"
            title={item.name ?? scenario}
          >
            {#if ranking}
              <b
                class="position"
                title={'Rating rank ' + ranking.rank + ' of ' + ranking.total}
              >
                #{ranking.rank}
              </b>
            {/if}
            {#if item.trainerAccount}
              <a
                class="profile-link"
                href={'/profile/' + item.trainerAccount + '/runs'}
                title={item.name ? 'View public runs for ' + item.name : 'View public runs'}
              >
                {item.name ?? 'Unknown'}
              </a>
            {:else}
              {item.name ?? 'Anonymous'}
            {/if}
          </small>
        {/if}
        {#if completed}
          <div class="compact completion">{@render finished()}</div>
        {/if}
      </div>
    </div>
    <div
      class="course"
      title={courseDetails}
    >
      {#if ranking?.analytics}
        <a
          class="analytics"
          href={ranking.analytics}
          title={'View analytics / ' + courseDetails}
          aria-label={analyticsLabel}
        >
          {@render logo(item.scenario)}
        </a>
      {:else}
        {@render logo(item.scenario)}
      {/if}
      {#if !profileHistory}
        <span class="sr-only">{runDetails}</span>
      {/if}
    </div>
    <div
      class="rating"
      title={ratingGap ?? undefined}
      class:with-gap={ratingGap !== null}
    >
      {#if item.score !== null}
        <RankBadge
          size="sm"
          score={item.score}
        />
        <strong>{item.score.toLocaleString('en-US')}</strong>
      {:else}-{/if}
    </div>
  {:else}
    <div>{@render heading('Trainee', profileHistory ? 'Trainee' : 'Trainee / trainer')}</div>
    <div class="course">{@render heading('Scenario')}</div>
    <div class="rating">{@render heading('Rating')}</div>
  {/if}
  <div class="standing">
    {#if !item}
      {@render heading('Log score')}
    {:else if item.unfinished}
      <span class="unfinished">
        {item.unfinished === 'abandoned' ? 'Abandoned' : 'In progress'}
      </span>
    {:else}
      <InspectPopover
        label={'Log score for ' + scoreName + ', ' + scoreLabel}
        openOnHover
      >
        {#snippet trigger()}
          <span class="compact score-label">Log score</span>
          {#if resolvedScore}
            <strong
              class="percentile"
              style:color={summaryOnly ? undefined : getParseTier(resolvedScore.rank).color}
            >
              {scoreLabel}
            </strong>
            {#if scoreSublabel}
              <small class="score-sub">{scoreSublabel}</small>
            {/if}
          {:else if bound}
            <strong class="bound">{bound.label}</strong>
          {:else}
            <span class="unranked">{reference?.status === 'loading' ? '...' : '-'}</span>
          {/if}
        {/snippet}
        <div class="explanation">
          {#if ranking}
            <span>
              Rating rank <b>#{ranking.rank}</b>
              of {ranking.total.toLocaleString('en-US')} trainers
            </span>
          {/if}
          {#if ratingGap}
            <span>{ratingGap}</span>
          {/if}
          {#if resolvedScore}
            <b>
              {scoreLabel}{resolvedScore.preliminary ? ' (preliminary)' : ''} / {scenario}
            </b>
            {#if resolvedScore.locked}
              <span>
                Current daily log score
                {#if resolvedScore.runs != null}
                  across {resolvedScore.runs.toLocaleString('en-US')} completed runs.
                {/if}
                Updates once daily at 08:00 UTC as new runs are submitted.
              </span>
              {#if resolvedScore.historicalRank !== null}
                <span>
                  Historical log score <b>P{resolvedScore.historicalRank}</b>
                  {#if lockedDate || resolvedScore.historicalRuns != null}
                    (locked {[
                      lockedDate,
                      resolvedScore.historicalRuns != null
                        ? resolvedScore.historicalRuns.toLocaleString('en-US') + ' runs'
                        : null
                    ]
                      .filter(Boolean)
                      .join(', ')})
                  {/if}
                </span>
              {/if}
            {:else if resolvedScore.runs != null}
              <span>
                Final rating compared with {resolvedScore.runs.toLocaleString('en-US')}
                {example ? 'example' : 'completed'} runs in this scenario.
              </span>
              {#if resolvedScore.preliminary}
                <span>
                  Preliminary score. Final current and historical scores lock at the next 08:00 UTC
                  daily calculation.
                </span>
              {/if}
            {/if}
            {#if !example}
              <span>Includes all regions and training modes.</span>
            {/if}
            {#if resolvedScore.difference != null && item.score != null}
              {@const median = item.score - resolvedScore.difference}
              <span>
                Median rating <b>{median.toLocaleString('en-US')}</b>
              </span>
              <span>
                <b>{scoreDifference(item.score, median)}</b>
                vs median rating
              </span>
            {/if}
          {:else if bound}
            <b>{bound.description}</b>
            <span>
              {scenario} benchmarks cover P10 to P99. The exact percentile is unavailable.
            </span>
          {:else if item.score === null || item.score <= 0}
            No final rating recorded.
          {:else if reference?.status === 'loading'}
            Loading log scores...
          {:else if reference?.status === 'error'}
            Log scores unavailable.
          {:else if !reference?.scenario || reference.scenario.runs < 10}
            At least 10 completed {scenario} runs are needed for a log score.
          {:else}
            The published {scenario} ratings do not cover this result.
          {/if}
        </div>
      </InspectPopover>
    {/if}
  </div>
  <div class="stats">
    {#each statNames as stat, index}
      <div
        class="stat"
        style:--tone={'var(--stat-' + stat.toLowerCase() + ')'}
        title={stat}
      >
        {#if item?.stats}
          <img
            src={statIcon(stat)}
            alt={stat}
            width="16"
            height="16"
          />
        {/if}
        {#if item}
          <strong>{item.stats?.[index]?.toLocaleString('en-US') ?? '-'}</strong>
        {:else}
          {@render heading(stat, stat, statIcon(stat))}
        {/if}
      </div>
    {/each}
    <div class="sum">
      {#if item}
        <span class="compact">Total</span>
        <strong>{total?.toLocaleString('en-US') ?? '-'}</strong>
      {:else}
        {@render heading('Total stats', 'Total')}
      {/if}
    </div>
    <div
      class="sum sp"
      title={spExplanation}
    >
      {#if item}
        <span class="compact">Eff. SP</span>
        <strong>
          <span class="sr-only">Effective SP</span>
          {skillCost?.toLocaleString('en-US') ?? '-'}
        </strong>
      {:else}
        {@render heading('Effective SP', 'Eff. SP')}
      {/if}
    </div>
  </div>
  {#if item}
    {@const deckHref = item.deck.length ? item.href : null}
    <svelte:element
      this={deckHref ? 'a' : 'div'}
      class="deck"
      href={deckHref}
      tabindex={deckHref ? -1 : undefined}
    >
      {#each item.deck as card}
        {@const name = catalog.supports.get(card.id)?.name ?? 'Support #' + card.id}
        <span
          class="support"
          title={name}
        >
          <Artwork
            kind="card"
            src={supportCardHalf(card.id)}
            size="sm"
            alt={name}
          />
          <LimitBreak value={card.lb} />
        </span>
      {:else}
        <small>{rankingOnly ? 'Ranking only' : 'Deck unavailable'}</small>
      {/each}
    </svelte:element>
    <div class="date">
      {#if item.unfinished}
        <span class="sr-only">Not completed</span>
        -
      {:else}
        {@render finished()}
      {/if}
    </div>
    <div
      class="actions"
      class:summary-action={sharedSummary}
    >
      {@render sharing?.()}
      {#if sharedSummary && item.href}
        <Button
          size="sm"
          variant="secondary"
          title={openTitle}
          href={item.href}
        >
          Summary
        </Button>
      {:else if item.href}
        <Button
          size="sm"
          icon="enter"
          variant="row-accent"
          title={openTitle}
          ariaLabel={'Open run for ' + traineeName + (side ? ' (' + side + ')' : '')}
          href={item.href}
        />
      {/if}
      {@render children?.()}
      {#if summaryOnly && !sharedSummary}
        <small title={summaryDescription}>{publicSummary ? 'Summary' : 'No turn log'}</small>
      {/if}
    </div>
  {:else}
    <div class="deck">{@render heading('Support deck')}</div>
    <div class="date">{@render heading('Completed')}</div>
    {#if ownerActions}<span class="access-heading">Visibility</span>{:else}<span></span>{/if}
  {/if}
</div>

<style>
  @import '../report/parse-colors.css';
  @import '@/components/data/table-sort.css';
  @import './run-line.css';
  @import '@/components/data/table-heading.css';
</style>
