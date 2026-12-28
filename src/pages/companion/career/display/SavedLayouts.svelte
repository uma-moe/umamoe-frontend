<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import {
    captureLayout,
    applyLayout,
    MAX_PRESET_NAME,
    MAX_PRESETS,
    type TrainingDisplay
  } from './training-display';

  let { draft = $bindable() }: { draft: TrainingDisplay } = $props();

  let name = $state('');
  let message = $state('');
  const trimmed = $derived(name.trim());
  const duplicate = $derived(
    draft.presets.some((item) => item.name.toLowerCase() === trimmed.toLowerCase())
  );

  function save(event: SubmitEvent) {
    event.preventDefault();
    if (!trimmed || duplicate || draft.presets.length >= MAX_PRESETS) return;

    draft.presets.push(captureLayout(trimmed, draft));
    message = `${trimmed} added. Choose Done to save.`;
    name = '';
  }
</script>

<section aria-label="Saved layouts">
  <h3>Saved layouts</h3>
  {#each draft.presets as preset, index (preset.name)}
    <div class="preset">
      <strong>{preset.name}</strong>
      <Button
        size="sm"
        variant="secondary"
        ariaLabel={`Load ${preset.name}`}
        onclick={() => {
          draft = applyLayout(draft, preset);
          message = `${preset.name} loaded.`;
        }}
      >
        Load
      </Button>
      <Button
        size="sm"
        variant="ghost"
        ariaLabel={`Remove ${preset.name}`}
        onclick={() => {
          message = `${preset.name} removed. Choose Done to save.`;
          draft.presets.splice(index, 1);
        }}
      >
        Remove
      </Button>
    </div>
  {/each}
  {#if draft.presets.length < MAX_PRESETS}
    <form onsubmit={save}>
      <TextField
        id="hud-layout-name"
        label="Layout name"
        placeholder="Layout name"
        hideLabel
        autocomplete="off"
        maxlength={MAX_PRESET_NAME}
        bind:value={name}
        error={duplicate ? 'Name in use' : undefined}
      />
      <Button
        type="submit"
        variant="secondary"
        size="sm"
        disabled={!trimmed || duplicate}
      >
        Save layout
      </Button>
    </form>
  {/if}
  <p role="status">{message}</p>
</section>

<style>
  h3 {
    margin: 0;
    font-size: var(--font-sm);
    font-weight: 700;
    padding: 6px 0;
  }
  .preset,
  form {
    display: flex;
    align-items: center;
    gap: 6px;
    padding-block: 4px;
  }
  form {
    align-items: flex-start;
  }
  form :global(.ui-button),
  .preset :global(.ui-button) {
    padding: 0 var(--space-2);
  }
  strong,
  form :global(.field) {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  p {
    color: var(--text-secondary);
    font-size: var(--font-xs);
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
