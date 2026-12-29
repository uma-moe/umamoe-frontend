<script
  lang="ts"
  module
>
  // Sections stay open or closed while the player goes from block to block.
  const closed = new Set<string>(['Position', 'On the HUD']);
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';

  let { title, children }: { title: string; children: Snippet } = $props();

  function toggle(event: Event & { currentTarget: HTMLDetailsElement }) {
    if (event.currentTarget.open) closed.delete(title);
    else closed.add(title);
  }
</script>

<details
  open={!closed.has(title)}
  ontoggle={toggle}
>
  <summary>
    <strong>{title}</strong>
    <Icon
      name="chevron"
      size={14}
    />
  </summary>
  <div
    role="group"
    aria-label={title}
  >
    {@render children()}
  </div>
</details>

<style>
  details {
    border-top: 1px solid var(--border-subtle);
  }

  summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 32px;
    padding: 0 10px;
    list-style: none;
    cursor: pointer;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary:hover {
    background: rgb(var(--on-surface-rgb) / 0.05);
  }

  summary:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: -2px;
  }

  summary :global(svg) {
    color: var(--text-secondary);
    transform: rotate(-90deg);
  }

  details[open] > summary :global(svg) {
    transform: none;
  }

  strong {
    font-size: var(--font-sm);
    font-weight: 700;
  }

  div {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
    padding: 0 10px 10px;
  }
</style>
