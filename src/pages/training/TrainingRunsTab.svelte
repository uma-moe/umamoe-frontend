<script lang="ts">
  import { untrack } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import { supportCardHalf, umaOutfitIcon } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
  import {
    defaultDeckAndRunFilters,
    filterRuns,
    getParseTier,
    type DeckAndRunFilters
  } from './training-analysis';
  import type { TrainingRunFeedRow } from './training-types';

  interface Props {
    runs: readonly TrainingRunFeedRow[];
    scenarioIds: readonly number[];
    initialSearch?: string;
    hasOwnRuns: boolean;
    characters: ReadonlyMap<number, CharacterData>;
    supportCards: ReadonlyMap<number, SupportCardData>;
    onInspectRun: (run: TrainingRunFeedRow) => void;
    onClearInitialSearch?: () => void;
  }

  let {
    runs,
    scenarioIds,
    initialSearch = '',
    hasOwnRuns,
    characters,
    supportCards,
    onInspectRun,
    onClearInitialSearch
  }: Props = $props();

  let filters = $state<DeckAndRunFilters>(defaultDeckAndRunFilters());
  let sortKey = $state<
    'completed_at' | 'rank_score' | 'parse_pct' | 'stat_sum' | 'races_run' | 'unspent_sp' | 'fans'
  >('rank_score');
  let sortDesc = $state(true);
  let lastAppliedInitialSearch = '';

  $effect(() => {
    const incoming = initialSearch;
    if (incoming && incoming !== lastAppliedInitialSearch) {
      lastAppliedInitialSearch = incoming;
      untrack(() => {
        filters = { ...filters, search: incoming };
      });
    } else if (!incoming) {
      lastAppliedInitialSearch = '';
    }
  });

  function resetFilters(): void {
    filters = defaultDeckAndRunFilters();
    lastAppliedInitialSearch = '';
    onClearInitialSearch?.();
  }

  const modeOptions = [
    { value: 'all', label: 'All' },
    { value: 'manual', label: 'Manual (Turn Logs)' },
    { value: 'independent', label: 'Independent' }
  ];

  function traineeName(id: number): string {
    return characters.get(id)?.name ?? (id ? `Trainee #${id}` : 'Unknown');
  }

  function cardName(id: number): string {
    return supportCards.get(id)?.name ?? `Card #${id}`;
  }

  const filtered = $derived.by(() => {
    const list = filterRuns(runs, filters, { traineeName, cardName });
    return [...list].sort((a, b) => {
      if (sortKey === 'completed_at') {
        const diff = Date.parse(a.completed_at) - Date.parse(b.completed_at);
        return sortDesc ? -diff : diff;
      }
      return sortDesc ? b[sortKey] - a[sortKey] : a[sortKey] - b[sortKey];
    });
  });

  function toggleSort(key: typeof sortKey): void {
    if (sortKey === key) sortDesc = !sortDesc;
    else {
      sortKey = key;
      sortDesc = true;
    }
  }
</script>

