<script lang="ts">
  import type { Snippet } from 'svelte';

  /** One numbered part of a simulator form: a heading with optional actions, then its fields. */
  let {
    number,
    title,
    note,
    info,
    middle,
    actions,
    children
  }: {
    number: number;
    title: string;
    /** A short line beside the title. */
    note?: string;
    /** The info button, right after the title. */
    info?: Snippet;
    /** Between the title and the actions, such as column headings or switches. */
    middle?: Snippet;
    actions?: Snippet;
    children: Snippet;
  } = $props();

  const id = $props.id();
</script>

<section
  class="hp-section"
  aria-labelledby={id}
>
  <header>
    <h2 {id}>
      <span
        class="number"
        aria-hidden="true"
      >
        {number}
      </span>
      {title}
    </h2>
    {@render info?.()}
    {#if note}<span class="note">{note}</span>{/if}
    {@render middle?.()}
    {#if actions}<div class="actions">{@render actions()}</div>{/if}
  </header>
  {@render children()}
</section>

<style>
  .hp-section {
    display: grid;
    gap: 10px;
    min-width: 0;
    padding: 12px 0;
    border-top: 1px solid var(--border-subtle);
  }
  .hp-section:first-child {
    padding-top: 0;
    border-top: 0;
  }
  .hp-section:last-child {
    padding-bottom: 0;
  }
  header {
    position: relative;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 12px;
    min-height: 28px;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 14px;
    font-weight: 650;
  }
  .number {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border: 1px solid var(--accent-primary);
    border-radius: 50%;
    background: var(--color-accent-soft);
    color: var(--accent-primary);
    font-size: 11px;
    font-weight: 700;
  }
  .note {
    font-size: 12px;
    color: var(--text-secondary);
  }
  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-left: auto;
  }
  /* Buttons and menus in a section's header are one size, so a row of them reads as one set. */
  .actions :global(.ui-button),
  .actions :global(.menu > .trigger) {
    height: 28px;
    min-height: 28px;
    padding-inline: 10px;
    border-radius: var(--radius-sm);
    font-size: 11px;
  }
  .actions :global(.icon-button) {
    width: 28px;
    height: 28px;
  }
  .actions :global(.menu > .trigger) {
    color: var(--color-text);
    font-weight: 700;
  }
  @media (max-width: 767px) {
    /* A phone stacks the fields, so the space between them adds up: sections sit closer. */
    .hp-section {
      gap: 8px;
      padding-block: 10px;
    }

    .actions :global(.ui-button),
    .actions :global(.menu > .trigger) {
      height: var(--control-height);
      min-height: var(--control-height);
    }

    .actions :global(.icon-button) {
      width: var(--control-height);
      height: var(--control-height);
    }
  }
  @media (max-width: 640px) {
    .actions:has(:global(.menu)) {
      flex-grow: 1;
      gap: 4px;
    }

    .actions:has(:global(.menu)) :global(.ui-button),
    .actions :global(.menu) {
      flex-grow: 1;
    }

    .actions :global(.menu > .trigger > span) {
      text-align: center;
    }

    .actions:has(:global(.menu)) :global(.ui-button),
    .actions :global(.menu > .trigger) {
      gap: 3px;
      padding-inline: 5px;
      white-space: nowrap;
    }

    .actions:has(:global(.menu)) :global(.ui-button > svg),
    .actions :global(.menu > .trigger > svg:first-child) {
      display: none;
    }
  }

  @container race-form (max-width: 380px) {
    .actions:has(:global(.menu)) :global(.ui-button),
    .actions :global(.menu > .trigger) {
      padding-inline: 3px;
    }
  }
</style>
