<script lang="ts">
  import { fuzzyFilter } from '@/lib/fuzzy-search';
  import { skillTier, skillPrioritySummary } from '@/lib/game-data/skills/skill-priorities';
  import { onMount } from 'svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Menu from '@/components/navigation/Menu.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Combobox, { type ComboboxOption } from '@/components/controls/Combobox.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import SelectField, { type SelectOption } from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import SkillPoints from '@/components/game/SkillPoints.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { copyText } from '@/lib/clipboard';
  import { skillIcon, supportCardHalf } from '@/lib/game-assets/art-links';
  import SkillPreview from './SkillPreview.svelte';
  import SkillInspection from './SkillInspection.svelte';
  import {
    skillPointTotal,
    skillSearchKeywords,
    type SkillData
  } from '@/lib/game-data/skills/skills';
  import { virtualScroll, type VirtualRange } from '@/lib/virtual-scroll';
  import SetupPresetField from './library/SetupPresetField.svelte';
  import { skillListLabel } from './run-priorities';
  import { decodeSparkPresetCode } from '../spark-presets';
  import {
    deckSkillCarriers,
    skillChipRarity,
    skillMatchesCategory,
    type DraftDeckSlot,
    type SkillFilterCategory
  } from './career-setup-state';
  import {
    buildSetupCmSelectOptions,
    loadSetupCmSnapshots,
    type SetupCmSnapshotOption
  } from './setup-cm-decks';
  import {
    loadSetupCmSkills,
    skillMatchesFilters,
    type SetupCmSkillDataset
  } from './setup-cm-skills';
  import {
    SETUP_DISTANCES,
    SETUP_STYLES,
    exportSkillListShareCode,
    type SetupDistance,
    type SetupSkillListData,
    type SetupSkillListRecord,
    type SetupStyle
  } from './setup-library';

  type SkillBucket = 'core' | 'bonus' | 'block';
  type SkillView = 'all' | 'picked' | 'deck';
  type RarityFilter = 'all' | 'gold' | 'white';
  type SkillSortKey = 'name' | 'pickPct' | 'winPct' | 'sp';

  interface SkillBrowserRow {
    id: number;
    skill: SkillData;
    pickPct: number;
    winPct: number;
    sp: number;
  }

  interface Props {
    name: string;
    data: SetupSkillListData;
    skillCatalog: ReadonlyMap<number, SkillData> | null;
    deckSlots?: readonly DraftDeckSlot[] | null;
    supportCardHintSkills?: ReadonlyMap<number, number[]> | null;
    supportCardName?: (supportCardId: number) => string;
    isCustomOverride?: boolean;
    skillPresets?: readonly SetupSkillListRecord[];
    activeSkillPresetId?: string | null;
    onSelectSkillPreset?: (presetId: string | null) => void;
    onSaveSkillPreset?: () => void;
    onChange: (updater: (current: SetupSkillListData) => SetupSkillListData) => void;
    onImportCode?: (rawCode: string) => void;
  }

  let {
    name,
    data,
    skillCatalog,
    deckSlots = null,
    supportCardHintSkills = null,
    supportCardName = (id: number) => `Support ${id}`,
    isCustomOverride = false,
    skillPresets = [],
    activeSkillPresetId = null,
    onSelectSkillPreset,
    onSaveSkillPreset,
    onChange,
    onImportCode
  }: Props = $props();

  const uid = $props.id();
  let selectedOpen = $state(false);
  let quickBucket = $state<SkillBucket>('core');
  let quickAnchor = $state<HTMLDivElement>();
  let query = $state('');
  let selectedCmId = $state('all');
  let cmSnapshots = $state.raw<SetupCmSnapshotOption[]>([]);
  let viewFilter = $state<SkillView>('all');
  let rarityFilter = $state<RarityFilter>('all');
  let categoryFilter = $state<SkillFilterCategory>('all');
  let sortKey = $state<SkillSortKey>('pickPct');
  let sortDirection = $state<'ascending' | 'descending'>('descending');
  let filtersOpen = $state(false);
  let virtualRange = $state<VirtualRange>({ start: 0, end: 80 });
  let scrollEl = $state<HTMLDivElement>();
  let cmDataset = $state.raw<SetupCmSkillDataset>({
    metrics: new Map(),
    sourceLabel: 'Loading...',
    source: 'none',
    snapshotCount: 0
  });
  let loadingCm = $state(false);
  let importCode = $state('');
  let importError = $state('');
  let copyStatus = $state<'idle' | 'copied' | 'failed'>('idle');

  const catalogStatus = $derived.by(() => {
    if (!skillCatalog) return 'Loading skills...';
    if (!skillCatalog.size) return 'Skill catalog unavailable.';
    return '';
  });

  const skillPresetOptions = $derived(
    skillPresets.map((item) => ({
      value: item.id,
      label: skillListLabel(item),
      description: skillPrioritySummary({ core: item.core.length, good: item.bonus.length })
    }))
  );

  const priorities = [
    { bucket: 'core', label: skillTier.core },
    { bucket: 'bonus', label: skillTier.bonus },
    { bucket: 'block', label: skillTier.block }
  ] satisfies Array<{ bucket: SkillBucket; label: string }>;

  const QUICK_BUCKET_OPTIONS = priorities.map(({ bucket, label }) => ({
    value: bucket,
    label: 'Add to ' + label
  }));

  const VIEW_SEGMENTS: (Segment & { value: SkillView })[] = [
    { value: 'all', label: 'All' },
    { value: 'picked', label: 'In list' },
    { value: 'deck', label: 'In deck' }
  ];

  const RARITY_FILTERS: (Segment & { value: RarityFilter })[] = [
    { value: 'all', label: 'All' },
    { value: 'gold', label: 'Gold' },
    { value: 'white', label: 'White' }
  ];

  const CATEGORY_FILTERS: (Segment & { value: SkillFilterCategory })[] = [
    { value: 'all', label: 'All' },
    { value: 'speed', label: 'Speed' },
    { value: 'accel', label: 'Accel' },
    { value: 'recovery', label: 'Recovery' }
  ];

  const cmSelectOptions = $derived<SelectOption[]>(buildSetupCmSelectOptions(cmSnapshots));
  const selectedCmSnapshot = $derived(
    selectedCmId === 'all' ? null : (cmSnapshots.find((snap) => snap.id === selectedCmId) ?? null)
  );
  const effectiveDistances = $derived<SetupDistance[]>(
    selectedCmSnapshot?.distance ? [selectedCmSnapshot.distance] : data.distances
  );

  const coreSet = $derived(new Set(data.core));
  const bonusSet = $derived(new Set(data.bonus));
  const blockSet = $derived(new Set(data.block));

  const wantedIds = $derived([...new Set([...data.core, ...data.bonus])]);
  const wantedSp = $derived(
    skillCatalog && wantedIds.length > 0 ? skillPointTotal(skillCatalog, wantedIds) : null
  );
  const coreSp = $derived(
    skillCatalog && data.core.length > 0 ? skillPointTotal(skillCatalog, data.core) : null
  );
  const bonusSp = $derived(
    skillCatalog && data.bonus.length > 0 ? skillPointTotal(skillCatalog, data.bonus) : null
  );

  const tiers = $derived([
    { bucket: 'core', label: skillTier.core, ids: data.core, points: coreSp },
    { bucket: 'bonus', label: skillTier.bonus, ids: data.bonus, points: bonusSp },
    { bucket: 'block', label: skillTier.block, ids: data.block, points: null }
  ]);
  const selectionCount = $derived(data.core.length + data.bonus.length + data.block.length);
  const hasSelection = $derived(selectionCount > 0);

  const hintCarriers = $derived(
    deckSlots ? deckSkillCarriers(deckSlots, supportCardHintSkills) : new Map<number, number[]>()
  );

  const hasDeckHints = $derived(hintCarriers.size > 0);
  const activePopoverFilterCount = $derived(
    Number(rarityFilter !== 'all') + Number(categoryFilter !== 'all') + Number(viewFilter !== 'all')
  );

  const popLabel = $derived(cmDataset.source === 'explorer' ? 'Proc %' : 'Pop %');
  const winLabel = $derived(cmDataset.source === 'explorer' ? 'Win pts' : 'Win %');

  const sortOptions = $derived([
    { id: 'name', label: 'Skill name' },
    { id: 'pickPct', label: popLabel },
    { id: 'winPct', label: winLabel },
    { id: 'sp', label: 'SP' }
  ] satisfies Array<{ id: SkillSortKey; label: string }>);
  const sortItems = $derived(
    sortOptions.map(({ id, label }) => ({
      id,
      label: id === sortKey ? `${label}, ${sortDirection}` : label,
      checked: id === sortKey
    }))
  );

  const quickAddOptions = $derived.by<ComboboxOption[]>(() => {
    if (!skillCatalog) return [];
    const out: ComboboxOption[] = [];
    for (const skill of skillCatalog.values()) {
      if (!skill.name || skill.unique) continue;
      if (
        coreSet.has(skill.skill_id) ||
        bonusSet.has(skill.skill_id) ||
        blockSet.has(skill.skill_id)
      ) {
        continue;
      }
      out.push({
        value: String(skill.skill_id),
        label: skill.name,
        keywords: skillSearchKeywords(skill, skillCatalog),
        image: skillIcon(skill.icon)
      });
    }
    return out.sort((a, b) => a.label.localeCompare(b.label));
  });

  const decodedImportPreview = $derived.by(() => {
    const raw = importCode.trim();
    if (!raw) return null;
    try {
      const decoded = decodeSparkPresetCode(raw);
      return {
        ok: true as const,
        name: decoded.name,
        coreCount: decoded.skill_ids.length,
        bonusCount: decoded.nice_skill_ids.length,
        blockCount: decoded.avoid_skill_ids.length
      };
    } catch (reason: unknown) {
      return {
        ok: false as const,
        message: reason instanceof Error ? reason.message : 'Invalid UMAMOE1 code.'
      };
    }
  });

  const searchedSkills = $derived.by<SkillData[]>(() => {
    if (!skillCatalog) return [];

    const catalog = skillCatalog;
    const listedSkills = [...catalog.values()].filter((skill) => skill.name && !skill.unique);
    return fuzzyFilter(listedSkills, query, (skill) => ({
      label: skill.name,
      keywords: skillSearchKeywords(skill, catalog),
      description: skill.description
    }));
  });

  const browserRows = $derived.by<SkillBrowserRow[]>(() => {
    const out: SkillBrowserRow[] = [];
    for (const skill of searchedSkills) {
      const inList = bucketOf(skill.skill_id) !== null;
      if (viewFilter === 'picked' && !inList) continue;
      if (viewFilter === 'deck' && !hintCarriers.has(skill.skill_id)) continue;
      if (rarityFilter === 'gold' && skill.rarity < 2) continue;
      if (rarityFilter === 'white' && skill.rarity >= 2) continue;
      if (categoryFilter !== 'all' && !skillMatchesCategory(skill, categoryFilter)) continue;
      if (!inList && !skillMatchesFilters(skill, effectiveDistances, data.styles)) continue;
      const metric = cmDataset.metrics.get(skill.skill_id);
      const pickPct = metric ? metric.pickPct : Number.NaN;
      const winPct = metric
        ? cmDataset.source === 'explorer'
          ? (metric.expectedWinPts ?? Number.NaN)
          : metric.winPct
        : Number.NaN;
      out.push({
        id: skill.skill_id,
        skill,
        pickPct,
        winPct,
        sp: skill.baseCost ?? Number.NaN
      });
    }

    const dir = sortDirection === 'ascending' ? 1 : -1;
    const compareNumeric = (a: number, b: number) => {
      const af = Number.isFinite(a);
      const bf = Number.isFinite(b);
      if (!af && !bf) return 0;
      if (!af) return 1;
      if (!bf) return -1;
      return (a - b) * dir;
    };

    out.sort((a, b) => {
      if (sortKey === 'name') {
        return a.skill.name.localeCompare(b.skill.name) * dir;
      }
      if (sortKey === 'winPct') {
        return compareNumeric(a.winPct, b.winPct) || a.skill.name.localeCompare(b.skill.name);
      }
      if (sortKey === 'sp') {
        return compareNumeric(a.sp, b.sp) || a.skill.name.localeCompare(b.skill.name);
      }
      return compareNumeric(a.pickPct, b.pickPct) || a.skill.name.localeCompare(b.skill.name);
    });

    return out;
  });

  function bucketOf(skillId: number): SkillBucket | null {
    if (coreSet.has(skillId)) return 'core';
    if (bonusSet.has(skillId)) return 'bonus';
    if (blockSet.has(skillId)) return 'block';
    return null;
  }

  function setPriority(skillId: number, bucket: SkillBucket | null): void {
    onChange((current) => {
      const next = {
        ...current,
        core: current.core.filter((id) => id !== skillId),
        bonus: current.bonus.filter((id) => id !== skillId),
        block: current.block.filter((id) => id !== skillId)
      };

      if (bucket) next[bucket].push(skillId);
      return next;
    });
  }

  function togglePriority(skillId: number, bucket: SkillBucket) {
    setPriority(skillId, bucketOf(skillId) === bucket ? null : bucket);
  }

  function quickAddSkill(rawValue: string): void {
    const skillId = Number(rawValue);
    if (!Number.isInteger(skillId) || skillId <= 0) return;

    setPriority(skillId, quickBucket);
  }

  function toggleDistance(dist: SetupDistance): void {
    onChange((current) => ({
      ...current,
      distances: current.distances.includes(dist)
        ? current.distances.filter((d) => d !== dist)
        : [...current.distances, dist]
    }));
  }

  function clearDistances(): void {
    onChange((current) => ({ ...current, distances: [] }));
  }

  function toggleStyle(style: SetupStyle): void {
    onChange((current) => ({
      ...current,
      styles: current.styles.includes(style)
        ? current.styles.filter((s) => s !== style)
        : [...current.styles, style]
    }));
  }

  function clearStyles(): void {
    onChange((current) => ({ ...current, styles: [] }));
  }

  function resetLocalFilters(): void {
    query = '';
    viewFilter = 'all';
    rarityFilter = 'all';
    categoryFilter = 'all';
  }

  function clearAllSkills(): void {
    onChange((current) => ({ ...current, core: [], bonus: [], block: [] }));
  }

  async function copyShareCode(): Promise<void> {
    const code = exportSkillListShareCode({
      name,
      core: data.core,
      bonus: data.bonus,
      block: data.block
    });

    copyStatus = (await copyText(code)) ? 'copied' : 'failed';
  }

  function handleImport(): void {
    importError = '';
    if (!importCode.trim() || !onImportCode) return;
    try {
      onImportCode(importCode.trim());
      importCode = '';
    } catch (reason: unknown) {
      importError = reason instanceof Error ? reason.message : 'Could not import code.';
    }
  }

  function toggleSort(key: SkillSortKey): void {
    if (sortKey === key) {
      sortDirection = sortDirection === 'ascending' ? 'descending' : 'ascending';
    } else {
      sortKey = key;
      sortDirection = key === 'name' ? 'ascending' : 'descending';
    }
    scrollEl?.scrollTo({ top: 0 });
  }

  function formatPct(n: number): string {
    if (!Number.isFinite(n)) return '-';
    return `${n >= 10 ? n.toFixed(0) : n.toFixed(1)}%`;
  }

  function formatWin(n: number): string {
    if (!Number.isFinite(n)) return '-';
    if (cmDataset.source === 'explorer') return `+${n.toFixed(1)}`;
    return `${n.toFixed(1)}%`;
  }
  $effect(() => {
    const distances = [...data.distances];
    const styles = [...data.styles];
    const snapId = selectedCmId;
    let cancelled = false;
    loadingCm = true;
    void loadSetupCmSkills(distances, styles, snapId)
      .then((result) => {
        if (!cancelled) cmDataset = result;
      })
      .finally(() => {
        if (!cancelled) loadingCm = false;
      });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    if (copyStatus === 'idle') return;

    const timer = setTimeout(() => (copyStatus = 'idle'), 2400);
    return () => clearTimeout(timer);
  });

  onMount(() => {
    let active = true;

    void loadSetupCmSnapshots().then((list) => {
      if (active) cmSnapshots = list.filter((snap) => snap.hasSkillAnalysis);
    });

    return () => {
      active = false;
    };
  });
