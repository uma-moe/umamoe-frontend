<script lang="ts">
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { HP_ACCURACY } from './hp-accuracy';

  const races = HP_ACCURACY.races.toLocaleString('en-US');
  /** Good odds, but not a sure thing: where it matters most that the figure holds. */
  const likely = HP_ACCURACY.answers[3]!;
</script>

<Disclosure
  id="hp-accuracy"
  title="Can I trust this?"
  description={'When it said ' +
    likely.said +
    '%, ' +
    likely.held +
    '% had enough HP in real CM fields'}
  compact
>
  <div class="accuracy">
    <p>
      One Uma from each of {races} real fields ({HP_ACCURACY.meetings}) was entered here with the HP
      debuffs her opponents had. This is how often she then had enough HP in her race. For a Front
      Runner or Runaway, the row that fits her race counts.
    </p>
    <div class="tables">
      <table>
        <thead>
          <tr>
            <th scope="col">Calculator said</th>
            <th scope="col">Had enough HP</th>
            <th scope="col">Races</th>
          </tr>
        </thead>
        <tbody>
          {#each HP_ACCURACY.answers as answer (answer.said)}
            <tr>
              <th scope="row">{answer.said}%</th>
              <td>{answer.held}%</td>
              <td>{answer.races.toLocaleString('en-US')}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      <table>
        <thead>
          <tr>
            <th scope="col">Distance</th>
            <th scope="col">Right call</th>
            <th scope="col">Best possible</th>
          </tr>
        </thead>
        <tbody>
          {#each HP_ACCURACY.distances as row (row.metres)}
            <tr>
              <th scope="row">{row.metres.toLocaleString('en-US')} m{row.racedAgain ? '*' : ''}</th>
              <td>{row.right}%</td>
              <td>{row.withRealBuilds}%</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <p>
      Best possible is the race simulator with all nine real builds. The rest is luck in the race.
      Fields marked * have no recording that fits the current game version, so their real builds
      were raced again in the simulator.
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
  .tables {
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    gap: 8px 32px;
  }
  table {
    flex: 1 1 260px;
    max-width: 440px;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 3px 0;
    border-top: 1px solid var(--border-subtle);
    font-weight: 500;
    text-align: right;
  }
  th:first-child {
    text-align: left;
  }
  thead th {
    border-top: 0;
  }
  tbody th,
  td {
    color: var(--text-primary);
  }
</style>
