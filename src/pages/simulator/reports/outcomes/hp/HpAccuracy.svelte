<script lang="ts">
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import type { DebuffMode } from '../../../setup/hp/hp-plan';
  import { HP_ACCURACY } from './hp-accuracy';

  /** How the debuffs behind the result on the page were entered. */
  let { debuffMode }: { debuffMode: DebuffMode } = $props();

  const shown = $derived(HP_ACCURACY[debuffMode]);
  /** Good odds, but not a sure thing: where it matters most that the figure holds. */
  const likely = $derived(shown.answers[3]!);
</script>

{#snippet answers(title: string, { answers }: (typeof HP_ACCURACY)['usual'])}
  <table>
    <caption>{title}</caption>
    <thead>
      <tr>
        <th scope="col">Calculator said</th>
        <th scope="col">Had enough HP</th>
        <th scope="col">Races</th>
      </tr>
    </thead>
    <tbody>
      {#each answers as answer (answer.said)}
        <tr>
          <th scope="row">{answer.said}%</th>
          <td>{answer.held}%</td>
          <td>{answer.races.toLocaleString('en-US')}</td>
        </tr>
      {/each}
    </tbody>
  </table>
{/snippet}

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
      One Uma from each of {HP_ACCURACY.races.toLocaleString('en-US')} real fields ({HP_ACCURACY.meetings})
      was entered here. This is how often she then had enough HP in her race. For a Front Runner or
      Runaway, the row that fits her race counts.
    </p>
    <div class="tables">
      {@render answers('Usual in CM', HP_ACCURACY.usual)}
      {@render answers('Real debuffs in the room', HP_ACCURACY.room)}
      {@render answers('Real debuffs that hit her', HP_ACCURACY.hit)}
    </div>
    <p>
      It calls {HP_ACCURACY.usual.right}% of races right on the usual debuffs, {HP_ACCURACY.room
        .right}% when it knows the room and {HP_ACCURACY.hit.right}% when it knows what hit her. The
      race simulator with all nine real builds gets {HP_ACCURACY.withRealBuilds}%, so most of the
      rest is luck.
    </p>
    <p>
      Fields from CM11 and CM20 have no recording that fits the current game version, so their real
      builds were raced again in the simulator. What is usual comes from CM16 to CM21, so the next
      CM is the first real test.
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
  caption {
    padding-bottom: 2px;
    font-weight: 650;
    text-align: left;
    color: var(--text-primary);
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
