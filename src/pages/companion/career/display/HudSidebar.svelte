<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import { EDITOR_TABS, type EditorTab } from './editor-tabs';
  import type { TrainingBlock } from './training-layout';

  interface Props {
    tab: EditorTab;
    /** The selected block, whose settings take the place of the tabs. */
    block: TrainingBlock | undefined;
    side?: 'left' | 'right';
    canUndo: boolean;
    canRedo: boolean;
    ontab: (tab: string) => void;
    onundo: () => void;
    onredo: () => void;
    onflipside?: () => void;
    onpreview: () => void;
    oncancel: () => void;
    ondone: () => void;
    children: Snippet;
  }

  let {
    tab,
    block,
    side = 'left',
    canUndo,
    canRedo,
    ontab,
    onundo,
    onredo,
    onflipside,
    onpreview,
    oncancel,
    ondone,
    children
  }: Props = $props();

  let content: HTMLDivElement;
  let listScroll = 0;

  // Each block starts at its first setting, and closing it returns to the same place in the list.
  $effect(() => {
    if (block) content.scrollTop = 0;
    else content.scrollTop = untrack(() => listScroll);
  });
</script>

<section
  class="sidebar"
  class:right={side === 'right'}
  aria-label="HUD editor"
>
  <div class="actions">
    <IconButton
      icon="back"
      size="sm"
      label="Undo"
      title="Undo (Ctrl+Z)"
      disabled={!canUndo}
      onclick={onundo}
    />
    <span class="mirrored">
      <IconButton
        icon="back"
        size="sm"
        label="Redo"
        title="Redo (Ctrl+Shift+Z)"
        disabled={!canRedo}
        onclick={onredo}
      />
    </span>
    {#if onflipside}
      <IconButton
        icon="swap"
        size="sm"
        label={side === 'left' ? 'Move editor to right' : 'Move editor to left'}
        title={side === 'left' ? 'Move editor to right' : 'Move editor to left'}
        onclick={onflipside}
      />
    {/if}
    <IconButton
      icon="eye"
      size="sm"
      label="Preview"
      title="Hide editor while previewing"
      onclick={onpreview}
    />
    <span class="save">
      <Button
        variant="ghost"
        size="sm"
        onclick={oncancel}
      >
        Cancel
      </Button>
      <Button
        variant="primary"
        size="sm"
        onclick={ondone}
      >
        Done
      </Button>
    </span>
  </div>
  {#if !block}
    <Tabs
      items={EDITOR_TABS}
      value={tab}
      label="HUD editor sections"
      variant="underline"
      compact
      onchange={ontab}
    />
  {/if}
  <div
    bind:this={content}
    class="content"
    onscroll={() => {
      if (!block) listScroll = content.scrollTop;
    }}
  >
    {@render children()}
  </div>
</section>

<style>
  @import './hud-sidebar.css';
</style>
