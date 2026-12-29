<script lang="ts">
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import type { StatNames } from './training-display';

  interface Props {
    icon: boolean;
    names: StatNames;
    /** Keeps the last one switched on, where nothing else tells the stats apart. */
    required?: boolean;
  }

  let { icon = $bindable(), names = $bindable(), required = false }: Props = $props();

  const short = $derived(names === 'short' || names === 'both');
  const full = $derived(names === 'full' || names === 'both');
  const single = $derived(required && Number(icon) + Number(short) + Number(full) === 1);

  function change(nextShort: boolean, nextFull: boolean) {
    if (nextShort && nextFull) names = 'both';
    else if (nextShort) names = 'short';
    else names = nextFull ? 'full' : 'hidden';
  }
</script>

<div class="checks">
  <Checkbox
    id="stat-name-icon"
    label="Icon"
    checked={icon}
    disabled={single && icon}
    onchange={(checked) => (icon = checked)}
  />
  <Checkbox
    id="stat-name-short"
    label="Short name"
    checked={short}
    disabled={single && short}
    onchange={(checked) => change(checked, full)}
  />
  <Checkbox
    id="stat-name-full"
    label="Full name"
    checked={full}
    disabled={single && full}
    onchange={(checked) => change(short, checked)}
  />
</div>

<style>
  @import './check-grid.css';
</style>
