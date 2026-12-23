<script lang="ts">
  import type { LogScores } from './log-scores.svelte';
  import { paceReport } from '../report/pace';
  import { defaultPreference } from '../report/placement-luck';
  import RiskReport from '../report/RiskReport.svelte';
  import Icon from '@/components/Icon.svelte';
  import { decisionSymbol } from './decision-symbols';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { IconName } from '@/components/icon-types';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { copyText } from '@/lib/clipboard';
  import { onMount, tick } from 'svelte';
  import type { Log, Catalog } from './log-repository';
  import { leadChanges, biggestSwing, compareTurns, signed, type ComparedTurn } from './compare';
  import TurnChart from './TurnChart.svelte';
  import TurnDetail from './TurnDetail.svelte';
  import CareerGains from '../report/gains/CareerGains.svelte';
  import { careerGains } from '../report/gains/career-gains';
  import ContributionTable from './ContributionTable.svelte';
  import BuildComparison from './BuildComparison.svelte';

  let { a, b, catalog, scores }: { a: Log; b: Log; catalog: Catalog; scores: LogScores } = $props();
  let preference = $state<number>();
  let phase = $state('All');
  const commonStat = $derived(
    defaultPreference([a, b].flatMap((log) => log.report.placementCards))
  );
  let tab = $state('turns');
  let filter = $state('all');
  let turn = $state<number>();
  let copy = $state('Copy comparison');
  let inspector = $state<HTMLElement>();
  let list = $state<HTMLElement>();
  const copyIcon = $derived.by<IconName>(() => {
    if (copy === 'Copied') return 'check';
    if (copy === 'Copy failed') return 'warning';

    return 'share';
  });
  const rows = $derived(compareTurns(a.report, b.report));
  const maxGain = $derived(
    Math.max(
      1,
      ...rows.flatMap((row) => [
        Math.abs(row.a.gain('Stats') ?? 0),
        Math.abs(row.b.gain('Stats') ?? 0)
      ])
    )
  );
  const changes = $derived(rows.filter((item) => item.different));
  const flips = $derived(leadChanges(rows));
  const peak = $derived(biggestSwing(rows));
  const visible = $derived.by(() => {
    if (filter === 'changes') return changes;
    if (filter === 'leads') return flips;
    if (filter === 'swings')
      return rows
        .filter((r) => r.swing !== null)
        .sort((a, b) => Math.abs(b.swing ?? 0) - Math.abs(a.swing ?? 0));
    return rows;
  });
  const selected = $derived(visible.find((row) => row.turn === turn) ?? visible[0]);
  const hasBoth = $derived(a.report.turns.length > 0 && b.report.turns.length > 0);
  const samePool = $derived(
    hasBoth && a.example === b.example && a.run.scenario_id === b.run.scenario_id
  );
  const paceData = $derived(samePool ? scores.scenario(a.run.scenario_id, a.example) : null);
  const paceA = $derived(paceReport(a.report.turns, paceData?.scenario).turns);
  const paceB = $derived(paceReport(b.report.turns, paceData?.scenario).turns);
  const inferred = $derived(rows.some((row) => row.a.row?.inferred || row.b.row?.inferred));

  function centerSelection() {
    const selectedRow = list?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!list || !selectedRow?.offsetHeight) return;

    const y = selectedRow.offsetTop;
    const visibleBottom = list.scrollTop + list.clientHeight;
    if (y >= list.scrollTop && y + selectedRow.offsetHeight <= visibleBottom) return;

    const rowsAbove = Math.floor(list.clientHeight / (2 * selectedRow.offsetHeight));
    list.scrollTop = y - rowsAbove * selectedRow.offsetHeight;
  }

  async function select(item: ComparedTurn | undefined) {
    if (!item) return;
    if (!visible.includes(item)) filter = 'all';
    turn = item.turn;
    copy = 'Copy comparison';
    await tick();
    centerSelection();
  }

  async function inspect(item: ComparedTurn) {
    await select(item);
    inspector?.scrollIntoView({ block: 'nearest' });
  }

  async function jumpToRoll(n: number) {
    tab = 'turns';
    filter = 'all';
    await select(rows.find((r) => r.turn === n));
    inspector?.scrollIntoView({ block: 'nearest' });
  }
  function step(amount: number) {
    const index = visible.findIndex((row) => row === selected);
    return select(visible[index + amount]);
  }

  async function copyPair() {
    const link = new URL(window.location.href);
    link.hash = tab === 'turns' ? 'turn=' + selected?.turn : tab;
    if (!hasBoth) link.hash = 'build';
    try {
      const success = await copyText(link.href);
      copy = success ? 'Copied' : 'Copy failed';
    } catch {
      copy = 'Copy failed';
    }
  }

  function readTurn() {
    const fragment = location.hash.slice(1);
    tab = fragment === 'build' || fragment === 'gains' || fragment === 'rng' ? fragment : 'turns';
    filter = 'all';
    const requested = Number(new URLSearchParams(fragment).get('turn'));
    void select(rows.find((r) => r.turn === requested) ?? changes[0] ?? peak ?? rows[0]);
  }

  onMount(readTurn);
