<script lang="ts">
  import Icon from '../Icon.svelte';
  import type { IconName } from '../icon-types';
  import { createTextMeasure, phoneTabIconsFit, type MeasureText } from './phone-tab-strip';

  export interface TabItem {
    id: string;
    label: string;
    badge?: string;
    ariaLabel?: string;
    icon?: IconName;
    description?: string;
    href?: string;
    scrollToTop?: boolean;
    onintent?: () => void;
  }

  interface Props {
    items: TabItem[];
    value?: string;
    label?: string;
    variant?: 'segmented' | 'underline' | 'pills';
    id?: string;
    controls?: string;
    compact?: boolean;
    onchange?: (value: string) => void;
  }

  const generatedId = $props.id();
  let {
    items,
    value = $bindable(''),
    label = 'Sections',
    variant = 'segmented',
    id = generatedId,
    controls,
    compact = false,
    onchange
  }: Props = $props();

  // The faded edge of a scrolling row, which the active tab is kept clear of.
  const EDGE_FADE = 28;

  let root = $state<HTMLElement>();
  let rootWidth = $state(0);
  let measureText = $state<MeasureText>();
  let tabsBefore = $state(false);
  let tabsAfter = $state(false);

  const navigation = $derived(items.some((item) => item.href));

  const pills = $derived(navigation || variant === 'pills');

  // The group's padding is left out of the width its tabs share.
  const phoneIconsFit = $derived(
    phoneTabIconsFit(items, {
      width: rootWidth - 8,
      gap: pills && !compact ? 4 : 2,
      fontSize: compact ? 11 : 12,
      measureText
    })
  );

  function markHiddenTabs() {
    if (!root) return;
    const lastScrollLeft = root.scrollWidth - root.clientWidth;
    tabsBefore = root.scrollLeft > 1;
    tabsAfter = root.scrollLeft < lastScrollLeft - 1;
  }

  function select(id: string) {
    value = id;
    onchange?.(id);
  }

  function navigate(event: KeyboardEvent, index: number) {
    if (!items.length) return;
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (index + 1) % items.length;
        break;
      case 'ArrowLeft':
        next = (index - 1 + items.length) % items.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = items.length - 1;
        break;
      default:
        return;
    }

    const item = items[next];
    if (!item) return;
    event.preventDefault();
    select(item.id);
    const button = (
      event.currentTarget as HTMLElement
    ).parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next];

    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  $effect(() => {
    value;
    items;
    rootWidth;
    phoneIconsFit;
    if (!root) return;
    const active = root.querySelector<HTMLElement>('[aria-selected="true"],[aria-current="page"]');
    if (!active) return;
    const left =
      active.getBoundingClientRect().left -
      root.getBoundingClientRect().left +
      root.scrollLeft -
      EDGE_FADE;

    const right = left + active.offsetWidth + 2 * EDGE_FADE;
    if (left < root.scrollLeft) root.scrollLeft = left;
    else if (right > root.scrollLeft + root.clientWidth) root.scrollLeft = right - root.clientWidth;
  });

  // Scrolling moves the faded edges; so does any change in the size of the row or its tabs.
  $effect(() => {
    items;
    if (!root) return;
    const resize = new ResizeObserver(markHiddenTabs);
    resize.observe(root);
    for (const tab of root.children) resize.observe(tab);
    return () => resize.disconnect();
  });

  // Whether the icons fit on a phone is worked out from the labels' width in the tabs' own font, which differs
  // between platforms.
  $effect(() => {
    const tab = root?.querySelector('.tab');
    if (tab) measureText = createTextMeasure(tab);
  });
</script>

