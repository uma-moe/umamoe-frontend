<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import type { ComponentProps } from 'svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import { umaPortrait, scenarioLogo, supportCardHalf } from '@/lib/game-assets/art-links';
  import { resolveFactorLabel } from '../../career-plan-factors';
  import SkillListSample from './SkillListSample.svelte';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import {
    resolveSlot,
    type SetupCategory,
    type SetupLibraryState,
    type SetupSkillListRecord,
    type SetupUmaRecord
  } from '../setup-library';
  import { careerStyleLabel } from '../career-setup-state';
  import LibraryDetails from './LibraryDetails.svelte';
  import {
    categories,
    deckDescription,
    itemName,
    itemSummary,
    linkedCareers,
    coreFrequency,
    matchingSkills,
    previewNames,
    listItems,
    type LibraryItem,
    type PresetItem
  } from './library-items';

  interface Props {
    library: SetupLibraryState;
    lists: SetupSkillListRecord[];
    catalog: ReadonlyMap<number, SkillData> | null;
    category: SetupCategory;
    activeId?: string | null;
    scenarios: ReadonlyArray<{ id: number; label: string }>;
    characterName: (id: number) => string;
    deckOptions: ComponentProps<typeof LibraryDetails>['deckOptions'];
    onNew: (category: PresetItem['kind']) => void;
    onEdit: (item: LibraryItem) => void;
    onDuplicate: (item: SetupUmaRecord) => void;
    onUse?: (item: SetupUmaRecord) => void;
    onStart: (item: PresetItem) => void;
    onShare?: (item: LibraryItem) => void;
    onImport?: () => void;
    onDelete: (item: LibraryItem) => void;
  }

  let {
    library,
    lists,
    catalog,
    category = $bindable(),
    activeId,
    scenarios,
    characterName,
    deckOptions,
    onNew,
    onEdit,
    onDuplicate,
    onUse,
    onStart,
    onShare,
    onImport,
    onDelete
  }: Props = $props();

  const pageSize = 16;
  const uid = $props.id();

  let width = $state(0);
  let search = $state('');
  let limit = $state(pageSize);
  let expanded = $state<string | null>(null);

  const compact = $derived(width < 530);
  const narrow = $derived(width < 410);
  const term = $derived(search.trim().toLowerCase());
  const tabs = $derived(
    categories.map((item) => ({ id: item.id, label: compact ? item.short : item.label }))
  );
  const current = $derived(categories.find((tab) => tab.id === category));
  const items = $derived.by(() => {
    const rows = listItems(category, library, lists);
    if (category !== 'umas' || !activeId) return rows;

    const active = rows.findIndex((row) => row.record.id === activeId);
    if (active > 0) rows.unshift(...rows.splice(active, 1));
    return rows;
  });
  const cardById = $derived(
    new Map(deckOptions.supportCards.map((card) => [Number(card.id), card]))
  );
  const frequency = $derived(coreFrequency(lists));
  const filtered = $derived.by(() => {
    if (!term) return items;

    return items.filter((item) => {
      if (itemName(item).toLowerCase().includes(term)) return true;
      if (itemSummary(item, characterName).toLowerCase().includes(term)) return true;

      switch (item.kind) {
        case 'skills':
          return Boolean(matchingSkills(item.record, catalog, term));
        case 'umas':
          return [
            scenario(item.record),
            resolveSlot(item.record.skills, lists)?.label,
            resolveSlot(item.record.deck, library.decks)?.label,
            resolveSlot(item.record.schedule, library.schedules)?.label,
            resolveSlot(item.record.parents, library.parents)?.label
          ].some((value) => value?.toLowerCase().includes(term));
        case 'decks':
          return (
            contents(item).toLowerCase().includes(term) ||
            item.record.slots.some(
              (slot) =>
                slot.supportCardId !== null &&
                deckOptions.supportCardName(slot.supportCardId).toLowerCase().includes(term)
            )
          );
        case 'parents':
        case 'schedules':
          return contents(item).toLowerCase().includes(term);
      }
    });
  });

  function careerCounts(plan: SetupUmaRecord) {
    const skills = resolveSlot(plan.skills, lists)?.data;
    const schedule = resolveSlot(plan.schedule, library.schedules)?.data;
    const deck = resolveSlot(plan.deck, library.decks)?.data;
    return {
      skills: skills ? skills.core.length + skills.bonus.length : 0,
      races: schedule?.entries.length ?? 0,
      cards: deck?.slots.filter((slot) => slot.supportCardId != null).length ?? 0
    };
  }

  function scenario(plan: SetupUmaRecord) {
    return scenarios.find((row) => row.id === plan.scenarioId)?.label ?? 'Any scenario';
  }

  function contents(item: LibraryItem) {
    switch (item.kind) {
      case 'skills':
        return itemSummary(item, characterName);
      case 'parents': {
        const { blue, pink, green, white } = item.record;
        return [...blue, ...pink, ...(green ?? []), ...white]
          .map((id) => resolveFactorLabel(id, catalog))
          .join(', ');
      }
      case 'schedules':
        return item.record.entries.map((race) => race.name || 'Race ' + race.program_id).join(', ');
      case 'umas':
        return [itemSummary(item, characterName), scenario(item.record)].join(' / ');
      case 'decks':
        return deckDescription(item.record, cardById);
    }
  }

  function subtitle(item: LibraryItem, open: boolean) {
    if (item.kind === 'umas' || !open) return contents(item);

    const count = linkedCareers(item, library);
    const usage = count ? 'Used in ' + count + (count === 1 ? ' career' : ' careers') : '';

    if (item.kind === 'skills') return usage || itemSummary(item, characterName);

    const description = item.kind === 'decks' ? contents(item) : itemSummary(item, characterName);
    return [description, usage].filter(Boolean).join(' / ');
  }

  function selectCategory(id: string) {
    const next = categories.find((item) => item.id === id);
    if (!next) return;

    category = next.id;
    search = '';
    resetList();
  }

  function resetList() {
    expanded = null;
    limit = pageSize;
  }

  function loadMore() {
    limit = Math.min(limit + pageSize, filtered.length);
  }

  function observeMore(node: HTMLElement) {
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) loadMore();
      },
      { rootMargin: '180px' }
    );
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }

  function deckSlots(item: LibraryItem) {
    if (item.kind === 'decks') return item.record.slots;
    if (item.kind === 'umas') return resolveSlot(item.record.deck, library.decks)?.data?.slots;

    return undefined;
  }

  function portrait(item: LibraryItem) {
    if (item.kind !== 'umas') return;
    if (item.record.cardId) return umaPortrait(item.record.cardId);
    return item.record.scenarioId ? scenarioLogo(item.record.scenarioId) : undefined;
  }

  function skillGroup(index: number) {
    const item = filtered[index];
    if (item?.kind !== 'skills') return;

    const previous = filtered[index - 1];
    if (previous?.kind === 'skills' && previous.record.builtIn === item.record.builtIn) return;

    return item.record.builtIn ? 'Built-in lists' : 'My lists';
  }
