<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import type { AnalyzedTurnRow } from '../../training-analysis';
  import type { PaceScenario } from '../../turn-pace';
  import { runChoices } from './year-choices';

  interface Props {
    phases: NonNullable<PaceScenario['phases']>;
    turns: AnalyzedTurnRow[];
  }

  let { phases, turns }: Props = $props();

  const metrics = [
    'Train',
    'Rest',
    'Race',
    'Recreation',
    'Infirmary',
    'Friendship',
    'Stats / turn'
  ];
  const numbers = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
  let source = $state('community');
  let width = $state(680);
  const own = $derived(runChoices(turns));
  const personal = $derived((source === 'run' || !phases.length) && own.known > 0);
  const narrow = $derived(width < 550);
  const years = $derived(
    (personal ? own.rows : phases).map((phase) => {
      const rates = phase.percentages.map((rate) =>
        typeof rate === 'number' ? numbers.format(rate) + '%' : '-'
      );
      const gain = phase.gain == null ? '-' : numbers.format(phase.gain);
      return { label: phase.name, cells: [...rates, gain] };
    })
  );
  const headings = $derived(narrow ? years.map((year) => year.label) : metrics);
  const rows = $derived(
    narrow
      ? metrics.map((label, index) => ({
          label,
          cells: years.map((year) => year.cells[index] ?? '-')
        }))
      : years
  );
</script>

<Card padding="sm">
  <section bind:clientWidth={width}>
    <header>
      <h3>Choices by year</h3>
      <InspectPopover label="About choices by year">
        {#snippet trigger()}<InfoIcon />{/snippet}
        <div class="explanation">
          <span>
            Actions are shares of all recorded turns. Unknown choices can leave the total below
            100%.
          </span>
          <span>
            Friendship is the share of training sessions with friendship training. Stats per turn
            counts positive stat gains.
          </span>
          {#if turns.length}
            <span>
              This run has {own.known} known choices across {turns.length} turns, including {own.inferred}
              estimated from changes between turns.
            </span>
          {/if}
        </div>
      </InspectPopover>
      {#if own.known && phases.length}
        <SegmentedControl
          compact
          label="Yearly choices"
          bind:value={source}
          options={[
            { value: 'community', label: 'Community' },
            { value: 'run', label: 'This run' }
          ]}
        />
      {:else}
        <span class="source">{personal ? 'This run' : 'Community'}</span>
      {/if}
    </header>

    <table aria-label="Choices by year">
      <thead class="table-heading">
        <tr>
          <th scope="col">{narrow ? 'Action' : 'Year'}</th>
          {#each headings as label}
            <th scope="col">{label}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as row}
          <tr>
            <th scope="row">{row.label}</th>
            {#each row.cells as value, index}
              {@const metric = narrow ? row.label : headings[index]}
              <td class:gain={metric === 'Stats / turn' && value !== '-'}>{value}</td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>

    {#if personal && (own.inferred || own.known < turns.length)}
      <p>{own.known} of {turns.length} choices identified, {own.inferred} estimated</p>
    {/if}
  </section>
</Card>

<style>
  @import './year-choices.css';
  @import '@/components/data/table-heading.css';
</style>
