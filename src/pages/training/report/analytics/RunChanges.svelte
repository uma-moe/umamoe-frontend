<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Icon from '@/components/Icon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import { decision, signed, statNames } from '../../logs/compare';
  import type { AnalyzedTurnRow } from '../../training-analysis';
  import { metricLabel, type TurnMetric, type TurnSample } from '../scenario-trends';
  import TurnGainSources from '../gains/TurnGainSources.svelte';

  interface Props {
    row?: AnalyzedTurnRow;
    sample: TurnSample;
    metric: TurnMetric;
    next?: AnalyzedTurnRow;
    runHref?: string;
  }

  let { row, next, sample, metric, runHref }: Props = $props();

  const turn = $derived(sample.point.turn);
  const stat = $derived(row?.action === 'training' ? statNames[row.facility ?? -1] : undefined);
  const action = $derived(stat ? stat + ' training' : (decision(row) ?? 'Action unknown'));
</script>

<div
  class="outcome"
  role="group"
  aria-label="Turn outcome"
>
  {#if row}
    <div class="choice">
      <span>Turn {turn} action{row.inferred ? ' (estimated)' : ''}</span>
      <strong title={action}>
        {#if stat}
          <img
            src={statIcon(stat)}
            width="16"
            height="16"
            alt=""
          />
        {/if}
        <span>{action}</span>
      </strong>
    </div>

    <div class="change">
      <div class="label">
        {metricLabel(metric)}
        <InspectPopover label="About turn changes">
          {#snippet trigger()}<InfoIcon />{/snippet}
          <p>
            Each bar compares the start of one turn with the start of the next. The change includes
            events and purchases as well as the chosen action.
          </p>
        </InspectPopover>
      </div>
      {#if sample.personal == null}
        <span>No reading at T{turn}</span>
      {:else if sample.next == null || sample.net == null}
        <span>Next turn unavailable</span>
      {:else}
        <div class="values">
          <span>T{turn}</span>
          <strong>{sample.personal.toLocaleString('en-US')}</strong>
          <Icon
            name="arrow-right"
            size={14}
          />
          <span>T{turn + 1}</span>
          <strong>{sample.next.toLocaleString('en-US')}</strong>
          <strong
            class="net"
            class:negative={sample.net < 0}
          >
            ({signed(sample.net)})
          </strong>
        </div>
      {/if}
    </div>
  {:else}
    <span class="missing">Turn {turn} was not recorded in this run.</span>
  {/if}
  {#if runHref}
    <Button
      size="sm"
      variant="secondary"
      href={row ? runHref + '#t=' + turn : runHref}
    >
      {row ? 'View turn ' + turn + ' in report' : 'Open run'}
    </Button>
  {/if}
</div>

{#if row && next && sample.net != null && metric !== 'Orange bonds'}
  <TurnGainSources
    {row}
    {next}
    {metric}
  />
{/if}

<style>
  @import './run-changes.css';
</style>