{#snippet content(item: TabItem)}
  {#if item.icon}
    <Icon
      name={item.icon}
      size={18}
    />
  {/if}
  {#if item.description !== undefined}
    <span class="tab-copy">
      <strong>{item.label}</strong>
      <small id={id + '-' + item.id + '-description'}>{item.description}</small>
    </span>
  {:else}
    <span class="tab-label">{item.label}</span>
  {/if}
  {#if item.badge}
    <small>{item.badge}</small>
  {/if}
{/snippet}
<svelte:element
  this={navigation ? 'nav' : 'div'}
  bind:clientWidth={rootWidth}
  bind:this={root}
  {id}
  class="tabs"
  class:compact
  class:navigation={pills}
  class:underline={variant === 'underline'}
  class:detailed={items.some((item) => item.description !== undefined)}
  class:text-only={!phoneIconsFit}
  class:fade-start={tabsBefore}
  class:fade-end={tabsAfter}
  style:--edge-fade={EDGE_FADE + 'px'}
  role={navigation ? undefined : 'tablist'}
  aria-label={label}
  onscroll={markHiddenTabs}
>
  {#each items as item, index}
    {#if item.href}
      <a
        class="tab"
        class:active={value === item.id}
        href={item.href}
        aria-label={item.ariaLabel}
        data-scroll-to-top={item.scrollToTop === false ? 'false' : undefined}
        aria-current={value === item.id ? 'page' : undefined}
        onpointerenter={item.onintent}
        onfocus={item.onintent}
      >
        {@render content(item)}
      </a>
    {:else}
      <button
        class="tab"
        id={id + '-' + item.id}
        type="button"
        role="tab"
        aria-controls={controls}
        aria-label={item.description !== undefined ? item.label : undefined}
        aria-describedby={item.description !== undefined
          ? id + '-' + item.id + '-description'
          : undefined}
        tabindex={value === item.id || (!items.some((tab) => tab.id === value) && index === 0)
          ? 0
          : -1}
        onkeydown={(event) => navigate(event, index)}
        aria-selected={value === item.id}
        class:active={value === item.id}
        onclick={() => select(item.id)}
      >
        {@render content(item)}
      </button>
    {/if}
  {/each}
</svelte:element>

<style>
  .tabs {
    display: flex;
    gap: 2px;
    max-width: 100%;
    padding: 3px;
    overflow-x: auto;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-2);
    scrollbar-width: none;
  }
  .tab {
    min-width: max-content;
    min-height: 38px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 0 var(--space-3);
    flex: 1 1 0;
    border: 0;
    border-radius: calc(var(--radius-md) - 3px);
    background: transparent;
    color: var(--color-text-muted);
    cursor: pointer;
    font-size: var(--font-sm);
    font-weight: 700;
    text-decoration: none;
  }
  .tab:hover {
    color: var(--color-text);
  }
  .tab.active {
    background: var(--color-surface-1);
    color: var(--color-accent);
    box-shadow: var(--shadow-sm);
  }
  .underline {
    padding: 0;
    border: 0;
    border-bottom: 1px solid var(--border-primary);
    border-radius: 0;
    background: transparent;
  }
  .underline .tab {
    min-height: var(--touch-target);
    border-radius: 0;
    border-bottom: 2px solid transparent;
    font-weight: 600;
  }
  .underline .tab.active {
    background: transparent;
    border-bottom-color: var(--color-accent);
    box-shadow: none;
  }
  small {
    margin-left: 6px;
    color: var(--color-text-subtle);
  }
  .navigation {
    gap: 3px;
    padding: 3px;
    align-items: stretch;
    border-color: var(--tab-bar-border);
    border-radius: 9px;
    background: var(--tab-bar-bg);
  }
  .navigation .tab {
    flex: 0 0 auto;
    min-width: 82px;
    min-height: 30px;
    gap: 5px;
    padding: 0 12px;
    border: 1px solid transparent;
    border-radius: 7px;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--tab-btn-color);
    box-shadow: none;
    white-space: nowrap;
  }
  .navigation .tab:hover,
  .navigation .tab:focus-visible {
    color: var(--text-primary);
    background: var(--tab-btn-hover-bg);
  }
  .navigation .tab.active {
    color: var(--accent-primary);
    background: rgb(var(--accent-primary-rgb) / 0.12);
    border-color: var(--border-primary);
  }
  .navigation small {
    display: inline-grid;
    place-items: center;
    min-width: 18px;
    height: 18px;
    margin-left: 7px;
    padding: 0 4px;
    border: 1px solid var(--border-primary);
    border-radius: 9px;
    background: var(--surface-3);
    color: var(--text-primary);
    font-size: 10px;
    font-weight: 700;
    line-height: 16px;
    font-variant-numeric: tabular-nums;
  }
  .navigation .active small {
    color: var(--accent-primary);
    background: rgb(var(--accent-primary-rgb) / 0.12);
    border-color: var(--border-primary);
  }
  .detailed {
    overflow: hidden;
  }
  .detailed .tab {
    min-width: 0;
    min-height: 46px;
    justify-content: flex-start;
    gap: 9px;
    padding: 8px 12px;
    text-align: left;
  }
  .tab-copy {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .tab-copy strong {
    font-size: 12px;
  }
  .tab-copy small {
    overflow: hidden;
    margin: 0;
    font-size: 10px;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (max-width: 760px) {
    .detailed .tab {
      min-height: var(--touch-target);
      justify-content: center;
      padding: 0 5px;
      gap: 5px;
    }
    .tab-copy small {
      display: none;
    }
    .tab-copy strong {
      font-size: 11px;
    }
  }
  .compact {
    padding: 2px;
    gap: 2px;
    align-self: start;
    width: max-content;
  }
  .compact .tab {
    flex: 0 0 auto;
    min-width: 0;
    min-height: 26px;
    padding: 0 9px;
    gap: 5px;
    font-size: 11px;
    font-weight: 600;
  }
  .compact .tab :global(svg) {
    width: 14px;
    height: 14px;
  }
  .compact small {
    margin-left: 3px;
  }
  .compact.underline {
    width: auto;
    padding: 0;
  }
  /* A row that scrolls fades out on each side that holds more tabs. */
  .fade-start {
    mask-image: linear-gradient(to right, transparent, #000 var(--edge-fade));
  }
  .fade-end {
    mask-image: linear-gradient(to left, transparent, #000 var(--edge-fade));
  }
  .fade-start.fade-end {
    mask-image: linear-gradient(
      to right,
      transparent,
      #000 var(--edge-fade),
      #000 calc(100% - var(--edge-fade)),
      transparent
    );
  }
  /*
   * A phone keeps each group on one row. Tabs that fit share the row equally, none narrower than its label; a
   * longer group scrolls sideways. Icons give way when they would cost a label its place.
   */
  @media (max-width: 767px) {
    .tabs {
      width: 100%;
      flex-wrap: nowrap;
      overflow-x: auto;
      overscroll-behavior-x: contain;
    }
    .tabs .tab {
      flex: 1 0 0;
      min-width: max-content;
      min-height: 34px;
      padding-inline: 10px;
      font-size: 12px;
      white-space: nowrap;
    }
    .compact .tab {
      min-height: 30px;
      padding-inline: 8px;
      font-size: 11px;
    }
    .tab :global(svg) {
      width: 16px;
      height: 16px;
    }
    .text-only .tab :global(svg) {
      display: none;
    }
  }
  /* A small phone tightens the tabs so a group of five or six still fits its row without scrolling. */
  @media (max-width: 400px) {
    .tabs .tab {
      padding-inline: 6px;
      font-size: 11px;
    }
    .compact .tab {
      padding-inline: 5px;
    }
  }
  @media (max-width: 340px) {
    .compact .tab {
      padding-inline: 4px;
    }
  }
</style>
