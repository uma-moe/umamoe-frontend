<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Menu from '@/components/navigation/Menu.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { statIconByName, supportCardHalf } from '@/lib/game-assets/art-links';
  import type { SupportCardPassiveBonuses } from '../../career-race';
  import type { DraftDeckSlot } from '../career-setup-state';
  import type { SetupTargetCoverageItem } from '../setup-coverage';
  import {
    rankDeckSuggestions,
    type DeckCardCandidate,
    type DeckSuggestionOrder
  } from './deck-suggestions';

  interface Props {
    suggestions: DeckCardCandidate[];
    slots: readonly DraftDeckSlot[];
    hasRoster: boolean;
    currentBonuses: ReadonlyMap<number, SupportCardPassiveBonuses>;
    parentDataMissing?: boolean;
    cardShortName: (id: number) => string;
    onChoose: (index: number, id: number) => void;
  }

  let {
    suggestions,
    slots,
    hasRoster,
    currentBonuses,
    parentDataMissing = false,
    cardShortName,
    onChoose
  }: Props = $props();

  const listId = $props.id();
  const previewLimit = 6;
  let expanded = $state(false);
  let order = $state<DeckSuggestionOrder>('training');
  let width = $state(640);

  const canSort = $derived(
    suggestions.length > 1 && suggestions.some(({ passive }) => passive !== null)
  );
  const ranked = $derived(rankDeckSuggestions(suggestions, canSort ? order : 'skills'));
  const visible = $derived(expanded ? ranked : ranked.slice(0, previewLimit));
  const destinations = $derived(
    slots.map((slot, index) => {
      const borrow = slot.role === 'friend';
      const name = borrow ? 'Borrow' : 'Slot #' + (index + 1);
      const current = slot.supportCardId === null ? null : cardShortName(slot.supportCardId);
      return { index, borrow, current, name, cardId: slot.supportCardId };
    })
  );

  function eligibleSlots(owned: boolean) {
    if (!hasRoster) return destinations;
    const needsBorrow = !owned;
    return destinations.filter((slot) => slot.borrow === needsBorrow);
  }

  function selectOrder(value: string) {
    if (value === 'skills' || value === 'training') order = value;
  }

  function signed(value: number) {
    return value > 0 ? '+' + value : String(value);
  }

  function swapDescription(candidate: DeckCardCandidate, currentId: number | null) {
    if (currentId === null) return undefined;

    const replaced = currentBonuses.get(currentId);
    const skills = candidate.newSkills.length - (candidate.lostSkillsByCard.get(currentId) ?? 0);
    if (!candidate.passive || !replaced) return 'Skills ' + signed(skills);

    const training = candidate.passive.trainingEffectPct - replaced.trainingEffectPct;
    return 'Training ' + signed(training) + '% / Skills ' + signed(skills);
  }
</script>

