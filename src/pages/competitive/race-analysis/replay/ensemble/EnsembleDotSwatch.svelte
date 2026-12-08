<script lang="ts">
  import type { EnsembleDotShape } from './ensemble-dots';

  let {
    shape,
    color,
    size = 14
  }: {
    shape: EnsembleDotShape;
    color: string;
    size?: number;
  } = $props();
</script>

<svg
  class="dot-swatch"
  width={size}
  height={size}
  viewBox="-10 -10 20 20"
  aria-hidden="true"
>
  {#if shape === 'circle'}
    <circle
      r="7"
      fill={color}
    />
  {:else if shape === 'diamond'}
    <polygon
      points="0,-8.1 8.1,0 0,8.1 -8.1,0"
      fill={color}
    />
  {:else if shape === 'ring'}
    <circle
      r="6.2"
      fill="none"
      stroke={color}
      stroke-width="2.6"
    />
  {:else if shape === 'square'}
    <rect
      x="-6"
      y="-6"
      width="12"
      height="12"
      rx="1.8"
      fill={color}
    />
  {:else if shape === 'triangle'}
    <polygon
      points="0,-7.8 7.4,6 -7.4,6"
      fill={color}
    />
  {:else if shape === 'cross'}
    <path
      d="M-7.4,0 L7.4,0 M0,-7.4 L0,7.4"
      fill="none"
      stroke={color}
      stroke-width="2.9"
      stroke-linecap="round"
    />
  {:else if shape === 'bullseye'}
    <circle
      r="6.5"
      fill="none"
      stroke={color}
      stroke-width="2.2"
    />
    <circle
      r="3"
      fill={color}
    />
  {:else if shape === 'triangle-down'}
    <polygon
      points="-7.4,-6 7.4,-6 0,7.8"
      fill={color}
    />
  {:else if shape === 'star'}
    <polygon
      points="0,-8.4 2.2,-2.2 8.4,0 2.2,2.2 0,8.4 -2.2,2.2 -8.4,0 -2.2,-2.2"
      fill={color}
    />
  {:else if shape === 'hexagon'}
    <polygon
      points="6.3,-3.6 6.3,3.6 0,7.3 -6.3,3.6 -6.3,-3.6 0,-7.3"
      fill={color}
    />
  {:else if shape === 'diamond-ring'}
    <polygon
      points="0,-7.4 7.4,0 0,7.4 -7.4,0"
      fill="none"
      stroke={color}
      stroke-width="2.3"
      stroke-linejoin="round"
    />
  {:else if shape === 'square-ring'}
    <rect
      x="-5.8"
      y="-5.8"
      width="11.6"
      height="11.6"
      rx="1.5"
      fill="none"
      stroke={color}
      stroke-width="2.3"
    />
  {:else if shape === 'x-mark'}
    <path
      d="M-5.8,-5.8 L5.8,5.8 M5.8,-5.8 L-5.8,5.8"
      fill="none"
      stroke={color}
      stroke-width="2.8"
      stroke-linecap="round"
    />
  {:else if shape === 'pill'}
    <rect
      x="-8.3"
      y="-3.9"
      width="16.6"
      height="7.8"
      rx="3.9"
      fill={color}
    />
  {:else if shape === 'triangle-ring'}
    <polygon
      points="0,-7.2 6.7,5.5 -6.7,5.5"
      fill="none"
      stroke={color}
      stroke-width="2.3"
      stroke-linejoin="round"
    />
  {:else if shape === 'chevron'}
    <path
      d="M-3.2,-6.2 L4.6,0 L-3.2,6.2"
      fill="none"
      stroke={color}
      stroke-width="2.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  {:else if shape === 'square-dot'}
    <rect
      x="-6"
      y="-6"
      width="12"
      height="12"
      rx="1.4"
      fill="none"
      stroke={color}
      stroke-width="2.1"
    />
    <circle
      r="2.6"
      fill={color}
    />
  {:else}
    <circle
      r="6.7"
      fill="none"
      stroke={color}
      stroke-width="1.7"
    />
    <circle
      r="3.4"
      fill="none"
      stroke={color}
      stroke-width="1.7"
    />
  {/if}
</svg>

<style>
  .dot-swatch {
    display: block;
    flex: none;
  }
</style>
