<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import SkillPoints from '@/components/game/SkillPoints.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { skillIcon, supportCardHalf } from '@/lib/game-assets/art-links';
  import {
    skillPointTotal,
    skillSearchKeywords,
    type SkillData
  } from '@/lib/game-data/skills/skills';
  import { CAREER_PLAN_NAME_MAX_LENGTH } from '../career-plan-repository';
  import {
    deckSkillHintCarriers,
    skillChipRarity,
    type DraftDeckSlot
  } from './career-setup-state';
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
    type SetupStyle
  } from './setup-library';

  type SkillBucket = 'core' | 'bonus' | 'block';

  interface Props {
    name: string;
    data: SetupSkillListData;
    builtIn?: boolean;
    skillCatalog: ReadonlyMap<number, SkillData> | null;
    deckSlots?: readonly DraftDeckSlot[] | null;
    supportCardHintSkills?: ReadonlyMap<number, number[]> | null;
    supportCardName?: (supportCardId: number) => string;
    usageCount?: number;
    isArmed?: boolean;
    isCustomOverride?: boolean;
    onRename?: (name: string) => void;
    onChange?: (updater: (current: SetupSkillListData) => SetupSkillListData) => void;
    onArmForCareer?: () => void;
    onDuplicate?: () => void;
    onDelete?: () => void;
    onPromoteToReusable?: () => void;
    onImportCode?: (rawCode: string) => void;
  }

  let {
    name,
    data,
    builtIn = false,
    skillCatalog,
    deckSlots = null,
    supportCardHintSkills = null,
    supportCardName = (id: number) => `Support ${id}`,
    usageCount = 0,
    isArmed = false,
    isCustomOverride = false,
    onRename,
    onChange,
    onArmForCareer,
    onDuplicate,
    onDelete,
    onPromoteToReusable,
    onImportCode
  }: Props = $props();

  const VIEW_SEGMENTS: Segment[] = [
    { value: 'all', label: 'All' },
    { value: 'picked', label: 'In list' },
    { value: 'deck', label: 'In deck' }
  ];

  let query = $state('');
  let viewFilter = $state<'all' | 'picked' | 'deck'>('all');
  let sortKey = $state('pickPct');
  let sortDirection = $state<'ascending' | 'descending'>('descending');
  let cmDataset = $state.raw<SetupCmSkillDataset>({
    metrics: new Map(),
    sourceLabel: 'Loading CM data...',
    source: 'none',
    snapshotCount: 0
  });
  let loadingCm = $state(false);
  let importCode = $state('');
  let importError = $state('');
  let copiedCode = $state(false);

  const coreSet = $derived(new Set(data.core));
  const bonusSet = $derived(new Set(data.bonus));
  const blockSet = $derived(new Set(data.block));

  const wantedIds = $derived([...new Set([...data.core, ...data.bonus])]);
  const wantedSp = $derived(
    skillCatalog && wantedIds.length > 0 ? skillPointTotal(skillCatalog, wantedIds) : null
  );

  const hintCarriers = $derived(
    deckSlots ? deckSkillHintCarriers(deckSlots, supportCardHintSkills) : new Map<number, number[]>()
  );

  const hasDeckHints = $derived(hintCarriers.size > 0);

  $effect(() => {
    const distances = [...data.distances];
    const styles = [...data.styles];
    let cancelled = false;
    loadingCm = true;
    void loadSetupCmSkills(distances, styles)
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

  function bucketOf(skillId: number): SkillBucket | null {
    if (coreSet.has(skillId)) return 'core';
    if (bonusSet.has(skillId)) return 'bonus';
    if (blockSet.has(skillId)) return 'block';
    return null;
  }

  function setBucket(skillId: number, bucket: SkillBucket): void {
    if (builtIn || !onChange) return;
    const currentBucket = bucketOf(skillId);
    onChange((current) => {
      const next: SetupSkillListData = {
        ...current,
        core: current.core.filter((id) => id !== skillId),
        bonus: current.bonus.filter((id) => id !== skillId),
        block: current.block.filter((id) => id !== skillId)
      };
      if (currentBucket !== bucket) {
        next[bucket] = [...next[bucket], skillId];
      }
      return next;
    });
  }

  function removeSkill(skillId: number): void {
    if (builtIn || !onChange) return;
    onChange((current) => ({
      ...current,
      core: current.core.filter((id) => id !== skillId),
      bonus: current.bonus.filter((id) => id !== skillId),
      block: current.block.filter((id) => id !== skillId)
    }));
  }

  function toggleDistance(dist: SetupDistance): void {
    if (builtIn || !onChange) return;
    onChange((current) => ({
      ...current,
      distances: current.distances.includes(dist)
        ? current.distances.filter((d) => d !== dist)
        : [...current.distances, dist]
    }));
  }

  function clearDistances(): void {
    if (builtIn || !onChange) return;
    onChange((current) => ({ ...current, distances: [] }));
  }

  function toggleStyle(style: SetupStyle): void {
    if (builtIn || !onChange) return;
    onChange((current) => ({
      ...current,
      styles: current.styles.includes(style)
        ? current.styles.filter((s) => s !== style)
        : [...current.styles, style]
    }));
  }

  function clearStyles(): void {
    if (builtIn || !onChange) return;
    onChange((current) => ({ ...current, styles: [] }));
  }

  function clearAllSkills(): void {
    if (builtIn || !onChange) return;
    onChange((current) => ({ ...current, core: [], bonus: [], block: [] }));
  }

  function copyShareCode(): void {
    const code = exportSkillListShareCode({
      name,
      core: data.core,
      bonus: data.bonus,
      block: data.block
    });
    void navigator.clipboard
      ?.writeText(code)
      .then(() => {
        copiedCode = true;
        setTimeout(() => {
          copiedCode = false;
        }, 1800);
      })
      .catch(() => undefined);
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

  const tableColumns = $derived<TableColumn[]>([
    { key: 'name', label: 'Skill', priority: 'primary' },
    {
      key: 'pickPct',
      label: cmDataset.source === 'explorer' ? 'Proc %' : 'Pick %',
      short: 'Pick',
      numeric: true
    },
    {
      key: 'winPct',
      label: cmDataset.source === 'explorer' ? 'Win pts' : 'Win %',
      short: 'Win',
      numeric: true
    },
    { key: 'sp', label: 'SP', short: 'SP', numeric: true },
    { key: 'bucket', label: 'List', sortable: false }
  ]);

  const tableRows = $derived.by(() => {
    if (!skillCatalog) return [];
    const search = query.trim().toLowerCase();
    const out: Record<string, string | number>[] = [];
    for (const skill of skillCatalog.values()) {
      if (!skill.name || skill.unique) continue;
      const inList = bucketOf(skill.skill_id) !== null;
      if (viewFilter === 'picked' && !inList) continue;
      if (viewFilter === 'deck' && !hintCarriers.has(skill.skill_id)) continue;
      if (!inList && !skillMatchesFilters(skill, data.distances, data.styles)) continue;
      if (search) {
        const hay = `${skill.name} ${skillSearchKeywords(skill, skillCatalog)}`.toLowerCase();
        if (!hay.includes(search)) continue;
      }
      const metric = cmDataset.metrics.get(skill.skill_id);
      const pickPct = metric ? metric.pickPct : Number.NaN;
      const winPct = metric
        ? cmDataset.source === 'explorer'
          ? (metric.expectedWinPts ?? Number.NaN)
          : metric.winPct
        : Number.NaN;
      out.push({
        id: skill.skill_id,
        name: skill.name,
        pickPct,
        winPct,
        sp: skill.baseCost ?? Number.NaN,
        players: metric?.players ?? 0,
        bucket: bucketOf(skill.skill_id) ?? ''
      });
    }
    return out;
  });

  function formatPct(raw: string | number | undefined): string {
    const n = Number(raw);
    if (!Number.isFinite(n)) return '-';
    return `${n >= 10 ? n.toFixed(0) : n.toFixed(1)}%`;
  }

  function formatWin(raw: string | number | undefined): string {
    const n = Number(raw);
    if (!Number.isFinite(n)) return '-';
    if (cmDataset.source === 'explorer') return `+${n.toFixed(1)}`;
    return `${n.toFixed(1)}%`;
  }
</script>

<div class="setup-sheet">
  <div class="setup-sheet__head">
    <div class="setup-sheet__identity">
      <div class="setup-sheet__name-field">
        <TextField
          id="skill-list-name"
          label="Skill list name"
          hideLabel
          maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
          placeholder="Skill list name"
          disabled={builtIn}
          value={name}
          oninput={(event) => onRename?.((event.currentTarget as HTMLInputElement).value)}
        />
      </div>
      {#if builtIn}
        <Badge tone="neutral">Built-in</Badge>
      {:else if isCustomOverride}
        <Badge tone="warning">Uma override</Badge>
      {:else if usageCount > 0}
        <Badge tone="neutral">
          Used by {usageCount} {usageCount === 1 ? 'Uma' : 'Umas'}
        </Badge>
      {/if}
      {#if wantedSp !== null}
        <SkillPoints value={wantedSp} />
      {/if}
    </div>

    <div class="setup-sheet__head-actions">
      {#if builtIn && onDuplicate}
        <Button
          variant="secondary"
          size="sm"
          onclick={onDuplicate}
        >
          Duplicate to edit
        </Button>
      {/if}
      {#if isCustomOverride && onPromoteToReusable}
        <Button
          variant="secondary"
          size="sm"
          onclick={onPromoteToReusable}
        >
          Save as reusable
        </Button>
      {/if}
      {#if onArmForCareer}
        <Button
          variant={isArmed ? 'secondary' : 'primary'}
          size="sm"
          onclick={onArmForCareer}
        >
          {#if isArmed}
            <span
              class="setup-binder__active-dot"
              aria-hidden="true"
            ></span>
            Active in Career
          {:else}
            Use in Career
          {/if}
        </Button>
      {/if}
    </div>
  </div>

  {#if data.core.length > 0 || data.bonus.length > 0 || data.block.length > 0}
    <section class="setup-sheet__section">
      <div class="setup-sheet__section-head">
        <div class="setup-sheet__section-title">
          <h3>Selected Skills</h3>
          <span class="setup-sheet__meta-text">
            Core {data.core.length}, Bonus {data.bonus.length}, Block {data.block.length}
          </span>
        </div>
        {#if !builtIn}
          <Button
            variant="ghost"
            size="sm"
            onclick={clearAllSkills}
          >
            Clear list
          </Button>
        {/if}
      </div>

      <table
        class="skills-summary-table"
        aria-label="Selected skills by priority"
      >
        <tbody>
          {#if data.core.length > 0}
            <tr>
              <th scope="row">Core ({data.core.length})</th>
              <td>
                <div class="recipe-chips">
                  {#each data.core as skillId (skillId)}
                    {@const skill = skillCatalog?.get(skillId)}
                    <SkillChip
                      name={skill?.name ?? `Skill ${skillId}`}
                      icon={skillIcon(skill?.icon)}
                      rarity={skillChipRarity(skill)}
                      compact
                      onremove={builtIn ? undefined : () => removeSkill(skillId)}
                    />
                  {/each}
                </div>
              </td>
            </tr>
          {/if}
          {#if data.bonus.length > 0}
            <tr>
              <th scope="row">Bonus ({data.bonus.length})</th>
              <td>
                <div class="recipe-chips">
                  {#each data.bonus as skillId (skillId)}
                    {@const skill = skillCatalog?.get(skillId)}
                    <SkillChip
                      name={skill?.name ?? `Skill ${skillId}`}
                      icon={skillIcon(skill?.icon)}
                      rarity={skillChipRarity(skill)}
                      compact
                      onremove={builtIn ? undefined : () => removeSkill(skillId)}
                    />
                  {/each}
                </div>
              </td>
            </tr>
          {/if}
          {#if data.block.length > 0}
            <tr>
              <th scope="row">Block ({data.block.length})</th>
              <td>
                <div class="recipe-chips">
                  {#each data.block as skillId (skillId)}
                    {@const skill = skillCatalog?.get(skillId)}
                    <SkillChip
                      name={skill?.name ?? `Skill ${skillId}`}
                      icon={skillIcon(skill?.icon)}
                      rarity="normal"
                      compact
                      onremove={builtIn ? undefined : () => removeSkill(skillId)}
                    />
                  {/each}
                </div>
              </td>
            </tr>
          {/if}
        </tbody>
      </table>
    </section>
  {/if}

  <section class="setup-sheet__section">
    <div class="skills-filter-rows">
      <div class="skills-filter-row">
        <div class="skills-filter-group">
          <span class="skills-filter-label">Distance</span>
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
              disabled={builtIn}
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
                disabled={builtIn}
                onclick={() => toggleDistance(dist.id)}
              >
                {dist.short}
              </button>
            {/each}
          </div>
        </div>

        <div class="skills-filter-group">
          <span class="skills-filter-label">Style</span>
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
              disabled={builtIn}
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
                disabled={builtIn}
                onclick={() => toggleStyle(style.id)}
              >
                {style.short}
              </button>
            {/each}
          </div>
        </div>
      </div>

      <div class="filter-toolbar">
        <div class="filter-toolbar__search">
          <TextField
            id="skills-cm-search"
            label="Search skills"
            hideLabel
            type="search"
            prefixIcon="search"
            placeholder="Filter skills by name"
            bind:value={query}
          />
        </div>

        <SegmentedControl
          compact
          label="Skill view"
          options={hasDeckHints ? VIEW_SEGMENTS : VIEW_SEGMENTS.slice(0, 2)}
          value={viewFilter}
          onchange={(next) => (viewFilter = next as 'all' | 'picked' | 'deck')}
        />

        <span class="setup-sheet__meta-text">
          {loadingCm ? 'Loading CM data...' : cmDataset.sourceLabel}
        </span>
      </div>
    </div>

    <DataTable
      plain
      compact
      caption="CM-ranked skills"
      maxHeight={460}
      bind:sortKey
      bind:sortDirection
      columns={tableColumns}
      rows={tableRows}
      emptyMessage={skillCatalog ? 'No skills match these filters.' : 'Loading skills...'}
    >
      {#snippet cell(row, column)}
        {@const skillId = Number(row.id)}
        {@const skill = skillCatalog?.get(skillId)}
        {@const carriers = hintCarriers.get(skillId) ?? []}
        {@const currentBucket = bucketOf(skillId)}
        {#if column.key === 'name'}
          <div class="skill-cell-wrap">
            <SkillChip
              name={skill?.name ?? String(row.name)}
              icon={skillIcon(skill?.icon)}
              rarity={skillChipRarity(skill)}
              compact
            />
            {#if carriers.length > 0}
              <span
                class="skill-carriers"
                title={`Hinted by ${carriers.map((id) => supportCardName(id)).join(', ')}`}
              >
                {#each carriers.slice(0, 2) as cardId (cardId)}
                  <img
                    src={supportCardHalf(cardId)}
                    alt=""
                    width="18"
                    height="18"
                    loading="lazy"
                  />
                {/each}
              </span>
            {/if}
          </div>
        {:else if column.key === 'pickPct'}
          {formatPct(row.pickPct)}
        {:else if column.key === 'winPct'}
          {formatWin(row.winPct)}
        {:else if column.key === 'sp'}
          {Number.isFinite(Number(row.sp)) ? Number(row.sp) : '-'}
        {:else if column.key === 'bucket'}
          <div
            class="skill-tier-toggle"
            role="group"
            aria-label={`Assign ${row.name}`}
          >
            <button
              type="button"
              class="skill-tier-btn"
              class:is-core={currentBucket === 'core'}
              aria-pressed={currentBucket === 'core'}
              disabled={builtIn}
              onclick={() => setBucket(skillId, 'core')}
            >
              Core
            </button>
            <button
              type="button"
              class="skill-tier-btn"
              class:is-bonus={currentBucket === 'bonus'}
              aria-pressed={currentBucket === 'bonus'}
              disabled={builtIn}
              onclick={() => setBucket(skillId, 'bonus')}
            >
              Bonus
            </button>
            <button
              type="button"
              class="skill-tier-btn"
              class:is-block={currentBucket === 'block'}
              aria-pressed={currentBucket === 'block'}
              disabled={builtIn}
              onclick={() => setBucket(skillId, 'block')}
            >
              Block
            </button>
          </div>
        {/if}
      {/snippet}
    </DataTable>
  </section>

  <section class="setup-sheet__section">
    <Disclosure
      id="skills-share-code"
      title="Share / Import Code"
      description="Copy or import a UMAMOE1 skill list code"
    >
      <div class="setup-code-row">
        <Button
          variant="secondary"
          size="sm"
          onclick={copyShareCode}
        >
          {copiedCode ? 'Copied UMAMOE1 code' : 'Copy UMAMOE1 code'}
        </Button>
        {#if onImportCode}
          <div class="setup-code-input">
            <TextField
              id="skills-import-code"
              label="Import code"
              hideLabel
              placeholder="Paste UMAMOE1... code"
              bind:value={importCode}
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={!importCode.trim()}
            onclick={handleImport}
          >
            Import as new list
          </Button>
        {/if}
      </div>
      {#if importError}
        <Banner
          title={importError}
          tone="danger"
          reportable={false}
        />
      {/if}
    </Disclosure>
  </section>

  {#if !isCustomOverride}
    <div class="setup-sheet__foot">
      <span class="setup-sheet__foot-left">
        {builtIn ? 'Built-in Career Helper preset' : 'Synced live with Career Helper'}
      </span>
      <div class="setup-sheet__foot-actions">
        {#if onDuplicate}
          <Button
            variant="ghost"
            size="sm"
            onclick={onDuplicate}
          >
            Duplicate
          </Button>
        {/if}
        {#if !builtIn && onDelete}
          <Button
            variant="ghost"
            size="sm"
            onclick={onDelete}
          >
            Delete
          </Button>
        {/if}
      </div>
    </div>
  {/if}
</div>
