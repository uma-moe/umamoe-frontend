<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Icon from '@/components/Icon.svelte';
  import {
    factorImage,
    factorMetadata,
    factorOptions,
    factorSkills,
    loadFactorArtwork
  } from '@/lib/game-data/factors/factors';
  import { sparkLockGroups, sparkLockOptions } from '@/lib/game-data/factors/spark-context';
  import WhiteFactorTypePicker from '../filters/factors/WhiteFactorTypePicker.svelte';

  interface Props {
    open?: boolean;
    selectedFactorIds: number[];
    onsave: (factorIds: number[]) => void;
  }

  let { open = $bindable(true), selectedFactorIds, onsave }: Props = $props();

  let draftIds = $state(untrack(() => [...selectedFactorIds]));

  const draftSet = $derived(new Set(draftIds));

  onMount(() => {
    void loadFactorArtwork().catch(() => {});
  });

  function addFactors(ids: number[]): void {
    draftIds = [...new Set([...draftIds, ...ids])].sort((left, right) => left - right);
  }

  /** The locked sparks of each style and distance, from the skills the factors name. */
  const lockRows = $derived.by(() => {
    const groups = sparkLockGroups(
      factorOptions('skills-races').map((factor) => ({
        id: Number(factor.id),
        conditions: factorSkills(Number(factor.id)).map((skill) => skill.conditions)
      }))
    );

    return (['style', 'distance'] as const)
      .map((kind) => ({
        kind,
        label: kind === 'style' ? 'Running style' : 'Distance',
        options: sparkLockOptions
          .filter((option) => option.kind === kind)
          .map((option) => ({ ...option, ids: groups.get(option.key) ?? [] }))
          .filter((option) => option.ids.length > 0)
      }))
      .filter((row) => row.options.length > 0);
  });

  function hidesGroup(ids: number[]): boolean {
    return ids.length > 0 && ids.every((id) => draftSet.has(id));
  }

  /** Groups hidden whole, which the chip list shows as one chip instead of a wall of sparks. */
  const hiddenGroups = $derived(
    lockRows.flatMap((row) => row.options).filter((option) => hidesGroup(option.ids))
  );

  type LockGroup = (typeof hiddenGroups)[number];

  /** Showing a group keeps the sparks another hidden group still covers, such as a Pace Chaser Medium skill. */
  function toggleGroup(group: LockGroup): void {
    if (!hidesGroup(group.ids)) {
      addFactors(group.ids);
      return;
    }

    const groupIds = new Set(group.ids);
    const stillHidden = new Set(
      hiddenGroups.filter((other) => other.key !== group.key).flatMap((other) => other.ids)
    );
    draftIds = draftIds.filter((id) => !groupIds.has(id) || stillHidden.has(id));
  }

  /** Sparks hidden on their own, outside every hidden group. */
  const hiddenChips = $derived.by(() => {
    const grouped = new Set(hiddenGroups.flatMap((option) => option.ids));
    return draftIds.filter((id) => !grouped.has(id));
  });

  function removeFactor(id: number): void {
    draftIds = draftIds.filter((entry) => entry !== id);
  }

  function save(): void {
    onsave(draftIds);
    open = false;
  }
</script>