{#snippet targetList(heading: string, targets: SetupTargetCoverageItem[])}
  <h4>{heading}</h4>
  {#each targets as target (target.key)}
    <span class="target">
      <span>{target.label}</span>
      <span>
        {target.parentSlots.join(' / ') || (parentDataMissing ? 'Unknown' : 'Missing')}
      </span>
    </span>
  {/each}
{/snippet}

<section
  class="suggestions"
  aria-label="Suggested cards"
  bind:clientWidth={width}
>
  <header>
    <h4>Suggested cards</h4>
    <InspectPopover label="About suggested cards">
      {#snippet trigger()}
        <InfoIcon />
      {/snippet}
      <div class="explanation">
        <p>
          New skills count each target skill your deck lacks once, from training hints or card
          events. Event skills can depend on your choices or on finishing the event chain. A parent
          spark can provide another chance to learn a skill.
        </p>
        <p>
          Sort by new skills or training effect. Ties use the other value, then favor skills without
          a parent spark and cards you own.
        </p>
        <p>
          Training shows the card’s training effect bonus. If the level is unknown, the comparison
          uses the level cap at the owned limit break. Borrowed cards and cards without roster data
          use the maximum level.
        </p>
      </div>
    </InspectPopover>
    {#if canSort}
      <SegmentedControl
        label="Rank suggested cards by"
        compact
        value={order}
        options={[
          { value: 'training', label: 'Training' },
          { value: 'skills', label: 'New skills' }
        ]}
        onchange={selectOrder}
      />
    {/if}
    {#if ranked.length > previewLimit}
      <Button
        variant="ghost"
        size="sm"
        ariaControls={listId}
        ariaLabel={expanded
          ? 'Show less (suggested cards)'
          : 'Show all ' + ranked.length + ' suggested cards'}
        ariaExpanded={expanded}
        onclick={() => (expanded = !expanded)}
      >
        {expanded ? 'Show less' : 'Show all ' + ranked.length}
      </Button>
    {/if}
  </header>

  <ol id={listId}>
    {#each visible as suggestion (suggestion.id)}
      {@const { card, id, passive, newSkills, eventKeys, owned } = suggestion}
      {@const name = cardShortName(id)}
      {@const typeIcon = card.type ? statIconByName(card.type) : undefined}
      {@const level = passive ? 'Lv' + passive.level : ''}
      {@const ownership = owned ? 'Owned' : 'Borrow'}
      {@const train = passive ? '+' + passive.trainingEffectPct + '%' : '-'}
      {@const eligible = eligibleSlots(owned)}
      {@const empty = eligible.find((slot) => slot.current === null)}
      {@const skillNames = newSkills.map((target) => target.label).join(', ')}
      {@const newHints = newSkills.filter((target) => !eventKeys.has(target.key))}
      {@const newEvents = newSkills.filter((target) => eventKeys.has(target.key))}
      <li>
        <InspectPopover label={'Inspect ' + card.title + ' training and skills'}>
          {#snippet trigger()}
            <span class="card">
              <img
                src={supportCardHalf(id)}
                alt=""
                loading="lazy"
                class="thumb"
                width="32"
                height="32"
              />
              <span class="identity">
                <span class="card-name">
                  {#if typeIcon}
                    <img
                      src={typeIcon}
                      alt={card.type}
                      width="14"
                      height="14"
                    />
                  {/if}
                  <strong>{name}</strong>
                </span>
                <span class="meta">
                  {[card.rarity, level, hasRoster ? ownership : ''].filter(Boolean).join(' / ')}
                </span>
              </span>
              <span class="preview">
                <span>{newSkills[0]?.label}</span>
                {#if newSkills.length > 1}
                  <strong>+{newSkills.length - 1}</strong>
                {/if}
              </span>
              <span
                class="metric"
                class:primary={order === 'skills' || !canSort}
              >
                <strong>{newSkills.length}</strong>
                {newSkills.length === 1 ? 'skill' : 'skills'}
              </span>
              <span
                class="metric"
                class:primary={order === 'training' && canSort}
              >
                <strong>{train}</strong>
                {width < 400 ? 'Train' : 'Training'}
              </span>
            </span>
          {/snippet}
          <div class="detail">
            <strong>{card.title}</strong>
            <span>
              {[card.type, card.rarity, level, hasRoster ? ownership : '']
                .filter(Boolean)
                .join(' / ')}
            </span>
            {#if passive}
              <span>Training effect {train}{passive.levelExact ? '' : ' at level cap'}</span>
            {:else}
              <span>Training effect unavailable</span>
            {/if}
            {#if newHints.length}
              {@render targetList('New hints', newHints)}
            {/if}
            {#if newEvents.length}
              {@render targetList('New event skills', newEvents)}
            {/if}
          </div>
        </InspectPopover>
        {#if empty}
          {@const action = empty.borrow ? 'Borrow' : 'Add'}
          <Button
            variant="secondary"
            size="sm"
            icon={empty.borrow && width >= 400 ? undefined : 'add'}
            ariaLabel={'Add ' + name + ' to ' + empty.name + ', skills: ' + skillNames}
            title={empty.borrow ? 'Borrow ' + name : 'Add ' + name + ' to ' + empty.name}
            onclick={() => onChoose(empty.index, id)}
          >
            {width < 400 ? '' : action}
          </Button>
        {:else}
          <Menu
            label="Swap"
            ariaLabel={'Choose a card to replace with ' + name}
            iconOnly={width < 400}
            icon={width < 400 ? 'cards' : undefined}
            items={eligible.map((slot) => ({
              id: String(slot.index),
              label: slot.name + ' / ' + slot.current,
              description: swapDescription(suggestion, slot.cardId)
            }))}
            onselect={(slot) => onChoose(Number(slot), id)}
          >
            {#snippet header()}
              <strong>Replace with {name}</strong>
            {/snippet}
          </Menu>
        {/if}
      </li>
    {/each}
  </ol>
</section>

<style>
  @import './deck-suggestions.css';
</style>
