<script lang="ts">
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { HP_ACCURACY } from './hp-accuracy';

  const races = HP_ACCURACY.races.toLocaleString('en-US');
</script>

<Disclosure
  id="hp-accuracy"
  title="How often is this right?"
  description={HP_ACCURACY.right + '% of ' + races + ' recorded CM races'}
  compact
>
  <div class="accuracy">
    <p>
      One Uma from each of {races} real races ({HP_ACCURACY.meetings}) was entered here with the HP
      debuffs her opponents had. This is how the answers compare with what happened to her.
    </p>
    <table class="accuracy-table">
      <thead>
        <tr>
          <th scope="col">Calculator said</th>
          <th scope="col">Really had enough HP</th>
          <th scope="col">Races</th>
        </tr>
      </thead>
      <tbody>
        {#each HP_ACCURACY.bands as band (band.said)}
          <tr>
            <td>{band.said}</td>
            <td>{band.held}%</td>
            <td>{band.races.toLocaleString('en-US')}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p>
      Even with all nine real builds, the race simulator is right in {HP_ACCURACY.withRealBuilds}%.
      The rest is luck in the race. {HP_ACCURACY.limits}
    </p>
  </div>
</Disclosure>

<style>
  .accuracy {
    display: grid;
    gap: 8px;
    padding: 4px 10px 10px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .accuracy p {
    max-width: 78ch;
    margin: 0;
  }
  .accuracy-table {
    width: 100%;
    max-width: 440px;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  .accuracy-table th,
  .accuracy-table td {
    padding: 3px 0;
    border-top: 1px solid var(--border-subtle);
    text-align: right;
  }
  .accuracy-table th:first-child,
  .accuracy-table td:first-child {
    text-align: left;
  }
  .accuracy-table thead th {
    border-top: 0;
    font-weight: 500;
  }
  .accuracy-table td {
    color: var(--text-primary);
  }
</style>
