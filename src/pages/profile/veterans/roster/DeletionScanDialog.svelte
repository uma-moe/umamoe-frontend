<script lang="ts">
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import { characterImagePath, type CharacterData } from '@/lib/game-data/characters';
  import type { ProfileVeteran } from '../../profile-repository';
  import type { TierOverrides } from '@/lib/profile/veterans/loop-skill-preferences';
  import {
    DEFAULT_SCAN_OPTIONS,
    poolSparks,
    scanForDeletion,
    type PoolSpark,
    type ScanOptions,
    type ScanReport,
    type ScanTier
  } from '@/lib/profile/veterans/deletion-scan';

  interface Props {
    veterans: ProfileVeteran[];
    characters: Map<number, CharacterData>;
    /** The player's own skill ratings, so the scan agrees with the roster labels. */
    overrides?: TierOverrides;
    open?: boolean;
  }

  let { veterans, characters, overrides, open = $bindable(false) }: Props = $props();

  const LEVEL_OPTIONS = [
    { value: '3', label: '3★ only' },
    { value: '2', label: '2★ and up' }
  ];

  const TIER_LABEL: Record<ScanTier, string> = {
    free: 'Free cut',
    safe: 'Safe',
    risky: 'Risky',
    protected: 'Protected'
  };

  let keepCarriers = $state(DEFAULT_SCAN_OPTIONS.keepCarriers);
  let minLevel = $state<'2' | '3'>('3');
  let protectSoleCarriers = $state(true);
  let protectLoops = $state(true);
  let useRatings = $state(true);
  let prioritySparks = $state<number[]>([]);
  let sparkQuery = $state('');
  let report = $state.raw<ScanReport>();
  let shown = $state(40);

  const availableSparks = $derived<PoolSpark[]>(poolSparks(veterans, Number(minLevel) as 2 | 3));
  const visibleSparks = $derived.by(() => {
    const query = sparkQuery.trim().toLowerCase();
    const matches = query
      ? availableSparks.filter((spark) => spark.name.toLowerCase().includes(query))
      : availableSparks;
    return matches.slice(0, 60);
  });

  const options = $derived<Partial<ScanOptions>>({
    keepCarriers,
    minLevel: Number(minLevel) as 2 | 3,
    protectSoleCarriers,
    protectLoops,
    prioritySparks,
    useRatings,
    overrides
  });

  function togglePriority(id: number): void {
    prioritySparks = prioritySparks.includes(id)
      ? prioritySparks.filter((existing) => existing !== id)
      : [...prioritySparks, id];
  }

  function scan(): void {
    shown = 40;
    report = scanForDeletion(veterans, options);
  }

  function name(veteran: ProfileVeteran): string {
    return characters.get(veteran.card_id ?? -1)?.name ?? `Card ${veteran.card_id ?? '?'}`;
  }
</script>

<Dialog
  bind:open
  title="Scan for deletion"
  maxWidth="1140px"
