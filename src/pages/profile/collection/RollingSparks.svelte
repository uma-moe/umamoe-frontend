<script lang="ts">
  import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
  import type { CharacterData } from '@/lib/game-data/characters';
  import Card from '@/components/cards/Card.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import { focusAdjacentPoint } from '@/pages/training/report/chart-navigation';
  import Artwork from '@/components/game/Artwork.svelte';
  import { umaOutfitIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import { SvelteMap } from 'svelte/reactivity';
  import type { RaceReceipt } from '@/pages/training/report/rewards/receipts';
  import RewardHistory from './rewards/RewardHistory.svelte';
  import SparkTrend from './SparkTrend.svelte';
  import RarityDistribution from './RarityDistribution.svelte';
  import TrainingHistory from './TrainingHistory.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import type { TrainingRunRow } from '@/pages/companion/companion-repository';
  import { getParseTier } from '@/pages/training/training-analysis';
  import { careerPath, type CollectionViewer } from './collection-access';
  import { chanceLabel } from '@/pages/training/report/rolls';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { recordDate, percent } from '../records/records-data';
  import type { readLuck } from './luck';
  import { compareSparkRolls, sparkWindow } from '@/pages/training/report/sparks';
  import { rollingSparks, extremes } from './rolling';

  let {
    recent,
    characters,
    samples,
    accountId,
    viewer,
    refresh
  }: {
    recent: TrainingRunRow[];
    characters: ReadonlyMap<number, CharacterData>;
    samples: ReturnType<typeof readLuck>;
    accountId: string;
    viewer: CollectionViewer;
    refresh: () => void;
  } = $props();
  const hasLogs = $derived(recent.some((run) => run.has_turn_log));
  let size = $state('10');
  let color = $state('blue');
  let focus = $state<string>();
  const points = $derived(
    rollingSparks(recent, samples, color === 'pink' ? 'pink' : 'blue', Number(size))
  );
  const point = $derived(points.find((p) => p.end.run.run_id === focus) ?? points.at(-1));
  const allSparks = $derived(
    new Map(compareSparkRolls(recent).map((roll) => [roll.run.run_id, roll]))
  );
  const combined = $derived(
    sparkWindow(point?.rows.flatMap((row) => allSparks.get(row.run.run_id) ?? []) ?? [])
  );
  const races = new SvelteMap<string, RaceReceipt[]>();
  const windowRuns = $derived(point?.rows.map((row) => row.run) ?? []);
  const latest = $derived(point === points.at(-1));
  const index = $derived(point ? points.indexOf(point) : -1);
  const counts = $derived(combined.rows.flatMap((row) => row.whiteCount ?? []));
  const firstRun = $derived(point?.rows[0]?.run);
  const lastRun = $derived(point?.end.run);
  const selectedDates = $derived.by(() => {
    if (!firstRun || !lastRun) return '';
    const first = runDate(firstRun);
    const last = runDate(lastRun);
    if (first === '-' || last === '-') return '';
    return first === last ? first : first + ' to ' + last;
  });
  const ends = $derived(extremes(points));
  const dates = $derived(points.map((p) => runDate(p.end.run)));
  const path = $derived.by(() => {
    let move = true;
    let line = '';
    for (const [i, p] of points.entries()) {
      if (!p.estimate) {
        move = true;
        continue;
      }
      line +=
        (move ? 'M' : 'L') +
        ((i + 0.5) * 1000) / points.length +
        ' ' +
        scale(p.estimate.percentile);
      move = false;
    }
    return line;
  });

  function runDate(run: TrainingRunRow) {
    return recordDate(run.completed_at ?? run.created_at);
  }

  function scale(rank: number) {
    return 94 - rank * 88;
  }
</script>

{#if point}
  <section
    class="rolling parse-colors"
    aria-label="Training luck"
  >
    <Card padding="sm">
      <header
        class="window"
        class:past={!latest}
      >
        <h2>Rolling luck</h2>
        <div class="range">
          {#if points.length > 1}
            <Button
              variant="secondary"
              icon="arrow-left"
              size="sm"
              title="Previous run window"
              ariaLabel="Previous run window"
              disabled={index <= 0}
              onclick={() => (focus = points[index - 1]?.end.run.run_id)}
            />
          {/if}
          <span class="dates-label">{selectedDates || windowRuns.length + ' runs'}</span>
          {#if points.length > 1}
            <Button
              variant="secondary"
              icon="arrow-right"
              size="sm"
              title="Next run window"
              ariaLabel="Next run window"
              disabled={latest}
              onclick={() => (focus = points[index + 1]?.end.run.run_id)}
            />
          {/if}
          {#if !latest}
            <Button
              size="sm"
              variant="secondary"
              onclick={() => (focus = undefined)}
            >
              Latest
            </Button>
          {/if}
        </div>
        <SegmentedControl
          compact
          label="Runs per window"
          options={['10', '25', '50'].map((value) => ({ value, label: value + ' runs' }))}
          value={size}
          onchange={(v) => {
            size = v;
            focus = undefined;
          }}
        />
        <Button
          variant="secondary"
          icon="refresh"
          size="sm"
          title="Refresh"
          ariaLabel="Refresh"
          onclick={refresh}
        />
      </header>
    </Card>
    {#if hasLogs}
      {#key accountId}
        <TrainingHistory
          {viewer}
          account={accountId}
          {characters}
          runs={windowRuns}
          {races}
        />
      {/key}
    {/if}

    {#if combined.counted}
      <Card padding="sm">
        <div class="combined">
          <div class="values">
            <div class="tools">
              <h3>All sparks</h3>
              <InspectPopover label="How combined spark luck works">
                {#snippet trigger()}<InfoIcon />{/snippet}
                <div class="explanation">
                  <strong>Combined luck</strong>
                  <p>
                    Each complete roll is ranked against your other completed runs in the same
                    scenario, region and mode. Ties count halfway. Combined luck is the average of
                    those ranks.
                  </p>
                  <p>
                    {combined.ranked} of {combined.rows.length} rolls have at least 10 comparisons. This
                    measures your results, including the effect of your build and any rerolls.
                  </p>
                  <p>
                    White quality uses stars per white across {combined.detailed} fully recorded rolls.
                    Quantity uses {combined.counted} recorded counts.
                  </p>
                </div>
              </InspectPopover>
              <span class="dates-label">{combined.counted} runs with white counts</span>
            </div>
            <div class="metrics">
              {#if combined.detailed}
                <span>
                  Combined luck
                  <b
                    style:color={combined.percentile == null
                      ? undefined
                      : getParseTier(combined.percentile * 100).color}
                  >
                    {combined.percentile == null
                      ? '-'
                      : 'P' + Math.round(100 * combined.percentile)}
                  </b>
                </span>
                <span>
                  Whites / run
                  <b>{combined.quantity?.toFixed(1) ?? '-'}</b>
                </span>
                <span>
                  Avg. quality
                  <b>{combined.quality == null ? '-' : combined.quality.toFixed(2) + '★'}</b>
                </span>
                <span>
                  White stars
                  <b>{combined.whiteStars}★</b>
                </span>
              {:else}
                <span>
                  Whites
                  <b>{counts.reduce((sum, n) => sum + n, 0)}</b>
                </span>
                <span>
                  Whites / run
                  <b>{combined.quantity?.toFixed(1)}</b>
                </span>
                <span>
                  Fewest
                  <b>{Math.min(...counts)}</b>
                </span>
                <span>
                  Most
                  <b>{Math.max(...counts)}</b>
                </span>
              {/if}
            </div>
            {#if !combined.detailed}
              <span>Star ratings unavailable for these white sparks.</span>
            {/if}
            {#if combined.quality != null}
              <RarityDistribution
                label="White sparks by rarity"
                tiers={combined.distribution.map((count, i) => ({
                  rarity: i + 1,
                  label: i + 1 + '★',
                  count
                }))}
              />
            {/if}
          </div>
          <SparkTrend
            {viewer}
            rows={combined.rows}
            account={accountId}
          />
        </div>
      </Card>
    {/if}
    <Card padding="sm">
      {@const graphAvailable = points.length > 1 && points.some((p) => p.estimate)}
      <div
        class="spark-layout"
        class:pink={color === 'pink'}
        class:without-plot={!graphAvailable}
      >
        <div class="trend">
          <div class="tools">
            <h3>3★ spark trend</h3>
            <InspectPopover label="How the odds are calculated">
              {#snippet trigger()}<InfoIcon />{/snippet}
              <div class="explanation">
                <strong>Comparison with other trainers</strong>
                <p>
                  Each point ends a window of {point.rows.length} completed runs. Choose a point to update
                  both charts and the stars below.
                </p>
                <p>
                  The comparison uses community 3★ rates for your scenario, region and mode. It
                  assumes independent rolls and counts ties halfway. Your stats, aptitudes and
                  rerolls can change your own odds.
                </p>
              </div>
            </InspectPopover>
            <SegmentedControl
              compact
              label="Spark target"
              options={[
                { value: 'blue', label: 'Blue 3★' },
                { value: 'pink', label: 'Pink 3★' }
              ]}
              bind:value={color}
            />
          </div>
          <div
            class="metrics"
            class:unmatched={!point.estimate}
          >
            <span>
              3★ rate
              <b>{point.total ? percent(point.hits, point.total) : '-'}</b>
            </span>
            {#if point.estimate}
              <span>
                Seen / expected
                <b>{point.count} / {point.estimate.expected.toFixed(1)}</b>
              </span>
              <span>
                vs. community
                <b style:color={getParseTier(point.estimate.percentile * 100).color}>
                  P{Math.round(100 * point.estimate.percentile)}
                </b>
              </span>
              <span>
                {point.count} or {point.estimate.high ? 'more' : 'fewer'} in {point.matched}
                <b>{chanceLabel(point.estimate.tail)}</b>
              </span>
            {:else}
              <span class="no-sample">No matching community sample</span>
            {/if}
          </div>
          {#if graphAvailable}
            <div class="plot">
              <div class="axis">
                <span>P100</span>
                <span>P50</span>
                <span>P0</span>
              </div>
              <div class="graph">
                <svg
                  preserveAspectRatio="none"
                  viewBox="0 0 1000 100"
                  aria-hidden="true"
                >
                  <path
                    d="M0 50H1000"
                    stroke="var(--border-primary)"
                    stroke-dasharray="4 4"
                  />
                  <path
                    d={path}
                    fill="none"
                    stroke="var(--spark-color)"
                    stroke-width="2"
                    vector-effect="non-scaling-stroke"
                  />
                </svg>
                {#each points as p, i}
                  {@const value = p.estimate
                    ? 'P' + Math.round(p.estimate.percentile * 100)
                    : 'No data'}
                  <button
                    class:active={p === point}
                    title={dates[i] + ' / ' + value}
                    aria-label={'Window ending ' + dates[i] + ' / ' + value}
                    aria-pressed={p === point}
                    tabindex={p === point ? 0 : -1}
                    onkeydown={focusAdjacentPoint}
                    onfocus={() => (focus = p.end.run.run_id)}
                    onclick={() => (focus = p.end.run.run_id)}
                  >
                    {#if p.estimate}
                      <span style:top={scale(p.estimate.percentile) + '%'}></span>
                    {/if}
                  </button>
                {/each}
              </div>
            </div>
            <div class="dates">
              <span>{dates[0]}</span>
              <span>{dates.at(-1)}</span>
            </div>
          {/if}
        </div>
        <div class="star-history">
          <div class="strip-label">
            <strong>Stars by run</strong>
            <span class="order">Oldest first</span>
            <span>{point.hits} of {point.total} recorded at 3★</span>
          </div>
          <div
            class="strip"
            class:portraits={point.rows.length <= 10}
            class:medium={point.rows.length > 10 && point.rows.length <= 25}
            class:long={point.rows.length > 25}
            style:--run-count={Math.min(point.rows.length, 10)}
            aria-label="Runs in the selected window, oldest first"
          >
            {#each point.rows as row}
              {@const label =
                (characters.get(row.run.card_id ?? 0)?.name ?? 'Career') +
                ' / ' +
                runDate(row.run) +
                ' / ' +
                scenarioLabel(row.run.scenario_id) +
                ' / ' +
                (row.stars ?? '-') +
                '★'}
              <a
                href={careerPath(viewer, accountId, row.run.run_id) + '#build'}
                class:hit={row.stars === 3}
                title={label}
                aria-label={label}
              >
                {#if point.rows.length <= 10}
                  <Artwork
                    src={row.run.card_id
                      ? umaOutfitIcon(
                          row.run.card_id,
                          outfitFrame(row.run.summary_metrics?.talent_level)
                        )
                      : undefined}
                    unframed
                    fallbackSrc={row.run.card_id ? umaPortrait(row.run.card_id) : undefined}
                    size="xs"
                    alt=""
                  />
                  <b>{row.stars ? '★'.repeat(row.stars) : '-'}</b>
                  <span>{recordDate(row.run.completed_at ?? row.run.created_at, 'short')}</span>
                {:else}
                  <span>{row.stars ?? '-'}{row.stars ? '★' : ''}</span>
                {/if}
              </a>
            {/each}
          </div>
          <div class="actions">
            {#if ends.length}
              {#each ends as end, i}
                {#if end?.estimate}
                  <Button
                    size="sm"
                    variant="secondary"
                    onclick={() => (focus = end.end.run.run_id)}
                  >
                    {i === 0 ? 'Best' : 'Worst'}
                    <span style:color={getParseTier(end.estimate.percentile * 100).color}>
                      P{Math.round(end.estimate.percentile * 100)}
                    </span>
                  </Button>
                {/if}
              {/each}
            {/if}
            <Button
              size="sm"
              variant="secondary"
              icon="enter"
              title="Open the last build in this window"
              href={careerPath(viewer, accountId, point.end.run.run_id) + '#build'}
            >
              Open build
              <span class="action-date">/ {runDate(point.end.run)}</span>
            </Button>
          </div>
        </div>
      </div>
    </Card>
    {#if viewer === 'owner'}
      <RewardHistory
        account={accountId}
        {recent}
        runs={windowRuns}
        {races}
        size={Number(size)}
      />
    {/if}
  </section>
{/if}

<style>
  @import '../../training/report/parse-colors.css';
  @import './window-metrics.css';
  @import './rolling.css';
</style>
