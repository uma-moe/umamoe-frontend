<script lang="ts">
  import Spinner from '../feedback/Spinner.svelte';
  import Icon from '../Icon.svelte';
  import type { IconName } from '../icon-types';

  interface Props {
    icon: IconName;
    label: string;
    title?: string;
    ariaExpanded?: boolean;
    selected?: boolean;
    variant?: 'plain' | 'toolbar';
    disabled?: boolean;
    loading?: boolean;
    size?: 'sm' | 'md';
    onclick?: (event: MouseEvent) => void;
  }

  let {
    icon,
    label,
    title,
    ariaExpanded,
    selected,
    variant = 'plain',
    disabled = false,
    loading = false,
    size = 'md',
    onclick
  }: Props = $props();

  const iconSize = $derived(size === 'sm' ? 17 : 20);
</script>

<button
  class="icon-button icon-button--{size}"
  class:icon-tool={variant === 'toolbar'}
  class:selected
  type="button"
  aria-label={label}
  aria-pressed={ariaExpanded === undefined ? selected : undefined}
  aria-expanded={ariaExpanded}
  aria-busy={loading}
  title={title ?? label}
  disabled={disabled || loading}
  {onclick}
>
  {#if loading}
    <span
      class="button-spinner"
      aria-hidden="true"
    >
      <Spinner size={iconSize} />
    </span>
  {:else}
    <Icon
      name={icon}
      size={iconSize}
    />
  {/if}
</button>

<style>
  @import './icon-button.css';
  @import './icon-tool.css';
</style>
