<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { supportCardHalf } from '@/lib/game-assets/art-links';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
  import { theme } from '@/stores/theme';
  import {
    filterSupportCards,
    resolveHintSkill,
    type SupportCardFilters
  } from './training-analysis';
  import { buildCardLbChart } from './training-charts';
  import type { SupportCardAnalyticsRow } from './training-types';

  interface Props {
    cards: readonly SupportCardAnalyticsRow[];
    scenarioIds: readonly number[];
    ownedRoster: ReadonlyMap<number, number>;
    supportCards: ReadonlyMap<number, SupportCardData>;
    skills: ReadonlyMap<number, SkillData>;
  }

  let { cards, scenarioIds, ownedRoster, supportCards, skills }: Props = $props();

  function defaultCardFilters(): SupportCardFilters {
    return {
      scenarioId: null,
      cardType: 'all',
      limitBreak: -1,
      skillId: null,
      racesMin: null,
      racesMax: null,
      onlyMine: false,
      search: ''
    };
  }

  let filters = $state<SupportCardFilters>(defaultCardFilters());
  let skillSearch = $state('');
  let sortKey = $state<
    | 'runs'
    | 'usage_share_pct'
    | 'avg_score'
    | 'score_lift_vs_scenario'
    | 'rainbow_turns_per_run'
    | 'attributed_sp_gain_per_run'
  >('runs');
  let sortDesc = $state(true);
  let selectedCard = $state<SupportCardAnalyticsRow | null>(null);

  const STAT_LABELS = ['SPD', 'STA', 'POW', 'GUT', 'WIT'] as const;

  const typeOptions = [
    { value: 'all', label: 'All' },
    { value: 'speed', label: 'Spd' },
    { value: 'stamina', label: 'Sta' },
    { value: 'power', label: 'Pow' },
    { value: 'guts', label: 'Gut' },
    { value: 'wit', label: 'Wit' },
    { value: 'friend', label: 'Friend' },
    { value: 'group', label: 'Group' }
  ];

  const lbOptions = [
    { value: '-1', label: 'All LBs' },
    { value: '0', label: '0LB' },
    { value: '1', label: '1LB' },
    { value: '2', label: '2LB' },
    { value: '3', label: '3LB' },
    { value: '4', label: 'MLB' }
  ];

  function cardName(id: number): string {
    return supportCards.get(id)?.name ?? `Support Card #${id}`;
  }

  function skillName(id: number): string {
    return resolveHintSkill(skills, id)?.name ?? `Skill #${id}`;
  }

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

  function resetFilters(): void {
    filters = defaultCardFilters();
    skillSearch = '';
  }

  const filtered = $derived.by(() => {
    const list = filterSupportCards(cards, filters, ownedRoster, cardName);
    return [...list].sort((a, b) => (sortDesc ? b[sortKey] - a[sortKey] : a[sortKey] - b[sortKey]));
  });

  const spotlights = $derived.by(() => {
    if (filtered.length === 0) return [];
    const byLift = [...filtered].sort(
      (a, b) => b.score_lift_vs_scenario - a.score_lift_vs_scenario
    )[0];
    const byUsage = [...filtered].sort((a, b) => b.usage_share_pct - a.usage_share_pct)[0];
    const byBond = [...filtered]
      .filter((c) => c.median_turn_to_orange_bond !== null)
      .sort(
        (a, b) => (a.median_turn_to_orange_bond ?? 99) - (b.median_turn_to_orange_bond ?? 99)
      )[0];
    const byRainbow = [...filtered].sort(
      (a, b) => b.rainbow_turns_per_run - a.rainbow_turns_per_run
    )[0];
    return [
      byLift
        ? {
            label: 'Highest Score Lift',
            card: byLift,
            stat: `+${Math.round(byLift.score_lift_vs_scenario)} pts`
          }
        : null,
      byUsage
        ? {
            label: 'Most Picked Card',
            card: byUsage,
            stat: `${byUsage.usage_share_pct.toFixed(1)}% of decks`
          }
        : null,
      byBond
        ? {
            label: 'Fastest Orange Bond',
            card: byBond,
            stat: `Median Turn ${Math.round(byBond.median_turn_to_orange_bond ?? 0)}`
          }
        : null,
      byRainbow
        ? {
            label: 'Top Rainbow Volume',
            card: byRainbow,
            stat: `${byRainbow.rainbow_turns_per_run.toFixed(1)} rainbows / run`
          }
        : null
    ].filter((x): x is NonNullable<typeof x> => x !== null);
  });

  const lbChartOption = $derived(
    selectedCard && selectedCard.lb_breakdown.length > 0
      ? buildCardLbChart($theme, selectedCard.lb_breakdown)
      : null
  );

  function toggleSort(key: typeof sortKey): void {
    if (sortKey === key) sortDesc = !sortDesc;
    else {
      sortKey = key;
      sortDesc = true;
    }
  }
