<script lang="ts">
  import { loadPayouts } from '@/pages/training/report/rewards/payouts.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Card from '@/components/cards/Card.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import { itemIcon } from '@/lib/game-assets/art-links';
  import type { TrainingRunRow } from '@/pages/companion/companion-repository';
  import { getParseTier } from '@/pages/training/training-analysis';
  import { ownerRunPath } from '@/pages/training/run-links';
  import { chanceLabel } from '@/pages/training/report/rolls';
  import { focusAdjacentPoint } from '@/pages/training/report/chart-navigation';
  import { recordDate } from '../../records/records-data';
  import {
    itemLabel,
    sourceNames,
    type RewardResult,
    type RaceReceipt
  } from '@/pages/training/report/rewards/receipts';
  import { dropLuck, rewardItems } from '@/pages/training/report/rewards/drop-luck';
  import ReceivedItems from '@/pages/training/report/rewards/ReceivedItems.svelte';

  let {
    account,
    recent,
    runs = [],
    races,
    size: runWindow
  }: {
    account: string;
    recent: TrainingRunRow[];
    runs?: TrainingRunRow[];
    races?: Map<string, RaceReceipt[]>;
    size?: number;
  } = $props();
  let localWindow = $state('10');
  let choice = $state('');
  let selectedItem = $state('');
  let offset = $state(0);
  let active = $state.raw<string | RewardResult>();
  let more = $state(false);
  const region = $derived(runs.at(-1)?.region ?? recent[0]?.region ?? 'global');
  const request = loadPayouts(() => ({ account, region }));
  const payouts = $derived(request.records);
  const eligible = $derived(runs.filter((r) => r.region === region));
  const raceRows = $derived(eligible.flatMap((run) => races?.get(run.run_id) ?? []));
  const sources = $derived(
    Object.entries(sourceNames).map(([value, label]) => {
      const available =
        value === 'races' ? raceRows.length > 0 : payouts.some((r) => r.source === value);
      return { value, label, disabled: !available };
    })
  );
  const source = $derived(
    sources.find((s) => s.value === choice && !s.disabled)?.value ??
      sources.find((s) => !s.disabled)?.value ??
      'races'
  );
  const racing = $derived(source === 'races');
  const size = $derived(racing && runWindow != null ? runWindow : Number(localWindow));
  const history = $derived(payouts.filter((p) => p.source === source).slice(0, 150));
  const start = $derived(Math.min(offset, Math.max(0, history.length - size)));
  const rows = $derived<RewardResult[]>(
    racing ? raceRows : history.slice(start, start + size).reverse()
  );
  const prior = $derived(history.slice(start + size, start + size + 100));
  const options = $derived(
    rewardItems(racing ? rows : [...rows, ...prior]).map((id) => ({
      value: String(id),
      label: itemLabel(id),
      image: itemIcon(id)
    }))
  );
  const id = $derived(
    Number(options.find((o) => o.value === selectedItem)?.value ?? options[0]?.value)
  );
  const luck = $derived(dropLuck(rows, id, prior));
  const reference = $derived(luck.kind === 'unrated' ? null : luck.percentile);
  const units = $derived.by(() => {
    if (!racing) {
      // A single payout can contain several results with identical timestamps.
      return rows.map((row) => ({
        key: row,
        time: row.time,
        rows: [row],
        amount: row.items.get(id) ?? 0
      }));
    }

    return eligible.flatMap((run) => {
      const receipts = races?.get(run.run_id);
      if (!receipts?.[0]) return [];
      return [
        {
          key: run.run_id,
          time: receipts[0].time,
          rows: receipts,
          amount: receipts.reduce((n, r) => n + (r.items.get(id) ?? 0), 0)
        }
      ];
    });
  });
  const peak = $derived(Math.max(1, ...units.map((u) => u.amount)));
  const selected = $derived(units.find((unit) => unit.key === active) ?? units.at(-1));

  function changeSource(value: string) {
    choice = value;
    selectedItem = '';
    resetWindow(0);
  }

  function report(row: RewardResult) {
    const runId =
      row.source === 'races'
        ? row.runId
        : recent.find(
            (r) => row.veteran != null && r.region === region && r.trained_chara_id === row.veteran
          )?.run_id;
    return runId ? ownerRunPath(account, runId) + '#build' : undefined;
  }

  function number(n: number) {
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  function resetWindow(index: number) {
    offset = index;
    active = undefined;
    more = false;
  }

  $effect(() => {
    if (active !== undefined && selected?.key !== active) active = undefined;
  });
</script>

<Card padding="sm">
  <section
    aria-label="Reward luck"
    class="rewards"
  >
    <header>
      <div class="title">
        <h3>Reward luck</h3>
        <InspectPopover label="How drop luck works">
          {#snippet trigger()}<InfoIcon />{/snippet}
          <p>
            Race luck compares your drops with the Global game odds for each eligible race.
            Campaigns, limits and ambiguous bonuses only count toward your inventory totals.
          </p>
          <p>
            Other rewards compare the quantity received with earlier windows of the same size from
            your last 100 results in this activity. This includes changes in difficulty and
            performance. A rank needs 10 earlier windows.
          </p>
          <p>
            P90 places you at the 90th percentile. Ties count halfway. Missing results are skipped.
          </p>
        </InspectPopover>
      </div>
      {#if sources.some((s) => !s.disabled)}
        <div class="filters">
          <SelectField
            id="play-source"
            label="Reward activity"
            hideLabel
            options={sources}
            value={source}
            onchange={changeSource}
          />
          {#if options.length}
            <SelectField
              id="play-item"
              hideLabel
              label="Reward item"
              {options}
              value={String(id)}
              onchange={(v) => {
                selectedItem = v;
                active = undefined;
              }}
            />
          {/if}
        </div>
      {/if}
    </header>
    {#if !racing && payouts.length}
      <SegmentedControl
        compact
        label="Results per window"
        options={['10', '25', '50'].map((value) => ({ value, label: value + ' results' }))}
        value={localWindow}
        onchange={(value) => {
          localWindow = value;
          resetWindow(0);
        }}
      />
    {/if}

    {#if rows.length && options.length}
      <div class="content">
        <div class="summary">
          <div class="metrics">
            <span>
              {luck.kind === 'history' ? 'Personal rank' : 'Drop luck'}
              <b style:color={reference == null ? undefined : getParseTier(reference * 100).color}>
                {reference == null ? '-' : 'P' + Math.round(100 * reference)}
              </b>
            </span>
            <span>
              Received
              <b>{number(luck.total)}</b>
            </span>
            <span>
              {luck.kind === 'game' ? 'Eligible hits' : 'With item'}
              <b>
                {luck.kind === 'game'
                  ? luck.measuredHits + '/' + luck.attempts
                  : luck.hits + '/' + rows.length}
              </b>
            </span>
            {#if luck.kind === 'game'}
              <span>
                Expected hits
                <b>{number(luck.expected)}</b>
              </span>
            {:else if luck.kind === 'history'}
              <span>
                Usual total
                <b>{number(luck.average)}</b>
              </span>
            {:else}
              <span>
                Per result
                <b>{number(luck.total / rows.length)}</b>
              </span>
            {/if}
          </div>
          <p>
            {#if luck.kind === 'game'}
              {chanceLabel(luck.tail)} chance of {luck.measuredHits} or {luck.high
                ? 'more'
                : 'fewer'} drops. {rows.length - luck.attempts} races excluded.
            {:else if luck.kind === 'history'}
              {#if reference == null}Same amount in all {luck.windows} earlier windows.{:else}Compared
                with {luck.windows} earlier windows of {rows.length} results.{/if}
            {:else if racing}
              No verified odds for this item in the selected races.
            {:else}
              Personal rank needs {rows.length + 9} previous results. {prior.length} recorded.
            {/if}
          </p>
        </div>
        <div class="history">
          <div class="caption">
            <span>
              {#if racing}{rows.length} races in {units.length} runs{:else}{start
                  ? 'Earlier'
                  : 'Latest'}
                {rows.length} results{/if}
            </span>
            <span>
              {recordDate(units[0]?.time ?? '', 'short')} to {recordDate(
                units.at(-1)?.time ?? '',
                'short'
              )}
            </span>
          </div>
          <div class="columns">
            {#each units as unit (unit.key)}
              {@const text =
                recordDate(unit.time) + ' / ' + number(unit.amount) + ' ' + itemLabel(id)}
              <button
                type="button"
                class:current={unit === selected}
                title={text}
                aria-label={text}
                aria-pressed={unit === selected}
                tabindex={unit === selected ? 0 : -1}
                onkeydown={focusAdjacentPoint}
                onclick={() => (active = unit.key)}
                onfocus={() => (active = unit.key)}
              >
                {#if units.length <= 10}
                  <span>{number(unit.amount)}</span>
                {/if}
                <i
                  class:empty={unit.amount === 0}
                  style:height={Math.max(2, (unit.amount / peak) * 40) + 'px'}
                ></i>
              </button>
            {/each}
          </div>
        </div>
      </div>
      {#if selected}
        {@const first = selected.rows[0]}
        {@const link = first && report(first)}
        {@const paged = !racing && history.length > size}
        <div class="detail">
          {#if link}
            <Button
              size="sm"
              variant="ghost"
              icon="enter"
              href={link}
              title="Open training run"
              ariaLabel={'Open training run / ' + recordDate(selected.time)}
            >
              {recordDate(selected.time)}
            </Button>
          {:else}
            <time>{recordDate(selected.time)}</time>
          {/if}
          <span>
            <span
              class="item"
              title={itemLabel(id)}
            >
              {itemLabel(id)}
            </span>
            <strong>×{number(selected.amount)}</strong>
          </span>
          <div
            class="actions"
            class:paged
          >
            {#if paged}
              <Button
                variant="ghost"
                size="sm"
                disabled={start + size >= history.length}
                onclick={() => resetWindow(start + size)}
              >
                Older
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={start === 0}
                onclick={() => resetWindow(Math.max(0, start - size))}
              >
                Newer
              </Button>
            {/if}
            <Button
              size="sm"
              variant="secondary"
              ariaExpanded={more}
              onclick={() => (more = !more)}
            >
              {more ? 'Hide drops' : 'All drops'}
            </Button>
          </div>
        </div>
        {#if more}
          <div class="totals">
            <strong>Window totals</strong>
            <ReceivedItems {rows} />
          </div>
          <div class="list">
            {#each selected.rows as row}
              <div class="result">
                <strong>
                  {row.source === 'races'
                    ? 'T' + row.turn + ' / ' + row.name
                    : recordDate(row.time)}
                </strong>
                <ReceivedItems rows={[row]} />
              </div>
            {/each}
          </div>
        {/if}
      {/if}
    {:else if rows.length}
      <p>No items in {rows.length} recorded results.</p>
    {:else if request.pending}
      <p role="status">Loading rewards...</p>
    {:else if !request.failed}
      <p>
        No synced rewards yet. Finish a career, Team Trials match, daily race or job with Companion
        connected.
      </p>
    {/if}
    {#if request.failed}
      <div class="status">
        Payout history unavailable. <Button
          variant="ghost"
          size="sm"
          onclick={request.retry}
        >
          Retry
        </Button>
      </div>
    {/if}
  </section>
</Card>

<style>
  @import '../window-metrics.css';
  @import './reward-history.css';
</style>
