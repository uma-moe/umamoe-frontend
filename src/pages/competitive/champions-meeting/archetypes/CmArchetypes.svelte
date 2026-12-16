<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { loadReleasedSkillIds, loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import {
    loadSupportCards,
    type SupportCardData
  } from '@/lib/game-data/support-cards/support-cards';
  import type {
    Performer,
    Requirement,
    Snapshot,
    Summary,
    TeamDistributionResponse,
    TeamSearchResponse
  } from '../../hakuraku-types';
  import { cmGet, snapshotPath, number } from '../cm-data';
  import { parseQuery, hasRequirement } from '../../hakuraku-query';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { virtualScroll, type VirtualRange } from '@/lib/virtual-scroll';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import CmArchetypeFilters from './filters/CmArchetypeFilters.svelte';
  import CmArchetypeField from './CmArchetypeField.svelte';
  import CmTeamCard from './teams/CmTeamCard.svelte';
  import CmTeamDetails from './teams/CmTeamDetails.svelte';
  import CmLobbyTray from './lobby/CmLobbyTray.svelte';
  import { CmLobby } from './lobby/cm-lobby.svelte';
  import {
    emptySlotDetails,
    mergeSlotDetails,
    parseSlotDetailsParam,
    serializeSlotDetailsParam,
    type SlotDetailsTuple
  } from './filters/slot-details';
  import {
    formatFieldRange,
    lowerBoundBin,
    summarizeFieldRange,
    teamInFieldRange,
    type FieldRange
  } from './field-range';

  interface RankedTeam {
    team: Performer;
    rank: number;
  }

  let {
    data,
    colors,
    snapshot,
    query = $bindable(''),
    detailsParam = $bindable('')
  }: {
    data: Summary;
    snapshot?: Snapshot;
    colors: Record<number, string>;
    query?: string;
    detailsParam?: string;
  } = $props();

  const lobby = new CmLobby(() => ({ data, snapshot }));

  let lastSyncedDetails = '';

  let mode = $state('all'),
    sort = $state('lower'),
    nextServerOffset = $state(0),
    pageTrigger = $state(0),
    loading = $state(false),
    exhausted = $state(false),
    range = $state<VirtualRange>({ start: 0, end: 0 }),
    attempt = $state(0),
    items = $state<RankedTeam[]>([]),
    hasLoaded = $state(false),
    serverTotalTeams = $state(0),
    serverTotalOwners = $state(0),
    partialRateRangeScan = $state(false),
    error = $state('');

  let slotDetails = $state<SlotDetailsTuple>(emptySlotDetails());
  let detailExclusions = $state<Requirement[]>([]);
  let distribution = $state<TeamDistributionResponse | undefined>(undefined);
  let fieldRange = $state<FieldRange | undefined>(undefined);

  let showRatings = $state(true);
  let showStats = $state(true);
  let selected = $state('');
  let lobbyExpanded = $state(false);
  let skillCatalog = $state.raw<Map<number, SkillData>>();
  let releasedSkillIds = $state.raw<Set<number>>();
  let supportCards = $state.raw<SupportCardData[]>();
  let skillCatalogError = $state('');
  let supportCatalogError = $state('');

  let catalogsRequested = false;

  function ensureDetailCatalogs() {
    if (catalogsRequested) return;
    catalogsRequested = true;

    void loadReleasedSkillIds()
      .then((loaded) => {
        releasedSkillIds = loaded;
      })
      .catch(() => {
        // Fall back to the full skill catalog if simulator_skills is unavailable.
      });

    void loadSupportCards()
      .then((loaded) => {
        supportCards = loaded;
      })
      .catch(() => {
        supportCatalogError = 'Support card names could not be loaded.';
      });
  }

  $effect(() => {
    if (detailsParam === lastSyncedDetails) return;

    const parsedDetails = parseSlotDetailsParam(detailsParam);
    lastSyncedDetails = detailsParam;
    slotDetails = parsedDetails.slotDetails;
    detailExclusions = parsedDetails.detailExclusions;
    if (
      parsedDetails.slotDetails.some((list) => list.length > 0) ||
      parsedDetails.detailExclusions.length > 0
    ) {
      ensureDetailCatalogs();
    }
  });

  $effect(() => {
    const serialized = serializeSlotDetailsParam(slotDetails, detailExclusions);
    if (serialized !== lastSyncedDetails) {
      lastSyncedDetails = serialized;
      detailsParam = serialized;
    }
  });

  const parsed = $derived.by(() => {
    try {
      return { slots: parseQuery(query, data.cards), error: '' };
    } catch (e) {
      return { slots: [], error: (e as Error).message };
    }
  });

  const effectiveSlots = $derived(mergeSlotDetails(parsed.slots, slotDetails, detailExclusions));
  const effectiveParsed = $derived({ slots: effectiveSlots, error: parsed.error });
  const slotsJson = $derived(JSON.stringify(effectiveSlots));
  const fieldRangeKey = $derived(fieldRange ? `${fieldRange.start}:${fieldRange.end}` : '');

  const activeFilters = $derived(effectiveSlots.filter(hasRequirement).length);
  const hasDetailFilters = $derived(
    slotDetails.some((list) => list.length > 0) || detailExclusions.length > 0
  );
  const hasResettableState = $derived(Boolean(query) || hasDetailFilters || Boolean(fieldRange));

  const fieldRangeSummary = $derived(summarizeFieldRange(distribution, fieldRange));
  const fullTotal = $derived(
    fieldRange && distribution
      ? distribution.totalTeams
      : mode === 'unique'
        ? serverTotalOwners
        : serverTotalTeams
  );
  const total = $derived(fieldRange && distribution ? fieldRangeSummary.count : fullTotal);
  const loadedTotal = $derived(Math.max(total, items.length));
  const manualRangeScan = $derived(Boolean(fieldRange && sort === 'rate'));

  function resetAllFilters() {
    query = '';
    slotDetails = emptySlotDetails();
    detailExclusions = [];
    fieldRange = undefined;
  }

  $effect(() => {
    data.snapshotId;
    lobby.reset();
    lobbyExpanded = false;
  });

  $effect(() => {
    data.snapshotId;
    slotsJson;
    mode;
    fieldRange = undefined;
  });

  $effect(() => {
    data.snapshotId;
    slotsJson;
    mode;
    sort;
    fieldRangeKey;
    nextServerOffset = 0;
    pageTrigger = 0;
    items = [];
    hasLoaded = false;
    exhausted = false;
    partialRateRangeScan = false;
    error = '';
  });

  $effect(() => {
    const id = data.snapshotId;
    const currentSlots = slotsJson;
    const currentMode = mode;
    const currentSort = sort;
    const activeRange = fieldRange;
    const currentPage = pageTrigger;
    const currentDistribution = activeRange ? distribution : undefined;

    attempt;
    error = '';
    if (parsed.error) return;

    if (activeRange && !currentDistribution) {
      loading = true;
      return;
    }

    const summary = activeRange ? summarizeFieldRange(currentDistribution, activeRange) : undefined;

    if (activeRange && currentDistribution && summary && summary.count === 0) {
      items = [];
      hasLoaded = true;
      exhausted = true;
      loading = false;
      partialRateRangeScan = false;
      return;
    }

    const pageLimit = !activeRange ? 30 : currentSort === 'rate' ? 100 : 34;
    const startOffset =
      currentPage > 0
        ? untrack(() => nextServerOffset)
        : !activeRange || currentSort === 'rate'
          ? 0
          : Math.max(0, (summary?.aboveCount ?? 0) - 2);

    if (currentPage === 0) {
      items = [];
      hasLoaded = false;
    }

    loading = true;
    const controller = new AbortController();

    async function fetchPage(requestOffset: number, limit: number): Promise<TeamSearchResponse> {
      const params = new URLSearchParams({
        slots: currentSlots,
        players: currentMode,
        sort: currentSort,
        limit: String(limit),
        offset: String(requestOffset)
      });

      return cmGet<TeamSearchResponse>(snapshotPath(id, 'teams?' + params), controller.signal, id);
    }

    void (async () => {
      try {
        let cursor = startOffset;
        let response = await fetchPage(cursor, pageLimit);
        if (controller.signal.aborted) return;

        const reportedTotal = currentMode === 'unique' ? response.totalOwners : response.totalTeams;

        // Fall back to offset 0 when distribution counts come from a wider corpus than the returned team set.
        if (
          activeRange &&
          currentSort === 'lower' &&
          currentPage === 0 &&
          cursor > 0 &&
          response.teams.length === 0 &&
          cursor >= reportedTotal
        ) {
          cursor = 0;
          response = await fetchPage(0, Math.min(100, Math.max(30, reportedTotal || 30)));
          if (controller.signal.aborted) return;
        }

        const existing = currentPage === 0 ? [] : untrack(() => items);
        const seenIds = new Set(existing.map((entry) => entry.team.id));
        const collected = [...existing];
        let hops = 0;
        let done = false;

        while (true) {
          for (let index = 0; index < response.teams.length; index++) {
            const team = response.teams[index]!;
            if (seenIds.has(team.id)) continue;
            if (!activeRange || teamInFieldRange(team, activeRange)) {
              seenIds.add(team.id);
              collected.push({ team, rank: cursor + index });
            }
          }

          cursor += response.teams.length;
          const lastTeam = response.teams.at(-1);

          if (!activeRange) {
            done = response.teams.length < pageLimit;
            break;
          }

          if (currentSort === 'lower') {
            const passedFloor =
              lastTeam !== undefined && lowerBoundBin(lastTeam.ci[0]) < activeRange.start;
            const corpusMatches =
              currentDistribution !== undefined && currentDistribution.totalTeams === reportedTotal;
            const reachedSummary =
              summary !== undefined &&
              summary.count > 0 &&
              collected.length >= summary.count &&
              corpusMatches;
            done = response.teams.length < pageLimit || passedFloor || reachedSummary;

            if (
              !done &&
              collected.length === existing.length &&
              hops < 2 &&
              lastTeam !== undefined &&
              lowerBoundBin(lastTeam.ci[0]) >= activeRange.end
            ) {
              hops++;
              response = await fetchPage(cursor, pageLimit);
              if (controller.signal.aborted) return;
              continue;
            }

            break;
          }

          done = response.teams.length < pageLimit || cursor >= reportedTotal;
          break;
        }

        if (controller.signal.aborted) return;

        serverTotalTeams = response.totalTeams;
        serverTotalOwners = response.totalOwners;
        items = collected;
        nextServerOffset = cursor;
        exhausted = done;
        partialRateRangeScan = Boolean(activeRange && currentSort === 'rate' && !done);
        hasLoaded = true;
        loading = false;
      } catch (e) {
        if (!controller.signal.aborted) {
          error = (e as Error).message;
          loading = false;
        }
      }
    })();

    return () => controller.abort();
  });

  function more() {
    if (!loading && !error && !exhausted && hasLoaded) {
      loading = true;
      pageTrigger += 1;
    }
  }

  $effect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('team')) selected = params.get('team')!;
  });

  onMount(() => {
    let active = true;

    if (hasDetailFilters) ensureDetailCatalogs();

    void loadSkills()
      .then((catalog) => {
        if (active) skillCatalog = catalog;
      })
      .catch(() => {
        if (active) {
          skillCatalogError =
            'SP totals for older builds are unavailable. Reload the page to try again.';
        }
      });

    return () => {
      active = false;
    };
  });