</script>

<section
  class="library"
  aria-label="Setup library"
  bind:clientWidth={width}
>
  <header>
    <h2>Setup library</h2>
    {#if items.length && !narrow}
      <span class="result-count">{term ? filtered.length + ' / ' : ''}{items.length}</span>
    {/if}
    {#if items.length}
      <div class="filter">
        <TextField
          id={uid + '-search'}
          label="Search library"
          type="search"
          hideLabel
          placeholder={category === 'skills'
            ? 'Search lists or skills'
            : 'Search ' + current?.label.toLowerCase()}
          bind:value={search}
          oninput={resetList}
        />
        <span
          class="sr-only"
          aria-live="polite"
        >
          {filtered.length}
          {filtered.length === 1 ? 'result' : 'results'}
        </span>
      </div>
    {/if}
    {#if onImport}
      <Button
        size="sm"
        variant="secondary"
        icon="download"
        onclick={onImport}
      >
        Import
      </Button>
    {/if}
    {#if category !== 'umas'}
      {@const kind = category}
      <Button
        size="sm"
        onclick={() => onNew(kind)}
      >
        New {current?.singular}
      </Button>
    {/if}
  </header>
  <Tabs
    id={uid}
    label="Setup library"
    items={tabs}
    value={category}
    controls={uid + '-items'}
    variant="underline"
    compact
    onchange={selectCategory}
  />
  <div
    class="results"
    role="tabpanel"
    aria-labelledby={uid + '-' + category}
    id={uid + '-items'}
  >
    {#each filtered.slice(0, limit) as item, index (item.record.id)}
      {@const open = expanded === item.record.id}
      {@const name = itemName(item)}
      {@const image = portrait(item)}
      {@const builtIn = item.kind === 'skills' && item.record.builtIn}
      {@const group = skillGroup(index)}
      {@const active = item.kind === 'umas' && activeId === item.record.id}
      {@const preview = subtitle(item, open)}
      {@const slots = deckSlots(item)}
      {@const names =
        item.kind === 'skills' && !open
          ? previewNames({ list: item.record, catalog, frequency, term })
          : []}
      {#if group}
        <div class="group">
          <h3>{group}</h3>
          {#if !narrow}
            <span class="counts">
              <span>{skillTier.core}</span>
              <span>{skillTier.bonus}</span>
              <span>{skillTier.block}</span>
            </span>
          {/if}
        </div>
      {/if}
      <article class:open>
        <div
          class="row"
          class:career={item.kind === 'umas'}
          class:skills={item.kind === 'skills'}
        >
          <button
            type="button"
            class="summary"
            aria-expanded={open}
            aria-controls={open ? uid + '-details-' + index : undefined}
            aria-label={'Details for ' + name}
            aria-describedby={uid + '-summary-' + index}
            onclick={() => (expanded = open ? null : item.record.id)}
          >
            <span class="arrow">
              <Icon
                name="chevron"
                size={14}
              />
            </span>
            {#if item.kind === 'umas'}
              <span class="portrait">
                {#if image}
                  <img
                    src={image}
                    alt=""
                    width="34"
                    height="34"
                  />
                {:else}
                  <Icon
                    name={item.record.runGoal === 'loop' ? 'lineage' : 'trophy'}
                    size={21}
                  />
                {/if}
              </span>
            {/if}
            <span class="copy">
              <span class="title">
                <strong title={name}>{name}</strong>
                {#if active}
                  <span class="active">Active</span>
                {/if}
              </span>
              <span
                class="subtitle"
                id={uid + '-summary-' + index}
              >
                {#if item.kind === 'umas'}
                  {@const plan = item.record}
                  {@const trainee = plan.cardId ? characterName(plan.cardId) : ''}
                  <span class="run-type">
                    {plan.runGoal === 'loop' ? 'Parent loop' : 'Ace run'}
                  </span>
                  {#if plan.style}<span>{careerStyleLabel(plan.style)}</span>{/if}
                  {#if trainee && !name.toLowerCase().includes(trainee.toLowerCase())}
                    <span>{trainee}</span>
                  {/if}
                {:else if names.length}
                  <SkillListSample
                    {names}
                    {catalog}
                  />
                {:else if item.kind !== 'skills' || open || narrow}
                  <span title={preview}>
                    {preview ||
                      (item.kind === 'schedules'
                        ? 'No races selected'
                        : item.kind === 'parents'
                          ? 'No spark targets selected'
                          : itemSummary(item, characterName))}
                  </span>
                {/if}
              </span>
              {#if item.kind === 'umas'}
                {@const counts = careerCounts(item.record)}
                <span class="career-meta">
                  <span>{scenario(item.record)}</span>
                  {#if counts.skills}<span>
                      <Icon
                        name="book"
                        size={13}
                      />{counts.skills}
                      <span class="sr-only">skills</span>
                    </span>{/if}
                  {#if counts.cards && compact}<span>
                      <Icon
                        name="cards"
                        size={13}
                      />{counts.cards}/6
                      <span class="sr-only">cards</span>
                    </span>{/if}
                  {#if counts.races}<span>
                      <Icon
                        name="calendar"
                        size={13}
                      />{counts.races}
                      <span class="sr-only">races</span>
                    </span>{/if}
                </span>
              {:else if narrow && item.kind === 'skills' && names.length}
                <span class="small-counts">
                  <span>{item.record.core.length} {skillTier.core}</span>
                  <span>{item.record.bonus.length} {skillTier.bonus}</span>
                  {#if item.record.block.length}<span>
                      {item.record.block.length}
                      {skillTier.block}
                    </span>{/if}
                </span>
              {/if}
            </span>
            {#if item.kind === 'skills' && !narrow && !open}
              <span class="counts">
                <span class:zero={item.record.core.length === 0}>
                  {item.record.core.length}
                  <span class="sr-only">core</span>
                </span>
                <span class:zero={item.record.bonus.length === 0}>
                  {item.record.bonus.length}
                  <span class="sr-only">good</span>
                </span>
                <span class:zero={item.record.block.length === 0}>
                  {item.record.block.length}
                  <span class="sr-only">skip</span>
                </span>
              </span>
            {:else if slots && (!compact || item.kind === 'decks') && (!open || item.kind === 'umas') && slots.some((slot) => slot.supportCardId)}
              <span class="thumbs">
                {#each slots as slot, i (i)}
                  <span>
                    {#if slot.supportCardId}
                      <img
                        src={supportCardHalf(slot.supportCardId)}
                        title={deckOptions.supportCardName(slot.supportCardId)}
                        alt=""
                        loading="lazy"
                        width="28"
                        height="28"
                      />
                    {:else}
                      -
                    {/if}
                  </span>
                {/each}
              </span>
            {:else if !compact && !open && (item.kind === 'schedules' || item.kind === 'parents')}
              <span class="total">{itemSummary(item, characterName)}</span>
            {/if}
          </button>

          <div class="actions">
            {#if onShare}
              <IconButton
                size="sm"
                icon="share"
                label={'Share ' + name}
                title={'Share ' + name}
                onclick={() => onShare(item)}
              />
            {/if}
            {#if item.kind === 'umas'}
              {@const plan = item.record}
              {#if onUse}
                <IconButton
                  size="sm"
                  label={open ? 'Edit career' : 'Edit ' + name}
                  title="Edit career"
                  icon="edit"
                  onclick={() => onEdit(item)}
                />
                <IconButton
                  size="sm"
                  label={'Duplicate ' + name}
                  title="Duplicate career"
                  icon="copy"
                  onclick={() => onDuplicate(plan)}
                />
                <Button
                  size="sm"
                  variant={open ? 'primary' : 'secondary'}
                  ariaLabel={'Use ' + name}
                  onclick={() => onUse(plan)}
                >
                  Use
                </Button>
              {:else}
                <IconButton
                  size="sm"
                  label={'Duplicate ' + name}
                  title="Duplicate career"
                  icon="copy"
                  onclick={() => onDuplicate(plan)}
                />
                <Button
                  size="sm"
                  variant={open ? 'primary' : 'secondary'}
                  ariaLabel={open ? 'Edit career' : 'Edit ' + name}
                  onclick={() => onEdit(item)}
                >
                  Edit
                </Button>
              {/if}
            {:else}
              {@const preset = item}
              <IconButton
                size="sm"
                icon={builtIn ? 'copy' : 'edit'}
                label={(builtIn ? 'Copy ' : 'Edit ') + name}
                title={builtIn ? 'Copy to my lists' : 'Edit ' + name}
                onclick={() => onEdit(item)}
              />
              <Button
                size="sm"
                variant={open ? 'primary' : 'secondary'}
                ariaLabel={'Start career with ' + name}
                title={'Start career with ' + name}
                onclick={() => onStart(preset)}
              >
                {compact ? 'Use' : 'Start career'}
              </Button>
            {/if}
          </div>
        </div>
        {#if open}
          <div
            class="details"
            id={uid + '-details-' + index}
          >
            <LibraryDetails
              {item}
              {library}
              {lists}
              {catalog}
              {deckOptions}
            />
            {#if !builtIn}
              <div class="remove">
                <Button
                  size="sm"
                  variant="ghost"
                  icon="trash"
                  ariaLabel="Delete"
                  title={'Delete ' + name}
                  onclick={() => onDelete(item)}
                >
                  Delete {current?.singular}
                </Button>
              </div>
            {/if}
          </div>
        {/if}
      </article>
    {:else}
      {#if search.trim()}
        <p class="empty">No matches for "{search}".</p>
      {:else if category === 'umas'}
        <p class="empty">Save a plan to reuse your trainee, deck and schedule.</p>
      {:else}
        <p class="empty">
          No saved {current?.label.toLowerCase()} yet. Create one to reuse across careers.
        </p>
      {/if}
    {/each}
    {#if limit < filtered.length}
      {#key limit}
        <div use:observeMore>
          <Button
            size="sm"
            variant="ghost"
            onclick={loadMore}
          >
            Show more
          </Button>
        </div>
      {/key}
    {/if}
  </div>
</section>

<style>
  @import './setup-library.css';
</style>
