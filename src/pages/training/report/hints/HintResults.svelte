<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { skillIcon, statIconByName, supportCardHalf } from '@/lib/game-assets/art-links';
  import { skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
  import { statNames } from '../../logs/compare';
  import { hintLabel, resolveHintSkill } from '../../training-analysis';
  import RollPercentile from '../RollPercentile.svelte';
  import { chanceLabel } from '../rolls';
  import type { hintResults } from './hint-results';

  interface Props {
    summary: ReturnType<typeof hintResults>;
    skills: ReadonlyMap<number, SkillData>;
    cardName: (id: number) => string;
    inspectTurn: (turn: number) => void;
  }

  let { summary, skills, cardName, inspectTurn }: Props = $props();
  const id = $props.id();
  const preview = 8;
  let selected = $state('');
  let query = $state('');
  let expanded = $state(false);
  const placement = $derived(summary.placement);
  const showOffers = $derived(
    selected ? selected === 'offers' : !summary.gains.length && summary.offers.length > 0
  );
  const gains = $derived(
    summary.gains.map((gain) => {
      const skill = resolveHintSkill(skills, gain.skillId);
      return {
        kind: 'gain' as const,
        ...gain,
        skill,
        name: skill?.name ?? 'Skill #' + gain.skillId
      };
    })
  );
  const offers = $derived(
    summary.offers.map((offer) => ({
      kind: 'offer' as const,
      ...offer,
      name: offer.cardId === null ? 'Training partner' : cardName(offer.cardId),
      stat: statNames[offer.facility] ?? 'Training'
    }))
  );
  const entries = $derived(showOffers ? offers : gains);
  const filtered = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;

    return entries.filter((entry) => {
      const stat = entry.kind === 'offer' ? entry.stat : '';
      return [entry.name, 'T' + entry.turn, entry.calendarLabel, stat].some((value) =>
        value.toLowerCase().includes(q)
      );
    });
  });
  const visible = $derived(expanded ? filtered : filtered.slice(0, preview));

  function switchList(value: string) {
    selected = value;
    query = '';
    expanded = false;
  }
</script>

