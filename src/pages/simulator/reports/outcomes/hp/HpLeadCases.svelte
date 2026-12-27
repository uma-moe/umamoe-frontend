<script lang="ts">
  import type { LeadCase } from './hp-lead';
  import { whole } from './hp-result';

  let { cases, runaway }: { cases: LeadCase[]; runaway: boolean } = $props();

  const style = $derived(runaway ? 'Runaway' : 'Front Runner');
  const percent = (share: number) => Math.round(share * 100) + '%';
</script>

<section class="lead">
  <h3>Alone in front or not</h3>
  <p>Two {style}s fight for the lead early in the race, and that burns HP.</p>
  <table>
    <thead>
      <tr>
        <th scope="col">Rivals</th>
        <th scope="col">Enough HP</th>
        <th scope="col">Stamina for 8 in 10</th>
        <th scope="col">Simulated races</th>
      </tr>
    </thead>
    <tbody>
      {#each cases as row (row.contested)}
        <tr>
          <th scope="row">{row.contested ? 'Another ' + style : 'No other ' + style}</th>
          <td class="enough">{percent(row.enough)}</td>
          <td>{row.stamina ? whole(row.stamina) : 'Needs recovery'}</td>
          <td>{percent(row.races)}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>

<style>
  .lead {
    display: grid;
    gap: 4px;
    padding: 7px 10px 8px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2, transparent);
    font-size: 12px;
    line-height: 1.5;
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    font-size: 12px;
    font-weight: 650;
  }
  p {
    color: var(--text-secondary);
  }
  table {
    width: 100%;
    max-width: 560px;
    border-collapse: collapse;
  }
  th,
  td {
    padding: 3px 0 3px 10px;
    border-top: 1px solid var(--border-subtle);
    font-weight: 500;
    text-align: right;
  }
  th:first-child {
    padding-left: 0;
    text-align: left;
  }
  thead th {
    border-top: 0;
    color: var(--text-secondary);
  }
  .enough {
    font-weight: 700;
  }
</style>
