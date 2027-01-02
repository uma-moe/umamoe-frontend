<script lang="ts">
  import { onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
  import { decodeSetupShareCode } from '../setup-share-code';
  import { categories, itemName, itemSummary, type LibraryItem } from './library-items';

  interface Props {
    programs?: ReadonlyMap<number, RaceProgramEntry> | null;
    characterName: (id: number) => string;
    onImport: (item: LibraryItem) => void;
    onClose: () => void;
  }

  let { programs = null, characterName, onImport, onClose }: Props = $props();

  let rawCode = $state('');
  let inputEl = $state<HTMLTextAreaElement>();

  const preview = $derived.by(() => {
    const trimmed = rawCode.trim();
    if (!trimmed) return null;
    try {
      const item = decodeSetupShareCode(trimmed, { programs });
      const kindLabel = categories.find((tab) => tab.id === item.kind)?.singular ?? 'setup';
      return {
        ok: true as const,
        item,
        kindLabel,
        name: itemName(item),
        summary: itemSummary(item, characterName)
      };
    } catch (reason: unknown) {
      return {
        ok: false as const,
        message: reason instanceof Error ? reason.message : 'Invalid setup code.'
      };
    }
  });

  function submit() {
    if (!preview?.ok) return;
    onImport(preview.item);
  }

  onMount(() => {
    inputEl?.focus();
  });
</script>

<Dialog
  open
  title="Import setup code"
  onclose={onClose}
>
  <form
    class="import-dialog"
    onsubmit={(event) => {
      event.preventDefault();
      submit();
    }}
  >
    <label for="setup-import-code">Setup code</label>
    <p class="import-hint">
      Paste a <code>UMASETUP1.</code>
      or
      <code>UMAMOE1.</code>
      code for a career, support deck, skill list, spark preset, or schedule.
    </p>
    <textarea
      id="setup-import-code"
      bind:this={inputEl}
      rows="4"
      placeholder="Paste UMASETUP1.... or UMAMOE1.... code"
      bind:value={rawCode}></textarea>

    {#if preview}
      {#if preview.ok}
        <div
          class="import-preview"
          role="status"
        >
          <div class="import-preview__head">
            <Badge tone="accent">{preview.kindLabel}</Badge>
            <strong>{preview.name}</strong>
          </div>
          {#if preview.summary}
            <span>{preview.summary}</span>
          {/if}
        </div>
      {:else}
        <p
          class="import-error"
          role="alert"
        >
          {preview.message}
        </p>
      {/if}
    {/if}
  </form>

  {#snippet actions()}
    <Button
      variant="secondary"
      onclick={onClose}
    >
      Cancel
    </Button>
    <Button
      variant="primary"
      disabled={!preview?.ok}
      onclick={submit}
    >
      Import
    </Button>
  {/snippet}
</Dialog>

<style>
  .import-dialog {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    min-width: min(440px, 80vw);
  }

  label {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--text-primary);
  }

  .import-hint {
    margin: 0;
    font-size: var(--font-xs);
    color: var(--text-secondary);
  }

  textarea {
    box-sizing: border-box;
    width: 100%;
    padding: var(--space-2);
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-md);
    background: var(--bg-secondary);
    color: var(--text-primary);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: var(--font-xs);
    line-height: 1.4;
    resize: vertical;
    word-break: break-all;
  }

  .import-preview {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-1);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-md);
    background: var(--bg-secondary);
    font-size: var(--font-xs);
    color: var(--text-secondary);
  }

  .import-preview__head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--text-primary);
    font-size: var(--font-sm);
    min-width: 0;
  }

  .import-preview__head strong {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .import-error {
    margin: 0;
    font-size: var(--font-xs);
    color: var(--color-danger);
  }
</style>
