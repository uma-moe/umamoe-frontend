<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import { supportCardHalf } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
  import {
    defaultDeckAndRunFilters,
    filterDecks,
    getParseTier,
    resolveHintSkill,
    type DeckAndRunFilters
  } from './training-analysis';
  import type { DeckPerformanceRow } from './training-types';

  interface Props {
    decks: readonly DeckPerformanceRow[];
    scenarioIds: readonly number[];
    ownedRoster: ReadonlyMap<number, number>;
    hasOwnRuns: boolean;
    characters: ReadonlyMap<number, CharacterData>;
    supportCards: ReadonlyMap<number, SupportCardData>;
    skills: ReadonlyMap<number, SkillData>;
    onSelectDeckRuns: (deckHash: string) => void;
  }

  let {
    decks,
    scenarioIds,
    ownedRoster,
    hasOwnRuns,
    characters,
    supportCards,
    skills,
    onSelectDeckRuns
  }: Props = $props();

  let filters = $state<DeckAndRunFilters>(defaultDeckAndRunFilters());
  let sortKey = $state<
    | 'runs'
    | 'best_score'
    | 'avg_score'
    | 'p90_score'
    | 'best_stat_sum'
    | 'avg_unspent_sp'
    | 'best_fans'
    | 'avg_parse_pct'
  >('runs');
  let sortDesc = $state(true);
  let showAll = $state(false);
  let cardSearch = $state('');
  let traineeSearch = $state('');
  let skillSearch = $state('');
  let expandedDeck = $state<string | null>(null);

  const TYPE_LABELS = ['Spd', 'Sta', 'Pow', 'Gut', 'Wit', 'Frd', 'Grp'] as const;

  const filtered = $derived.by(() => {
    const list = filterDecks(decks, filters, ownedRoster, { cardName, traineeName });
    return [...list].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      return sortDesc ? bv - av : av - bv;
    });
  });

  const visibleDecks = $derived(showAll ? filtered : filtered.slice(0, 20));

  const cardSuggestions = $derived.by(() => {
    const q = cardSearch.trim().toLowerCase();
    if (!q) return [];
    const out: SupportCardData[] = [];
    for (const card of supportCards.values()) {
      if (card.name.toLowerCase().includes(q) || String(card.id).includes(q)) {
        out.push(card);
        if (out.length >= 8) break;
      }
    }
    return out;
  });

  const deckTraineeIdSet = $derived.by(() => {
    const set = new Set<number>();
    for (const d of decks) {
      for (const tid of d.trainees) set.add(tid);
    }
    return set;
  });

  const traineeSuggestions = $derived.by(() => {
    const q = traineeSearch.trim().toLowerCase();
    if (!q) return [];
    const matches: CharacterData[] = [];
    for (const ch of characters.values()) {
      const hay = `${ch.name} ${ch.subtitle ?? ''} ${ch.id}`.toLowerCase();
      if (hay.includes(q)) {
        matches.push(ch);
      }
    }
    matches.sort((a, b) => {
      const aHas = deckTraineeIdSet.has(Number(a.id)) ? 0 : 1;
      const bHas = deckTraineeIdSet.has(Number(b.id)) ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return Number(a.id) - Number(b.id);
    });
    return matches.slice(0, 8);
  });

  const skillSuggestions = $derived.by(() => {
    const q = skillSearch.trim().toLowerCase();
    if (!q) return [];
    const out: SkillData[] = [];
    for (const sk of skills.values()) {
      if (sk.name.toLowerCase().includes(q)) {
        out.push(sk);
        if (out.length >= 8) break;
      }
    }
    return out;
  });

  function toggleSort(key: typeof sortKey): void {
    if (sortKey === key) {
      sortDesc = !sortDesc;
    } else {
      sortKey = key;
      sortDesc = true;
    }
  }

  function cycleCardFilter(cardId: number): void {
    if (filters.includeCards.includes(cardId)) {
      filters = {
        ...filters,
        includeCards: filters.includeCards.filter((id) => id !== cardId),
        excludeCards: [...filters.excludeCards, cardId]
      };
    } else if (filters.excludeCards.includes(cardId)) {
      filters = {
        ...filters,
        excludeCards: filters.excludeCards.filter((id) => id !== cardId)
      };
    } else {
      filters = {
        ...filters,
        includeCards: [...filters.includeCards, cardId]
      };
    }
    cardSearch = '';
  }

  function cycleTraineeFilter(cardId: number): void {
    if (filters.includeTrainees.includes(cardId)) {
      filters = {
        ...filters,
        includeTrainees: filters.includeTrainees.filter((id) => id !== cardId),
        excludeTrainees: [...filters.excludeTrainees, cardId]
      };
    } else if (filters.excludeTrainees.includes(cardId)) {
      filters = {
        ...filters,
        excludeTrainees: filters.excludeTrainees.filter((id) => id !== cardId)
      };
    } else {
      filters = {
        ...filters,
        includeTrainees: [...filters.includeTrainees, cardId]
      };
    }
    traineeSearch = '';
  }

  function setExactType(idx: 0 | 1 | 2 | 3 | 4 | 5 | 6, raw: string): void {
    const next = { ...filters.exactTypes };
    const trimmed = raw.trim();
    if (trimmed === '') {
      delete next[idx];
    } else {
      const parsed = Math.max(0, Math.min(6, Number(trimmed)));
      if (Number.isFinite(parsed)) next[idx] = parsed;
    }
    filters = { ...filters, exactTypes: next };
  }

  function resetFilters(): void {
    filters = defaultDeckAndRunFilters();
    cardSearch = '';
    traineeSearch = '';
    skillSearch = '';
  }

  function cardName(id: number): string {
    return supportCards.get(id)?.name ?? `Card #${id}`;
  }

  function traineeName(id: number): string {
    return characters.get(id)?.name ?? `Trainee #${id}`;
  }

  function skillName(id: number): string {
    return resolveHintSkill(skills, id)?.name ?? `Skill #${id}`;
  }
