<script lang="ts">
  import { whole } from './hp-result';

  export interface HpBudgetPhase {
    label: string;
    value: number;
    color: string;
  }

  let {
    maxHp,
    recovered = 0,
    debuffs = 0,
    left = 0,
    short = 0,
    phases = []
  }: {
    maxHp: number;
    recovered?: number;
    debuffs?: number;
    left?: number;
    short?: number;
    phases: HpBudgetPhase[];
  } = $props();

  const supply = $derived(Math.max(1, maxHp + recovered));
  const usedTotal = $derived(
    phases.reduce((sum, phase) => sum + Math.max(0, phase.value), 0) +
      Math.max(0, debuffs) +
      Math.max(0, left)
  );
  // Scale the bar against the larger of total supply or total demand (when she runs short).
  const scale = $derived(Math.max(supply, usedTotal, 1));

  const pct = (value: number) => Math.max(0, (value / scale) * 100) + '%';

  const segments = $derived([
    ...phases
      .filter((phase) => phase.value > 0.5)
      .map((phase) => ({
        label: phase.label,
        value: phase.value,
        color: phase.color,
        kind: 'phase' as const
      })),
    ...(debuffs > 0.5
      ? [
          {
            label: 'Debuffs',
            value: debuffs,
            color: 'var(--accent-error)',
            kind: 'drain' as const
          }
        ]
      : []),
    ...(left > 0.5
      ? [
          {
            label: 'Left',
            value: left,
            color: 'var(--accent-success)',
            kind: 'left' as const
          }
        ]
      : [])
  ]);

  const hasShortfall = $derived(short > 0.5);
  const hasRecovery = $derived(recovered > 0.5);
  // Show a single unambiguous vertical marker when HP ran out before finish, or when recovery extended base Max HP.
  const marker = $derived.by(() => {
    if (hasShortfall) {
      return {
        at: supply,
        label: 'HP ran out',
        value: supply,
        title:
          'HP ran out here (' +
          whole(supply) +
          ' HP total pool, ' +
          whole(short) +
          ' HP short of finish)'
      };
    }

    if (hasRecovery) {
      return {
        at: maxHp,
        label: 'Max HP',
        value: maxHp,
        title: 'Base Max HP: ' + whole(maxHp) + ' (before +' + whole(recovered) + ' HP recovery)'
      };
    }

    return undefined;
  });

  const ariaSummary = $derived(
    segments.map((part) => part.label + ' ' + whole(part.value) + ' HP').join(', ') +
      ', from ' +
      whole(maxHp) +
      ' max HP' +
      (hasRecovery ? ' and +' + whole(recovered) + ' HP recovered' : '') +
      (hasShortfall ? ', ' + whole(short) + ' HP short' : '')
  );
</script>

<div class="hp-budget">
  <div class="budget-stats">
    <span>
      Max <b>{whole(maxHp)}</b>
    </span>
    {#if hasRecovery}
      <span class="gain">
        Rec <b>+{whole(recovered)}</b>
      </span>
    {/if}
    {#if debuffs > 0.5}
      <span class="loss">
        Debuff <b>−{whole(debuffs)}</b>
      </span>
    {/if}
    {#if hasShortfall}
      <span class="loss">
        Short <b>−{whole(short)}</b>
      </span>
    {:else}
      <span class="gain">
        Left <b>{whole(left)}</b>
      </span>
    {/if}
  </div>

  <div
    class="track"
    role="img"
    aria-label={ariaSummary}
  >
    <span
      class="fill"
      style:width={pct(usedTotal)}
    >
      {#each segments as part (part.label)}
        <i
          class={part.kind}
          style:flex-grow={Math.max(0, part.value)}
          style:background={part.kind === 'left' ? undefined : part.color}
          title={part.label + ': ' + whole(part.value) + ' HP'}
        ></i>
      {/each}
    </span>
    {#if hasShortfall}
      <span
        class="shortfall-overhang"
        style:left={pct(supply)}
        title={'Ran out of HP here (' + whole(short) + ' HP short of the finish)'}
        aria-hidden="true"
      ></span>
    {/if}
    {#if marker}
      <i
        class="pool-mark"
        style:left={pct(marker.at)}
        title={marker.title}
      ></i>
    {/if}
  </div>

  <div class="legend">
    {#each segments as part (part.label)}
      <span class="legend-item">
        <i
          class={'swatch ' + part.kind}
          style:background={part.kind === 'left' ? undefined : part.color}
          aria-hidden="true"
        ></i>
        <span>{part.label}</span>
        <b>{whole(part.value)}</b>
      </span>
    {/each}
    {#if marker}
      <span class="legend-item">
        <i
          class="swatch-mark"
          aria-hidden="true"
        ></i>
        <span>{marker.label}</span>
        <b>{whole(marker.value)}</b>
      </span>
    {/if}
  </div>
</div>

<style>
  .hp-budget {
    display: grid;
    gap: 5px;
    min-width: 0;
  }

  .budget-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    font-size: 11px;
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .budget-stats b {
    font-weight: 650;
    color: var(--text-primary);
  }

  .budget-stats .gain b {
    color: var(--accent-success);
  }

  .budget-stats .loss b {
    color: var(--accent-error);
  }

  .track {
    position: relative;
    height: 18px;
    border-radius: 3px;
    background: var(--surface-3, color-mix(in srgb, var(--text-secondary) 10%, transparent));
  }

  .fill {
    position: absolute;
    inset-block: 3px;
    left: 0;
    display: flex;
    gap: 1px;
    border-radius: 3px;
    overflow: hidden;
  }

  .fill i {
    min-width: 0;
    height: 100%;
  }

  .fill .drain {
    opacity: 0.88;
  }

  .fill .left {
    background: color-mix(in srgb, var(--accent-success) 45%, transparent);
    border-radius: 0 3px 3px 0;
  }

  .shortfall-overhang {
    position: absolute;
    inset-block: 3px;
    right: 0;
    border-radius: 0 3px 3px 0;
    background: repeating-linear-gradient(-45deg, rgba(0, 0, 0, 0.28) 0 3px, transparent 3px 6px);
    pointer-events: none;
  }

  .pool-mark {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    border-radius: 1px;
    background: var(--text-primary);
    transform: translateX(-50%);
    box-shadow: 0 0 0 1.5px var(--surface-1);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 10px;
    font-size: 10px;
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }

  .legend-item b {
    font-weight: 600;
    color: var(--text-primary);
  }

  .swatch {
    width: 8px;
    height: 7px;
    border-radius: 2px;
  }

  .swatch.left {
    background: color-mix(in srgb, var(--accent-success) 45%, transparent);
  }

  .swatch-mark {
    width: 2px;
    height: 10px;
    background: var(--text-primary);
  }
</style>
