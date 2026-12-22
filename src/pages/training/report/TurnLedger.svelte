<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { InheritanceEvent } from './inheritance/activations';
  import { goddess } from './scenario/snapshot';
  import { signed, statNames, valueAt, type Metric } from '../logs/compare';
  import { getParseTier, hintLabel } from '../training-analysis';
  import type { TurnPace } from './pace';
  import type { FriendshipBoard } from './placement-luck';
  import {
    matchesTurnFilter,
    isKeyTurn,
    type CareerStep,
    type TurnFilterKey,
    type TurnLogFilters
  } from './turns';

  interface Props {
    steps: CareerStep[];
    inheritance: InheritanceEvent[];
    filters: TurnLogFilters;
    actions: { key: TurnFilterKey; label: string }[];
    phases: { phase: string }[];
    selected: number | null;
    pace: ReadonlyMap<number, TurnPace>;
    boards: ReadonlyMap<number, FriendshipBoard>;
    skillChip: Snippet<[number, string?]>;
    inspect: (turn: number) => void;
  }

  let {
    steps,
    inheritance,
    actions,
    phases,
    filters = $bindable(),
    selected,
    pace,
    boards,
    skillChip,
    inspect
  }: Props = $props();

  const id = $props.id();
  const changes = $derived(filters.values === 'changes');
  const groups = [
    { value: 'pace', label: 'Results' },
    { value: 'stats', label: 'Stats' },
    { value: 'other', label: 'Resources' }
  ];

  const phaseOptions = $derived([
    { value: 'all', label: 'All phases' },
    ...phases.map(({ phase }) => ({ value: phase, label: phase }))
  ]);

  const actionOptions = $derived(
    actions.map(({ key, label }) => ({ value: key, label: key === 'all' ? 'All actions' : label }))
  );

  const inheritanceTurns = $derived(new Set(inheritance.map((event) => event.turn)));

  const filteredSteps = $derived(
    steps.filter(({ row }) => {
      if (filters.phase !== 'all' && filters.phase !== row.phase) return false;
      if (!matchesTurnFilter(row, filters.action)) return false;

      return !filters.keyTurns || isKeyTurn(row) || inheritanceTurns.has(row.turn);
    })
  );

  function filterAction(value: string) {
    const action = actionOptions.find((option) => option.value === value);
    if (action) filters.action = action.value;
  }

  function resetLogFilters() {
    filters.phase = 'all';
    filters.action = 'all';
    filters.keyTurns = false;
  }

  function openTurn(event: MouseEvent, turn: number) {
    if (event.target instanceof Element && event.target.closest('button')) return;
    inspect(turn);
  }
</script>

