<script lang="ts">
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Icon from '@/components/Icon.svelte';
  import { characterImagePath, type CharacterData } from '@/lib/game-data/characters';
  import type { ProfileVeteran } from '../../profile-repository';
  import type { TierOverrides } from '@/lib/profile/veterans/loop-skill-preferences';
  import {
    DEFAULT_SCAN_OPTIONS,
    poolSparks,
    scanForDeletion,
    type PoolSpark,
    type ScanEntry,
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

  const SECTIONS: readonly { tier: ScanTier; label: string; blurb: string }[] = [
    { tier: 'free', label: 'Free cuts', blurb: 'nothing left to pass on' },
    { tier: 'safe', label: 'Safe', blurb: 'every spark has copies to spare' },
    { tier: 'risky', label: 'Risky', blurb: 'a spark gets thin' },
    { tier: 'protected', label: 'Protected', blurb: 'kept on purpose' }
  ];

  let keepCarriers = $state(DEFAULT_SCAN_OPTIONS.keepCarriers);
  let minLevel = $state<'2' | '3'>('3');
  let protectSoleCarriers = $state(true);
  let protectLoops = $state(true);
  let useRatings = $state(true);
  let prioritySparks = $state<number[]>([]);
  let sparkQuery = $state('');
  let report = $state.raw<ScanReport>();
  let expanded = $state<ReadonlySet<ProfileVeteran['id']>>(new Set());
  let openSections = $state<Record<ScanTier, boolean>>({
    free: true,
    safe: true,
    risky: true,
    protected: false
  });
  let copied = $state(false);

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

  /** Every entry must be visible somewhere, even one whose section is collapsed. */
  const grouped = $derived.by(() => {
    const buckets = new Map<ScanTier, ScanEntry[]>(SECTIONS.map((section) => [section.tier, []]));
    for (const entry of report?.entries ?? []) buckets.get(entry.tier)!.push(entry);
    return buckets;
  });

  const actionable = $derived(
    (report?.entries ?? []).filter((entry) => entry.tier === 'free' || entry.tier === 'safe')
  );

  function scan(): void {
    report = scanForDeletion(veterans, options);
    expanded = new Set();
    copied = false;
  }

  // The dialog opens to an answer rather than an empty panel.
  $effect(() => {
    if (open && !report) scan();
  });

  function toggleSection(tier: ScanTier): void {
    openSections = { ...openSections, [tier]: !openSections[tier] };
  }

  function togglePriority(id: number): void {
    prioritySparks = prioritySparks.includes(id)
      ? prioritySparks.filter((existing) => existing !== id)
      : [...prioritySparks, id];
  }

  function toggleRow(id: ProfileVeteran['id']): void {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    expanded = next;
  }

  function name(veteran: ProfileVeteran): string {
    return characters.get(veteran.card_id ?? -1)?.name ?? `Card ${veteran.card_id ?? '?'}`;
  }

  async function copyList(): Promise<void> {
    const lines = actionable.map(
      (entry) => `${entry.order}. ${name(entry.veteran)} — ${entry.reason}`
    );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      copied = true;
    } catch {
      copied = false;
    }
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
          <p>Delete in the game yourself, working down the list. Treat the order as a hint.</p>
        </Banner>
      </section>
    </aside>

    <section
      class="scan-results"
      aria-label="Deletion candidates"
    >
      {#if report}
        <header class="scan-head">
          <p class="scan-summary">
            <strong>{actionable.length}</strong>
            can go before a spark runs thin.
          </p>
          {#if actionable.length}
            <Button
              variant="ghost"
              size="sm"
              icon={copied ? 'check' : 'copy'}
              onclick={copyList}
            >
              {copied ? 'Copied' : 'Copy list'}
            </Button>
          {/if}
        </header>

        {#each SECTIONS as section (section.tier)}
          {@const entries = grouped.get(section.tier) ?? []}
          {#if entries.length}
            <section class="scan-section">
              <button
                type="button"
                class="scan-section-head"
                aria-expanded={openSections[section.tier]}
                onclick={() => toggleSection(section.tier)}
              >
                <span class={openSections[section.tier] ? 'chevron open' : 'chevron'}>
                  <Icon
                    name="chevron"
                    size={14}
                  />
                </span>
                <span class="scan-section-label">{section.label}</span>
                <span class="scan-section-count">{entries.length}</span>
                <span class="scan-section-blurb">{section.blurb}</span>
              </button>

              {#if openSections[section.tier]}
                <ol
                  class="scan-list"
                  data-tier={section.tier}
                >
                  {#each entries as entry (entry.veteran.id)}
                    {@const isOpen = expanded.has(entry.veteran.id)}
                    <li>
                      <button
                        type="button"
                        class="scan-row"
                        aria-expanded={isOpen}
                        onclick={() => toggleRow(entry.veteran.id)}
                      >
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
                        <span class="scan-sparks">{entry.sparks || ''}</span>
                      </button>

                      {#if isOpen}
                        <ul class="scan-passes">
                          {#each entry.passes as spark (spark.name)}
                            <li class:at-risk={spark.atRisk}>
                              <span>{spark.name}</span>
                              <span class="scan-stars">{'★'.repeat(spark.level)}</span>
                            </li>
                          {:else}
                            <li class="scan-passes-empty">Carries nothing at this star level.</li>
                          {/each}
                        </ul>
                      {/if}
                    </li>
                  {/each}
                </ol>
              {/if}
            </section>
          {/if}
        {/each}
      {:else}
        <p class="scan-note">Set the options, then scan.</p>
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
    align-content: start;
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
  .scan-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .scan-summary {
    margin: 0;
    font-size: 0.85rem;
    color: var(--color-text-muted);
  }
  .scan-summary strong {
    color: var(--color-text);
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

  /* Sections */
  .scan-section {
    display: grid;
    gap: 4px;
  }
  .scan-section-head {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    padding: 5px 4px;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .scan-section-head:hover {
    background: var(--surface-2);
  }
  .chevron {
    display: inline-flex;
    flex: none;
    transform: rotate(-90deg);
    transition: transform 120ms ease;
    color: var(--color-text-muted);
  }
  .chevron.open {
    transform: none;
  }
  .scan-section-label {
    font-size: 0.76rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }
  .scan-section-count {
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
  }
  .scan-section-blurb {
    font-size: 0.72rem;
    color: var(--color-text-muted);
  }

  /* Rows */
  .scan-list {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .scan-row {
    display: grid;
    grid-template-columns: 30px 28px minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 4px 8px;
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .scan-row:hover {
    background: var(--surface-3, var(--surface-2));
    filter: brightness(1.08);
  }
  .scan-row img {
    width: 26px;
    height: 26px;
    object-fit: contain;
    object-position: center bottom;
  }
  .scan-order {
    font-size: 0.7rem;
    font-weight: 700;
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
  }
  .scan-body {
    display: grid;
    gap: 1px;
    min-width: 0;
  }
  .scan-body strong {
    font-size: 0.8rem;
  }
  .scan-body small {
    font-size: 0.72rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--color-text-muted);
  }
  .scan-sparks {
    font-size: 0.68rem;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
  }
  .scan-list[data-tier='free'] .scan-order {
    color: var(--color-danger);
  }
  .scan-list[data-tier='safe'] .scan-order {
    color: var(--color-success);
  }
  .scan-list[data-tier='risky'] .scan-order {
    color: var(--color-warning);
  }

  /* Expanded spark detail: why this verdict, checkable at a glance. */
  .scan-passes {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 3px 0 6px 38px;
    padding: 0;
    list-style: none;
  }
  .scan-passes li {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 2px 7px;
    font-size: 0.7rem;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--color-text-muted);
  }
  .scan-passes li.at-risk {
    background: var(--color-warning-soft);
    color: var(--color-text);
  }
  .scan-stars {
    font-size: 0.62rem;
    color: var(--color-warning);
  }
  .scan-passes-empty {
    font-style: italic;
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
    .scan-setup {
      align-content: start;
    }
  }
</style>
