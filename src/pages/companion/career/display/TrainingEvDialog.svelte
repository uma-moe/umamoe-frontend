<script lang="ts">
  import type { CareerFacilityColumn } from '@/components/game/career-types';
  import Dialog from '@/components/overlays/Dialog.svelte';

  interface Props {
    selected: CareerFacilityColumn;
    columns: CareerFacilityColumn[];
    compare: boolean;
    onclose: () => void;
  }

  let { selected, columns, compare, onclose }: Props = $props();

  const factors = [
    ['stats', 'Stats'],
    ['skillPoints', 'Skill points'],
    ['bond', 'Useful bond'],
    ['breakpoints', 'Bond threshold'],
    ['rainbows', 'Rainbow training'],
    ['hints', 'Hint marks'],
    ['energy', 'Energy'],
    ['risk', 'Failure risk'],
    ['doubleShard', 'Double shard'],
    ['wisdomTarget', 'Wisdom target'],
    ['ancestors', 'Ancestors chance'],
    ['blueBurst', 'Blue Burst'],
    ['floor', 'Minimum score']
  ] as const;

  const leader = $derived(compare ? columns.find((col) => col.isRecommended) : undefined);
  const first = $derived(leader ?? selected);
  const second = $derived.by(() => {
    if (!leader) return;
    if (leader.id !== selected.id) return selected;

    let runnerUp: CareerFacilityColumn | undefined;
    for (const column of columns) {
      if (column.id === leader.id) continue;
      if (!runnerUp || column.evScore > runnerUp.evScore) runnerUp = column;
    }

    return runnerUp;
  });

  const rows = $derived(
    factors
      .map(([key, label]) => {
        const points = first.evBreakdown[key];
        const other = second?.evBreakdown[key] ?? 0;
        return { key, label, points, other, difference: points - other };
      })
      .filter((row) => row.key === 'stats' || row.points !== 0 || row.other !== 0)
  );

  const firstScore = $derived(first.evScore.toFixed(1));
  const secondScore = $derived(second?.evScore.toFixed(1));
  const lead = $derived(Number(firstScore) - Number(secondScore ?? 0));
  const advantage = $derived(
    rows.reduce((best, row) => (row.difference > best.difference ? row : best))
  );
  const offers = $derived(second ? [first, second] : [first]);

  const signed = new Intl.NumberFormat('en', {
    signDisplay: 'exceptZero',
    maximumFractionDigits: 2
  }).format;

  // Keep the explanation readable even when the training panel is scaled down.
  function unscaleDialog(host: HTMLDivElement & { currentCSSZoom?: number }) {
    const zoom = host.currentCSSZoom ?? 1;
    host.style.zoom = String(1 / zoom);
  }
</script>

<div
  class="ev-dialog"
  {@attach unscaleDialog}
>
  <Dialog
    open
    compact
    title="Training EV"
    contentPadding="12px 16px"
    mobileContentPadding="12px"
    {onclose}
  >
    <div class="explanation">
      {#if second && lead > 0}
        <p class="lead">{first.label} leads {second.label} by {lead.toFixed(1)} EV</p>
        <p>
          {first.label} has its biggest advantage in
          <strong>{advantage.label} ({signed(advantage.difference)} EV).</strong>
        </p>
      {:else if second}
        <p class="lead">{first.label} and {second.label} are tied to one decimal place</p>
      {:else}
        <p class="lead">{selected.label} training</p>
      {/if}

      <table aria-label="Expected value in EV points">
        <thead>
          <tr>
            <th scope="col">EV points</th>
            <th scope="col">{first.label}</th>
            {#if second}
              <th scope="col">{second.label}</th>
              <th scope="col">Gap</th>
            {/if}
          </tr>
        </thead>
        <tbody>
          {#each rows as row (row.key)}
            <tr>
              <th scope="row">{row.label}</th>
              <td>{signed(row.points)}</td>
              {#if second}
                <td>{signed(row.other)}</td>
                <td
                  class:positive={row.difference >= 0.05}
                  class:negative={row.difference <= -0.05}
                >
                  {signed(row.difference)}
                </td>
              {/if}
            </tr>
          {/each}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">EV score</th>
            <td>{firstScore}</td>
            {#if second}
              <td>{secondScore}</td>
              <td>{signed(lead)}</td>
            {/if}
          </tr>
        </tfoot>
      </table>

      {#each offers as col (col.id)}
        {#if col.gmTooltipDetail}
          <p class="scenario">
            <strong>{col.label}</strong>
            <span>{col.gmTooltipDetail}.</span>
          </p>
        {/if}
      {/each}
      {#if offers.some((col) => col.usefulBondGain > 0)}
        <p>
          Useful bond stops at 80 for regular supports and 60 for eligible guests. Reaching that
          threshold earns extra EV, especially early in a run.
        </p>
      {/if}
      <p>EV uses overcap-adjusted stats. Scores are rounded for display.</p>
    </div>
  </Dialog>
</div>

<style>
  @import './training-ev-dialog.css';
</style>
