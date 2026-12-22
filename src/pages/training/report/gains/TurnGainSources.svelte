<script lang="ts">
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import { signed, statNames } from '../../logs/compare';
  import type { AnalyzedTurnRow } from '../../training-analysis';
  import { metricLabel, type TurnMetric } from '../scenario-trends';
  import { turnGains } from './turn-gains';

  interface Props {
    row: AnalyzedTurnRow;
    next: AnalyzedTurnRow;
    metric?: Exclude<TurnMetric, 'Orange bonds'>;
  }

  let { row, next, metric }: Props = $props();

  const breakdown = $derived(turnGains(row, next));
  const showStats = $derived(!metric || metric === 'Stats');
  const rows = $derived.by(() => {
    const all = breakdown?.rows ?? [];
    if (!metric) return all;
    if (metric === 'Stats') return all.filter((part) => part.stats != null);

    const selected = metric;
    return all.filter(({ values }) => Boolean(values[selected]));
  });
  const stats = $derived(
    showStats ? statNames.filter((stat) => rows.some(({ values }) => values[stat])) : []
  );
  const extras = ['SP', 'Energy', 'Fans'] as const;
  const resources = $derived(
    metric ? [] : extras.filter((key) => rows.some(({ values }) => values[key]))
  );
  const inheritanceUnknown = $derived(
    showStats && breakdown?.inheritance && !breakdown.inheritanceStatsKnown
  );
</script>

{#if rows.length || inheritanceUnknown}
  <section
    class="sources"
    aria-label="Gain sources"
  >
    {#if rows.length}
      <table aria-label="Gains by source">
        <thead class="table-heading">
          <tr>
            <th scope="col">
              <div class="heading">
                Gain sources
                <InspectPopover label="How gains are attributed">
                  {#snippet trigger()}<InfoIcon />{/snippet}
                  <div class="explanation">
                    <p>
                      Training estimates match the selected offer to the observed change in each
                      stat. Offers already include scenario bonuses.
                    </p>
                    <p>
                      Event and inheritance estimates use readings taken between actions. Race
                      amounts come from recorded payouts.
                    </p>
                    <p>
                      Unattributed covers any remaining change, including effects the log could not
                      separate.
                    </p>
                  </div>
                </InspectPopover>
              </div>
            </th>
            {#each stats as stat}
              <th
                class="stat"
                scope="col"
              >
                <img
                  src={statIcon(stat)}
                  width="16"
                  height="16"
                  alt={stat}
                  title={stat}
                />
              </th>
            {/each}
            {#if metric}
              <th scope="col">{metricLabel(metric)}</th>
            {:else}
              {#if stats.length}<th scope="col">Stats</th>{/if}
              {#each resources as key}<th scope="col">{key}</th>{/each}
            {/if}
          </tr>
        </thead>
        <tbody>
          {#each rows as part}
            <tr>
              <th scope="row">
                {part.source}
                {#if part.estimated}<span class="estimate">Est.</span>{/if}
                {#if stats.length}
                  <div class="compact-stats">
                    {#each stats as stat}
                      {@const amount = part.values[stat]}
                      {#if amount}
                        <span>
                          <img
                            src={statIcon(stat)}
                            width="14"
                            height="14"
                            alt={stat}
                          />
                          {signed(amount)}
                        </span>
                      {/if}
                    {/each}
                  </div>
                {/if}
              </th>
              {#each stats as stat}
                <td class="stat">{signed(part.values[stat] ?? null)}</td>
              {/each}
              {#if metric && metric !== 'Stats'}
                <td>{signed(part.values[metric] ?? null)}</td>
              {:else}
                {#if stats.length}<td>{signed(part.stats)}</td>{/if}
                {#each resources as key}<td>{signed(part.values[key] ?? null)}</td>{/each}
              {/if}
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    {#if inheritanceUnknown}
      <p>Inheritance activated. The log doesn’t separate its stat gains.</p>
    {/if}
  </section>
{/if}

<style>
  @import './turn-gain-sources.css';
  @import '@/components/data/table-heading.css';
</style>
