<script lang="ts">
  import type { HpCase } from './hp-cases';
  import { whole } from './hp-result';

  interface Props {
    title: string;
    /** Why the cases differ, in a sentence. */
    note: string;
    /** Heading of the first column. */
    heading: string;
    cases: HpCase[];
    /** Names a case by its number of rivals. */
    label: (rivals: number) => string;
  }

  let { title, note, heading, cases, label }: Props = $props();

  const percent = (share: number) => Math.round(share * 100) + '%';
</script>

<section class="cases">
  <h3>{title}</h3>
  <p>{note}</p>
  <table>
    <thead>
      <tr>
        <th scope="col">{heading}</th>
        <th scope="col">Enough HP</th>
        <th scope="col">Stamina for 8 in 10</th>
        <th scope="col">Races</th>
      </tr>
    </thead>
    <tbody>
      {#each cases as row (row.rivals)}
        <tr>
          <th scope="row">{label(row.rivals)}</th>
          <td class="enough">{percent(row.enough)}</td>
          <td>{row.stamina ? whole(row.stamina) : 'Needs recovery'}</td>
          <td>{percent(row.races)}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>

<style>
  .cases {
    align-content: start;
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
    max-width: 620px;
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
