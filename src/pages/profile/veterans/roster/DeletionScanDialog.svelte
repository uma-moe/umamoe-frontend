<script lang="ts">
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Icon from '@/components/Icon.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { ProfileVeteran } from '../../profile-repository';
  import type { TierOverrides } from '@/lib/profile/veterans/loop-skill-preferences';
  import { NO_OVERRIDES } from '@/lib/profile/veterans/loop-skill-preferences';
  import { activeStyles, detectLoopBranches } from '@/lib/profile/veterans/roster-verdict';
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

  const STYLE_LABEL: Record<string, string> = {
    front: 'Front',
    pace: 'Pace',
    late: 'Late',
    end: 'End'
  };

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

  /** The row order is the recommendation: sorting would present a different sequence under the same ordinals. */
  const COLUMNS: TableColumn[] = [
    { key: 'order', label: 'Order', short: '#', numeric: true, sortable: false },
    { key: 'name', label: 'Veteran', priority: 'primary', sortable: false },
    { key: 'sparks', label: 'Sparks', short: '★', numeric: true, sortable: false }
  ];

  let keepCarriers = $state(DEFAULT_SCAN_OPTIONS.keepCarriers);
  let minLevel = $state<'2' | '3'>('3');
  let protectSoleCarriers = $state(true);
  let protectLoops = $state(true);
  let useRatings = $state(true);
  let prioritySparks = $state<number[]>([]);
  let sparkQuery = $state('');
  let report = $state.raw<ScanReport>();
  let expanded = $state<string>();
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

  const grouped = $derived.by(() => {
    const buckets = new Map<ScanTier, ScanEntry[]>(SECTIONS.map((section) => [section.tier, []]));
    for (const entry of report?.entries ?? []) buckets.get(entry.tier)!.push(entry);
    return buckets;
  });

  /** Rows are keyed by veteran id, so the table and the detail panel agree on one entry. */
  const entriesById = $derived.by(() => {
    const map = new Map<string, ScanEntry>();
    for (const entry of report?.entries ?? []) map.set(String(entry.veteran.id), entry);
    return map;
  });

  const rowsFor = (entries: readonly ScanEntry[]): Record<string, string | number>[] =>
    entries.map((entry) => ({
      id: String(entry.veteran.id),
      order: entry.order ?? '',
      name: name(entry.veteran),
      reason: entry.reason,
      sparks: entry.sparks || '',
      cardId: entry.veteran.card_id ?? 0
    }));

  const actionable = $derived(
    (report?.entries ?? []).filter((entry) => entry.tier === 'free' || entry.tier === 'safe')
  );

  /** The loops the protect toggle acts on, so its effect is inspectable rather than asserted. */
  const loops = $derived(detectLoopBranches(veterans).filter((branch) => branch.rising));
  const styles = $derived(activeStyles(veterans));
  const overrideCount = $derived(Object.keys(overrides ?? NO_OVERRIDES).length);
  const styleNames = $derived(styles.map((style) => STYLE_LABEL[style] ?? style).join(', '));

  function scan(): void {
    report = scanForDeletion(veterans, options);
    expanded = undefined;
    copied = false;
  }

  // The dialog opens to an answer rather than an empty panel.
  $effect(() => {
    if (open && !report) scan();
  });

  function togglePriority(id: number): void {
    prioritySparks = prioritySparks.includes(id)
      ? prioritySparks.filter((existing) => existing !== id)
      : [...prioritySparks, id];
  }

  function name(veteran: ProfileVeteran): string {
    return characters.get(veteran.card_id ?? -1)?.name ?? `Card ${veteran.card_id ?? '?'}`;
  }

  function nameOfCard(cardId: number): string {
    return characters.get(cardId)?.name ?? `Card ${cardId}`;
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
  maxHeight="92dvh"
>
  {#snippet actions()}
    <p class="scan-warning">
      <Icon
        name="warning"
        size={14}
      />
      Deleting happens in the game, not here. Work down the list.
    </p>
  {/snippet}

  <div class="scan">
    <aside
      class="scan-setup"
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

      <fieldset class="scan-checks">
        <legend>Protect</legend>
        <Checkbox
          id="scan-sole"
          label="The only copy of a spark"
          bind:checked={protectSoleCarriers}
        />
        <Checkbox
          id="scan-loops"
          label="Veterans inside an active loop"
          bind:checked={protectLoops}
        />
        {#if protectLoops}
          <Disclosure
            id="scan-loops-found"
            title={loops.length
              ? `${loops.length} loop${loops.length === 1 ? '' : 's'} found`
              : 'No loops found'}
            compact
          >
            {#if loops.length}
              <ul class="scan-loop-list">
                {#each loops as loop (loop.cardId)}
                  <li>
                    <strong>{nameOfCard(loop.cardId)}</strong>
                    <span>{loop.recentRuns} recent runs, {loop.sparkIds.length} core sparks</span>
                  </li>
                {/each}
              </ul>
              <p class="scan-note">
                A veteran is held only if it is that character and carries every core spark. 60-day
                window, at least 4 runs, quality still climbing.
              </p>
            {:else}
              <p class="scan-note">
                No character has 4+ recent runs with a shared core that is still improving, so
                nothing is held.
              </p>
            {/if}
          </Disclosure>
        {/if}
      </fieldset>

      <fieldset class="scan-checks">
        <legend>Value</legend>
        <Checkbox
          id="scan-ratings"
          label="Sort ties by skill value"
          bind:checked={useRatings}
        />
        <p class="scan-note">
          {overrideCount ? `${overrideCount} of your ratings` : 'No ratings of your own yet'} on top of
          the community sheet, read for {styleNames}. Ordering only: copies decide whether a veteran
          is safe.
        </p>
      </fieldset>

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
            <Disclosure
              id={`scan-section-${section.tier}`}
              title={`${section.label} — ${entries.length}`}
              description={section.blurb}
              compact
              bind:open={openSections[section.tier]}
            >
              <DataTable
                plain
                compact
                caption={`${section.label} deletion candidates`}
                columns={COLUMNS}
                rows={rowsFor(entries)}
                emptyMessage="Nothing here."
                onrowclick={(row) => {
                  const id = String(row.id);
                  expanded = expanded === id ? undefined : id;
                }}
                expandedRow={expanded}
              >
                {#snippet cell(row, column)}
                  {#if column.key === 'order'}
                    <span class="scan-order">{row.order || '—'}</span>
                  {:else if column.key === 'name'}
                    <button
                      type="button"
                      class="scan-row-toggle"
                      aria-label={`Sparks ${row.name} passes`}
                      aria-expanded={expanded === String(row.id)}
                      aria-controls={`scan-passes-${row.id}`}
                      onclick={() => {
                        const id = String(row.id);
                        expanded = expanded === id ? undefined : id;
                      }}
                    >
                      <span
                        class="chevron"
                        class:open={expanded === String(row.id)}
                      >
                        <Icon
                          name="chevron"
                          size={14}
                        />
                      </span>
                      {#if row.cardId}
                        <img
                          src={umaPortrait(Number(row.cardId))}
                          alt=""
                          loading="lazy"
                        />
                      {/if}
                      <span class="scan-identity">
                        <strong>{row.name}</strong>
                        <small>{row.reason}</small>
                      </span>
                    </button>
                  {:else}
                    {row[column.key]}
                  {/if}
                {/snippet}

                {#snippet rowDetail(row)}
                  <ul
                    class="scan-passes"
                    id={`scan-passes-${row.id}`}
                  >
                    {#each entriesById.get(String(row.id))?.passes ?? [] as spark (spark.name)}
                      <li class:at-risk={spark.atRisk}>
                        <span>{spark.name}</span>
                        <span class="scan-stars">{'★'.repeat(spark.level)}</span>
                      </li>
                    {:else}
                      <li class="scan-passes-empty">Carries nothing at this star level.</li>
                    {/each}
                  </ul>
                {/snippet}
              </DataTable>
            </Disclosure>
          {/if}
        {/each}
      {:else}
        <p class="scan-note">Set the options, then scan.</p>
      {/if}
    </section>
  </div>
</Dialog>

<style>
  /* One scroller: the dialog panel. Nothing inside it scrolls vertically but the page. */
  .scan {
    display: grid;
    gap: 14px;
  }
  .scan-setup {
    display: grid;
    gap: 12px;
    align-content: start;
  }
  .scan-results {
    display: grid;
    gap: 10px;
    min-width: 0;
    align-content: start;
  }
  .scan-note {
    margin: -4px 0 0;
    font-size: 0.72rem;
    line-height: 1.35;
    color: var(--color-text-muted);
  }
  .scan-warning {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 0 auto 0 0;
    font-size: 0.75rem;
    color: var(--color-warning);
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
  .scan-checks {
    display: grid;
    gap: 7px;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .scan-loop-list {
    display: grid;
    gap: 4px;
    margin: 0 0 6px;
    padding: 0;
    list-style: none;
  }
  .scan-loop-list li {
    display: grid;
    gap: 1px;
    font-size: 0.74rem;
  }
  .scan-loop-list span {
    color: var(--color-text-muted);
  }
  .scan-checks legend,
  .scan-priority legend {
    padding: 0;
    margin-bottom: 4px;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--color-text-muted);
  }
  .scan-priority {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    border: 0;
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

  /* Rows: the table owns the grid; this only labels the identity cell. */
  .scan-row-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .scan-row-toggle img {
    width: 26px;
    height: 26px;
    flex: none;
    object-fit: contain;
    object-position: center bottom;
  }
  .scan-identity {
    display: grid;
    gap: 1px;
    min-width: 0;
  }
  .scan-identity strong {
    font-size: 0.8rem;
    font-weight: 600;
  }
  .scan-identity small {
    font-size: 0.72rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--color-text-muted);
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
  .scan-order {
    font-size: 0.72rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
  }

  /* Expanded spark detail: why this verdict, checkable at a glance. */
  .scan-passes {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 0;
    padding: 2px 0;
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

  /* Desktop: settings beside the list, and only the dialog panel scrolls. */
  @media (min-width: 900px) {
    .scan {
      grid-template-columns: 340px minmax(0, 1fr);
      gap: 24px;
      align-items: start;
    }
  }
</style>
