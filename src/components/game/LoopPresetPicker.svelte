<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { copyText } from '@/lib/clipboard';
  import {
    decodeSparkPresetCode,
    encodeSparkPresetCode,
    GENERAL_SPARK_PRESET,
    type SparkSkillPreset
  } from '@/pages/companion/career/spark-presets';

  interface Props {
    builtInPresets: readonly SparkSkillPreset[];
    userPresets: readonly SparkSkillPreset[];
    activePreset: SparkSkillPreset;
    label?: string;
    showGeneral?: boolean;
    compact?: boolean;
    popoverAlign?: 'start' | 'end';
    onselect: (presetId: string) => void;
    onimport: (preset: SparkSkillPreset) => void;
    ondelete: (presetId: string) => void;
    onexportpreset?: () => SparkSkillPreset;
  }

  let {
    builtInPresets,
    userPresets,
    activePreset,
    label = 'Switch looping skill list',
    showGeneral = true,
    compact = false,
    popoverAlign = 'end',
    onselect,
    onimport,
    ondelete,
    onexportpreset
  }: Props = $props();

  let popoverOpen = $state(false);
  let filterQuery = $state('');
  let groupFilter = $state<'all' | 'loop' | 'ladder' | 'user'>('all');
  let importCodeInput = $state('');
  let importError = $state('');
  let copyFeedback = $state('');

  const loopBuiltIns = $derived(builtInPresets.filter((p) => p.group === 'loop'));
  const ladderBuiltIns = $derived(builtInPresets.filter((p) => p.group === 'ladder'));

  const groupOptions = $derived([
    { value: 'all', label: 'All' },
    { value: 'loop', label: 'Loop' },
    { value: 'ladder', label: 'Generics' },
    ...(userPresets.length > 0 ? [{ value: 'user', label: 'Custom' }] : [])
  ]);

  const normalizedQuery = $derived(filterQuery.trim().toLowerCase());

  function matchesSearch(preset: SparkSkillPreset): boolean {
    if (!normalizedQuery) return true;
    return `${preset.name} ${preset.group}`.toLowerCase().includes(normalizedQuery);
  }

  const showGeneralOption = $derived(
    showGeneral && groupFilter === 'all' && matchesSearch(GENERAL_SPARK_PRESET)
  );
  const filteredLoopPresets = $derived(
    groupFilter === 'all' || groupFilter === 'loop' ? loopBuiltIns.filter(matchesSearch) : []
  );
  const filteredLadderPresets = $derived(
    groupFilter === 'all' || groupFilter === 'ladder' ? ladderBuiltIns.filter(matchesSearch) : []
  );
  const filteredUserPresets = $derived(
    groupFilter === 'all' || groupFilter === 'user' ? userPresets.filter(matchesSearch) : []
  );
  const totalFiltered = $derived(
    (showGeneralOption ? 1 : 0) +
      filteredLoopPresets.length +
      filteredLadderPresets.length +
      filteredUserPresets.length
  );

  function closePopoverFrom(sourceEl?: EventTarget | null): void {
    const popover =
      sourceEl instanceof HTMLElement
        ? (sourceEl.closest('[popover]') as HTMLElement | null)
        : null;
    popover?.hidePopover?.();
  }

  function handleSelect(presetId: string, sourceEl?: EventTarget | null): void {
    importError = '';
    copyFeedback = '';
    onselect(presetId);
    closePopoverFrom(sourceEl);
  }

  function handleImport(sourceEl?: EventTarget | null): void {
    importError = '';
    copyFeedback = '';
    if (!importCodeInput.trim()) {
      importError = 'Paste a UMAMOE1. preset code first.';
      return;
    }
    try {
      const decoded = decodeSparkPresetCode(importCodeInput);
      importCodeInput = '';
      onimport(decoded);
      closePopoverFrom(sourceEl);
    } catch (reason: unknown) {
      importError = reason instanceof Error ? reason.message : 'Invalid preset code.';
    }
  }

  async function handleCopy(): Promise<void> {
    copyFeedback = '';
    const source = onexportpreset ? onexportpreset() : activePreset;
    const code = encodeSparkPresetCode(source);
    const ok = await copyText(code);
    copyFeedback = ok ? 'Copied UMAMOE1.' : 'Clipboard unavailable';
  }
</script>

<div
  class="loop-picker-anchor"
  class:is-compact={compact}
