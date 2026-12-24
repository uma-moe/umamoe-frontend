<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../Icon.svelte';
  import Spinner from '../feedback/Spinner.svelte';
  import type { IconName } from '../icon-types';

  interface Props {
    children?: Snippet;
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'toolbar' | 'row' | 'row-accent';
    size?: 'sm' | 'md';
    type?: 'button' | 'submit' | 'reset';
    icon?: IconName;
    disabled?: boolean;
    loading?: boolean;
    title?: string;
    ariaLabel?: string;
    ariaPressed?: boolean;
    ariaExpanded?: boolean;
    ariaControls?: string;
    ariaCurrent?: 'page';
    href?: string;
    linkState?: string;
    target?: '_self' | '_blank';
    rel?: string;
    onclick?: (event: MouseEvent) => void;
  }

  let {
    children,
    variant = 'primary',
    size = 'md',
    type = 'button',
    icon,
    disabled = false,
    loading = false,
    title,
    ariaLabel,
    ariaPressed,
    ariaExpanded,
    ariaControls,
    ariaCurrent,
    href,
    linkState,
    target,
    rel,
    onclick
  }: Props = $props();

  const rowAction = $derived(variant === 'row' || variant === 'row-accent');
</script>

{#if href}
  <a
    class="ui-button ui-button--{variant} ui-button--{size}"
    class:icon-tool={variant === 'toolbar' || rowAction}
    class:row-action={rowAction}
    {href}
    data-state={linkState}
    {target}
    rel={rel ?? (target === '_blank' ? 'noopener noreferrer' : undefined)}
    aria-disabled={disabled || loading}
    aria-busy={loading}
    aria-label={ariaLabel}
    aria-current={ariaCurrent}
    {title}
    tabindex={disabled || loading ? -1 : undefined}
    onclick={(event) => {
      if (disabled || loading) event.preventDefault();
      else onclick?.(event);
    }}
  >
    {#if loading}
      <span
        class="button-spinner"
        aria-hidden="true"
      >
        <Spinner size={22} />
      </span>
    {:else if icon}
      <Icon
        name={icon}
        size={18}
      />
    {/if}
    {#if children}
      <span>{@render children()}</span>
    {/if}
  </a>
{:else}
  <button
    class="ui-button ui-button--{variant} ui-button--{size}"
    class:icon-tool={variant === 'toolbar' || rowAction}
    class:row-action={rowAction}
    {type}
    disabled={disabled || loading}
    aria-busy={loading}
    aria-label={ariaLabel}
    aria-pressed={ariaPressed}
    {title}
    aria-expanded={ariaExpanded}
    aria-controls={ariaControls}
    {onclick}
  >
    {#if loading}
      <span
        class="button-spinner"
        aria-hidden="true"
      >
        <Spinner size={22} />
      </span>
    {:else if icon}
      <Icon
        name={icon}
        size={18}
      />
    {/if}
    {#if children}
      <span>{@render children()}</span>
    {/if}
  </button>
{/if}

<style>
  @import './button.css';
  @import './icon-tool.css';
</style>
