<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Combobox from '@/components/controls/Combobox.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import DistributionComparison from '../DistributionComparison.svelte';
  import CommunityTable from './CommunityTable.svelte';
  import { spExplanation } from '../effective-sp';
  import type { BuildMetric, Measure } from '../benchmarks';
  import BuildMeasures from './BuildMeasures.svelte';
  import {
    comparisonGroups,
    number,
    positiveId,
    cutoffPosition,
    distribution,
    reportQuery,
    signed,
    type Cohort,
    type Focus
  } from './cohorts';
  import { buildValue, type FinalBuild, type RecentRun, type RunSp } from './recent-runs';

  interface Props {
    groups: Cohort[];
    focus: Focus;
    region: string;
    mode: string;
    run: RecentRun | null;
    build: FinalBuild | null;
    rating: number | null;
    measure: Measure;
    selectMetric: (measure: BuildMetric) => void;
    sp: RunSp;
    retrySp: () => void;
    setRating: (value: number | null) => void;
    browse: (row?: Cohort) => void;
    missingName: string;
  }

  let {
    groups,
    focus,
    region,
    mode,
    run,
    build,
    rating,
    measure,
    selectMetric,
    sp,
    retrySp,
    setRating,
    browse,
    missingName
  }: Props = $props();
  let compareKey = $state('');
  let panel = $state<HTMLElement>();
  let editing = $state(false);
  let entry = $state('');
  const selection = $derived(comparisonGroups(groups, focus, compareKey));
  const main = $derived(selection.main);
  const comparison = $derived(selection.comparison);
  const options = $derived(groups.map(({ key, label, image }) => ({ value: key, label, image })));
  const others = $derived(
    options.map((option) => ({ ...option, hidden: option.value === main?.key }))
  );
  const primary = $derived(main ? distribution(main, measure) : null);
  const secondary = $derived(comparison ? distribution(comparison, measure) : null);
  const position = $derived(main && rating !== null ? cutoffPosition(main, rating) : null);
  const secondaryPosition = $derived(
    comparison && rating !== null ? cutoffPosition(comparison, rating) : null
  );
  const statGap = $derived(
    build?.stats != null && main?.stats != null ? build.stats - main.stats : null
  );

  function choose(row: Cohort) {
    compareKey = '';
    editing = false;
    browse(row);
  }

  function inspect(row: Cohort) {
    if (panel && panel.getBoundingClientRect().top < 72) panel.scrollIntoView({ block: 'start' });

    choose(row);
  }

  function editRating() {
    entry = rating === null ? '' : String(rating);
    editing = true;
  }

  function applyRating(event: SubmitEvent) {
    event.preventDefault();
    setRating(positiveId(entry));
    editing = false;
  }
</script>

