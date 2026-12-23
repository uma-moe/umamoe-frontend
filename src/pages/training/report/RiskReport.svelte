<script lang="ts">
  import type { Snippet } from 'svelte';
  import Card from '@/components/cards/Card.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { focusAdjacentPoint } from './chart-navigation';
  import Grandmasters from './scenario/Grandmasters.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { careerRolls, luckWindows } from './luck-windows';
  import Button from '@/components/controls/Button.svelte';
  import { chanceLabel as pct } from './rolls';
  import PlacementLuck from './PlacementLuck.svelte';
  import type { StatSupport } from './placement-luck';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
  import { getParseTier, type AnalyzedTurnRow } from '../training-analysis';
  import { analyzeRisk, careerSteps, opportunities, type CareerStep } from './turns';
  import { luckMoments } from './moments';
  import { signed } from '../logs/compare';

  let {
    turns,
    cards,
    supports,
    openDeck,
    openScenario,
    phase = $bindable('All'),
    preference = $bindable(),
    inspect,
    careerLuck,
    framed = true,
    label = ''
  }: {
    turns: AnalyzedTurnRow[];
    inspect: (turn: number) => void;
    label?: string;
    careerLuck?: ReturnType<typeof luckMoments>;
    framed?: boolean;
    cards: StatSupport[];
    supports: ReadonlyMap<number, SupportCardData>;
    openDeck?: () => void;
    openScenario?: () => void;
    phase?: string;
    preference?: number;
  } = $props();

  let metric = $state('friendship');
  let hovered = $state<number>();
  let includeInferred = $state(false);
  let showMoments = $state(false);
  let luckFilter = $state('all');
  let showAllRolls = $state(false);

  const years = $derived.by(() => {
    const available = new Set<string>(turns.map((t) => t.phase));
    if (phase !== 'All') available.add(phase);
    return [...available];
  });
  const steps = $derived(careerSteps(turns));
  const scoped = $derived(steps.filter((s) => phase === 'All' || s.row.phase === phase));
  const luck = $derived(
    phase === 'All' && careerLuck ? careerLuck : luckMoments(scoped, cards, preference)
  );
  const friendship = $derived(luckWindows(careerRolls(scoped, luck.boards, 'friendship')));
  const successes = $derived(luckWindows(careerRolls(scoped, luck.boards, 'success')));
  const showFriendship = $derived(
    friendship.length > 0 && (metric === 'friendship' || !successes.length)
  );
  const windows = $derived(showFriendship ? friendship : successes);
  const recent = $derived(windows.find((w) => w.end === hovered) ?? windows.at(-1));
  const best = $derived(
    windows.reduce((best, w) => (!best || w.percentile > best.percentile ? w : best), windows[0])
  );
  const worst = $derived(
    windows.reduce(
      (worst, w) => (!worst || w.percentile < worst.percentile ? w : worst),
      windows[0]
    )
  );
  const moments = $derived(
    luck.moments.filter((m) => luckFilter === 'all' || m.lucky === (luckFilter === 'lucky'))
  );
  const risk = $derived(analyzeRisk(scoped, includeInferred));
  const rolls = $derived(risk.eligible.filter((c) => c.rate > 0 || c.failed));
  const highlights = $derived.by(() => {
    const failures = rolls.filter((r) => r.failed);
    const passes = rolls.filter((r) => !r.failed).sort((a, b) => b.rate - a.rate);
    return [...failures, ...passes.slice(0, Math.max(0, 4 - failures.length))];
  });
  const compact = $derived(!showAllRolls && rolls.length > highlights.length);
  const offers = $derived(opportunities(scoped));
  const bins = $derived(
    risk.probabilities
      .map((chance, count) => ({ chance, count }))
      .filter((b) => b.chance >= 0.0005 || b.count === risk.failures)
  );
  const max = $derived(Math.max(0.001, ...bins.map((b) => b.chance)));
  const examples = $derived([
    {
      name: 'Hint offered',
      rows: offers.hints,
      taken: offers.hints.filter((s) => s.chosen?.partners.some((p) => p.hasHint)).length
    },
    { name: 'Hint gained', rows: scoped.filter((s) => s.row.hintsGained.length), taken: null },
    { name: 'Mood drop', rows: scoped.filter((s) => (s.mood ?? 0) < 0), taken: null },
    { name: 'New condition', rows: scoped.filter((s) => s.added.length), taken: null }
  ]);

  const hasChart = $derived(windows.length > 1);
  const hasWisdoms = $derived(scoped.some((step) => step.row.scenario?.tree));

  function turnLabel(s: CareerStep) {
    return 'T' + s.row.turn + ' / ' + s.action + ' / ' + signed(s.gain('Stats')) + ' stats';
  }