<div class="hidden-sparks-dialog">
  <Dialog
    mobileFill
    id="hidden-sparks"
    bind:open
    title="Hide Sparks"
    icon="eye-off"
    description="Choose white factors that should be hidden from every inheritance result."
    maxWidth="760px"
    maxHeight="90dvh"
    mobileInset="8vw"
    contentPadding="16px 18px"
    mobileContentPadding="16px 11px"
  >
    {#snippet headerActions()}
      <span class="hidden-count">{draftIds.length} hidden</span>
    {/snippet}
    <div class="hidden-sparks-content">
      <WhiteFactorTypePicker
        id="hidden-sparks-browser"
        mode="hide"
        selectedFactorIds={draftIds}
        onadd={addFactors}
        onremove={removeFactor}
      />
      {#if lockRows.length}
        <section
          class="lock-section"
          aria-label="Hide a group of sparks"
        >
          <div class="selection-heading">
            <strong>Hide a group</strong>
          </div>
          {#each lockRows as row (row.kind)}
            <div class="lock-row">
              <span class="lock-row-label">{row.label}</span>
              <div class="lock-options">
                {#each row.options as option (option.key)}
                  {@const hidden = hidesGroup(option.ids)}
                  <button
                    type="button"
                    class="lock-option"
                    aria-pressed={hidden}
                    title="{hidden ? 'Show' : 'Hide'} {option.ids.length} {option.label} sparks"
                    onclick={() => toggleGroup(option)}
                  >
                    <Icon
                      name={hidden ? 'eye-off' : 'eye'}
                      size={13}
                    />
                    <span>{option.label}</span>
                    <small>{option.ids.length}</small>
                  </button>
                {/each}
              </div>
            </div>
          {/each}
        </section>
      {/if}
      <section
        class="selection-section"
        aria-label="Hidden sparks"
      >
        <div class="selection-heading">
          <span>
            <strong>Hidden sparks</strong>
            <small>Remove a spark here to show it again.</small>
          </span>
          {#if draftIds.length}
            <button
              type="button"
              class="clear-button"
              onclick={() => (draftIds = [])}
            >
              Clear all
            </button>
          {/if}
        </div>
        {#if draftIds.length}
          <div class="hidden-list">
            {#each hiddenGroups as option (option.key)}
              <button
                type="button"
                class="hidden-chip group-chip"
                aria-label={`Show ${option.label} sparks`}
                title={`Show ${option.ids.length} ${option.label} sparks again`}
                onclick={() => toggleGroup(option)}
              >
                <Icon
                  name={option.kind === 'style' ? 'flag' : 'course'}
                  size={13}
                />
                <span>{option.label}</span>
                <small>{option.ids.length}</small>
                <Icon
                  name="close"
                  size={13}
                />
              </button>
            {/each}
            {#each hiddenChips as factorId (factorId)}
              {@const name = factorMetadata(factorId)?.text ?? `Factor ${factorId}`}
              {@const icon = factorImage(factorId)}
              <button
                type="button"
                class="hidden-chip"
                aria-label={`Show ${name}`}
                title={`Show ${name}`}
                onclick={() => removeFactor(factorId)}
              >
                {#if icon}
                  <img
                    src={icon}
                    alt=""
                  />
                {/if}
                <span>{name}</span>
                <Icon
                  name="close"
                  size={13}
                />
              </button>
            {/each}
          </div>
        {:else}
          <div class="empty-selection">
            <Icon
              name="eye"
              size={16}
            />
            <span>No sparks are hidden.</span>
          </div>
        {/if}
      </section>
    </div>
    {#snippet actions()}
      <Button
        variant="ghost"
        onclick={() => (open = false)}
      >
        Cancel
      </Button><Button
        icon="check"
        onclick={save}
      >
        Save {draftIds.length} hidden
      </Button>
    {/snippet}
  </Dialog>
</div>

<style>
  .hidden-sparks-dialog {
    display: contents;
  }
  .hidden-sparks-dialog :global(.dialog-panel > header .header-icon) {
    width: 34px;
    height: 34px;
    flex-basis: 34px;
    border-radius: 9px;
    background: rgb(255 183 77/0.12);
    color: #ffb74d;
  }
  .hidden-sparks-dialog :global(.dialog-panel h2) {
    font-size: 0.9rem;
    font-weight: 720;
    color: var(--text-primary);
  }
  .hidden-sparks-dialog :global(.dialog-panel .heading p) {
    font-size: 0.65rem;
  }
  .hidden-sparks-dialog :global(.dialog-panel > .content) {
    max-height: min(68vh, 650px);
  }
  .hidden-sparks-dialog :global(.dialog-panel > footer .ui-button) {
    font-size: 0.78rem;
  }
  .hidden-count {
    padding: 3px 7px;
    border-radius: 999px;
    background: rgb(255 183 77/0.12);
    color: #ffb74d;
    font-size: 0.62rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .hidden-sparks-content {
    display: flex;
    flex-direction: column;
    gap: 13px;
    min-width: 0;
  }
  .lock-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 11px;
    border-top: 1px solid var(--dialog-soft-border);
  }
  .lock-row {
    display: grid;
    grid-template-columns: 78px minmax(0, 1fr);
    align-items: center;
    gap: 8px;
  }
  .lock-row-label {
    color: var(--text-muted);
    font-size: 0.62rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .lock-options {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 5px;
    min-width: 0;
  }
  .lock-option {
    min-width: 0;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 8px;
    border: 1px solid var(--dialog-border);
    border-radius: 7px;
    background: var(--dialog-muted-bg);
    color: var(--text-secondary);
    cursor: pointer;
    font: inherit;
    font-size: 0.65rem;
    white-space: nowrap;
  }
  .lock-option span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lock-option small {
    margin-left: auto;
    color: var(--text-muted);
    font-size: 0.58rem;
    font-variant-numeric: tabular-nums;
  }
  .lock-option:hover {
    background: rgb(255 183 77/0.08);
    color: var(--text-primary);
  }
  .lock-option[aria-pressed='true'] {
    background: rgb(255 183 77/0.14);
    color: #ffb74d;
  }
  .lock-option[aria-pressed='true'] small {
    color: inherit;
  }
  .lock-option :global(svg) {
    flex: none;
  }
  .selection-section {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding-top: 11px;
    border-top: 1px solid var(--dialog-soft-border);
  }
  .selection-heading {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .selection-heading > span {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .selection-heading strong {
    color: var(--text-secondary);
    font-size: 0.72rem;
    line-height: 1.2;
  }
  .selection-heading small {
    color: var(--text-muted);
    font-size: 0.62rem;
    line-height: 1.15;
  }
  .clear-button {
    margin-left: auto;
    padding: 4px 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    font: inherit;
    font-size: 0.62rem;
    white-space: nowrap;
  }
  .clear-button:hover {
    color: #ffb74d;
    background: rgb(255 183 77/0.08);
  }
  .hidden-list {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
  }
  .hidden-chip {
    min-width: 0;
    max-width: 100%;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 5px 3px 3px;
    border: 1px solid var(--dialog-border);
    border-radius: 7px;
    background: var(--dialog-muted-bg);
    color: var(--text-secondary);
    cursor: pointer;
    font: inherit;
    font-size: 0.64rem;
  }
  .hidden-chip img {
    width: 22px;
    height: 22px;
    object-fit: contain;
  }
  .hidden-chip span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .hidden-chip :global(svg) {
    flex: none;
    color: var(--text-muted);
  }
  .hidden-chip:hover {
    background: rgb(255 183 77/0.08);
  }
  .group-chip {
    padding-left: 6px;
    background: rgb(255 183 77/0.12);
    color: #ffb74d;
  }
  .group-chip small {
    color: inherit;
    font-size: 0.58rem;
    font-variant-numeric: tabular-nums;
  }
  .empty-selection {
    min-height: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    color: var(--text-muted);
    font-size: 0.66rem;
  }
  @media (max-width: 560px) {
    .hidden-sparks-dialog :global(.dialog-panel .heading p) {
      display: none;
    }
  }
  @media (max-width: 767px) {
    .hidden-sparks-dialog :global(.dialog-panel > .content) {
      max-height: none;
    }
    .lock-row {
      grid-template-columns: minmax(0, 1fr);
      gap: 4px;
    }
    .lock-options {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .lock-option,
    .hidden-chip,
    .clear-button {
      min-height: var(--touch-target);
      min-width: var(--touch-target);
    }
  }
</style>
