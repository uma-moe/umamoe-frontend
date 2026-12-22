<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { difference, signed } from '../../logs/compare';
  import type { CareerGains } from './career-gains';
  import { gainSources, type GainSource } from './turn-gains';

  type Balance = CareerGains['stats'];
  type Amount = 'opening' | 'gains' | 'decreases' | 'net' | 'outside' | 'closing';

  let { a, b }: { a: CareerGains; b?: CareerGains } = $props();
  let expanded = $state(false);

  const metrics = [
    { key: 'stats', label: 'Stats' },
    { key: 'sp', label: 'SP' }
  ] as const;
  const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
  const available = $derived(metrics.filter(({ key }) => a[key].measured || b?.[key].measured));
  const hasGaps = $derived(available.some(({ key }) => a[key].outside || b?.[key].outside));

  function amount(balance: Balance, key: Amount) {
    if (key === 'opening' || key === 'closing' || key === 'outside') return balance[key];

    return balance.measured ? balance[key] : null;
  }

  function display(value: number | null, key: Amount) {
    if (value == null) return '-';
    if (key === 'outside' || key === 'net') return signed(value);

    return value.toLocaleString('en-US');
  }
</script>

{#snippet contribution(balance: Balance, source: GainSource)}
  {@const value = balance.sources[source]}
  {@const share = balance.gains && value != null ? value / balance.gains : null}
  {#if balance.measured && value != null}
    <td>
      <div class="contribution">
        <span
          class="track"
          aria-hidden="true"
        >
          <span style:width={100 * (share ?? 0) + '%'}></span>
        </span>
        <span class="share">{share == null ? '-' : percent.format(share)}</span>
        <strong>{value.toLocaleString('en-US')}</strong>
      </div>
    </td>
  {:else}
    <td title="No separate readings for this source">-</td>
  {/if}
{/snippet}

{#snippet balanceRow(label: string, key: Amount, left: Balance, right?: Balance)}
  {@const first = amount(left, key)}
  {@const second = right ? amount(right, key) : null}
  <tr
    class:total={key === 'gains'}
    class:subtotal={key === 'net' || key === 'closing'}
  >
    <th scope="row">{label}</th>
    <td>{display(first, key)}</td>
    {#if right}
      <td>{display(second, key)}</td>
      <td>{signed(difference(first, second))}</td>
    {/if}
  </tr>
{/snippet}

<Card padding="sm">
  <section
    class="career"
    class:comparison={b != null}
    aria-label="Whole run gains"
  >
    <div class="heading">
      <h3>Whole run gains</h3>
      <InspectPopover label="About whole run gains">
        {#snippet trigger()}<InfoIcon />{/snippet}
        <div class="explanation">
          <p>
            Shares use positive gains across all recorded turns. Starting values and decreases are
            separate. Changing the chart selection does not change these totals.
          </p>
          <p>
            Training estimates match the chosen offer to the observed change. Races use recorded
            payouts. Events and inheritance need readings on both sides. Unattributed gains have no
            clear source. A dash means the source could not be measured. A zero means no gains were
            recorded.
          </p>
          <p>
            SP counts observed increases. Buying skills between readings can hide some earnings.
            Decreases include spending. Gaps show changes outside measured turns.
          </p>
        </div>
      </InspectPopover>
      {#if available.length}
        <Button
          size="sm"
          variant="secondary"
          ariaExpanded={expanded}
          onclick={() => (expanded = !expanded)}
        >
          {expanded ? 'Hide balances' : 'Show balances'}
        </Button>
      {/if}
    </div>
    {#if available.length}
      <div class="ledgers">
        {#each available as metric}
          {@const left = a[metric.key]}
          {@const right = b?.[metric.key]}
          <div class="ledger">
            <div class="caption">
              <strong>{metric.label}</strong>
              <span>
                {#if right && b}
                  <span class="a">A {left.measured}/{a.intervals}</span>
                  <span class="b">B {right.measured}/{b.intervals}</span>
                {:else}
                  {left.measured}/{a.intervals}
                {/if}
                turns measured
              </span>
            </div>
            <table aria-label={'Whole run ' + metric.label + ' by source'}>
              <thead class="table-heading">
                <tr>
                  <th scope="col">Source</th>
                  {#if right}
                    <th
                      scope="col"
                      class="a"
                    >
                      Run A
                    </th>
                    <th
                      scope="col"
                      class="b"
                    >
                      Run B
                    </th>
                    <th scope="col">A - B</th>
                  {:else}
                    <th scope="col">
                      <div class="columns">
                        <span>Share</span>
                        <span>Gained</span>
                      </div>
                    </th>
                  {/if}
                </tr>
              </thead>
              <tbody>
                {#each gainSources as source}
                  {@const delta =
                    right && left.measured && right.measured
                      ? difference(left.sources[source], right.sources[source])
                      : null}
                  <tr>
                    <th scope="row">{source === 'Race' ? 'Races' : source}</th>
                    {@render contribution(left, source)}
                    {#if right}
                      {@render contribution(right, source)}
                      <td
                        class:a={delta != null && delta > 0}
                        class:b={delta != null && delta < 0}
                      >
                        {signed(delta)}
                      </td>
                    {/if}
                  </tr>
                {/each}
              </tbody>
              <tfoot>
                {@render balanceRow('Total gained', 'gains', left, right)}
                {#if expanded}
                  {@render balanceRow('Decreases', 'decreases', left, right)}
                  {@render balanceRow('Net change', 'net', left, right)}
                  {@render balanceRow('First reading', 'opening', left, right)}
                  {#if hasGaps}
                    {@render balanceRow('Gaps', 'outside', left, right)}
                  {/if}
                  {@render balanceRow(
                    left.finished && (!right || right.finished) ? 'At finish' : 'Last reading',
                    'closing',
                    left,
                    right
                  )}
                {/if}
              </tfoot>
            </table>
          </div>
        {/each}
      </div>
      {#if available.length === 1}
        <p>
          {available[0]?.key === 'stats'
            ? 'No consecutive SP readings.'
            : 'No consecutive stat readings.'}
        </p>
      {/if}
    {:else}
      <p>Gains need consecutive stat or SP readings.</p>
    {/if}
  </section>
</Card>

<style>
  @import './career-gains.css';
  @import '@/components/data/table-heading.css';
</style>