</script>

{#snippet panel(body: Snippet)}
  {#if framed}
    <Card padding="sm">{@render body()}</Card>
  {:else}
    {@render body()}
  {/if}
{/snippet}

{#snippet chartHelp()}
  <p>
    Each bar compares ten consecutive turns with their expected rolls. P50 is typical. Select a bar
    to inspect the last measured turn. Windows without rolls are omitted.
  </p>
  <p>
    Friendship counts on-stat placements for eligible cards. Training success counts confirmed
    attempts with a failure risk between 0% and 100%. The estimate treats rolls as independent.
  </p>
{/snippet}
{#snippet swingHelp()}
  <p>
    Rarest first. Training uses the recorded result and failure risk. Friendship uses the estimated
    chance of at least as many on-stat cards for a lucky turn, or that many or fewer for an unlucky
    turn. Only outcomes below 50% are listed. Gains include events through the next turn.
  </p>
{/snippet}

{#snippet rolling()}
  <div class="scope">
    <div class="title">
      <h3>{label} Training luck</h3>
      {#if framed && hasChart}
        <InspectPopover label="How to read rolling luck">
          {#snippet trigger()}<InfoIcon />{/snippet}
          {@render chartHelp()}
        </InspectPopover>
      {/if}
    </div>
    <select
      aria-label={label + ' Training year'}
      bind:value={phase}
    >
      <option value="All">Whole career</option>
      {#each years as year}
        <option value={year}>{year}</option>
      {/each}
    </select>
  </div>
  {#if recent && best && worst && windows.length > 1}
    <div class="scope">
      <strong>Rolling 10-turn luck</strong>
      <SegmentedControl
        compact
        label={label + ' Luck by turn'}
        options={[
          { value: 'friendship', label: 'Friendship', disabled: !friendship.length },
          {
            value: 'success',
            label: 'Training success',
            short: 'Success',
            disabled: !successes.length
          }
        ]}
        value={showFriendship ? 'friendship' : 'success'}
        onchange={(value) => {
          metric = value;
          hovered = undefined;
        }}
      />
    </div>
    <div class="scope">
      <span>
        T{recent.start} to T{recent.end}
        <b style:color={getParseTier(recent.percentile).color}>P{recent.percentile}</b>
      </span>
      <span>
        {recent.successes} / {recent.attempts}
        {showFriendship ? 'on stat' : 'passed'} ({recent.expected.toFixed(1)} expected)
      </span>
    </div>
    <div
      class="series"
      role="group"
      aria-label="Trailing luck percentiles"
    >
      {#each windows as w}
        <button
          aria-label={'T' +
            w.start +
            ' to T' +
            w.end +
            ' / P' +
            w.percentile +
            ' / Inspect T' +
            w.turn}
          class:active={w === recent}
          tabindex={w === recent ? 0 : -1}
          onkeydown={focusAdjacentPoint}
          onpointerenter={() => (hovered = w.end)}
          onfocus={() => (hovered = w.end)}
          onclick={() => inspect(w.turn)}
        >
          <span
            class:below={w.percentile < 50}
            style:background={getParseTier(w.percentile).color}
            style:height={Math.max(1, Math.abs(w.percentile - 50)) + '%'}
          ></span>
        </button>
      {/each}
    </div>
    <div class="scope bounds">
      <button onclick={() => inspect(best.turn)}>
        Best <b style:color={getParseTier(best.percentile).color}>P{best.percentile}</b>
        / T{best.turn}
      </button>
      {#if best.percentile !== worst.percentile}
        <button onclick={() => inspect(worst.turn)}>
          Worst <b style:color={getParseTier(worst.percentile).color}>P{worst.percentile}</b>
          / T{worst.turn}
        </button>
      {/if}

      {#if !framed}
        <div class="report-note">
          <Disclosure
            size="sm"
            title="How to read"
            icon="info"
          >
            {@render chartHelp()}
          </Disclosure>
        </div>
      {/if}
    </div>
  {:else if framed}
    <p>Rolling luck needs consecutive 10-turn windows with measured rolls.</p>
  {/if}
{/snippet}

{#snippet highlightsList()}
  <div class="scope">
    <div class="title">
      <h4>Biggest luck swings</h4>
      {#if framed}
        <InspectPopover label="How luck swings are ranked">
          {#snippet trigger()}<InfoIcon />{/snippet}
          {@render swingHelp()}
        </InspectPopover>
      {/if}
    </div>
    <select
      aria-label={label + ' Luck swings'}
      bind:value={luckFilter}
      onchange={() => (showMoments = false)}
    >
      <option value="all">All outcomes</option>
      <option value="lucky">Lucky</option>
      <option value="unlucky">Unlucky</option>
    </select>
  </div>
  <div class="moments">
    {#each moments.slice(0, showMoments ? moments.length : 4) as m}
      <button onclick={() => inspect(m.turn)}>
        <b>T{m.turn}</b>
        <span>
          <strong
            class:win={m.lucky}
            class:loss={!m.lucky}
          >
            {m.label}
          </strong>
          <small>{m.cause}</small>
        </span>
        <span>
          {signed(m.step.gain('Stats'))}
          <small>Stats</small>
        </span>
        <span>
          {signed(m.step.gain('SP'))}
          <small>SP</small>
        </span>
        <span>
          <strong>{pct(m.chance)}</strong>
          <small>Chance</small>
        </span>
      </button>
    {:else}<p>No matching outcomes.</p>{/each}
  </div>

  {#if moments.length > 4 || !framed}
    <div class="scope more">
      {#if !framed}
        <div class="report-note">
          <Disclosure
            size="sm"
            title="How are these ranked?"
            icon="info"
          >
            {@render swingHelp()}
          </Disclosure>
        </div>
      {/if}
      {#if moments.length > 4}
        <Button
          size="sm"
          variant="ghost"
          ariaExpanded={showMoments}
          onclick={() => (showMoments = !showMoments)}
        >
          {showMoments ? 'Show fewer' : 'Show all ' + moments.length}
        </Button>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet supportPlacements()}
  <PlacementLuck
    placements={luck.placements}
    steps={scoped}
    {cards}
    {supports}
    {openDeck}
    bind:preference
    {inspect}
  />
{/snippet}

{#snippet trainingFailures()}
  <div class="failure">
    <h4>Training failures</h4>
    {#if risk.uncertain}
      <label>
        <input
          type="checkbox"
          bind:checked={includeInferred}
        />
        Include inferred choices ({risk.uncertain})
      </label>
    {/if}
    <div class="figures">
      <div>
        Measured turns
        <strong>{risk.eligible.length} / {risk.training.length}</strong>
      </div>
      <div>
        Expected fails
        <strong>{risk.eligible.length ? risk.expected.toFixed(2) : '-'}</strong>
      </div>
      <div>
        Observed fails
        <strong class:bad={risk.failures > risk.expected}>
          {risk.eligible.length ? risk.failures : '-'}
        </strong>
      </div>
      <div>
        No failures
        <strong>{risk.enough ? pct(risk.probabilities[0] ?? 0) : '-'}</strong>
      </div>
    </div>
    {#if risk.estimated}
      <p>
        Estimated from snapshots (*) on {risk.estimated} of {risk.eligible.length} measured turns.
      </p>
    {/if}
    {#if risk.missingOddsFailures}
      <p>
        Failures excluded because the odds were missing ({risk.missingOddsFailures}). See excluded
        turns below.
      </p>
    {/if}
    {#if risk.enough}
      <div class="histogram">
        {#each bins as bin}
          <div class:actual={bin.count === risk.failures}>
            <span>{pct(bin.chance)}</span>
            <div style:height={Math.max(1, (64 * bin.chance) / max) + 'px'}></div>
            <strong>{bin.count}</strong>
          </div>
        {/each}
      </div>
      <p>Failure count for the selected turns. Blue marks this result.</p>
      {#if risk.failures <= risk.expected}
        <strong>
          {pct(risk.atMost)} chance of {#if risk.failures === 0}no failures{:else}{risk.failures} or fewer
            failures{/if}
        </strong>
      {:else}
        <strong>{pct(risk.atLeast)} chance of {risk.failures} or more failures</strong>
      {/if}
      <p>
        Independent rolls at the displayed odds.{#if risk.estimated}
          * marks estimates.{/if}
      </p>
    {:else}
      <p>
        {risk.eligible.length
          ? 'All measured rolls had 0% risk.'
          : 'No measurable training rolls in this selection.'} Only turns with a known failure rate and
        outcome count.
      </p>
    {/if}
    {#if rolls.length}
      <div class="roll-heading">
        <h4>{compact ? 'Failures and highest risks' : 'Turns at risk'}</h4>
        {#if rolls.length > highlights.length}<button
            aria-expanded={showAllRolls}
            onclick={() => (showAllRolls = !showAllRolls)}
          >
            {showAllRolls ? 'Show less' : 'Show all ' + rolls.length}
          </button>{/if}
      </div>
      <div class="rolls">
        {#each compact ? highlights : rolls as roll}
          <button
            class:bad={roll.failed}
            onclick={() => inspect(roll.turn)}
          >
            <b>T{roll.turn}</b>
            <span>{roll.action}</span>
            <strong>{roll.rate}%</strong>
            <span>{roll.failed ? 'Failed' : 'Passed'}{roll.inferred ? '*' : ''}</span>
          </button>
        {/each}
      </div>
    {/if}
    {#if risk.training.length > risk.eligible.length}
      <Disclosure
        size="sm"
        title={risk.training.length - risk.eligible.length + ' training turns excluded'}
      >
        <div class="links">
          {#each risk.training as s}
            {#if !risk.eligible.some((r) => r.turn === s.row.turn)}
              <button onclick={() => inspect(s.row.turn)}>
                T{s.row.turn}
                {s.failure ? 'Failed / ' : ''}
                {#if s.risk === null}No odds{:else if s.failure === null}No outcome{:else}Inferred{/if}
              </button>
            {/if}
          {/each}
        </div>
      </Disclosure>
    {/if}
  </div>
{/snippet}

{#snippet opportunitiesList()}
  <h4>Other opportunities and events</h4>
  <p>
    {offers.offers.length} turns with training options. A dash means no evidence was recorded.
  </p>
  <div class="opportunities">
    {#each examples as group}
      <Disclosure
        size="sm"
        title={group.name}
      >
        {#snippet heading()}<span class="example-name">{group.name}</span>
          <b>{group.rows.length || '-'}</b>
          {#if group.rows.length && group.taken !== null}<small>
              {group.taken} taken
            </small>{/if}{/snippet}
        {#if group.rows.length}
          <div class="links">
            {#each group.rows as step}<button
                title={turnLabel(step)}
                onclick={() => inspect(step.row.turn)}
              >
                T{step.row.turn}
              </button>{/each}
          </div>
        {:else}<p>No matching turns recorded.</p>{/if}
      </Disclosure>
    {/each}
  </div>
{/snippet}

{#snippet energy()}
  <h4>Energy after resting</h4>
  <div class="links">
    {#each offers.rests as rest}<button onclick={() => inspect(rest.row.turn)}>
        T{rest.row.turn}
        <b>{signed(rest.gain('Energy'))}</b>
      </button>{/each}
  </div>
  <p>Net change through the next snapshot, including events and the energy cap.</p>
{/snippet}

<section
  class="luck parse-colors"
  class:framed
  aria-label={label + ' Training luck'}
>
  <div
    class="overview"
    class:paired={luck.moments.length > 0 && hasChart}
  >
    {@render panel(rolling)}
    {#if luck.moments.length}
      {@render panel(highlightsList)}
    {/if}
  </div>
  {#if !framed && openScenario && hasWisdoms}
    <Button
      size="sm"
      variant="secondary"
      onclick={openScenario}
    >
      View shard and Wisdom luck
    </Button>
  {/if}
  <div class="analysis">
    {@render panel(supportPlacements)}
    {@render panel(trainingFailures)}
  </div>
  <div
    class="other"
    class:paired={offers.rests.length > 0}
  >
    {@render panel(opportunitiesList)}
    {#if offers.rests.length}
      {@render panel(energy)}
    {/if}
  </div>
  {#if !openScenario && hasWisdoms}
    <Grandmasters
      compact
      steps={scoped}
      {inspect}
    />
  {/if}
</section>

<style>
  @import './parse-colors.css';
  @import './risk-report.css';
</style>