>
  <InspectPopover
    {label}
    align={popoverAlign}
    onopenchange={(open) => {
      popoverOpen = open;
      if (!open) {
        importError = '';
        copyFeedback = '';
      }
    }}
  >
    {#snippet trigger()}
      <span
        class="loop-picker-trigger"
        class:is-open={popoverOpen}
        class:is-compact={compact}
        class:is-list-active={activePreset.group !== 'general'}
        title={`Looping list: ${activePreset.name}`}
      >
        <Icon
          name="cards"
          size={compact ? 11 : 12}
        />
        <strong class="loop-picker-val">{activePreset.name}</strong>
        <Icon
          name="chevron"
          size={compact ? 10 : 11}
        />
      </span>
    {/snippet}

    <div class="loop-picker-popover">
      <div class="lp-head">
        <strong>Skill Lists</strong>
      </div>

      <div class="lp-filter-bar">
        <div class="lp-search-wrap">
          <Icon
            name="search"
            size={11}
          />
          <input
            type="text"
            class="lp-search-input"
            placeholder="Filter lists..."
            aria-label="Filter skill lists"
            bind:value={filterQuery}
          />
          {#if filterQuery}
            <button
              type="button"
              class="lp-search-clear"
              aria-label="Clear filter"
              onclick={() => (filterQuery = '')}
            >
              <Icon
                name="close"
                size={10}
              />
            </button>
          {/if}
        </div>
        <SegmentedControl
          label="Filter preset group"
          compact
          options={groupOptions}
          value={groupFilter}
          onchange={(next) => (groupFilter = next as 'all' | 'loop' | 'ladder' | 'user')}
        />
      </div>

      <div class="lp-list">
        {#if totalFiltered === 0}
          <div class="lp-empty">No matching lists</div>
        {/if}

        {#if showGeneralOption}
          <div class="lp-group-label">General</div>
          <button
            type="button"
            class="lp-option"
            class:is-active={activePreset.id === GENERAL_SPARK_PRESET.id}
            onclick={(e) => handleSelect(GENERAL_SPARK_PRESET.id, e.currentTarget)}
          >
            <span class="lp-opt-name">{GENERAL_SPARK_PRESET.name}</span>
            <span class="lp-opt-end">
              <span class="lp-opt-count">Stars</span>
              {#if activePreset.id === GENERAL_SPARK_PRESET.id}
                <Icon
                  name="check"
                  size={12}
                />
              {/if}
            </span>
          </button>
        {/if}

        {#if filteredLoopPresets.length > 0}
          <div class="lp-group-label">Loop</div>
          {#each filteredLoopPresets as preset (preset.id)}
            <button
              type="button"
              class="lp-option"
              class:is-active={activePreset.id === preset.id}
              onclick={(e) => handleSelect(preset.id, e.currentTarget)}
              title={`${preset.name}: ${preset.skill_ids.length} core, ${preset.nice_skill_ids.length} flex`}
            >
              <span class="lp-opt-name">{preset.name}</span>
              <span class="lp-opt-end">
                <span class="lp-opt-count">
                  {preset.skill_ids.length}c / {preset.nice_skill_ids.length}f
                </span>
                {#if activePreset.id === preset.id}
                  <Icon
                    name="check"
                    size={12}
                  />
                {/if}
              </span>
            </button>
          {/each}
        {/if}

        {#if filteredLadderPresets.length > 0}
          <div class="lp-group-label">Generics</div>
          {#each filteredLadderPresets as preset (preset.id)}
            <button
              type="button"
              class="lp-option"
              class:is-active={activePreset.id === preset.id}
              onclick={(e) => handleSelect(preset.id, e.currentTarget)}
              title={`${preset.name}: ${preset.skill_ids.length} core, ${preset.nice_skill_ids.length} flex`}
            >
              <span class="lp-opt-name">{preset.name}</span>
              <span class="lp-opt-end">
                <span class="lp-opt-count">
                  {preset.skill_ids.length}c / {preset.nice_skill_ids.length}f
                </span>
                {#if activePreset.id === preset.id}
                  <Icon
                    name="check"
                    size={12}
                  />
                {/if}
              </span>
            </button>
          {/each}
        {/if}

        {#if filteredUserPresets.length > 0}
          <div class="lp-group-label">Imported</div>
          {#each filteredUserPresets as preset (preset.id)}
            <div class="lp-user-row">
              <button
                type="button"
                class="lp-option"
                class:is-active={activePreset.id === preset.id}
                onclick={(e) => handleSelect(preset.id, e.currentTarget)}
                title={`${preset.name}: ${preset.skill_ids.length} core, ${preset.nice_skill_ids.length} flex`}
              >
                <span class="lp-opt-name">{preset.name}</span>
                <span class="lp-opt-end">
                  <span class="lp-opt-count">
                    {preset.skill_ids.length}c / {preset.nice_skill_ids.length}f
                  </span>
                  {#if activePreset.id === preset.id}
                    <Icon
                      name="check"
                      size={12}
                    />
                  {/if}
                </span>
              </button>
              <IconButton
                icon="trash"
                size="sm"
                label={`Delete ${preset.name}`}
                onclick={() => ondelete(preset.id)}
              />
            </div>
          {/each}
        {/if}
      </div>

      <div class="lp-import-box">
        <div class="lp-import-row">
          <input
            type="text"
            class="lp-import-input"
            placeholder="Paste UMAMOE1. code..."
            aria-label="Paste UMAMOE1 preset code"
            bind:value={importCodeInput}
            onkeydown={(e) => {
              if (e.key === 'Enter') handleImport(e.currentTarget);
            }}
          />
          <Button
            variant="primary"
            size="sm"
            onclick={(e) => handleImport(e.currentTarget)}
          >
            Import
          </Button>
          {#if activePreset.group !== 'general'}
            <Button
              variant="secondary"
              size="sm"
              icon="copy"
              onclick={handleCopy}
            >
              {copyFeedback ? 'Copied' : 'Copy'}
            </Button>
          {/if}
        </div>
        {#if importError}
          <div class="lp-import-error">{importError}</div>
        {/if}
      </div>
    </div>
  </InspectPopover>
</div>

<style>
  .loop-picker-anchor {
    --inspect-popover-width: 284px;
    --inspect-popover-padding: 8px 10px;
    display: inline-flex;
    align-items: center;
    min-width: 0;
  }

  .loop-picker-trigger {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: var(--companion-control-height, 30px);
    padding: 0 8px;
    border: 1px solid var(--factor-field-border);
    border-radius: var(--radius-sm);
    background: var(--factor-field-bg);
    color: var(--color-text);
    font-size: var(--font-sm);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    min-width: 0;
    transition:
      border-color var(--duration-fast) var(--easing-standard),
      background-color var(--duration-fast) var(--easing-standard);
  }

  .loop-picker-trigger.is-compact {
    height: 26px;
    padding: 0 6px;
    gap: 4px;
    font-size: var(--font-xs);
  }

  .loop-picker-trigger:hover,
  .loop-picker-trigger.is-open {
    border-color: var(--border-secondary);
    background: var(--dialog-card-hover-bg);
  }

  .loop-picker-trigger.is-compact.is-list-active {
    background: rgb(var(--accent-primary-rgb) / 0.12);
    color: var(--color-text);
  }

  .loop-picker-val {
    color: var(--color-text);
    font-weight: 700;
    max-width: 170px;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .loop-picker-trigger.is-compact .loop-picker-val {
    max-width: 124px;
  }

  .loop-picker-popover {
    display: flex;
    flex-direction: column;
    width: 100%;
    font-variant-numeric: tabular-nums;
  }

  .lp-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 0 24px 6px 0;
    border-bottom: 1px solid var(--border-subtle);
  }

  .lp-head strong {
    font-size: var(--font-sm);
    font-weight: 700;
    color: var(--color-text);
  }

  .lp-filter-bar {
    --segmented-compact-height: 22px;
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 6px 0;
    border-bottom: 1px solid var(--border-subtle);
  }

  .lp-filter-bar :global(.segments button.selected) {
    border-color: transparent;
  }

  .lp-search-wrap {
    display: flex;
    align-items: center;
    gap: 5px;
    height: var(--companion-control-height, 30px);
    padding: 0 6px;
    border: 1px solid var(--factor-field-border);
    border-radius: var(--radius-sm);
    background: var(--factor-field-bg);
    color: var(--color-text-subtle);
    min-width: 0;
  }

  .lp-search-wrap:focus-within {
    box-shadow: var(--focus-ring);
  }

  .lp-search-input {
    flex: 1 1 auto;
    min-width: 0;
    height: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-size: var(--font-sm);
  }

  .lp-search-input:focus {
    outline: 0;
  }

  .lp-search-clear {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--color-text-subtle);
    cursor: pointer;
    flex: none;
  }

  .lp-search-clear:hover {
    color: var(--color-text);
  }

  .lp-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
    max-height: 224px;
    overflow-y: auto;
    padding: 4px 0;
    scrollbar-width: thin;
  }

  .lp-empty {
    padding: 10px 6px;
    font-size: var(--font-sm);
    color: var(--color-text-subtle);
    text-align: center;
  }

  .lp-group-label {
    padding: 4px 6px 1px;
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-subtle);
  }

  .lp-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    width: 100%;
    min-height: var(--companion-control-height, 30px);
    padding: 2px 6px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--color-text);
    font: inherit;
    text-align: left;
    cursor: pointer;
    min-width: 0;
  }

  .lp-option:hover {
    background: var(--dialog-card-hover-bg);
  }

  .lp-option.is-active {
    background: rgb(var(--accent-primary-rgb) / 0.14);
    color: var(--accent-primary);
  }

  .lp-opt-name {
    font-size: var(--font-sm);
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .lp-opt-end {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }

  .lp-opt-count {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--color-text-subtle);
  }

  .lp-user-row {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .lp-user-row > .lp-option {
    flex: 1 1 auto;
  }

  .lp-import-box {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 6px;
    border-top: 1px solid var(--border-subtle);
  }

  .lp-import-row {
    --control-height: 24px;
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .lp-import-row :global(.ui-button--sm) {
    height: var(--companion-control-height, 30px);
    min-height: var(--companion-control-height, 30px);
    padding: 0 7px;
    font-size: var(--font-sm);
  }

  .lp-import-input {
    box-sizing: border-box;
    flex: 1 1 auto;
    min-width: 0;
    height: var(--companion-control-height, 30px);
    padding: 0 7px;
    border: 1px solid var(--factor-field-border);
    border-radius: var(--radius-sm);
    background: var(--factor-field-bg);
    color: var(--color-text);
    font: inherit;
    font-size: var(--font-sm);
  }

  .lp-import-input:focus {
    outline: 0;
    box-shadow: var(--focus-ring);
  }

  .lp-import-error {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--accent-error);
  }
</style>