<Card padding="sm">
  <section
    class="hints"
    aria-label="Skill hints"
  >
    <header>
      <div class="title">
        <h3>Skill hints</h3>
        <InspectPopover label="How hint gains and placement luck are measured">
          {#snippet trigger()}<InfoIcon />{/snippet}
          <p>
            Received counts skill hints that appeared or increased between consecutive turns. A turn
            can include events, so the log cannot always identify who gave a hint.
          </p>
          <p>
            Offers count each partner showing a hint, even on training you skipped. The turn rate
            uses complete training boards and excludes blue wisdom. Chosen marks a confirmed
            training choice.
          </p>
          <p>
            Placement luck measures how often supports with hints appeared on their own training
            stat. Expected counts use each present card's specialty odds on complete boards. Forced
            hints and offers without reliable placement data are excluded. The chance of a hint
            appearing is unknown.
          </p>
          {#if placement}
            <p>
              {chanceLabel(placement.tail)} chance of {placement.onStat} or {placement.high
                ? 'more'
                : 'fewer'} on specialty across {placement.total} comparable offers.{#if placement.estimated}
                * Missing card levels use the level cap.{/if}
            </p>
          {/if}
        </InspectPopover>
      </div>
      {#if gains.length || offers.length}
        <SegmentedControl
          compact
          label="Hint history"
          value={showOffers ? 'offers' : 'gains'}
          options={[
            {
              label: 'Received' + (summary.measuredTurns ? ' ' + gains.length : ''),
              value: 'gains'
            },
            {
              label:
                'Offers' + (summary.completeBoards || offers.length ? ' ' + offers.length : ''),
              value: 'offers'
            }
          ]}
          onchange={switchList}
        />
      {/if}
      {#if entries.length > 4}
        <div class="search">
          <TextField
            id={id + '-search'}
            hideLabel
            type="search"
            prefixIcon="search"
            label={showOffers
              ? 'Filter offers by support, stat or turn'
              : 'Filter hints by skill or turn'}
            placeholder={showOffers ? 'Support, stat or turn' : 'Skill or turn'}
            bind:value={query}
          />
        </div>
      {/if}
    </header>

    <div class="toolbar">
      {#if entries.length}
        <div class="summary">
          {#if showOffers}
            {#if summary.completeBoards}
              <span>
                Hints on <b>{summary.boardsWithHints}/{summary.completeBoards}</b>
                turns
              </span>
            {/if}
            {#if summary.forced}
              <span>
                Blue wisdom <b>{summary.forced}</b>
              </span>
            {/if}
            {#if offers.length}
              <span>
                <b>{placement?.total ?? 0}/{offers.length}</b>
                comparable offers
              </span>
            {/if}
          {:else if summary.measuredTurns}
            <span>
              <b>{summary.skills}</b>
              {summary.skills === 1 ? 'skill' : 'skills'}
            </span>
            {#if summary.levels !== null}
              <span>
                <b>+{summary.levels}</b>
                {summary.levels === 1 ? 'hint level' : 'hint levels'}
              </span>
            {/if}
            <span>
              {summary.measuredTurns}
              {summary.measuredTurns === 1 ? 'turn' : 'turns'} checked
            </span>
          {/if}
        </div>
      {/if}
      {#if placement}
        <div class="placement">
          <span>
            On-stat offers <b>{placement.onStat}/{placement.total}</b>
          </span>
          <span>
            Expected <b>{placement.expected.toFixed(1)}{placement.estimated ? '*' : ''}</b>
          </span>
          <span class="rank">Placement luck <RollPercentile value={placement.percentile} /></span>
        </div>
      {/if}
    </div>

    <div
      class="entries"
      class:offers={showOffers}
    >
      {#each visible as entry (entry)}
        <button
          type="button"
          class="entry"
          onclick={() => inspectTurn(entry.turn)}
          title={'Turn ' + entry.turn + ' / ' + entry.calendarLabel + ' / ' + entry.name}
        >
          <b class="turn">T{entry.turn}</b>
          {#if entry.kind === 'gain'}
            <SkillChip
              compact
              name={entry.name}
              level={hintLabel(entry) || undefined}
              icon={skillIcon(entry.skill?.icon)}
              rarity={skillRarity(entry.skill, false)}
            />
          {:else}
            <Artwork
              size="xs"
              kind="card"
              src={entry.cardId === null ? undefined : supportCardHalf(entry.cardId)}
              alt=""
            />
            <span class="name">{entry.name}</span>
            <span class="status">
              {#if entry.placement.kind === 'forced'}Blue wisdom
              {:else if entry.placement.kind === 'measured'}
                <span
                  class:on={entry.placement.onStat}
                  title={chanceLabel(entry.placement.chance) + ' chance to land on specialty'}
                >
                  {entry.placement.onStat ? 'On stat' : 'Off stat'}
                </span>
              {:else}-{/if}
              {#if entry.chosen}<b>Chosen</b>{/if}
            </span>
            <img
              src={statIconByName(entry.stat)}
              alt={entry.stat}
              title={entry.stat}
            />
          {/if}
        </button>
      {:else}
        {#if entries.length}
          <p>No hints match that filter.</p>
        {:else if showOffers}
          <p>
            {summary.completeBoards
              ? 'No hints were offered on recorded training boards.'
              : 'No hint offers were recorded.'}
          </p>
        {:else}
          <p>
            {summary.measuredTurns
              ? 'No skill hints were gained on the measured turns.'
              : 'Consecutive skill hint records are unavailable.'}
          </p>
        {/if}
      {/each}
    </div>
    {#if filtered.length > preview}
      <Button
        size="sm"
        variant="secondary"
        ariaExpanded={expanded}
        onclick={() => (expanded = !expanded)}
      >
        {expanded
          ? 'Show fewer'
          : 'Show all ' + filtered.length + (showOffers ? ' offers' : ' gains')}
      </Button>
    {/if}
  </section>
</Card>

<style>
  @import './hint-results.css';
</style>
