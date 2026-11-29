<script lang="ts">
  import HpBudgetStrip from './HpBudgetStrip.svelte';
  import type { HpBillLine, HpPhaseBudget, hpBill } from './hp-needed';
  import { signed, whole } from './hp-result';

  interface Props {
    bill: NonNullable<ReturnType<typeof hpBill>>;
    budget?: HpPhaseBudget;
    /** The result has a distribution over many races, so the bill is the median race's. */
    median: boolean;
    /** The race decided the last spurt at a known HP. */
    decided: boolean;
  }

  let { bill, budget, median, decided }: Props = $props();
  function rowTone(item: HpBillLine): string {
    if (item.start) return 'start';
    if (item.label === 'Recovery') return 'plus';
    if (item.label === 'HP debuffs') return 'minus';
    if (item.label === 'At spurt check' && bill.decision && decided) {
      return item.hp < bill.decision.need ? 'total minus' : 'total';
    }

    if (item.total) return item.hp < 0 ? 'total minus' : 'total pass';
    return '';
  }
</script>

{#snippet line(item: HpBillLine)}
  <tr class={rowTone(item)}>
    <th scope="row">{item.label}</th>
    <td>{item.start || item.total ? whole(item.hp) : signed(item.hp)}</td>
  </tr>
{/snippet}

<section
  class="bill-card"
  aria-label="HP breakdown"
>
  <header class="bill-head">
    <h3>Where the HP goes</h3>
    <span class="meta">{median ? 'Median race' : 'Single race'}</span>
  </header>

  {#if budget}
    <HpBudgetStrip
      maxHp={budget.maxHp}
      recovered={budget.recovered}
      debuffs={budget.debuffs}
      left={budget.left}
      short={budget.short}
      phases={budget.phases}
    />
  {/if}

  <div
    class="bill-tables"
    class:with-budget={Boolean(budget)}
  >
    <table>
      <caption>{bill.after.length ? 'Before spurt check' : 'Whole race'}</caption>
      <tbody>
        {#each bill.before as item}
          {@render line(item)}
        {/each}
        {#if bill.decision && decided}
          <tr class="decision">
            <th scope="row">Full-spurt need</th>
            <td>{whole(bill.decision.need)}</td>
          </tr>
        {/if}
      </tbody>
    </table>
    {#if bill.after.length}
      <table>
        <caption>Last spurt</caption>
        <tbody>
          {#each bill.after as item}
            {@render line(item)}
          {/each}
        </tbody>
      </table>
    {/if}
  </div>
  {#if bill.wastedRecoveryHp >= 1}
    <p class="overheal">
      Overheal: <strong>{whole(bill.wastedRecoveryHp)} HP</strong>
      wasted above max HP
    </p>
  {/if}
</section>

<style>
  .bill-card {
    display: grid;
    gap: 8px;
    min-width: 0;
    padding: 8px 10px;
    border-radius: var(--radius-md);
    background: var(--surface-2, transparent);
    border: 1px solid var(--border-subtle);
  }

  .bill-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .bill-head h3 {
    margin: 0;
    font-size: 12px;
    font-weight: 650;
  }

  .meta {
    font-size: 11px;
    color: var(--text-secondary);
  }

  .bill-tables {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 16px;
    align-items: start;
  }

  .bill-tables.with-budget {
    padding-top: 6px;
    border-top: 1px solid var(--border-subtle);
  }

  .bill-tables table:only-of-type {
    grid-column: 1 / -1;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  caption {
    padding-bottom: 2px;
    border-bottom: 1px solid var(--border-subtle);
    font-size: 10px;
    font-weight: 600;
    color: var(--text-secondary);
    text-align: left;
  }

  th,
  td {
    padding: 2px 0;
    font-weight: 400;
    text-align: left;
    white-space: nowrap;
  }

  td {
    padding-left: 8px;
    text-align: right;
  }

  .plus td,
  .pass td {
    color: var(--accent-success);
  }

  .minus td {
    color: var(--accent-error);
  }

  .start th,
  .start td,
  .decision th,
  .decision td {
    color: var(--text-secondary);
  }

  .total th,
  .total td {
    border-top: 1px solid var(--border-primary);
    font-weight: 700;
  }

  .overheal {
    margin: 0;
    padding-top: 6px;
    border-top: 1px solid var(--border-subtle);
    font-size: 11px;
    color: var(--accent-warning);
    font-variant-numeric: tabular-nums;
  }

  .overheal strong {
    font-weight: 700;
  }

  @media (max-width: 600px) {
    .bill-card {
      padding: 8px;
    }

    .bill-tables {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
