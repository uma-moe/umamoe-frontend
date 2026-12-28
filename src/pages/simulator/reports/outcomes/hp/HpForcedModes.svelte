<script lang="ts">
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import type { ForcedModes } from '../../../requests/stamina-request';
  import { howOften, withForced, type ForcedMode, type Happens } from './hp-forced';

  interface Props {
    forced: ForcedModes;
    /** Whether she runs in front, where a position fight can happen. */
    leads: boolean;
    onchange: (forced: ForcedModes) => void;
  }

  let { forced, leads, onchange }: Props = $props();

  const OPTIONS = [
    { value: 'random', label: 'Random' },
    { value: 'never', label: 'Never' },
    { value: 'always', label: 'Always' }
  ];

  const modes = $derived<Array<[ForcedMode, string]>>([
    ...(leads ? [['spot_struggle', 'Position fight'] as [ForcedMode, string]] : []),
    ['rushed', 'Rushed']
  ]);
</script>

<div class="forced">
  {#each modes as [mode, label] (mode)}
    <div class="mode">
      <span aria-hidden="true">{label}</span>
      <SegmentedControl
        compact
        {label}
        options={OPTIONS}
        value={howOften(forced, mode)}
        onchange={(happens) => onchange(withForced(forced, mode, happens as Happens))}
      />
    </div>
  {/each}
</div>

<style>
  .forced,
  .mode {
    display: flex;
    align-items: center;
  }

  .forced {
    gap: 16px;
  }

  .mode {
    gap: 6px;
    font-size: 11px;
    white-space: nowrap;
  }

  /* Side by side under the title, each name over its toggle. */
  @media (max-width: 767px) {
    .forced {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
      gap: 8px;
    }

    .mode {
      display: grid;
      gap: 4px;
    }

    .mode :global(.segments) {
      width: 100%;
    }
  }
</style>