</script>

<div class="training-stack">
  <section
    class="training-card filter-panel"
    aria-label="Deck performance filters"
  >
    <div class="training-card-head">
      <h2>Deck Performance Explorer</h2>
      <div class="chip-row">
        <Badge tone="neutral">{filtered.length} decks</Badge>
        <Button
          variant="ghost"
          size="sm"
          onclick={resetFilters}
        >
          Reset Filters
        </Button>
      </div>
    </div>

    <div class="filter-row">
      <span class="filter-label">Search</span>
      <input
        type="search"
        class="inline-input"
        style="flex:1 1 240px;"
        placeholder="Search deck hash, type, card, or trainee..."
        value={filters.search}
        oninput={(e) =>
          (filters = { ...filters, search: (e.currentTarget as HTMLInputElement).value })}
      />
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

    <div class="filter-row">
      <span class="filter-label">Cards</span>
      <div class="chip-row">
        <input
          type="search"
          class="inline-input"
          placeholder="+ Filter card..."
          bind:value={cardSearch}
        />
        {#if filters.includeCards.length > 1}
          <button
            type="button"
            class="filter-pill"
            onclick={() =>
              (filters = { ...filters, cardLogic: filters.cardLogic === 'and' ? 'or' : 'and' })}
            title="Click to toggle AND / OR logic between selected cards"
          >
            Match: {filters.cardLogic.toUpperCase()}
          </button>
        {/if}
        {#each filters.includeCards as cid (cid)}
          <button
            type="button"
            class="filter-pill is-active"
            title="Click again to exclude this card"
            onclick={() => cycleCardFilter(cid)}
          >
            + {cardName(cid)}
          </button>
        {/each}
        {#each filters.excludeCards as cid (cid)}
          <button
            type="button"
            class="filter-pill is-exclude"
            title="Click again to clear"
            onclick={() => cycleCardFilter(cid)}
          >
            − {cardName(cid)}
          </button>
        {/each}
      </div>
    </div>

    {#if cardSuggestions.length > 0}
      <div
        class="chip-row"
        style="padding-left:90px;"
      >
        {#each cardSuggestions as c (c.id)}
          <button
            type="button"
            class="filter-pill"
            onclick={() => cycleCardFilter(Number(c.id))}
          >
            + {c.name}
          </button>
        {/each}
      </div>
    {/if}

    <div class="filter-row">
      <span class="filter-label">Trainees</span>
      <div class="chip-row">
        <input
          type="search"
          class="inline-input"
          placeholder="+ Allow / hide trainee..."
          bind:value={traineeSearch}
        />
        {#each filters.includeTrainees as tid (tid)}
          <button
            type="button"
            class="filter-pill is-active"
            title="Click again to exclude this trainee"
            onclick={() => cycleTraineeFilter(tid)}
          >
            + {traineeName(tid)}
          </button>
        {/each}
        {#each filters.excludeTrainees as tid (tid)}
          <button
            type="button"
            class="filter-pill is-exclude"
            title="Click again to clear"
            onclick={() => cycleTraineeFilter(tid)}
          >
            − {traineeName(tid)}
          </button>
        {/each}
      </div>
    </div>

    {#if traineeSuggestions.length > 0}
      <div
        class="chip-row"
        style="padding-left:90px;"
      >
        {#each traineeSuggestions as ch (ch.id)}
          <button
            type="button"
            class="filter-pill"
            onclick={() => cycleTraineeFilter(Number(ch.id))}
          >
            + {ch.name}{ch.subtitle ? ` (${ch.subtitle})` : ''}
          </button>
        {/each}
      </div>
    {/if}

    <div class="filter-row">
      <span class="filter-label">Skill Hint</span>
      <div class="chip-row">
        <input
          type="search"
          class="inline-input"
          placeholder="+ Skill hinted by deck..."
          bind:value={skillSearch}
        />
        {#if filters.skillId !== null}
          <button
            type="button"
            class="filter-pill is-active"
            onclick={() => (filters = { ...filters, skillId: null })}
          >
            {skillName(filters.skillId)} ×
          </button>
        {/if}
      </div>
    </div>

    {#if skillSuggestions.length > 0}
      <div
        class="chip-row"
        style="padding-left:90px;"
      >
        {#each skillSuggestions as sk (sk.skill_id)}
          <button
            type="button"
            class="filter-pill"
            onclick={() => {
              filters = { ...filters, skillId: sk.skill_id };
              skillSearch = '';
            }}
          >
            {sk.name}
          </button>
        {/each}
      </div>
    {/if}

    <div class="filter-row">
      <span class="filter-label">Exact Types</span>
      <div class="type-inputs">
        {#each TYPE_LABELS as lbl, idx (lbl)}
          <label class="type-num-box">
            <span>{lbl}</span>
            <input
              type="number"
              min="0"
              max="6"
              value={filters.exactTypes[idx as 0 | 1 | 2 | 3 | 4 | 5 | 6] ?? ''}
              oninput={(e) =>
                setExactType(
                  idx as 0 | 1 | 2 | 3 | 4 | 5 | 6,
                  (e.currentTarget as HTMLInputElement).value
                )}
            />
          </label>
        {/each}
      </div>
    </div>

    <div class="filter-row">
      <span class="filter-label">Races &amp; Box</span>
      <div class="chip-row">
        <input
          type="number"
          class="inline-num"
          min="0"
          placeholder="Min races"
          value={filters.racesMin ?? ''}
          oninput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            filters = { ...filters, racesMin: v === '' ? null : Number(v) };
          }}
        />
        <span>to</span>
        <input
          type="number"
          class="inline-num"
          min="0"
          placeholder="Max races"
          value={filters.racesMax ?? ''}
          oninput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            filters = { ...filters, racesMax: v === '' ? null : Number(v) };
          }}
        />

        <button
          type="button"
          class="filter-pill"
          class:is-active={filters.canBuild}
          disabled={ownedRoster.size === 0}
          title={ownedRoster.size === 0
            ? 'Sync your support roster with the companion to filter by decks you can build (5/6 owned at LB + 1 borrow)'
            : 'Keep decks where you own at least 5 of 6 cards at the required limit break (6th can be borrowed)'}
          onclick={() => (filters = { ...filters, canBuild: !filters.canBuild })}
        >
          Decks I can build ({ownedRoster.size} cards synced)
        </button>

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

        <button
          type="button"
          class="filter-pill"
          class:is-active={showAll}
          onclick={() => (showAll = !showAll)}
        >
          {showAll ? 'Showing all decks' : 'Show all decks (top 20)'}
        </button>
      </div>
    </div>
  </section>

  <section class="training-card">
    <div class="training-table-wrap">
      <table class="training-table">
        <thead>
          <tr>
            <th>Deck (6 Cards + LB)</th>
            <th>Types</th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('runs')}
            >
              Runs
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('avg_parse_pct')}
            >
              Avg Parse
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('best_score')}
            >
              Best Score
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('avg_score')}
            >
              Avg Score
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('p90_score')}
            >
              P90 Score
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('best_stat_sum')}
            >
              Best 5-Stat
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('avg_unspent_sp')}
            >
              Avg SP
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('best_fans')}
            >
              Best Fans
            </th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each visibleDecks as deck (deck.deck_hash)}
            {@const tier = getParseTier(deck.avg_parse_pct)}
            <tr
              class="is-clickable"
              onclick={() =>
                (expandedDeck = expandedDeck === deck.deck_hash ? null : deck.deck_hash)}
            >
              <td>
                <div class="deck-strip">
                  {#each deck.cards as slot, slotIdx (`${slot.card_id}-${slot.limit_break}-${slotIdx}`)}
                    <div
                      class="deck-mini-card"
                      title={`${cardName(slot.card_id)} (${slot.limit_break >= 4 ? 'MLB' : `${slot.limit_break}LB`})`}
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
              <td><Badge tone="neutral">{deck.type_label}</Badge></td>
              <td class="num-cell">
                <strong>{deck.runs.toLocaleString('en-US')}</strong>
                <div style="font-size:10px;color:var(--color-text-muted);">
                  {deck.unique_players} players
                </div>
              </td>
              <td class="num-cell">
                <span
                  class="parse-pill"
                  style:color={tier.color}
                  style:background={tier.bg}
                >
                  {Math.round(deck.avg_parse_pct)}
                </span>
              </td>
              <td class="num-cell">
                <span style="display:inline-flex;align-items:center;gap:5px;">
                  <strong>{deck.best_score.toLocaleString('en-US')}</strong>
                  <RankBadge
                    score={deck.best_score}
                    size="xs"
                  />
                </span>
              </td>
              <td class="num-cell">{Math.round(deck.avg_score).toLocaleString('en-US')}</td>
              <td class="num-cell">{Math.round(deck.p90_score).toLocaleString('en-US')}</td>
              <td class="num-cell">{deck.best_stat_sum.toLocaleString('en-US')}</td>
              <td class="num-cell">{Math.round(deck.avg_unspent_sp).toLocaleString('en-US')}</td>
              <td class="num-cell">{deck.best_fans.toLocaleString('en-US')}</td>
              <td>
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={(e: MouseEvent) => {
                    e.stopPropagation();
                    onSelectDeckRuns(deck.deck_hash);
                  }}
                >
                  Runs →
                </Button>
              </td>
            </tr>
            {#if expandedDeck === deck.deck_hash}
              <tr>
                <td
                  colspan="11"
                  style="background:var(--surface-2);white-space:normal;"
                >
                  <div
                    style="display:flex;flex-wrap:wrap;gap:16px;padding:6px 4px;font-size:var(--font-xs);"
                  >
                    <span>
                      <strong>Avg Stats:</strong>
                      SPD {Math.round(deck.avg_stats[0])}, STA {Math.round(deck.avg_stats[1])}, POW {Math.round(
                        deck.avg_stats[2]
                      )}, GUT {Math.round(deck.avg_stats[3])}, WIT {Math.round(deck.avg_stats[4])}
                    </span>
                    <span>
                      <strong>Avg Races:</strong>
                      {deck.avg_races.toFixed(1)}
                    </span>
                    <span>
                      <strong>Avg 3★ Sparks:</strong>
                      {deck.avg_3star_sparks.toFixed(2)}
                    </span>
                    <span>
                      <strong>Top Trainees:</strong>
                      {deck.trainees.slice(0, 5).map(traineeName).join(', ') || 'Various'}
                    </span>
                    {#if deck.hinted_skill_ids.length > 0}
                      <span>
                        <strong>Key Hints:</strong>
                        {deck.hinted_skill_ids.slice(0, 5).map(skillName).join(', ')}
                      </span>
                    {/if}
                  </div>
                </td>
              </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    </div>
  </section>
</div>