>
  <div class="scan">
    <aside class="scan-setup">
      <section
        class="scan-options"
        aria-label="Scan options"
      >
        <Slider
          id="scan-carriers"
          label="Keep this many copies of a rare spark"
          min={1}
          max={12}
          value={keepCarriers}
          showValueLabels
          onchange={(value) => (keepCarriers = value)}
        />
        <p class="scan-note">
          A blue passes 9 times in 10, so one copy is enough. Whites, pinks and races want more.
        </p>
        <SegmentedControl
          label="Count sparks of"
          options={LEVEL_OPTIONS}
          bind:value={minLevel}
        />
        <div class="scan-checks">
          <Checkbox
            id="scan-sole"
            label="Protect the only copy of a spark"
            bind:checked={protectSoleCarriers}
          />
          <Checkbox
            id="scan-loops"
            label="Protect veterans carrying an active loop"
            bind:checked={protectLoops}
          />
          <Checkbox
            id="scan-ratings"
            label="Use my skill ratings"
            bind:checked={useRatings}
          />
        </div>

        <fieldset class="scan-priority">
          <legend>Priority sparks</legend>
          <TextField
            id="scan-spark-query"
            label="Filter sparks"
            type="search"
            hideLabel
            placeholder="Filter sparks"
            bind:value={sparkQuery}
          />
          {#if prioritySparks.length}
            <p class="scan-note">{prioritySparks.length} picked, keeping extra copies.</p>
          {/if}
          <ul class="scan-spark-list">
            {#each visibleSparks as spark (spark.id)}
              <li>
                <Checkbox
                  id={`scan-spark-${spark.id}`}
                  label={`${spark.name} — on ${spark.carriers}`}
                  checked={prioritySparks.includes(spark.id)}
                  onchange={() => togglePriority(spark.id)}
                />
              </li>
            {/each}
          </ul>
        </fieldset>
        <Button
          variant="primary"
          size="sm"
          icon="search"
          onclick={scan}
        >
          Scan
        </Button>

        <Banner
          tone="warning"
          title="Beta"
        >
          <p>
            Delete in the game yourself, working down the list. Treat the order as a hint, not an
            instruction.
          </p>
        </Banner>
      </section>
    </aside>

    <section
      class="scan-results"
      aria-label="Deletion candidates"
    >
      {#if report}
        <p class="scan-summary">
          <strong>{report.counts.free + report.counts.safe}</strong>
          can go before a spark runs thin — {report.counts.free} free, {report.counts.safe} safe, {report
            .counts.risky} risky,
          {report.counts.protected} protected.
        </p>

        <ol class="scan-list">
          {#each report.entries.slice(0, shown) as entry (entry.veteran)}
            <li data-tier={entry.tier}>
              <span class="scan-order">{entry.order ?? '—'}</span>
              {#if entry.veteran.card_id}
                <img
                  src={characterImagePath(entry.veteran.card_id)}
                  alt=""
                  loading="lazy"
                />
              {/if}
              <span class="scan-body">
                <strong>{name(entry.veteran)}</strong>
                <small>{entry.reason}</small>
              </span>
              <span class="scan-tier">{TIER_LABEL[entry.tier]}</span>
            </li>
          {/each}
        </ol>

        {#if report.entries.length > shown}
          <Button
            variant="ghost"
            size="sm"
            onclick={() => (shown += 40)}
          >
            Show {Math.min(40, report.entries.length - shown)} more
          </Button>
        {/if}
      {:else}
        <p class="scan-empty">Set the options, then scan.</p>
      {/if}
    </section>
  </div>
</Dialog>

<style>
  .scan {
    display: grid;
    gap: 14px;
  }
  .scan-setup {
    display: grid;
    gap: 12px;
  }
  .scan-results {
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  /* Desktop: settings beside the list, so a long result set does not push them away. */
  @media (min-width: 900px) {
    .scan {
      grid-template-columns: 340px minmax(0, 1fr);
      gap: 24px;
      align-items: start;
    }
    .scan-results {
      max-height: min(62vh, 640px);
      overflow-y: auto;
      padding-right: 4px;
    }
  }
  .scan-options {
    display: grid;
    gap: 12px;
  }
  .scan-checks {
    display: grid;
    gap: 8px;
  }
  .scan-note {
    margin: -4px 0 0;
    font-size: 0.72rem;
    line-height: 1.35;
    color: var(--color-text-muted);
  }
  .scan-priority {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .scan-priority legend {
    padding: 0;
    margin-bottom: 2px;
    font-size: 0.78rem;
    font-weight: 700;
  }
  .scan-spark-list {
    display: grid;
    gap: 2px;
    max-height: 168px;
    margin: 0;
    padding: 4px 6px;
    overflow-y: auto;
    list-style: none;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }
  .scan-spark-list :global(label) {
    font-size: 0.74rem;
  }
  .scan-summary {
    margin: 0;
    font-size: 0.85rem;
    color: var(--color-text-muted);
  }
  .scan-list {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .scan-list li {
    display: grid;
    grid-template-columns: 34px 32px minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    padding: 5px 8px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }
  .scan-list li img {
    width: 28px;
    height: 28px;
    object-fit: contain;
    object-position: center bottom;
  }
  .scan-order {
    font-size: 0.72rem;
    font-weight: 700;
    text-align: right;
    color: var(--color-text-muted);
  }
  .scan-body {
    display: grid;
    gap: 1px;
    min-width: 0;
  }
  .scan-body strong {
    font-size: 0.82rem;
  }
  .scan-body small {
    font-size: 0.74rem;
    color: var(--color-text-muted);
  }
  .scan-tier {
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--color-text-muted);
  }
  .scan-list li[data-tier='free'] .scan-tier {
    color: var(--color-danger);
  }
  .scan-list li[data-tier='safe'] .scan-tier {
    color: var(--color-success);
  }
  .scan-list li[data-tier='risky'] .scan-tier {
    color: var(--color-warning);
  }
  .scan-empty {
    margin: 0;
    font-size: 0.82rem;
    color: var(--color-text-muted);
  }
</style>
