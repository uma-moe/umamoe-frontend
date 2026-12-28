<script lang="ts">
  import { skillPrioritySummary } from '@/lib/game-data/skills/skill-priorities';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Icon from '@/components/Icon.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { copyText } from '@/lib/clipboard';
  import {
    decodeSparkPresetCode,
    encodeSparkPresetCode,
    GENERAL_SPARK_PRESET,
    SPARK_PRESET_CODE_PREFIX,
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

  const id = $props.id();
  let popoverOpen = $state(false);
  let filterQuery = $state('');
  let importError = $state('');
  let copyFeedback = $state('');
  let confirmDelete = $state(false);

  const query = $derived(filterQuery.trim());
  const importing = $derived(query.startsWith(SPARK_PRESET_CODE_PREFIX));
  const results = $derived.by(() => {
    const matches = (preset: SparkSkillPreset) =>
      `${preset.name} ${preset.shortName ?? ''} ${preset.group}`
        .toLowerCase()
        .includes(query.toLowerCase());

    return {
      general: showGeneral && matches(GENERAL_SPARK_PRESET),
      loop: builtInPresets.filter((preset) => preset.group === 'loop' && matches(preset)),
      generics: builtInPresets.filter((preset) => preset.group === 'ladder' && matches(preset)),
      imported: userPresets.filter(matches)
    };
  });

  const canDelete = $derived(userPresets.some((preset) => preset.id === activePreset.id));

  function closePopoverFrom(sourceEl: HTMLElement): void {
    sourceEl.closest<HTMLElement>('[popover]')?.hidePopover();
  }

  function handleSelect(presetId: string, sourceEl: HTMLElement): void {
    importError = '';
    copyFeedback = '';
    onselect(presetId);
    closePopoverFrom(sourceEl);
  }

  function handleImport(event: SubmitEvent & { currentTarget: HTMLFormElement }): void {
    event.preventDefault();
    importError = '';
    copyFeedback = '';

    if (!importing) return;

    let decoded: SparkSkillPreset;
    try {
      decoded = decodeSparkPresetCode(query);
    } catch {
      importError = 'Invalid list code. Copy the full code and try again.';
      return;
    }

    onimport(decoded);
    closePopoverFrom(event.currentTarget);
  }

  function deleteList() {
    confirmDelete = false;
    copyFeedback = '';
    ondelete(activePreset.id);
  }

  async function handleCopy(): Promise<void> {
    copyFeedback = '';
    const source = onexportpreset ? onexportpreset() : activePreset;
    const code = encodeSparkPresetCode(source);
    const ok = await copyText(code);
    copyFeedback = ok ? 'Copied' : 'Clipboard unavailable';
  }
</script>

{#snippet option(preset: SparkSkillPreset)}
  {@const selected = preset.id === activePreset.id}
  {@const summary =
    preset.group === 'general'
      ? 'Stars'
      : skillPrioritySummary({
          core: preset.skill_ids.length,
          good: preset.nice_skill_ids.length,
          skip: preset.avoid_skill_ids.length
        })}
  <Button
    size="sm"
    variant="ghost"
    ariaPressed={selected}
    ariaLabel={`${preset.name}, ${summary}`}
    title={`${preset.name}, ${summary}`}
    onclick={(event) => {
      if (event.currentTarget instanceof HTMLElement) handleSelect(preset.id, event.currentTarget);
    }}
  >
    <span>{preset.shortName ?? preset.name}</span>
    {#if selected}
      <Icon
        name="check"
        size={14}
      />
    {/if}
  </Button>
{/snippet}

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
        confirmDelete = false;
        filterQuery = '';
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
        <strong class="loop-picker-val">{activePreset.shortName ?? activePreset.name}</strong>
        <Icon
          name="chevron"
          size={compact ? 10 : 11}
        />
      </span>
    {/snippet}

    <div class="loop-picker-popover">
      <form
        class="lp-search"
        onsubmit={handleImport}
      >
        <TextField
          id={`${id}-filter`}
          label="Find a list or paste a code"
          hideLabel
          type="search"
          placeholder="Find a list or paste a code"
          bind:value={filterQuery}
          oninput={() => {
            importError = '';
            confirmDelete = false;
            copyFeedback = '';
          }}
        />
        {#if importing}
          <Button
            size="sm"
            type="submit"
          >
            Import
          </Button>
        {/if}
      </form>
      {#if importError}
        <p role="alert">{importError}</p>
      {/if}

      {#if !importing}
        <div class="lp-list">
          {#if results.general}
            {@render option(GENERAL_SPARK_PRESET)}
          {/if}
          {#if results.imported.length}
            <section>
              <h4>Imported</h4>
              {#each results.imported as preset (preset.id)}
                {@render option(preset)}
              {/each}
            </section>
          {/if}
          {#if results.loop.length || results.generics.length}
            <div class="lp-builtins">
              {#if results.loop.length}
                <section>
                  <h4>Loop</h4>
                  {#each results.loop as preset (preset.id)}
                    {@render option(preset)}
                  {/each}
                </section>
              {/if}
              {#if results.generics.length}
                <section>
                  <h4>Generics</h4>
                  {#each results.generics as preset (preset.id)}
                    {@render option(preset)}
                  {/each}
                </section>
              {/if}
            </div>
          {:else if !results.general && !results.imported.length}
            <p>No matching lists</p>
          {/if}
        </div>

        {#if activePreset.group !== 'general'}
          <footer>
            {#if canDelete && confirmDelete}
              <strong title={activePreset.name}>Delete list?</strong>
              <Button
                size="sm"
                variant="secondary"
                onclick={() => (confirmDelete = false)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant="danger"
                onclick={deleteList}
              >
                Delete
              </Button>
            {:else}
              <span role="status">
                {#if copyFeedback}
                  {copyFeedback}
                {:else}
                  <strong>{activePreset.shortName ?? activePreset.name}</strong>
                  <span>{activePreset.skill_ids.length} Core</span>
                  <span>{activePreset.nice_skill_ids.length} Good</span>
                {/if}
              </span>
              <IconButton
                icon="copy"
                size="sm"
                label="Copy active list"
                onclick={handleCopy}
              />
              {#if canDelete}
                <IconButton
                  icon="trash"
                  size="sm"
                  label={`Delete ${activePreset.name}`}
                  onclick={() => (confirmDelete = true)}
                />
              {/if}
            {/if}
          </footer>
        {/if}
      {/if}
    </div>
  </InspectPopover>
</div>

<style>
  @import './loop-preset-picker.css';
</style>
