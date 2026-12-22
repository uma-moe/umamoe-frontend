<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import { onMount } from 'svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import {
    watchFactors,
    factorMetadata,
    factorLoadingState
  } from '@/lib/game-data/factors/factors';
  import {
    companionRepository,
    type TrainingRunDetail
  } from '@/pages/companion/companion-repository';
  import { getParseTier, type AnalyzedSparksSummary } from '../training-analysis';
  import { compareSparkRolls, sparkResult } from './sparks';
  let {
    run,
    summary,
    personal
  }: { run: TrainingRunDetail; summary: AnalyzedSparksSummary; personal: boolean } = $props();

  const roll = $derived(sparkResult(run.sparks));
  const quality = $derived(
    roll.whiteStars != null && roll.whiteCount
      ? (roll.whiteStars / roll.whiteCount).toFixed(2)
      : null
  );
  const ranking = $derived(
    personal && run.status === 'completed' && roll.total != null ? compareWithHistory(run) : null
  );
  async function compareWithHistory(current: TrainingRunDetail) {
    const region = current.region;
    if (region !== 'global' && region !== 'jp') return null;
    const peers = await companionRepository.listRuns(current.account_id, {
      status: 'completed',
      limit: 100,
      scenario_id: current.scenario_id,
      run_mode: current.run_mode,
      region
    });
    return compareSparkRolls([
      current,
      ...peers.filter((peer) => peer.run_id !== current.run_id)
    ])[0];
  }

  onMount(watchFactors);
</script>

<Card padding="sm">
  <div class="body">
    <header>
      <h3>Final sparks</h3>
      <InspectPopover label="Combined spark luck">
        {#snippet trigger()}<InfoIcon />{/snippet}
        <p>
          Each star counts once across blue, pink, green and every white spark. White quality is the
          average stars per white, including skill, scenario and race sparks.
        </p>
        <p>
          Personal luck compares the total with up to 100 of your other completed runs in this
          scenario, region and mode. Ties count halfway. You need at least 10 complete rolls.
        </p>
      </InspectPopover>
      {#if roll.total != null}<strong>{roll.total}★ total</strong>{/if}
    </header>
    <div class="types">
      {#if summary.blueStars}<SparkItem
          compact
          tone="blue"
          name={summary.blueStat ?? 'Blue'}
          level={summary.blueStars}
        />{/if}
      {#if summary.pinkStars}<SparkItem
          compact
          tone="pink"
          name={summary.pinkType ?? 'Pink'}
          level={summary.pinkStars}
        />{/if}
      {#if summary.greenStars}<SparkItem
          compact
          tone="green"
          name={factorMetadata(roll.greenId)?.text ?? 'Unique'}
          level={summary.greenStars}
        />{/if}
    </div>
    {#if roll.whiteCount != null}
      <div class="totals">
        <span>
          White sparks <b>{roll.whiteCount}</b>
        </span>
        {#if roll.whiteStars != null}
          <span>
            White stars <b>{roll.whiteStars}★</b>
          </span>
          <span>
            Avg. quality <b>{quality ? quality + '★' : '-'}</b>
          </span>
          <span>
            3★ whites <b>{roll.whites.filter((w) => w.stars === 3).length}</b>
          </span>
        {/if}
      </div>
      {#if roll.whiteCount > 0 && roll.whiteStars == null}<small>
          Individual white star levels are incomplete.
        </small>{/if}
    {/if}
    {#if roll.whites.length}
      <div class="types">
        {#each roll.whites as entry}
          <SparkItem
            compact
            name={factorMetadata(entry.id)?.text ?? 'White'}
            level={entry.stars}
          />
        {/each}
      </div>
      {#if $factorLoadingState.error}<small>Spark names unavailable.</small>{/if}
    {/if}
    {#if ranking}
      {#await ranking}<small>Comparing complete rolls...</small>
      {:then result}
        {#if result?.percentile != null}<div class="rank">
            Combined luck <b style:color={getParseTier(result.percentile * 100).color}>
              P{Math.round(100 * result.percentile)}
            </b>
            <span>vs. {result.others} of your rolls</span>
          </div>
        {:else if result}<small>
            Combined luck needs 10 other complete rolls. {result.others} available.
          </small>{/if}
      {:catch}<small>Personal spark history is unavailable.</small>{/await}
    {/if}
  </div>
</Card>

<style>
  @import './final-sparks.css';
</style>
