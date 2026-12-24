<script lang="ts">
  import type { TargetProjection } from '@/lib/carat-planner/carat-planner';
  import { summarizePlannerIncome } from '../../income/planner-income-view';

  interface Props {
    projection: TargetProjection;
    fullPullDate: string;
    paidOnly: boolean;
    paidReserved: boolean;
  }

  let { projection, fullPullDate, paidOnly, paidReserved }: Props = $props();

  const before = $derived(projection.balanceBefore);
  const caratEntries = $derived(
    projection.income.filter(
      (entry) => entry.currency === 'free_jewels' || entry.currency === 'paid_jewels'
    )
  );
  const income = $derived(summarizePlannerIncome(caratEntries));
  const balances = $derived([
    { label: 'Free', start: before.freeJewels, end: projection.freeJewelsAfter },
    { label: 'Paid', start: before.paidJewels, end: projection.paidJewelsAfter },
    {
      label: 'Total',
      start: before.freeJewels + before.paidJewels,
      end: projection.freeJewelsAfter + projection.paidJewelsAfter
    }
  ]);
</script>

<div class="breakdown">
  <strong>Carats on {fullPullDate}</strong>
  <table aria-label="Carats before and after funded pulls">
    <thead>
      <tr>
        <th scope="col">Carats</th>
        <th scope="col">Before</th>
        <th scope="col">Spent</th>
        <th scope="col">After</th>
      </tr>
    </thead>
    <tbody>
      {#each balances as balance (balance.label)}
        <tr>
          <th scope="row">{balance.label}</th>
          <td>{balance.start.toLocaleString()}</td>
          <td>{(balance.start - balance.end).toLocaleString()}</td>
          <td>{balance.end.toLocaleString()}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  {#if paidOnly}
    <span>Only paid Carats can be spent on this banner.</span>
  {:else if paidReserved}
    <span>Paid Carats are reserved.</span>
  {/if}
  {#if projection.shortfallJewels > 0}
    <strong class="short">
      {projection.shortfallJewels.toLocaleString()}
      {paidOnly ? 'paid Carats' : 'Carats'} short
    </strong>
  {/if}
  {#if projection.shortfallJewels > 0 && !paidOnly && !projection.completed && projection.actualPulls === undefined}
    <span>
      The balance covers {projection.fundedPulls} of {projection.plannedPulls} planned pulls. Only funded
      pulls are deducted.
    </span>
  {/if}
  <strong>Scheduled before this pull</strong>
  {#if income.sources.length}
    <dl>
      {#each income.sources as source}
        <div>
          <dt>{source.label}</dt>
          <dd>{source.amountLabel}</dd>
        </div>
      {/each}
    </dl>
    {#if caratEntries.some((entry) => entry.amount < 0)}
      <span>Deductions stop when the balance reaches zero.</span>
    {/if}
  {:else}
    <span>No new Carats since the previous balance.</span>
  {/if}
</div>

<style>
  @import './planner-carat-breakdown.css';
</style>
