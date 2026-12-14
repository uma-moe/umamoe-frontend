<script lang="ts">
  import type { TrainingRunDetail } from '@/pages/companion/companion-repository';
  import { loadPayouts } from './payouts.svelte';
  import { raceReceipts, itemLabel } from './receipts';
  import { dropLuck, rewardItems } from './drop-luck';
  import { chanceLabel } from '../rolls';
  import ReceivedItems from './ReceivedItems.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Card from '@/components/cards/Card.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Combobox from '@/components/controls/Combobox.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { itemIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { artLink } from '@/lib/game-assets/art-trees';
  import { signed } from '../../logs/compare';
  import type { AnalyzedRaceEntry } from '../../training-analysis';
  import type { CareerStep } from '../turns';
  import {
    itemNames,
    records,
    ranks,
    boxes,
    champions,
    races,
    raceRewards,
    teamRewards
  } from './rewards';

  type Reward = { id: number; amount: number; piece?: boolean; title?: boolean };
  let {
    steps,
    starts,
    run,
    personal
  }: {
    steps: CareerStep[];
    starts: AnalyzedRaceEntry[];
    run: TrainingRunDetail;
    personal: boolean;
  } = $props();

  let tab = $state('training');
  const payout = loadPayouts(() => {
    if (!personal || run.trained_chara_id == null) return null;
    return { account: run.account_id, region: run.region, veteran: run.trained_chara_id };
  });
  const scenario = $derived(run.scenario_id);
  const region = $derived(run.region);
  const score = $derived(run.rank_score);
  const receipts = $derived(raceReceipts(run, run.turn_log));
  const measured = $derived(
    rewardItems(receipts).flatMap((id) => {
      const luck = dropLuck(receipts, id);
      return luck.kind === 'game' ? [{ id, ...luck }] : [];
    })
  );
  let selectedRace = $state('');
  let selectedBox = $state(String(boxes[0]?.id ?? ''));
  let teamClass = $state('6');

  const gains = $derived(
    ['training', 'race'].map((action) => {
      const rows = steps.filter((s) => s.row.action === action);
      const measure = (metric: 'Stats' | 'SP') => {
        const values = rows.flatMap((s) => s.gain(metric) ?? []);
        return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
      };
      return {
        name: action === 'training' ? 'Training' : 'Races',
        turns: rows.length,
        stats: measure('Stats'),
        sp: measure('SP')
      };
    })
  );
  const milestones = $derived(records.filter((r) => r.scenario === scenario));
  const next = $derived(milestones.find((row) => score != null && row.score > score));
  const reached = $derived(milestones.filter((row) => score != null && row.score <= score).length);
  const chosenBox = $derived(boxes.find((b) => String(b.id) === selectedBox));
  const available = $derived([
    ...new Set(starts.map((s) => s.raceName).filter((name) => raceRewards(name)))
  ]);
  const options = $derived(
    [
      ...available,
      ...races
        .flatMap((group) => group.names)
        .filter((n) => !available.includes(n))
        .sort()
    ].map((name) => ({ label: name, value: name }))
  );
  const race = $derived(selectedRace || options[0]?.value || '');
  const pool = $derived(raceRewards(race));
  const promotionTypes = [
    { type: 1, name: 'First promotion' },
    { type: 2, name: 'Repeat promotion' },
    { type: 3, name: 'Maintain' },
    { type: 4, name: 'Demotion' }
  ];
  function bonusLabel(numbers: number[]) {
    const first = numbers[0];
    const last = numbers.at(-1);
    if (first != null && last != null && last > first && last - first + 1 === numbers.length)
      return first + ' to ' + last;
    return numbers.join(', ');
  }

  function image(entry: Reward) {
    if (entry.title) return artLink('ui/stars/filled.webp');
    if (entry.piece) return umaPortrait(entry.id);
    return itemIcon(entry.id);
  }
</script>

