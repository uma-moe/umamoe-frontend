<script lang="ts">
  import HpBudgetStrip from '../outcomes/hp/HpBudgetStrip.svelte';
  import { RACE_PHASES, type StaminaRunner } from '../outcomes/stamina-report';

  /** Where one runner's HP goes in her average race, drawn with the HP calculator's budget strip. */
  let { stamina }: { stamina: StaminaRunner } = $props();

  const phases = $derived(
    (stamina.phases ?? []).map((value, index) => ({
      label: RACE_PHASES[index]?.name ?? 'Phase ' + (index + 1),
      value,
      color: RACE_PHASES[index]?.color ?? 'var(--text-muted)'
    }))
  );
</script>

{#if stamina.maxHp && phases.length > 0}
  <section
    class="report-block report-card"
    aria-label="Where the HP goes"
  >
    <header class="section-heading">
      <h3>Where the HP goes</h3>
    </header>
    <HpBudgetStrip
      maxHp={stamina.maxHp.mean}
      recovered={stamina.received ?? 0}
      debuffs={stamina.drained ?? 0}
      left={stamina.left ?? 0}
      {phases}
    />
  </section>
{/if}

<style>
  @import '../../../competitive/race-analysis/diagnostics/diagnostics-section.css';
  @import '../../../competitive/race-analysis/diagnostics/report-card.css';
  @import '../../../competitive/race-analysis/diagnostics/report/report-section.css';
</style>
