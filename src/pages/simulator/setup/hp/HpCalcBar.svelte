<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import type { HpVerdict } from '../../reports/outcomes/hp/hp-needed';
  import RunBar from '../../shell/RunBar.svelte';

  /**
   * The HP calculator's run bar: Calculate HP until calculated once, then Recalculate, which waits disabled
   * until an input changes and then runs ahead of the slower auto-recalc timer.
   */
  interface Props {
    hasCourse: boolean;
    hasRun: boolean;
    verdict?: HpVerdict;
    /** Stamina that is enough in 8 of 10 races, when any is. */
    stamina?: number;
    error: string;
    busy: boolean;
    pending: boolean;
    dirty?: boolean;
    canRun: boolean;
    oncalculate: () => void;
    onrecalculate?: () => void;
  }

  let {
    hasCourse,
    hasRun,
    verdict,
    stamina,
    error,
    busy,
    pending,
    dirty = false,
    canRun,
    oncalculate,
    onrecalculate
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
    if (failed || !hasRun) return 'Simulates 1,000 races against changing rivals';
    if (busy) return 'Running 1,000 races…';
    if (dirty) return 'Inputs changed, click Recalculate';
    if (pending) return 'Updating…';

    const parts = verdict ? [verdict.detail] : [];
    if (stamina) parts.push(stamina.toLocaleString('en-US') + ' stamina covers 8 in 10 races');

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
  {#if hasRun}
    <Button
      size="sm"
      icon="refresh"
      disabled={busy || !canRun || !(dirty || failed)}
      onclick={onrecalculate ?? oncalculate}
    >
      Recalculate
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