</script>

<svelte:window onhashchange={readTurn} />
{#if a.run.scenario_id !== b.run.scenario_id || a.run.region !== b.run.region}
  <p class="note">
    Different scenarios or regions. Turns line up by number, but training rules and stat caps can
    differ.
  </p>
{/if}
<div
  class="bar"
  class:gains={tab === 'gains'}
>
  <SegmentedControl
    compact
    label="Comparison view"
    options={[
      { value: 'turns', label: 'Timeline', disabled: !hasBoth },
      { value: 'rng', label: 'RNG', disabled: !hasBoth },
      { value: 'gains', label: 'Contributions', short: 'Sources', disabled: !hasBoth },
      { value: 'build', label: 'Final builds', short: 'Builds' }
    ]}
    value={hasBoth ? tab : 'build'}
    onchange={(value) => {
      tab = value;
      copy = 'Copy comparison';
      void tick().then(centerSelection);
    }}
  />
  {#if (a.publicLog && b.publicLog) || (a.example && b.example)}
    <Button
      icon={copyIcon}
      size="sm"
      variant="secondary"
      onclick={copyPair}
      ariaLabel={copy}
      title={copy}
    >
      {copy}
    </Button>
  {:else}
    <span class="note privacy">Only public pairs can be shared.</span>
  {/if}
</div>
{#if !hasBoth}
  <p class="note">
    One or both logs have no turn history. You can compare the recorded builds below.
  </p>
{/if}
{#if tab === 'build' || !hasBoth}
  <BuildComparison
    {a}
    {b}
    {catalog}
  />
{:else if tab === 'rng'}
  <div class="risks">
    {#each [a, b] as log, i}<RiskReport
        label={i === 0 ? 'A /' : 'B /'}
        cards={log.report.placementCards}
        supports={catalog.supports}
        bind:phase
        bind:preference={() => preference ?? commonStat, (value) => (preference = value)}
        turns={log.report.turns}
        inspect={jumpToRoll}
      />{/each}
  </div>
{:else if tab === 'gains'}
  <CareerGains
    a={careerGains(a.report.turns, a.run)}
    b={careerGains(b.report.turns, b.run)}
  />
  <ContributionTable
    {rows}
    {catalog}
  />
{:else}
  <div class="jumps">
    <Button
      size="sm"
      variant="secondary"
      disabled={!changes.length}
      ariaLabel={changes[0]
        ? 'First different choice, turn ' +
          changes[0].turn +
          ', ' +
          changes[0].a.action +
          ' / ' +
          changes[0].b.action
        : 'First different choice, none recorded'}
      onclick={() => select(changes[0])}
    >
      <span class="label">First different choice</span>
      <span class="brief">First difference</span>
      {#if changes[0]}
        <strong>T{changes[0].turn}</strong>
        <span>{changes[0].a.action} / {changes[0].b.action}</span>
      {:else}
        <strong>None recorded</strong>
      {/if}
    </Button>
    <Button
      size="sm"
      variant="secondary"
      disabled={!peak}
      onclick={() => select(peak)}
    >
      <span>Biggest stat swing</span>
      {#if peak && peak.swing !== null}
        <strong>T{peak.turn}</strong>
        <span class={peak.swing > 0 ? 'a' : 'b'}>
          {peak.swing > 0 ? 'A' : 'B'} +{Math.abs(peak.swing)} stats
        </span>
      {:else}
        <strong>No swing</strong>
      {/if}
    </Button>
    <Button
      size="sm"
      variant="secondary"
      onclick={() => (tab = 'build')}
    >
      <span>Final rating</span>
      {#if a.run.rank_score != null && b.run.rank_score != null}
        {@const margin = a.run.rank_score - b.run.rank_score}
        <strong
          class:a={margin > 0}
          class:b={margin < 0}
        >
          {margin === 0
            ? 'Tie'
            : (margin > 0 ? 'A +' : 'B +') + Math.abs(margin).toLocaleString('en-US')}
        </strong>
      {:else}
        <strong>-</strong>
      {/if}
      <span>View builds</span>
    </Button>
  </div>
  {#if selected}
    <TurnChart
      {rows}
      {selected}
      {select}
    />
    {#if inferred}
      <p class="note">* Estimated decision based on the change before the next turn.</p>
    {/if}
    <div class="workbench">
      <section
        bind:this={inspector}
        class="inspector"
        aria-label="Turn comparison"
      >
        <TurnDetail
          paceA={paceA.get(selected.turn)}
          paceB={paceB.get(selected.turn)}
          row={selected}
          {a}
          {b}
          {catalog}
        >
          {#snippet navigation()}
            <div class="arrows">
              <Button
                icon="arrow-left"
                size="sm"
                variant="secondary"
                disabled={selected === visible[0]}
                onclick={() => step(-1)}
                ariaLabel="Previous turn"
                title="Previous turn"
              />
              <h2>
                Turn {selected.turn}
                <small>{selected.calendar}</small>
              </h2>
              <Button
                icon="arrow-right"
                size="sm"
                variant="secondary"
                disabled={selected === visible.at(-1)}
                onclick={() => step(1)}
                ariaLabel="Next turn"
                title="Next turn"
              />
            </div>
          {/snippet}
        </TurnDetail>
      </section>
      <section
        class="decisions"
        aria-label="Turn decisions"
      >
        <div class="toolbar">
          <h2 class="decisions-label">Decisions</h2>
          <SegmentedControl
            compact
            label="Show turns"
            options={[
              { label: 'All ' + rows.length, value: 'all' },
              { label: 'Different ' + changes.length, value: 'changes', disabled: !changes.length },
              { label: 'Leads ' + flips.length, value: 'leads', disabled: !flips.length },
              { label: 'Swings', value: 'swings', disabled: !peak }
            ]}
            bind:value={filter}
            onchange={() => {
              turn = visible[0]?.turn;
              void tick().then(centerSelection);
            }}
          />
        </div>
        <div class="row heading table-heading">
          <span>Turn</span>
          <span class="a">A</span>
          <span>Stats</span>
          <span class="b">B</span>
          <span>Stats</span>
          <span>A - B</span>
        </div>
        <div
          class="list"
          bind:this={list}
        >
          {#each visible as item (item.turn)}
            <button
              class="row"
              title={'Inspect turn ' + item.turn}
              aria-pressed={selected === item}
              onclick={() => inspect(item)}
            >
              <span>T{item.turn}</span>
              {#each [item.a, item.b] as result}
                {@const symbol = decisionSymbol(result.row)}
                <strong
                  class="choice"
                  title={result.action ?? 'Unknown'}
                >
                  {#if typeof symbol === 'string'}
                    <img
                      alt=""
                      src={statIcon(symbol)}
                    />
                  {:else if symbol}
                    <span
                      class="action-icon"
                      style:color={symbol.color}
                    >
                      <Icon
                        name={symbol.icon}
                        size={16}
                      />
                    </span>
                  {/if}
                  {result.action ?? '-'}{result.row?.inferred ? '*' : ''}
                </strong>
                <span
                  class="gain"
                  style:--fill={Math.min(
                    100,
                    (Math.abs(result.gain('Stats') ?? 0) * 100) / maxGain
                  ) + '%'}
                >
                  {signed(result.gain('Stats'))}
                </span>
              {/each}
              <strong
                class:a={(item.swing ?? 0) > 0}
                class:b={(item.swing ?? 0) < 0}
              >
                {signed(item.swing)}
              </strong>
            </button>
          {/each}
        </div>
      </section>
    </div>
    <p class="note">
      Changes include events before the next turn. A dash means data is missing.
      {#if !paceData}Stat percentiles require two logs from the same scenario and comparison set.
      {:else if paceData.status === 'error'}Stat comparison unavailable. <Button
          size="sm"
          variant="ghost"
          onclick={scores.retry}
        >
          Retry
        </Button>
      {:else if paceData.status === 'loading'}Loading stat pace...
      {:else if paceData.scenario}Stat pace compares starting stats on the same turn.
      {:else}There are too few runs for a stat comparison.{/if}
    </p>
  {:else}
    <Button
      size="sm"
      variant="secondary"
      onclick={() => (filter = 'all')}
    >
      Show all turns
    </Button>
  {/if}
{/if}

<style>
  @import './comparison.css';
  @import '@/components/data/table-heading.css';
</style>