</script>

{#snippet tableHeaderCells()}
  <div class="skills-grid-head-group">
    {#each sortOptions as option (option.id)}
      {@const active = sortKey === option.id}
      <button
        type="button"
        class="skills-sort-btn"
        class:skills-sort-btn--num={option.id !== 'name'}
        class:is-active={active}
        aria-label={active
          ? `Sort by ${option.label}, currently ${sortDirection}`
          : `Sort by ${option.label}`}
        onclick={() => toggleSort(option.id)}
      >
        <span>{option.id === 'name' ? 'Skill' : option.label}</span>
        {#if active}
          <span
            class="skills-sort-arrow"
            class:ascending={sortDirection === 'ascending'}
          >
            <Icon
              name="arrow-right"
              size={13}
            />
          </span>
        {:else if option.id === 'name'}
          <Icon
            name="sort"
            size={13}
          />
        {/if}
      </button>
    {/each}
    <span class="skills-head-tier">Priority</span>
    <div class="narrow-sort">
      <Menu
        label="Sort"
        ariaLabel="Sort skills"
        items={sortItems}
        onselect={(id) => {
          const selected = sortOptions.find((option) => option.id === id);
          if (selected) toggleSort(selected.id);
        }}
      />
    </div>
  </div>
{/snippet}

<div class="setup-sheet setup-sheet--step">
  <section class="setup-form-section setup-form-section--step">
    <div class="setup-form-head skill-tools">
      <div
        class="setup-form-head__title quick-skill"
        bind:this={quickAnchor}
      >
        <div class="skills-quick-add">
          <Combobox
            id="skills-quick-add"
            label="Quick add skill"
            hideLabel
            placeholder="Skill name..."
            prefixIcon="add"
            options={quickAddOptions}
            action
            popupAnchor={quickAnchor}
            maxResults={12}
            emptyText={catalogStatus || 'No matching skills.'}
            onchange={quickAddSkill}
          />
        </div>

        <SelectField
          id="skills-quick-bucket"
          label="Add skill to"
          hideLabel
          options={QUICK_BUCKET_OPTIONS}
          value={quickBucket}
          onchange={(next) => {
            if (next === 'core' || next === 'bonus' || next === 'block') quickBucket = next;
          }}
        />
        <InspectPopover label="About skill priorities">
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <div class="priority-help">
            <p>
              <strong>{skillTier.core}</strong>
              skills are your first choices.
              <strong>{skillTier.bonus}</strong>
              skills are useful extras.
              <strong>{skillTier.block}</strong>
              keeps a skill out of your targets.
            </p>
            <p>
              Pick a skill to inspect its cost, effects and activation conditions. Select its
              current priority again to remove it.
            </p>
            <p>
              SP is the base cost of {skillTier.core} and {skillTier.bonus} skills, including prerequisites,
              before hint discounts.
            </p>
          </div>
        </InspectPopover>
      </div>

      <div class="setup-form-head__actions">
        {#if onSelectSkillPreset}
          <div class="cw-inline-preset">
            <SetupPresetField
              id="cw-skill-preset-select"
              label="Skill list preset"
              emptyLabel="Load skill list"
              customLabel="Custom list"
              custom={isCustomOverride}
              presetId={activeSkillPresetId}
              options={skillPresetOptions}
              onselect={onSelectSkillPreset}
            />
          </div>
          {#if onSaveSkillPreset && hasSelection}
            <Button
              variant="ghost"
              size="sm"
              ariaLabel="Save skill list"
              title="Save skill list"
              onclick={onSaveSkillPreset}
            >
              <span class="save-symbol">
                <Icon
                  name="save"
                  size={14}
                />
              </span>
              <span class="action-context">Save list</span>
            </Button>
          {/if}
        {/if}
        <div class="setup-popover-wrap">
          <InspectPopover
            label="Import or share skill list"
            align="end"
          >
            {#snippet trigger()}
              <span class="setup-popover-trigger">
                <Icon
                  name="share"
                  size={13}
                />
                <span>Share</span>
              </span>
            {/snippet}
            {#snippet children()}
              <div class="setup-popover-panel">
                <header><h4>Share or import code</h4></header>
                <div class="setup-popover-group">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="copy"
                    onclick={copyShareCode}
                  >
                    {copyStatus === 'copied' ? 'Copied UMAMOE1 code' : 'Copy share code'}
                  </Button>
                </div>
                {#if copyStatus === 'failed'}
                  <span
                    class="setup-code-invalid"
                    role="alert"
                  >
                    Could not copy the code. Check clipboard access.
                  </span>
                {/if}
                {#if onImportCode}
                  <div class="setup-popover-group">
                    <TextField
                      id="skills-import-code"
                      label="Import UMAMOE1 code"
                      placeholder="Paste UMAMOE1.... code"
                      bind:value={importCode}
                    />
                    {#if decodedImportPreview}
                      {#if decodedImportPreview.ok}
                        <div class="setup-code-preview">
                          <strong>{decodedImportPreview.name}</strong>
                          <span class="setup-sheet__meta-text">
                            {skillPrioritySummary({
                              core: decodedImportPreview.coreCount,
                              good: decodedImportPreview.bonusCount,
                              skip: decodedImportPreview.blockCount
                            })}
                          </span>
                        </div>
                      {:else}
                        <span class="setup-code-invalid">{decodedImportPreview.message}</span>
                      {/if}
                    {/if}
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!importCode.trim() || decodedImportPreview?.ok === false}
                      onclick={handleImport}
                    >
                      Import code
                    </Button>
                    {#if importError}
                      <Banner
                        title={importError}
                        tone="danger"
                        reportable={false}
                      />
                    {/if}
                  </div>
                {/if}
              </div>
            {/snippet}
          </InspectPopover>
        </div>

        {#if hasSelection}
          <Button
            variant="ghost"
            size="sm"
            ariaLabel="Clear skill priorities"
            onclick={clearAllSkills}
          >
            Clear
          </Button>
        {/if}
      </div>
    </div>

    {#if hasSelection}
      <Disclosure
        id={uid + '-selected'}
        title="Selected skills by priority"
        bind:open={selectedOpen}
        compact
      >
        {#snippet heading()}
          <span class="priority-counts">
            {#if selectedOpen}
              <strong>{selectionCount} {selectionCount === 1 ? 'pick' : 'picks'}</strong>
            {:else}
              {#each tiers as tier (tier.label)}
                <span class="count">
                  <span class={'tier-dot tier-dot--' + tier.bucket}></span>
                  {tier.label}
                  <strong>{tier.ids.length}</strong>
                </span>
              {/each}
            {/if}
            {#if wantedSp !== null}
              <SkillPoints value={wantedSp} />
            {/if}
            <span class="list-toggle">
              {selectedOpen ? 'Hide' : 'Show'}
              <span class="list-context">picks</span>
            </span>
          </span>
        {/snippet}
        <div
          class="selected-priorities"
          aria-label="Selected skills by priority"
        >
          {#each tiers as tier (tier.label)}
            {#if tier.ids.length}
              <SkillPreview
                label={tier.label}
                ids={tier.ids}
                points={tier.points}
                catalog={skillCatalog}
                onremove={(id) => setPriority(id, null)}
              />
            {/if}
          {/each}
        </div>
      </Disclosure>
    {:else}
      <p class="priority-guide">
        Pick {skillTier.core} for must-have skills, {skillTier.bonus} for extras or {skillTier.block}
        to exclude a skill.
      </p>
    {/if}
  </section>

  <section class="setup-form-section">
    <div class="skills-filter-bar">
      <div class="setup-form-head">
        <div class="setup-form-head__title">
          <h3>Browse skills</h3>
          <span class="setup-sheet__meta-text result-count">
            {loadingCm && cmDataset.metrics.size === 0
              ? 'Loading...'
              : `${browserRows.length} skills`}
          </span>
        </div>
        <div
          class="setup-popover-wrap setup-popover-wrap--filters"
          class:is-active={filtersOpen || activePopoverFilterCount > 0}
        >
          <InspectPopover
            label="Skill filters"
            align="end"
            onopenchange={(open) => (filtersOpen = open)}
          >
            {#snippet trigger()}
              <span class="setup-popover-trigger">
                <Icon
                  name="filter"
                  size={13}
                />
                <span class="filter-label">Filters</span>
                {#if activePopoverFilterCount > 0}
                  <span class="setup-popover-badge">{activePopoverFilterCount}</span>
                {/if}
                <Icon
                  name="chevron"
                  size={12}
                />
              </span>
            {/snippet}
            {#snippet children()}
              <div class="setup-popover-panel setup-popover-panel--filters">
                <header><h4>Skill filters</h4></header>
                <div class="setup-popover-group">
                  <span class="setup-popover-label">Rarity</span>
                  <SegmentedControl
                    compact
                    label="Skill rarity"
                    options={RARITY_FILTERS}
                    value={rarityFilter}
                    onchange={(next) =>
                      (rarityFilter =
                        RARITY_FILTERS.find((option) => option.value === next)?.value ?? 'all')}
                  />
                </div>
                <div class="setup-popover-group">
                  <span class="setup-popover-label">Effect</span>
                  <SegmentedControl
                    compact
                    label="Skill effect type"
                    options={CATEGORY_FILTERS}
                    value={categoryFilter}
                    onchange={(next) =>
                      (categoryFilter =
                        CATEGORY_FILTERS.find((option) => option.value === next)?.value ?? 'all')}
                  />
                </div>
                <div class="setup-popover-group">
                  <span class="setup-popover-label">Scope</span>
                  <SegmentedControl
                    compact
                    label="Skill view"
                    options={hasDeckHints ? VIEW_SEGMENTS : VIEW_SEGMENTS.slice(0, 2)}
                    value={viewFilter}
                    onchange={(next) =>
                      (viewFilter =
                        VIEW_SEGMENTS.find((option) => option.value === next)?.value ?? 'all')}
                  />
                </div>
                <footer>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={activePopoverFilterCount === 0 && !query.trim()}
                    onclick={resetLocalFilters}
                  >
                    Reset filters
                  </Button>
                </footer>
              </div>
            {/snippet}
          </InspectPopover>
        </div>
      </div>

      <div class="skills-filter-bar__primary">
        <div class="filter-toolbar__search">
          <TextField
            id="skills-cm-search"
            label="Search skills"
            hideLabel
            type="search"
            prefixIcon="search"
            placeholder="Search skills..."
            bind:value={query}
          />
        </div>

        {#if cmSelectOptions.length > 1}
          <div class="setup-cm-select skills-cm-select">
            <SelectField
              id="skills-cm-select"
              label="Champions Meeting"
              hideLabel
              options={cmSelectOptions}
              value={selectedCmId}
              onchange={(next) => (selectedCmId = next || 'all')}
            />
          </div>
        {/if}
      </div>

      <div class="skills-filter-bar__controls">
        {#if selectedCmId === 'all'}
          <div
            class="type-toggle-group"
            role="group"
            aria-label="Filter skills by distance"
          >
            <button
              type="button"
              class="type-toggle-btn"
              class:is-selected={data.distances.length === 0}
              aria-pressed={data.distances.length === 0}
              onclick={clearDistances}
            >
              All
            </button>
            {#each SETUP_DISTANCES as dist (dist.id)}
              <button
                type="button"
                class="type-toggle-btn"
                class:is-selected={data.distances.includes(dist.id)}
                aria-pressed={data.distances.includes(dist.id)}
                onclick={() => toggleDistance(dist.id)}
              >
                {dist.id === 'sprint' ? 'Spr' : dist.short}
              </button>
            {/each}
          </div>
        {/if}

        <div
          class="type-toggle-group"
          role="group"
          aria-label="Filter skills by running style"
        >
          <button
            type="button"
            class="type-toggle-btn"
            class:is-selected={data.styles.length === 0}
            aria-pressed={data.styles.length === 0}
            onclick={clearStyles}
          >
            All
          </button>
          {#each SETUP_STYLES as style (style.id)}
            <button
              type="button"
              class="type-toggle-btn"
              class:is-selected={data.styles.includes(style.id)}
              aria-pressed={data.styles.includes(style.id)}
              onclick={() => toggleStyle(style.id)}
            >
              {style.short}
            </button>
          {/each}
        </div>
      </div>
    </div>

    <div
      id={uid + '-browser'}
      class="skills-table-wrap"
      role="region"
      aria-label="Browse skills"
    >
      <div
        class="skills-grid-scroll"
        bind:this={scrollEl}
      >
        <div class="skills-grid-head">
          {@render tableHeaderCells()}
          <div class="skills-grid-head-second">
            {@render tableHeaderCells()}
          </div>
        </div>

        {#if browserRows.length > 0}
          <div
            class="skills-grid-body"
            use:virtualScroll={{
              items: browserRows,
              key: (row) => row.id,
              root: 'closest',
              estimate: 27,
              onrange: (range) => (virtualRange = range)
            }}
          >
            {#each browserRows.slice(virtualRange.start, virtualRange.end) as row, idx (row.id)}
              {@const globalIndex = virtualRange.start + idx}
              {@const currentBucket = bucketOf(row.id)}
              {@const carriers = hintCarriers.get(row.id) ?? []}
              <div
                data-virtual-index={globalIndex}
                class="skills-grid-row"
                class:is-col-right={globalIndex % 2 === 1}
                class:in-list={currentBucket !== null}
              >
                <div class="skills-table-name">
                  <InspectPopover
                    label={`Inspect ${row.skill.name}`}
                    align="start"
                  >
                    {#snippet trigger()}
                      <span class="setup-skill-chip-cell">
                        <SkillChip
                          name={row.skill.name}
                          icon={skillIcon(row.skill.icon)}
                          rarity={skillChipRarity(row.skill)}
                          compact
                          fill
                        />

                        <Icon
                          name="info"
                          size={13}
                        />
                      </span>
                    {/snippet}
                    {#snippet children()}
                      <SkillInspection
                        skill={row.skill}
                        catalog={skillCatalog}
                      >
                        {#snippet metrics()}
                          {#if Number.isFinite(row.pickPct) || Number.isFinite(row.winPct)}
                            <dl class="skill-metrics">
                              {#if Number.isFinite(row.pickPct)}
                                <div>
                                  <dt>{popLabel}</dt>
                                  <dd>{formatPct(row.pickPct)}</dd>
                                </div>
                              {/if}
                              {#if Number.isFinite(row.winPct)}
                                <div>
                                  <dt>{winLabel}</dt>
                                  <dd>{formatWin(row.winPct)}</dd>
                                </div>
                              {/if}
                            </dl>
                          {/if}
                        {/snippet}
                        {#if carriers.length > 0}
                          <div class="setup-inspect-section">
                            <span class="setup-inspect-section__label">Hinted in linked deck</span>
                            <div class="recipe-deck-strip">
                              {#each carriers as cardId (cardId)}
                                <span class="recipe-deck-pill">
                                  <img
                                    class="recipe-deck-pill__art"
                                    src={supportCardHalf(cardId)}
                                    alt=""
                                    width="18"
                                    height="18"
                                  />
                                  <span>{supportCardName(cardId)}</span>
                                </span>
                              {/each}
                            </div>
                          </div>
                        {/if}
                        <div class="setup-inspect-actions">
                          <Button
                            variant={currentBucket === 'core' ? 'primary' : 'secondary'}
                            size="sm"
                            onclick={() => togglePriority(row.id, 'core')}
                          >
                            {skillTier.core}
                          </Button>
                          <Button
                            variant={currentBucket === 'bonus' ? 'primary' : 'secondary'}
                            size="sm"
                            onclick={() => togglePriority(row.id, 'bonus')}
                          >
                            {skillTier.bonus}
                          </Button>
                          <Button
                            variant={currentBucket === 'block' ? 'danger' : 'secondary'}
                            size="sm"
                            onclick={() => togglePriority(row.id, 'block')}
                          >
                            {skillTier.block}
                          </Button>
                        </div>
                      </SkillInspection>
                    {/snippet}
                  </InspectPopover>
                  {#if carriers.length > 0}
                    <span
                      class="skill-carriers"
                      title={`Hinted by ${carriers.map((id) => supportCardName(id)).join(', ')}`}
                    >
                      {#each carriers.slice(0, 3) as cardId (cardId)}
                        <img
                          src={supportCardHalf(cardId)}
                          alt=""
                          width="24"
                          height="24"
                          loading="lazy"
                        />
                      {/each}
                    </span>
                  {/if}
                </div>

                <span class="skills-pop-cell">
                  <span class="skills-table-num">{formatPct(row.pickPct)}</span>
                  {#if Number.isFinite(row.pickPct) && row.pickPct > 0}
                    <span
                      class="skills-pop-bar"
                      aria-hidden="true"
                    >
                      <span style:width={`${Math.min(100, row.pickPct)}%`}></span>
                    </span>
                  {/if}
                </span>
                <span class="skills-table-num">{formatWin(row.winPct)}</span>
                <span class="skills-table-num skills-sp">
                  {Number.isFinite(row.sp) ? row.sp : '-'}
                </span>

                <div
                  class="skill-tier-seg"
                  role="group"
                  aria-label={`Priority for ${row.skill.name}`}
                >
                  {#each priorities as priority (priority.bucket)}
                    <Button
                      variant={currentBucket === priority.bucket ? 'primary' : 'secondary'}
                      size="sm"
                      ariaPressed={currentBucket === priority.bucket}
                      onclick={() => togglePriority(row.id, priority.bucket)}
                    >
                      {priority.label}
                    </Button>
                  {/each}
                </div>
              </div>
            {/each}
          </div>
        {:else}
          <p class="skills-grid-empty">
            {catalogStatus || 'No skills match these filters.'}
            {#if !catalogStatus && (query.trim() || activePopoverFilterCount)}
              <Button
                variant="ghost"
                size="sm"
                onclick={resetLocalFilters}
              >
                Clear search and filters
              </Button>
            {/if}
          </p>
        {/if}
      </div>
    </div>
  </section>
</div>

<style>
  @import './setup-skills-editor.css';
</style>