{#snippet item(entry: Reward)}
  <span class="item">
    <Artwork
      src={image(entry)}
      alt=""
      size="xs"
    />{itemNames[entry.id]}{#if entry.amount > 1}<b>×{entry.amount.toLocaleString('en-US')}</b>{/if}
  </span>
{/snippet}

<Card padding="sm">
  <section aria-label="Recorded drops">
    <header>
      <h3>Received this run</h3>
      <InspectPopover label="About recorded drops">
        {#snippet trigger()}<InfoIcon />{/snippet}
        <p>
          Race rewards come from individual results. The final payout may include those same items,
          so the two totals stay separate.
        </p>
        <p>
          Luck uses the chance of each eligible Global race drop, with half credit for ties. Races
          with unknown conditions, campaigns or ambiguous bonuses are excluded.
        </p>
      </InspectPopover>
    </header>
    {#if payout.records.length}
      <strong>Career payout</strong>
      <ReceivedItems rows={payout.records} />
    {:else if payout.pending}
      <p role="status">Loading career payout...</p>
    {:else if payout.failed}
      <p>
        Career payout unavailable. <Button
          variant="ghost"
          size="sm"
          onclick={payout.retry}
        >
          Retry
        </Button>
      </p>
    {:else if personal}
      <p>No final payout linked to this career.</p>
    {/if}
    {#if receipts.length}
      <div class="heading">
        <strong>Race drops</strong>
        <span>
          {receipts.length} recorded results{#if starts.length > receipts.length}
            / {starts.length} races{/if}
        </span>
      </div>
      <ReceivedItems rows={receipts} />
      {#each measured as row}
        <div class="chance">
          <div class="heading">
            <strong>{itemLabel(row.id)}</strong>
            <b>P{Math.round(100 * row.percentile)}</b>
          </div>
          <p>
            {row.measuredHits}/{row.attempts} eligible races awarded this item. Expected {row.expected.toFixed(
              2
            )} drops.
            {chanceLabel(row.tail)} chance of {row.measuredHits} or {row.high ? 'more' : 'fewer'}.
          </p>
        </div>
      {/each}
      <Disclosure
        size="sm"
        title="Drops by race"
      >
        {#each receipts as receipt}
          <div class="race-drop">
            <div class="heading"><strong>T{receipt.turn} / {receipt.name}</strong></div>
            <ReceivedItems rows={[receipt]} />
            {#each receipt.chances as [id, rate]}
              <p>
                {itemLabel(id)} / {chanceLabel(rate)} chance / {receipt.items.has(id)
                  ? 'Received'
                  : 'Missed'}
              </p>
            {/each}
          </div>
        {/each}
      </Disclosure>
    {:else}
      <p>No race drops recorded for this run.</p>
    {/if}
  </section>
</Card>

<Card padding="sm">
  <section aria-label="Career rewards">
    <header>
      <h3>Reward guide</h3>
      <InspectPopover label="About recorded gains and rewards">
        {#snippet trigger()}<InfoIcon />{/snippet}
        <p>
          Net changes use consecutive recorded turns, including events and spending. The last turn
          has no following snapshot.
        </p>
        <p>
          The Global game tables list possible items and conditions. They do not confirm drops, past
          claims or current event availability.
        </p>
      </InspectPopover>
      {#if region === 'global'}
        <SegmentedControl
          compact
          label="Reward source"
          options={[
            { value: 'training', label: 'Training' },
            { value: 'race', label: 'Races' },
            { value: 'team', label: 'Team Trials' },
            { value: 'other', label: 'Other' }
          ]}
          bind:value={tab}
        />
      {/if}
    </header>

    {#if tab === 'training' || region !== 'global'}
      {#if gains.some((g) => g.turns)}
        <div class="line labels">
          <span>Net changes</span>
          <span>Turns</span>
          <span>Stats</span>
          <span>SP</span>
        </div>
        {#each gains as row}
          <div class="line">
            <strong>{row.name}</strong>
            <span>{row.turns}</span>
            <b>{signed(row.stats)}</b>
            <b>{signed(row.sp)}</b>
          </div>
        {/each}
      {/if}
      {#if region === 'global'}
        {#if milestones.length}
          <div class="heading">
            <strong>{scenarioLabel(scenario)} record</strong>
            {#if score != null}<span>{reached}/{milestones.length} thresholds met</span>{/if}
          </div>
          {#if next && score != null}
            <div class="goal">
              {@render item(next)}
              <span>
                <b>{(next.score - score).toLocaleString('en-US')}</b>
                to {next.score.toLocaleString('en-US')}
              </span>
            </div>
          {:else if score != null}<span>All record thresholds met.</span>{/if}
          <Disclosure
            size="sm"
            title="Scenario record rewards"
          >
            <div class="milestones">
              {#each milestones as row}
                <div
                  class:reached={score != null && score >= row.score}
                  class:next={row === next}
                >
                  <b>{row.score.toLocaleString('en-US')}</b>
                  {@render item(row)}
                </div>
              {/each}
            </div>
            <p>Thresholds use this run’s final rating. Item claims are not recorded.</p>
          </Disclosure>
        {/if}
        <Disclosure
          size="sm"
          title="Training event boxes"
        >
          <div class="heading">
            <SelectField
              id="career-event-box"
              hideLabel
              label="Reward box"
              options={boxes.map((b, i) => ({
                value: String(b.id),
                label: 'Box ' + (i + 1) + ' / Stage ' + b.step
              }))}
              bind:value={selectedBox}
            />
            <span>Possible event drops</span>
          </div>
          <div class="drops">
            {#each chosenBox?.drops ?? [] as entry}{@render item(entry)}{/each}
          </div>
        </Disclosure>
      {:else}
        <p>Reward tables are available for Global careers only.</p>
      {/if}
    {:else if tab === 'race'}
      <div class="race-picker">
        <Combobox
          id="career-reward-race"
          placeholder="Find race rewards"
          prefixIcon="search"
          label="Race rewards"
          hideLabel
          {options}
          value={race}
          onchange={(v) => (selectedRace = v)}
        />
        {#if available.includes(race)}<small>On this run</small>{/if}
      </div>
      {#if pool}
        {#each pool.drops as drop}
          <div class="prize">
            {@render item(drop)}
            <span>
              {drop.win ? 'Win' : 'Finish'}{#if drop.bonuses.length}
                <small>Bonus {bonusLabel(drop.bonuses)}</small>
              {/if}
            </span>
            <b>{drop.percent}%</b>
          </div>
        {/each}
        <p>
          Each rate applies to one eligible roll. The log does not include bonus eligibility.{pool.variants
            ? ' Only rewards shared by all course variants are listed.'
            : ''} Drops are unconfirmed.
        </p>
      {/if}
    {:else if tab === 'team'}
      <div class="heading">
        <strong>Final class</strong>
        <SegmentedControl
          compact
          label="Team Trials class"
          options={['1', '2', '3', '4', '5', '6'].map((value) => ({ value, label: value }))}
          bind:value={teamClass}
        />
      </div>
      {#each promotionTypes as payout}
        {@const items = teamRewards(Number(teamClass), payout.type)}
        {#if items.length}
          <div class="payout">
            <strong>{payout.name}</strong>
            <div>
              {#each items as entry}{@render item(entry)}{/each}
            </div>
          </div>
        {/if}
      {/each}
      <p>
        Class rewards depend on where you finish the week. These are separate from career rewards.
      </p>
    {:else}
      <div class="heading"><strong>Champions Meeting entry</strong></div>
      <div class="drops">
        {#each champions as entry}{@render item(entry)}{/each}
      </div>
      <div class="heading"><strong>Team rating milestones</strong></div>
      <div class="milestones">
        {#each ranks.slice(0, 6) as row}
          <div>
            <b>{row.score.toLocaleString('en-US')}</b>
            {@render item(row)}
          </div>
        {/each}
      </div>
      <Disclosure
        size="sm"
        title={'More rating milestones (' + (ranks.length - 6) + ')'}
      >
        <div class="milestones">
          {#each ranks.slice(6) as row}<div>
              <b>{row.score.toLocaleString('en-US')}</b>
              {@render item(row)}
            </div>{/each}
        </div>
      </Disclosure>
    {/if}
  </section>
</Card>

<style>
  @import './reward-log.css';
</style>