</script>

<div class="training-stack">
  {#if spotlights.length > 0}
    <section
      class="spotlight-grid"
      aria-label="Support card spotlights"
    >
      {#each spotlights as spot (spot.label)}
        <button
          type="button"
          class="spotlight-card"
          onclick={() => (selectedCard = spot.card)}
        >
          <img
            src={supportCardHalf(spot.card.support_card_id)}
            alt={cardName(spot.card.support_card_id)}
            loading="lazy"
          />
          <div class="spotlight-copy">
            <small>{spot.label}</small>
            <strong>{cardName(spot.card.support_card_id)}</strong>
            <span class="training-muted">{spot.stat}</span>
          </div>
        </button>
      {/each}
    </section>
  {/if}

  <section
    class="training-card filter-panel"
    aria-label="Support card filters"
  >
    <div class="training-card-head">
      <h2>Support Card Telemetry &amp; Hint Rates</h2>
      <div class="chip-row">
        <Badge tone="neutral">{filtered.length} cards</Badge>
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
      <span class="filter-label">Type &amp; LB</span>
      <SegmentedControl
        label="Card type"
        compact
        options={typeOptions}
        value={filters.cardType}
        onchange={(v) => (filters = { ...filters, cardType: v })}
      />
      <SegmentedControl
        label="Limit break"
        compact
        options={lbOptions}
        value={String(filters.limitBreak)}
        onchange={(v) => (filters = { ...filters, limitBreak: Number(v) })}
      />
    </div>

    <div class="filter-row">
      <span class="filter-label">Skill Hint</span>
      <div class="chip-row">
        <input
          type="search"
          class="inline-input"
          placeholder="+ Filter by hinted skill..."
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
      <span class="filter-label">Search &amp; Races</span>
      <div
        class="chip-row"
        style="flex:1 1 auto;"
      >
        <input
          type="search"
          class="inline-input"
          style="flex:1 1 200px;"
          placeholder="Search card name or ID..."
          value={filters.search}
          oninput={(e) =>
            (filters = { ...filters, search: (e.currentTarget as HTMLInputElement).value })}
        />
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
          class:is-active={filters.onlyMine}
          disabled={ownedRoster.size === 0}
          onclick={() => (filters = { ...filters, onlyMine: !filters.onlyMine })}
        >
          Only mine ({ownedRoster.size})
        </button>
      </div>
    </div>
  </section>

  {#if selectedCard}
    <section
      class="training-card"
      aria-label="Selected support card breakdown"
    >
      <div class="training-card-head">
        <div class="entity-cell">
          <img
            src={supportCardHalf(selectedCard.support_card_id)}
            alt={cardName(selectedCard.support_card_id)}
          />
          <div class="entity-cell-text">
            <h3 style="margin:0;">{cardName(selectedCard.support_card_id)}</h3>
            <small>
              {scenarioLabel(selectedCard.scenario_id) ?? `Scenario #${selectedCard.scenario_id}`},
              {selectedCard.runs.toLocaleString('en-US')} runs,
              {selectedCard.turn_log_runs.toLocaleString('en-US')} turn logs
            </small>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onclick={() => (selectedCard = null)}
        >
          Close Card
        </Button>
      </div>

      <div>
        <h4 style="margin:0 0 8px;">Empirical Attributed Gains / Run</h4>
        <div
          class="stat-delta-grid"
          style="grid-template-columns:repeat(auto-fit, minmax(96px, 1fr));"
        >
          {#each STAT_LABELS as label, idx (label)}
            <div class="stat-delta-box">
              <small>{label}</small>
              <strong>+{Math.round(selectedCard.attributed_stat_gain_per_run[idx] ?? 0)}</strong>
            </div>
          {/each}
          <div class="stat-delta-box">
            <small>SKILL PTS</small>
            <strong>+{Math.round(selectedCard.attributed_sp_gain_per_run)}</strong>
          </div>
        </div>
      </div>

      <div class="two-col-grid">
        <div>
          <h4 style="margin:0 0 8px;">Limit Break Scaling (0LB → MLB)</h4>
          {#if lbChartOption}
            <LazyEChartsSurface
              option={lbChartOption}
              label="Support card limit break score scaling"
              height={220}
            />
          {:else}
            <p class="training-muted">Waiting for multi-LB samples for this card.</p>
          {/if}
        </div>

        <div>
          <h4 style="margin:0 0 8px;">Empirical Skill Hint Rates (vs Scenario Baseline)</h4>
          {#if selectedCard.hint_rates.length > 0}
            <div class="training-table-wrap">
              <table class="training-table">
                <thead>
                  <tr>
                    <th>Skill</th>
                    <th class="num-cell">Hit Rate</th>
                    <th class="num-cell">Baseline</th>
                    <th class="num-cell">Excess Lift</th>
                    <th class="num-cell">Avg Lv</th>
                  </tr>
                </thead>
                <tbody>
                  {#each selectedCard.hint_rates.slice(0, 8) as hint (hint.skill_id)}
                    <tr>
                      <td><strong>{skillName(hint.skill_id)}</strong></td>
                      <td class="num-cell">{hint.rate_pct.toFixed(1)}%</td>
                      <td class="num-cell">{hint.baseline_rate_pct.toFixed(1)}%</td>
                      <td class="num-cell lift-pos">+{hint.excess_rate_pct.toFixed(1)}%</td>
                      <td class="num-cell">Lv {hint.avg_hint_level.toFixed(1)}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {:else}
            <p class="training-muted">Needs turn-log runs to compute empirical hint rates.</p>
          {/if}
        </div>
      </div>

      {#if selectedCard.top_synergies.length > 0}
        <div>
          <h4 style="margin:0 0 8px;">Top Deck Synergies</h4>
          <div class="chip-row">
            {#each selectedCard.top_synergies as syn (syn.partner_card_id)}
              <span
                class="filter-pill"
                style="cursor:default;"
              >
                {cardName(syn.partner_card_id)}, {syn.co_runs} runs, Avg {Math.round(
                  syn.avg_score
                ).toLocaleString('en-US')}
              </span>
            {/each}
          </div>
        </div>
      {/if}
    </section>
  {/if}

  <section class="training-card">
    <div class="training-table-wrap">
      <table class="training-table">
        <thead>
          <tr>
            <th>Support Card</th>
            <th>Type</th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('runs')}
            >
              Runs
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('usage_share_pct')}
            >
              Pick %
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('avg_score')}
            >
              Avg Score
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('score_lift_vs_scenario')}
            >
              Score Lift
            </th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('rainbow_turns_per_run')}
            >
              Rainbows/Run
            </th>
            <th class="num-cell">Bond @ T24</th>
            <th class="num-cell">Orange Turn</th>
            <th class="num-cell">Spec. Rate</th>
            <th
              class="num-cell is-sortable"
              onclick={() => toggleSort('attributed_sp_gain_per_run')}
            >
              Attr. SP/Run
            </th>
            <th>Top Hint</th>
          </tr>
        </thead>
        <tbody>
          {#each filtered as card (`${card.support_card_id}-${card.scenario_id}-${card.limit_break}`)}
            <tr
              class="is-clickable"
              onclick={() => (selectedCard = card)}
            >
              <td>
                <span class="entity-cell">
                  <img
                    src={supportCardHalf(card.support_card_id)}
                    alt={cardName(card.support_card_id)}
                    loading="lazy"
                  />
                  <span class="entity-cell-text">
                    <strong>{cardName(card.support_card_id)}</strong>
                    <small>{scenarioLabel(card.scenario_id) ?? `Scen #${card.scenario_id}`}</small>
                  </span>
                </span>
              </td>
              <td><Badge tone="neutral">{card.card_type}</Badge></td>
              <td class="num-cell">{card.runs.toLocaleString('en-US')}</td>
              <td class="num-cell">{card.usage_share_pct.toFixed(1)}%</td>
              <td class="num-cell">
                <strong>{Math.round(card.avg_score).toLocaleString('en-US')}</strong>
              </td>
              <td class="num-cell">
                <span class={card.score_lift_vs_scenario >= 0 ? 'lift-pos' : 'lift-neg'}>
                  {card.score_lift_vs_scenario >= 0 ? '+' : ''}{Math.round(
                    card.score_lift_vs_scenario
                  )}
                </span>
              </td>
              <td class="num-cell">{card.rainbow_turns_per_run.toFixed(1)}</td>
              <td class="num-cell">
                {card.avg_bond_at_turn_24 !== null ? card.avg_bond_at_turn_24.toFixed(0) : '-'}
              </td>
              <td class="num-cell">
                {card.median_turn_to_orange_bond !== null
                  ? `T${Math.round(card.median_turn_to_orange_bond)}`
                  : '-'}
              </td>
              <td class="num-cell">
                {card.specialty_rate_pct > 0 ? `${card.specialty_rate_pct.toFixed(0)}%` : '-'}
              </td>
              <td class="num-cell">+{Math.round(card.attributed_sp_gain_per_run)}</td>
              <td>
                {#if card.hint_rates[0]}
                  <Badge tone="success">
                    {skillName(card.hint_rates[0].skill_id)} (+{card.hint_rates[0].excess_rate_pct.toFixed(
                      0
                    )}%)
                  </Badge>
                {:else}
                  <span class="training-muted">-</span>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>
</div>