</script>

<div class="archetype-workspace">
  <div
    class="browse-tools"
    aria-label="Team browsing tools"
  >
    <CmArchetypeFilters
      cards={data.cards}
      {colors}
      {parsed}
      bind:slotDetails
      bind:detailExclusions
      {activeFilters}
      {hasResettableState}
      bind:query
      {skillCatalog}
      {releasedSkillIds}
      {supportCards}
      {skillCatalogError}
      {supportCatalogError}
      onensurecatalogs={ensureDetailCatalogs}
      onreset={resetAllFilters}
    />
    <CmArchetypeField
      {data}
      parsed={effectiveParsed}
      {mode}
      {sort}
      {attempt}
      bind:distribution
      bind:range={fieldRange}
      onretry={() => attempt++}
    />
  </div>
  <section
    class="team-browser"
    aria-label="Captured teams"
  >
    <div class="browser-controls">
      <header class="browser-heading">
        <div>
          <h2>Captured teams</h2>
          <p>
            {#if !hasLoaded}
              Finding teams…
            {:else if fieldRange}
              {number(loadedTotal)} matching teams in {formatFieldRange(fieldRange)}{fullTotal > 0
                ? ' (of ' + number(Math.max(fullTotal, loadedTotal)) + ')'
                : ''}
            {:else}
              {number(loadedTotal)} matching teams{activeFilters
                ? ' with ' + activeFilters + ' lineup filters'
                : ''}
            {/if}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon="users"
          ariaExpanded={lobbyExpanded}
          ariaControls="cm-lobby-teams"
          onclick={() => (lobbyExpanded = !lobbyExpanded)}
        >
          {lobby.count ? 'Review lobby' : 'Build a lobby'}
        </Button>
      </header>
      <div class="browser-toolbar">
        <div class="team-display">
          <Checkbox
            id="cm-show-ratings"
            label="Uma ratings"
            bind:checked={showRatings}
          />
          <Checkbox
            id="cm-show-build-stats"
            label="Build stats"
            bind:checked={showStats}
          />
        </div>
        <SegmentedControl
          compact
          options={[
            { value: 'all', label: 'All teams', short: 'All' },
            { value: 'unique', label: 'Best per player' }
          ]}
          bind:value={mode}
          label="Team representation"
        />
        <SelectField
          id="cm-team-sort"
          label="Rank teams by"
          hideLabel
          bind:value={sort}
          options={[
            { value: 'lower', label: 'Reliable win rate' },
            { value: 'rate', label: 'Win rate' }
          ]}
        />
      </div>
    </div>
    {#if skillCatalogError}
      <p
        class="ranking-help"
        role="status"
      >
        {skillCatalogError}
      </p>
    {/if}
    {#if partialRateRangeScan && items.length > 0}
      <div
        class="range-sort-banner"
        role="status"
      >
        <span>
          Showing {number(items.length)} teams in {fieldRange
            ? formatFieldRange(fieldRange)
            : 'this range'} from the top {number(nextServerOffset)} by observed win rate.
        </span>
        <div class="range-sort-actions">
          <Button
            variant="secondary"
            size="sm"
            {loading}
            onclick={more}
          >
            Scan next 100
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onclick={() => (sort = 'lower')}
          >
            Jump with reliable win rate
          </Button>
        </div>
      </div>
    {/if}
    {#if !hasLoaded && !error}
      <div class="teams-loading">
        <Spinner
          size={48}
          centered
          label="Loading captured teams…"
        />
      </div>
    {:else if hasLoaded && !items.length && !exhausted && fieldRange}
      <EmptyState
        icon="search"
        title={'No matches in the top ' + number(nextServerOffset) + ' teams'}
        description={sort === 'rate'
          ? number(total) +
            ' teams fall in ' +
            formatFieldRange(fieldRange) +
            ' across the field. Scan further by observed win rate or jump directly with reliable win rate.'
          : 'The scanned batch did not reach teams in ' +
            formatFieldRange(fieldRange) +
            '. Load the next batch or reset the win-rate range.'}
      >
        {#snippet actions()}
          <Button
            variant="secondary"
            size="sm"
            {loading}
            onclick={more}
          >
            {sort === 'rate' ? 'Scan next 100' : 'Scan next batch'}
          </Button>
          {#if sort === 'rate'}
            <Button
              variant="primary"
              size="sm"
              onclick={() => (sort = 'lower')}
            >
              Jump with reliable win rate
            </Button>
          {/if}
          <Button
            variant="secondary"
            size="sm"
            onclick={() => (fieldRange = undefined)}
          >
            Reset win-rate range
          </Button>
        {/snippet}
      </EmptyState>
    {:else if hasLoaded && !items.length}
      <EmptyState
        icon="search"
        title={fieldRange ? 'No teams in this win-rate range' : 'No matching teams'}
        description={fieldRange
          ? 'Widen the Matching field handles or reset the win-rate range.'
          : 'Try another Uma, style, or build detail, or clear the lineup filters.'}
      >
        {#snippet actions()}
          {#if fieldRange}
            <Button
              variant="secondary"
              size="sm"
              onclick={() => (fieldRange = undefined)}
            >
              Reset win-rate range
            </Button>
          {/if}
          {#if query || hasDetailFilters}
            <Button
              variant="secondary"
              size="sm"
              onclick={resetAllFilters}
            >
              Clear filters
            </Button>
          {/if}
        {/snippet}
      </EmptyState>
    {:else if hasLoaded}
      <div
        class="team-grid"
        use:virtualScroll={{
          items,
          key: (entry) => entry.team.id,
          estimate: 280,
          searchText: (entry) =>
            entry.team.members.map((m) => data.cards[m.card]?.name ?? m.card).join(' '),
          onrange: (r) => (range = r),
          onend: manualRangeScan ? undefined : more
        }}
      >
        {#each items.slice(range.start, range.end) as entry, index (entry.team.id)}
          <CmTeamCard
            team={entry.team}
            position={entry.rank}
            virtualIndex={range.start + index}
            {data}
            {colors}
            {showRatings}
            {showStats}
            {skillCatalog}
            {lobby}
            onopen={() => (selected = entry.team.id)}
          />
        {/each}
      </div>
      <p class="loaded-count">
        {#if partialRateRangeScan}
          {number(items.length)} of {number(loadedTotal)} in range loaded (scanned top {number(
            nextServerOffset
          )}){loading ? ', loading more…' : ''}
        {:else}
          {number(items.length)} of {number(loadedTotal)} teams loaded{loading
            ? ', loading more…'
            : ''}
        {/if}
      </p>
    {/if}
    {#if error}
      <p role="alert">
        {error}
        <Button
          variant="secondary"
          size="sm"
          onclick={() => attempt++}
        >
          Retry teams
        </Button>
      </p>
    {/if}
  </section>
</div>
<CmTeamDetails
  {data}
  {colors}
  bind:selected
  {lobby}
/>
<CmLobbyTray
  {lobby}
  {data}
  {colors}
  bind:expanded={lobbyExpanded}
/>

<style>
  @import './archetype-text.css';
  @import './cm-archetypes.css';
</style>