{#snippet measure(step: CareerStep, metric: Metric)}
  {#if changes}
    {@const value = step.gain(metric)}
    <span
      class:positive={value !== null && value > 0}
      class:negative={value !== null && value < 0}
      class:quiet={value === 0}
    >
      {signed(value)}
    </span>
  {:else}
    {valueAt(step.row, metric)?.toLocaleString('en-US') ?? '-'}
    {#if metric === 'Energy' && step.row.recorded.energy}
      <small>/{step.row.maxEnergy}</small>
    {/if}
  {/if}
{/snippet}

<section class="log-section">
  <header class="ledger-tools">
    <div class="ledger-title">
      <h3>Turn log</h3>
      <span>{filteredSteps.length} / {steps.length}</span>
      <InspectPopover label="Reading the turn log">
        {#snippet trigger()}
          <InfoIcon />
        {/snippet}
        <p>
          Changes are the net gains from each action to the next recorded turn, including events.
          Missing snapshots show a dash. An asterisk marks an inferred choice.
        </p>
        <p>
          Risk is the chance of failure. Pace ranks starting stats for this turn. Luck ranks on-stat
          friendship offers. Key turns include races, friendship training, failures, received hints,
          recorded inheritance and active Wisdoms.
        </p>
      </InspectPopover>
    </div>
    <div class="ledger-values">
      <SegmentedControl
        label="Turn values"
        compact
        options={[
          { value: 'changes', label: 'Changes' },
          { value: 'start', label: 'At start' }
        ]}
        value={filters.values}
        onchange={(value) => (filters.values = value)}
      />
    </div>
    <div class="ledger-filters">
      {#if phases.length > 1}
        <SelectField
          id={id + '-phase'}
          label="Filter turns by phase"
          hideLabel
          options={phaseOptions}
          value={filters.phase}
          onchange={(value) => (filters.phase = value)}
        />
      {/if}
      <SelectField
        id={id + '-action'}
        label="Filter turns by action"
        hideLabel
        options={actionOptions}
        value={filters.action}
        onchange={filterAction}
      />
      <Button
        size="sm"
        variant={filters.keyTurns ? 'primary' : 'secondary'}
        ariaPressed={filters.keyTurns}
        onclick={() => (filters.keyTurns = !filters.keyTurns)}
      >
        Key turns
      </Button>
    </div>
  </header>
  {#if filteredSteps.length}
    <div class="mobile-columns">
      <SegmentedControl
        compact
        label="Turn columns"
        options={groups}
        value={filters.columns}
        onchange={(value) => (filters.columns = value)}
      />
    </div>
    <div class="audit-table-scroll">
      <table
        class="turn-ledger"
        data-view={filters.columns}
      >
        <caption class="sr-only">
          {changes ? 'Net gains by the next turn' : 'Values at the start of each turn'}. Select a
          turn to inspect the decision.
        </caption>
        <thead class="table-heading">
          <tr>
            <th class="turn">Turn</th>
            <th class="calendar">Calendar</th>
            <th class="choice">Action</th>
            <th class="result">Risk</th>
            {#if pace.size}
              <th class="result">Pace</th>
            {/if}
            {#if boards.size}
              <th class="result luck">
                <span class="long-label">Friendship</span>
                <span class="short-label">Luck</span>
              </th>
            {/if}
            <th class="result total">{changes ? 'Gain' : 'Total'}</th>
            {#each statNames as stat}
              <th
                class="stat"
                title={stat}
              >
                <img
                  src={statIcon(stat)}
                  alt={stat}
                  width="16"
                  height="16"
                />
              </th>
            {/each}
            <th class="other energy">Energy</th>
            <th class="other">SP</th>
            <th class="other bonds">Bonds 80+</th>
            <th class="other hints">Hints</th>
          </tr>
        </thead>
        <tbody>
          {#each filteredSteps as step (step.row.turn)}
            {@const row = step.row}
            {@const current = pace.get(row.turn)}
            {@const board = boards.get(row.turn)}
            <tr
              class:active={row.turn === selected}
              onclick={(event) => openTurn(event, row.turn)}
            >
              <td class="turn">
                <Button
                  size="sm"
                  variant="secondary"
                  ariaLabel={'Inspect turn ' +
                    row.turn +
                    ', ' +
                    row.calendarLabel +
                    ', ' +
                    step.action}
                  title={row.calendarLabel}
                  onclick={() => inspect(row.turn)}
                >
                  T{row.turn}
                </Button>
              </td>
              <td class="calendar">{row.calendarLabel}</td>
              <td
                class="choice"
                title={step.action}
              >
                <span
                  class:negative={row.failed}
                  class:rainbow={row.isRainbow && !row.failed}
                >
                  {#if row.inferred}*{/if}
                  {#if row.failed}
                    {row.outcome === null ? 'Likely failed' : 'Failed'}
                  {:else if row.isRainbow}
                    ★
                  {/if}
                  {step.action}
                </span>
                {#if inheritanceTurns.has(row.turn)}
                  <small>Inheritance</small>
                {/if}
                {#if row.scenario?.tree?.active}
                  {@const god = goddess[row.scenario.tree.active]}
                  <small title={god + ' Wisdom'}>{row.scenario.tree.active} Wisdom</small>
                {/if}
              </td>
              <td
                class="result"
                class:negative={row.failed}
              >
                {step.risk !== null ? step.risk + '%' : '-'}
              </td>
              {#if pace.size}
                <td class="result">
                  {#if current}
                    <strong style:color={current.color}>P{current.rank}</strong>
                  {:else}
                    -
                  {/if}
                </td>
              {/if}
              {#if boards.size}
                <td class="result">
                  {#if board}
                    <strong style:color={getParseTier(board.percentile).color}>
                      P{board.percentile}
                    </strong>
                  {:else}
                    -
                  {/if}
                </td>
              {/if}
              <td class="result total">{@render measure(step, 'Stats')}</td>
              {#each statNames as stat}
                <td class="stat">{@render measure(step, stat)}</td>
              {/each}
              <td class="other energy">{@render measure(step, 'Energy')}</td>
              <td class="other">{@render measure(step, 'SP')}</td>
              <td class="other bonds">
                {#if !row.bonds.size}
                  -
                {:else if changes}
                  {step.next?.bonds.size ? signed(step.next.orangeBonds - row.orangeBonds) : '-'}
                {:else}
                  {row.orangeBonds}
                {/if}
              </td>
              <td class="other hints">
                {#if row.hintsGained.length}
                  <div class="skills">
                    {#each row.hintsGained as hint (hint.skillId)}
                      {@render skillChip(hint.skillId, hintLabel(hint) || undefined)}
                    {/each}
                  </div>
                {:else}
                  <span class="quiet">-</span>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <div class="empty-log">
      No turns match these filters.
      <Button
        size="sm"
        variant="secondary"
        onclick={resetLogFilters}
      >
        Reset filters
      </Button>
    </div>
  {/if}
</section>

<style>
  @import './turn-ledger.css';
  @import '@/components/data/table-heading.css';
</style>