<div class="training-stack">
  <section
    class="training-card filter-panel"
    aria-label="Run filters"
  >
    <div class="training-card-head">
      <h2>All Training Runs</h2>
      <div class="chip-row">
        <Badge tone="neutral">{filtered.length} runs</Badge>
        <Button
          variant="ghost"
          size="sm"
          onclick={resetFilters}
        >
          Reset
        </Button>
      </div>
    </div>

    <div class="filter-row">
      <span class="filter-label">Search</span>
      <input
        type="search"
        class="inline-input"
        style="flex:1 1 240px;"
        placeholder="Search trainee, deck hash, support card, or player..."
        value={filters.search}
        oninput={(e) => {
          const val = (e.currentTarget as HTMLInputElement).value;
          filters = { ...filters, search: val };
          if (!val) {
            lastAppliedInitialSearch = '';
            onClearInitialSearch?.();
          }
        }}
      />
      <SegmentedControl
        label="Run mode"
        compact
        options={modeOptions}
        value={filters.runMode}
        onchange={(v) => (filters = { ...filters, runMode: v as DeckAndRunFilters['runMode'] })}
      />
      {#if hasOwnRuns}
        <button
          type="button"
          class="filter-pill"
          class:is-active={filters.onlyMine}
          onclick={() => (filters = { ...filters, onlyMine: !filters.onlyMine })}
        >
          Only mine
        </button>
      {/if}
    </div>

    <div class="filter-row">
      <span class="filter-label">Scenario</span>
      <div class="chip-row">
        <button
          type="button"
          class="filter-pill"
          class:is-active={filters.scenarioId === null}
          onclick={() => (filters = { ...filters, scenarioId: null })}
        >
          All
        </button>
        {#each scenarioIds as sid (sid)}
          <button
            type="button"
            class="filter-pill"
            class:is-active={filters.scenarioId === sid}
            onclick={() => (filters = { ...filters, scenarioId: sid })}
          >
            {scenarioLabel(sid) ?? `Scenario #${sid}`}
          </button>
        {/each}
      </div>
    </div>
  </section>

  <section class="training-card">
    <div class="training-table-wrap">
      <table class="training-table">
        <thead>
          <tr>
            <th>Player</th>
            <th>Trainee</th>
            <th>Scenario</th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('parse_pct')}
            >
              Parse %
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('rank_score')}
            >
              Score
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('races_run')}
            >
              Races
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('stat_sum')}
            >
              5-Stat
            </th>
            <th class="num-cell">Spd</th>
            <th class="num-cell">Sta</th>
            <th class="num-cell">Pow</th>
            <th class="num-cell">Gut</th>
            <th class="num-cell">Wit</th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('unspent_sp')}
            >
              SP
            </th>
            <th>Deck</th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('fans')}
            >
              Fans
            </th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each filtered.slice(0, 100) as run (run.run_id)}
            {@const tier = getParseTier(run.parse_pct)}
            <tr
              class="is-clickable"
              onclick={() => onInspectRun(run)}
            >
              <td>
                <strong>{run.player_label}</strong>
                {#if run.is_mine}
                  <Badge tone="success">You</Badge>
                {/if}
              </td>
              <td>
                <span class="entity-cell">
                  <img
                    src={umaOutfitIcon(run.card_id, 'normal')}
                    alt={traineeName(run.card_id)}
                    loading="lazy"
                  />
                  <span>{traineeName(run.card_id)}</span>
                </span>
              </td>
              <td>{scenarioLabel(run.scenario_id) ?? `Scen ${run.scenario_id}`}</td>
              <td class="num-cell">
                <span
                  class="parse-pill"
                  style:color={tier.color}
                  style:background={tier.bg}
                >
                  {Math.round(run.parse_pct)}
                </span>
              </td>
              <td class="num-cell">
                <span style="display:inline-flex;align-items:center;gap:5px;">
                  <strong>{run.rank_score.toLocaleString('en-US')}</strong>
                  <RankBadge
                    score={run.rank_score}
                    size="xs"
                  />
                </span>
              </td>
              <td class="num-cell">{run.races_run}</td>
              <td class="num-cell"><strong>{run.stat_sum.toLocaleString('en-US')}</strong></td>
              <td class="num-cell">{run.stats[0]}</td>
              <td class="num-cell">{run.stats[1]}</td>
              <td class="num-cell">{run.stats[2]}</td>
              <td class="num-cell">{run.stats[3]}</td>
              <td class="num-cell">{run.stats[4]}</td>
              <td class="num-cell">{run.unspent_sp.toLocaleString('en-US')}</td>
              <td>
                <div class="deck-strip">
                  {#each run.deck_cards as slot, slotIdx (`${slot.card_id}-${slot.limit_break}-${slotIdx}`)}
                    <div
                      class="deck-mini-card"
                      title={cardName(slot.card_id)}
                    >
                      <img
                        src={supportCardHalf(slot.card_id)}
                        alt={cardName(slot.card_id)}
                        loading="lazy"
                      />
                      <span
                        class="deck-lb-tag"
                        class:is-mlb={slot.limit_break >= 4}
                      >
                        {slot.limit_break >= 4 ? 'MLB' : slot.limit_break}
                      </span>
                    </div>
                  {/each}
                </div>
              </td>
              <td class="num-cell">{run.fans.toLocaleString('en-US')}</td>
              <td>
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={(e: MouseEvent) => {
                    e.stopPropagation();
                    onInspectRun(run);
                  }}
                >
                  Analyze
                </Button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>
</div>
