<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SkillPoints from '@/components/game/SkillPoints.svelte';
  import Icon from '@/components/Icon.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import DialogStatus from '../../shell/DialogStatus.svelte';
  import ShopSkillFilters from './ShopSkillFilters.svelte';
  import {
    buildShopCatalog,
    filterShopCatalog,
    groupSelectedOffers,
    SHOP_SORT_OPTIONS,
    type SelectedChainGroup,
    type ShopCourseContext,
    type ShopSort
  } from './shop-skill-picker';
  import type { ShopFilters } from './shop-skill-filters';
  import { MAX_HINT, skillTier, type PricedOffer } from './skill-offers';

  interface Props {
    open?: boolean;
    skillLookup: Map<number, SkillData>;
    released: ReadonlySet<number>;
    owned: number[];
    priced: PricedOffer[];
    context: ShopCourseContext;
    onadd: (skillId: number) => void;
    onremove: (skillId: number) => void;
    onsethint: (skillId: number, hint: number) => void;
    onclear: () => void;
  }

  let {
    open = $bindable(false),
    skillLookup,
    released,
    owned,
    priced,
    context,
    onadd,
    onremove,
    onsethint,
    onclear
  }: Props = $props();

  const uid = $props.id();

  let query = $state('');
  let filters = $state.raw<ShopFilters>({});
  let filtersOpen = $state(false);
  let showAll = $state(false);
  let sort = $state<ShopSort>('rarity');
  let mobilePane = $state<'browse' | 'selected'>('browse');
  let activeIndex = $state(0);

  let searchInput = $state<HTMLInputElement>();
  let gridElement = $state<HTMLDivElement>();
  let selectedElement = $state<HTMLElement>();

  const catalog = $derived(open ? buildShopCatalog({ skillLookup, released, owned, context }) : []);
  const filterCount = $derived(Object.values(filters).reduce((sum, group) => sum + group.size, 0));
  const activeCount = $derived(catalog.filter((entry) => entry.active).length);
  const hasCourseFilter = $derived(catalog.length > 0 && activeCount < catalog.length);

  const filtered = $derived(
    open
      ? filterShopCatalog({
          entries: catalog,
          query,
          filters,
          showAll: showAll || !hasCourseFilter,
          sort
        })
      : []
  );

  const selectedIds = $derived(new Set(priced.map((offer) => offer.skillId)));
  const grouped = $derived(
    open ? groupSelectedOffers(priced, skillLookup, context) : { active: [], inactive: [] }
  );
  const totalCost = $derived(priced.reduce((sum, offer) => sum + offer.cost, 0));

  const mobilePaneOptions = $derived([
    { value: 'browse', label: `Browse (${filtered.length})` },
    { value: 'selected', label: `Selected (${priced.length})` }
  ]);

  function changeFilters(next: ShopFilters) {
    filters = next;
    activeIndex = 0;
  }

  function toggleSkill(skillId: number) {
    if (selectedIds.has(skillId)) onremove(skillId);
    else onadd(skillId);
  }

  function focusGridIndex(index: number) {
    if (!filtered.length) return;
    const bounded = Math.min(filtered.length - 1, Math.max(0, index));
    activeIndex = bounded;
    const target = gridElement?.querySelector<HTMLButtonElement>(`[data-grid-index="${bounded}"]`);
    target?.focus();
    target?.scrollIntoView({ block: 'nearest' });
  }

  function focusSearch() {
    searchInput?.focus();
    searchInput?.select();
  }

  function gridColumns(): number {
    if (!gridElement) return 1;
    const template = getComputedStyle(gridElement).gridTemplateColumns;
    const count = template ? template.trim().split(/\s+/).length : 1;
    return Math.max(1, count);
  }

  function handleSearchKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' && filtered.length > 0) {
      event.preventDefault();
      focusGridIndex(activeIndex < filtered.length ? activeIndex : 0);
    } else if (event.key === 'Enter' && filtered.length > 0) {
      event.preventDefault();
      const target = filtered[activeIndex] ?? filtered[0];
      if (target) toggleSkill(target.skill.skill_id);
    } else if (event.key === 'Escape' && query) {
      event.preventDefault();
      event.stopPropagation();
      query = '';
    }
  }

  function handleGridKeydown(event: KeyboardEvent, index: number, skillId: number) {
    const columns = gridColumns();
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusGridIndex(index + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusGridIndex(index - 1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusGridIndex(index + columns);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (index < columns) focusSearch();
      else focusGridIndex(index - columns);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusGridIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusGridIndex(filtered.length - 1);
    } else if (event.key === '`' || event.key === '/') {
      event.preventDefault();
      focusSearch();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleSkill(skillId);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      focusSearch();
    }
  }

  function advanceHintFocus(current: HTMLInputElement) {
    if (!selectedElement) return;
    const inputs = [...selectedElement.querySelectorAll<HTMLInputElement>('[data-hint-input]')];
    const position = inputs.indexOf(current);
    const next = position >= 0 ? inputs[position + 1] : undefined;
    if (next) {
      next.focus();
      next.select();
    } else {
      current.select();
    }
  }

  function handleHintKeydown(event: KeyboardEvent, skillId: number, currentHint: number) {
    const input = event.currentTarget as HTMLInputElement;
    if (/^[0-5]$/.test(event.key)) {
      event.preventDefault();
      onsethint(skillId, Number(event.key));
      advanceHintFocus(input);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      onsethint(skillId, Math.min(MAX_HINT, currentHint + 1));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      onsethint(skillId, Math.max(0, currentHint - 1));
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      onsethint(skillId, 0);
      input.select();
    }
  }

  function handleHintInput(event: Event, skillId: number) {
    const input = event.currentTarget as HTMLInputElement;
    const match = /[0-5](?!.*[0-5])/.exec(input.value);
    if (!match) {
      const current = priced.find((offer) => offer.skillId === skillId)?.hint ?? 0;
      input.value = String(current);
      return;
    }

    const digit = Number(match[0]);
    onsethint(skillId, digit);
    input.value = String(digit);
    advanceHintFocus(input);
  }

  $effect(() => {
    if (!open) return;

    const frame = requestAnimationFrame(() => {
      searchInput?.focus({ preventScroll: true });
    });

    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    if (activeIndex >= filtered.length) {
      activeIndex = Math.max(0, filtered.length - 1);
    }
  });
</script>

{#snippet selectedList(heading: string, groups: SelectedChainGroup[], muted: boolean)}
  {#if groups.length > 0}
    <div
      class="selected-group"
      class:muted
    >
      <p class="group-heading">{heading} ({groups.reduce((sum, g) => sum + g.nodes.length, 0)})</p>
      <ul class="chain-list">
        {#each groups as group (group.rootSkillId)}
          <li class="chain">
            {#each group.nodes as node (node.offer.skillId)}
              <div
                class="selected-row tier-{skillTier(node.offer.skill)}"
                class:nested={node.depth > 0}
                style:--depth={node.depth}
                title={node.inactiveReason}
              >
                <img
                  src={skillIcon(node.offer.skill.icon)}
                  alt=""
                  width="20"
                  height="20"
                  loading="lazy"
                />
                <span
                  class="selected-name"
                  title={node.offer.skill.name}
                >
                  {node.offer.skill.name}
                </span>
                {#if node.takesHint}
                  <div class="hint-stepper">
                    <IconButton
                      icon="minus"
                      size="sm"
                      label={'Lower the hint for ' + node.offer.skill.name}
                      disabled={node.offer.hint <= 0}
                      onclick={() => onsethint(node.offer.skillId, node.offer.hint - 1)}
                    />
                    <input
                      class="hint-digit"
                      type="text"
                      inputmode="numeric"
                      maxlength="1"
                      data-hint-input
                      title="Type 0 to 5 to set hint level and move to the next skill"
                      aria-label={'Hint level for ' + node.offer.skill.name}
                      value={String(node.offer.hint)}
                      onfocus={(event) => event.currentTarget.select()}
                      onkeydown={(event) =>
                        handleHintKeydown(event, node.offer.skillId, node.offer.hint)}
                      oninput={(event) => handleHintInput(event, node.offer.skillId)}
                    />
                    <IconButton
                      icon="add"
                      size="sm"
                      label={'Raise the hint for ' + node.offer.skill.name}
                      disabled={node.offer.hint >= MAX_HINT}
                      onclick={() => onsethint(node.offer.skillId, node.offer.hint + 1)}
                    />
                  </div>
                {:else if node.sharesParentHint}
                  <span
                    class="hint-note"
                    title="Shares hint level with its double-circle version"
                  >
                    Lv {node.offer.hint}
                  </span>
                {:else}
                  <span
                    class="hint-note"
                    title="Evolution costs 0 SP on top of its gold skill"
                  >
                    0 SP
                  </span>
                {/if}
                <IconButton
                  icon="close"
                  size="sm"
                  label={'Remove ' + node.offer.skill.name}
                  onclick={() => onremove(node.offer.skillId)}
                />
              </div>
            {/each}
          </li>
        {/each}
      </ul>
    </div>
  {/if}
{/snippet}

<Dialog
  bind:open
  title="Shop skills"
  description="Includes prerequisites and possible evolutions"
  icon="grid"
  maxWidth="1240px"
  height="min(86dvh, 760px)"
  maxHeight="90dvh"
  mobileMaxHeight="96dvh"
  mobileFill
  compact
  contentPadding="0"
  mobileContentPadding="0"
>
  <div
    class="picker"
    class:editing-hints={mobilePane === 'selected'}
  >
    <div class="toolbar">
      <div class="search-wrap">
        <span
          class="search-icon"
          aria-hidden="true"
        >
          <Icon
            name="search"
            size={16}
          />
        </span>
        <input
          bind:this={searchInput}
          id="{uid}-search"
          type="search"
          class="search-input"
          placeholder="Search shop skills"
          autocomplete="off"
          aria-label="Search shop skills"
          bind:value={query}
          oninput={() => (activeIndex = 0)}
          onkeydown={handleSearchKeydown}
        />
        {#if query}
          <IconButton
            icon="close"
            size="sm"
            label="Clear shop skill search"
            onclick={() => {
              query = '';
              activeIndex = 0;
              searchInput?.focus();
            }}
          />
        {/if}
      </div>
      <div class="filter-toggle">
        <Button
          variant="secondary"
          size="sm"
          icon="filter"
          ariaLabel="Filters"
          ariaExpanded={filtersOpen}
          ariaControls={uid + '-filters'}
          onclick={() => (filtersOpen = !filtersOpen)}
        >
          Filters{filterCount ? ' (' + filterCount + ')' : ''}
        </Button>
      </div>
      <div class="sort-wrap">
        <SegmentedControl
          label="Sort shop skills"
          options={[...SHOP_SORT_OPTIONS]}
          bind:value={sort}
          compact
        />
        {#if filterCount}
          <div class="reset-filters">
            <Button
              size="sm"
              variant="ghost"
              onclick={() => changeFilters({})}
            >
              Reset filters
            </Button>
          </div>
        {/if}
      </div>
      {#if hasCourseFilter}
        <div class="course-toggle">
          <Checkbox
            id="{uid}-show-all"
            label={`Show all skills (${activeCount} of ${catalog.length} can activate here)`}
            bind:checked={showAll}
          />
        </div>
      {/if}
    </div>

    <div
      class="filters"
      class:expanded={filtersOpen}
      id={uid + '-filters'}
    >
      <ShopSkillFilters
        {catalog}
        {filters}
        onchange={changeFilters}
      />
    </div>

    <div class="mobile-switch">
      <SegmentedControl
        label="Shop picker view"
        options={mobilePaneOptions}
        bind:value={mobilePane}
        onchange={() => (filtersOpen = false)}
        compact
      />
    </div>

    <div class="panes">
      <section
        class="browse-pane"
        class:mobile-hidden={mobilePane !== 'browse'}
        aria-label="Available shop skills"
      >
        {#if filtered.length > 0}
          <div
            class="skill-grid"
            bind:this={gridElement}
          >
            {#each filtered as entry, index (entry.skill.skill_id)}
              {@const selected = selectedIds.has(entry.skill.skill_id)}
              <button
                type="button"
                class="skill-tile tier-{skillTier(entry.skill)}"
                class:selected
                class:inactive={!entry.active}
                data-grid-index={index}
                aria-pressed={selected}
                title={entry.inactiveReason
                  ? `${entry.skill.name} (${entry.inactiveReason})`
                  : entry.skill.name}
                onclick={() => {
                  activeIndex = index;
                  toggleSkill(entry.skill.skill_id);
                }}
                onkeydown={(event) => handleGridKeydown(event, index, entry.skill.skill_id)}
              >
                <img
                  src={skillIcon(entry.skill.icon)}
                  alt=""
                  width="22"
                  height="22"
                  loading="lazy"
                />
                <span class="tile-name">{entry.skill.name}</span>
                {#if selected}
                  <span
                    class="tile-check"
                    aria-hidden="true"
                  >
                    <Icon
                      name="check"
                      size={14}
                    />
                  </span>
                {/if}
              </button>
            {/each}
          </div>
        {:else}
          <p class="empty-grid">
            {skillLookup.size ? 'No shop skills match these filters.' : 'Skill data is loading...'}
          </p>
        {/if}
      </section>

      <aside
        class="selected-pane"
        class:mobile-hidden={mobilePane !== 'selected'}
        aria-label="Selected shop skills"
        bind:this={selectedElement}
      >
        <div class="selected-head">
          <h3>Selected ({priced.length})</h3>
          {#if priced.length > 0}
            <Button
              variant="ghost"
              size="sm"
              onclick={onclear}
            >
              Clear all
            </Button>
          {/if}
        </div>
        {#if priced.length > 0}
          <div class="selected-scroll">
            {@render selectedList('In the pool', grouped.active, false)}
            {@render selectedList("Won't activate here", grouped.inactive, true)}
          </div>
        {:else}
          <p class="empty-selected">
            Pick skills from the grid. Gold, double-circle, and evolution skills add their
            prerequisites automatically.
          </p>
        {/if}
      </aside>
    </div>
  </div>

  {#snippet actions()}
    <DialogStatus>
      <span class="status-total">
        <span>
          {priced.length}
          {priced.length === 1 ? 'skill,' : 'skills,'}
        </span>
        <SkillPoints value={totalCost} />
      </span>
      <span class="status-keys">
        <kbd>Arrows</kbd>
        move
        <kbd>Enter</kbd>
        add/remove
        <kbd>`</kbd>
        search
      </span>
    </DialogStatus>
    <Button
      variant="primary"
      onclick={() => (open = false)}
    >
      Done
    </Button>
  {/snippet}
</Dialog>

<style>
  @import './shop-skill-picker.css';
  @import './skill-tier.css';
</style>
