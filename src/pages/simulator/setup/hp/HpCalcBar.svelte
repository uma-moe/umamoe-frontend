<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import type { HpSpread, HpVerdict } from '../../reports/outcomes/hp/hp-needed';
  import RunBar from '../../shell/RunBar.svelte';

  /**
   * The HP calculator's run bar: Calculate HP until calculated once, then nudges clicking Recalculate
   * whenever inputs change before the slower auto-recalc timer fires.
   */
  interface Props {
    hasCourse: boolean;
    hasRun: boolean;
    spread?: HpSpread;
    verdict?: HpVerdict;
    error: string;
    busy: boolean;
    pending: boolean;
    dirty?: boolean;
    canRun: boolean;
    oncalculate: () => void;
    onrecalculate?: () => void;
    onshow: () => void;
  }

  let {
    hasCourse,
    hasRun,
    spread,
    verdict,
    error,
    busy,
    pending,
    dirty = false,
    canRun,
    oncalculate,
    onrecalculate,
    onshow
  }: Props = $props();

  const failed = $derived(Boolean(error) && !busy);
  const tone = $derived(failed ? 'bad' : verdict?.tone);

  const status = $derived.by(() => {
    if (failed) return 'Couldn’t calculate';
    if (!hasRun) return busy ? 'Calculating…' : 'Not calculated yet';
    if (busy) return 'Recalculating…';

    return verdict?.title ?? 'Calculated';
  });

  const detail = $derived.by(() => {
    if (failed || !hasRun) return 'Simulates 1,000 solo races';
    if (busy) return 'Running 1,000 solo races…';
    if (dirty) return 'Inputs changed, click Recalculate';
    if (pending) return 'Updating…';

    const parts: string[] = [];
    if (spread?.fullSpurtSpeed) parts.push(spread.fullSpurtSpeed.toFixed(2) + ' m/s');
    if (spread?.deathImpact) {
      const loss = spread.deathImpact.lengthsLost.p50;
      parts.push(loss < 0.05 ? 'Death <0.1 L' : 'Death −' + loss.toFixed(1) + ' L');
    } else if (verdict?.detail) {
      parts.push(verdict.detail);
    }

    if (spread?.needed) {
      parts.push('Needs ≈ ' + Math.round(spread.needed.p50).toLocaleString('en-US') + ' stam');
    }

    return parts.join(', ');
  });
</script>

<RunBar
  label="Calculate HP"
  {tone}
  {busy}
>
  {#snippet summary()}
    {#if !hasCourse}
      <span class="blocked">Pick a track and course first.</span>
    {:else}
      {#if verdict && !failed}
        <Icon
          name={verdict.tone === 'good' ? 'check' : 'warning'}
          size={16}
        />
      {/if}
      <strong>{status}</strong>
      {#if detail}<span>{detail}</span>{/if}
    {/if}
  {/snippet}
  {#if hasRun && (dirty || failed)}
    <Button
      size="sm"
      icon="refresh"
      disabled={busy || !canRun}
      onclick={onrecalculate ?? oncalculate}
    >
      Recalculate
    </Button>
  {:else if hasRun}
    <Button
      variant="ghost"
      size="sm"
      icon="chart"
      onclick={onshow}
    >
      See result
    </Button>
  {:else}
    <Button
      size="sm"
      icon="battery"
      disabled={busy || !canRun}
      onclick={oncalculate}
    >
      Calculate HP
    </Button>
  {/if}
</RunBar>