{#snippet sample(row: Cohort, second: boolean)}
  <div
    class="group"
    class:second
    role="group"
    aria-label={second ? 'Comparison sample' : 'Primary sample'}
  >
    <Combobox
      id={second ? 'rating-second' : 'rating-first'}
      label={second ? 'Comparison' : 'Baseline'}
      hideLabel
      options={second ? others : options}
      value={row.key}
      placeholder="Scenario or trainee"
      prefixIcon="search"
      onchange={(key) => {
        if (second) compareKey = key;
        else {
          const selected = groups.find((item) => item.key === key);
          if (selected) choose(selected);
        }
      }}
    />
    <div class="caption">
      <i></i>
      {#if measure === 'Rating'}
        <span>{number(row.runs)} runs from {number(row.trainers)} trainers</span>
      {:else}
        {@const data = distribution(row, measure)}
        {#if data}
          <span class="sample">
            <span class="median">
              <span class="measure-name">{measure}</span>
              median
              <strong>{number(data.scores[2] ?? 0)}</strong>
            </span>
            <span>{number(data.runs)} runs</span>
          </span>
        {:else}
          <span>No {measure} sample</span>
        {/if}
      {/if}
    </div>
  </div>
{/snippet}

{#snippet builds(metric: BuildMetric)}
  {#if main}
    {@const cost = sp.status === 'ready' ? sp.value : null}
    {@const value = build ? buildValue(build, metric, cost) : null}
    <BuildMeasures
      {main}
      {comparison}
      run={build}
      sp={cost}
      loading={sp.status === 'loading'}
      {metric}
      {selectMetric}
    />
    {#if primary}
      {#if build && metric === 'Effective SP' && sp.status === 'unavailable'}
        <div class="issue">
          Could not load this run’s final skills.
          <Button
            size="sm"
            variant="ghost"
            onclick={retrySp}
          >
            Retry
          </Button>
        </div>
      {:else if build && value === null && (metric !== 'Effective SP' || sp.status === 'ready')}
        <p class="missing">
          {metric === 'Effective SP'
            ? 'Effective SP is unavailable for this run.'
            : 'No final stats for this run.'} Showing community results.
        </p>
      {/if}
      <DistributionComparison
        main={primary}
        comparison={secondary}
        measure={metric}
        runValue={value}
      />
    {:else}
      <div class="issue">
        {#if metric === 'Effective SP' && mode === 'independent'}
          Effective SP requires final skills from public manual replays.
        {:else}
          No {metric} distribution for {main.name}. At least 10 trainers need to share eligible
          runs.
        {/if}
        {#if secondary}
          <Button
            size="sm"
            variant="secondary"
            onclick={() => choose(secondary.group)}
          >
            View {secondary.group.name}
          </Button>
        {/if}
      </div>
    {/if}
  {/if}
{/snippet}

{#if main}
  <Card padding="sm">
    <section
      bind:this={panel}
      aria-label="Community comparison"
    >
      <div class="choices">
        <div class="intro">
          <div class="heading">
            <h3>{measure === 'Rating' ? 'Rating percentiles' : 'Final build'}</h3>
            <InspectPopover label="About these statistics">
              {#snippet trigger()}<InfoIcon />{/snippet}
              <div class="method">
                <strong>Public careers</strong>
                <span>
                  Each group includes at least 10 trainers in the selected region and mode. Trainees
                  are matched by outfit.
                </span>
                <span>
                  Each point marks a published cutoff. P90 is the threshold for the top 10%.
                </span>
                {#if measure === 'Rating'}
                  <span>
                    Run gap compares your rating with the first group. Log scores in reports pool
                    regions and modes, so they can differ.
                  </span>
                {:else}
                  <span>
                    With a run selected, differences compare it to the first group’s median. Without
                    a run they compare the first median to the second.
                  </span>
                  <span>
                    Each stat shows its own percentile range against the first group. Equal cutoffs
                    at a stat cap share a range. Each metric includes at least 10 trainers.
                  </span>
                  <span>
                    Effective SP uses public manual replays with all final skills priced in the
                    Global catalog. {spExplanation}
                  </span>
                {/if}
              </div>
            </InspectPopover>
          </div>
          {#if measure !== 'Rating'}
            <div class="basis">
              {#if build}
                {main.card === null ? 'Run vs scenario median' : 'Run vs outfit median'}
              {:else if comparison}
                Median vs comparison
              {:else}
                Community medians
              {/if}
            </div>
          {/if}
        </div>
        {@render sample(main, false)}
        {#if comparison}
          {@render sample(comparison, true)}
        {:else if others.some((option) => !option.hidden)}
          <div class="group">
            <Combobox
              id="rating-second"
              label="Comparison"
              hideLabel
              options={others}
              placeholder="Compare another group"
              prefixIcon="search"
              onchange={(key) => (compareKey = key)}
            />
          </div>
        {/if}
        <div class="actions">
          <Button
            size="sm"
            variant="ghost"
            icon="rankings"
            title="Best per trainer"
            ariaLabel="Best per trainer"
            href={'/training?view=best&' + reportQuery(main, region, mode)}
          >
            Best per trainer
          </Button>
          {#if mode === 'manual'}
            <Button
              size="sm"
              variant="secondary"
              icon="trophy"
              title="Top ratings"
              ariaLabel="Top ratings"
              href={'/training?' + reportQuery(main, region, mode) + '&order=best'}
            >
              Top ratings
            </Button>
          {/if}
          {#if run}
            <Button
              size="sm"
              variant="row-accent"
              icon="enter"
              title="Open run"
              ariaLabel="Open run"
              href={run.href}
            />
          {/if}
        </div>
      </div>
      {#if selection.unavailable}
        <p class="missing">
          {missingName} has no published sample for this outfit. Showing {main.scenarioName} across all
          trainees.
        </p>
      {/if}
      {#if measure === 'Rating'}
        <div class="standing">
          {#if editing || rating === null}
            <div>
              Median rating
              <strong>{number(main.scores[2] ?? 0)}</strong>
            </div>
            <div>
              Middle 50%
              <strong>{number(main.scores[1] ?? 0)} to {number(main.scores[3] ?? 0)}</strong>
            </div>
            <div>
              Top 10%
              <strong>{number(main.scores[4] ?? 0)}</strong>
            </div>
            <form onsubmit={applyRating}>
              <TextField
                id="check-rating"
                label="Check a rating"
                hideLabel
                placeholder="Enter rating"
                inputmode="numeric"
                maxlength={7}
                bind:value={entry}
              />
              <Button
                type="submit"
                size="sm"
                disabled={positiveId(entry) === null}
              >
                Check rating
              </Button>
              {#if editing}
                <Button
                  size="sm"
                  variant="ghost"
                  onclick={() => (editing = false)}
                >
                  Cancel
                </Button>
              {/if}
            </form>
          {:else if position}
            <button
              type="button"
              class="rating"
              onclick={editRating}
              title="Check another rating"
            >
              <RankBadge
                score={rating}
                size="sm"
              />
              <span>
                Run rating
                <strong>{number(rating)}</strong>
              </span>
              <Icon
                name="edit"
                size={13}
              />
            </button>
            <div class="primary-band">
              {main.card ? 'Same outfit' : 'Rating band'}
              <strong>{position.band}</strong>
            </div>
            {#if comparison && secondaryPosition}
              <div
                class="second-band"
                title={comparison.label}
              >
                {comparison.card ? 'Comparison' : comparison.name}
                <strong>{secondaryPosition.band}</strong>
              </div>
            {/if}
            <div>
              Rating vs median
              <strong
                class:positive={position.difference > 0}
                class:negative={position.difference < 0}
              >
                {signed(position.difference)}
              </strong>
            </div>
            {#if position.next}
              <div>
                To P{position.next.rank}
                <strong>{number(position.next.gap)} points</strong>
              </div>
            {/if}
            {#if statGap !== null}
              <div>
                Stats vs median
                <strong>{signed(statGap)}</strong>
              </div>
            {/if}
            {#if !run}
              <Button
                size="sm"
                variant="ghost"
                onclick={() => setRating(null)}
              >
                Clear rating
              </Button>
            {/if}
          {/if}
        </div>
        {#if primary}
          <DistributionComparison
            main={primary}
            comparison={secondary}
            {measure}
            runValue={rating}
          />
        {/if}
      {:else}
        {@render builds(measure)}
      {/if}
    </section>
  </Card>
  <CommunityTable
    {groups}
    {measure}
    scoped={focus.scenario !== null || focus.card !== null}
    scenarios={selection.scenarios}
    selected={main}
    {region}
    {mode}
    {inspect}
  />
{:else}
  <Card padding="sm">
    <EmptyState
      title="No matching community sample"
      icon="chart"
      description={'No published ratings for ' +
        (focus.scenario ? (scenarioLabel(focus.scenario) ?? 'this scenario') : missingName) +
        '. Each group needs at least 10 trainers.'}
    >
      {#snippet actions()}
        <Button
          size="sm"
          variant="secondary"
          onclick={() => browse()}
        >
          All scenarios
        </Button>
      {/snippet}
    </EmptyState>
  </Card>
{/if}

<style>
  @import './benchmark-report.css';
</style>
