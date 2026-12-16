<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Combobox, { type ComboboxOption } from '@/components/controls/Combobox.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import { supersededByOwned, whiteHintSiblings } from '@/lib/game-data/skills/skill-groups';
  import { skillSearchKeywords, type SkillData } from '@/lib/game-data/skills/skills';
  import { sortByGameOrder } from '@/lib/game-data/skills/skill-order';
  import SimSection from '../../shell/SimSection.svelte';
  import BuildBudget from './BuildBudget.svelte';
  import ShopSkillPickerDialog from './ShopSkillPickerDialog.svelte';
  import { buildSearch } from './build-search.svelte';
  import {
    addOfferWithPrerequisites,
    HINT_DISCOUNT,
    implicitlyLockedBy,
    isBuyableOfferSkill,
    isFreeEvoOffer,
    MAX_HINT,
    type offerPurchases,
    removeOffer,
    setOfferHint,
    skillTier,
    type PricedOffer
  } from './skill-offers';
  import type { ShopCourseContext } from './shop-skill-picker';
  import SkillPoints from '@/components/game/SkillPoints.svelte';

  /**
   * The skills she can buy at the end of her career, each with its hint level and what it costs with it, against the SP
   * budget the search spends. Gold and ◎ skills show what they upgrade and how that is covered; a locked skill is in
   * every build.
   */
  let {
    number = 3,
    skillLookup,
    released,
    owned = [],
    offers,
    courseContext = {},
    showBudget = true
  }: {
    number?: number;
    skillLookup: Map<number, SkillData>;
    /** Skills out on Global; the search offers only these. */
    released: ReadonlySet<number>;
    /** Skills she already has, which upgrades build on. */
    owned?: number[];
    offers: ReturnType<typeof offerPurchases>;
    /** Current race and runner setup for the Shop skills picker's activation filter. */
    courseContext?: ShopCourseContext & { course?: RaceCourse };
    /** Her SP, fans and Fast Learner sit here, above the skills, unless the Setup row has room for them. */
    showBudget?: boolean;
  } = $props();

  let query = $state('');
  let anchor = $state<HTMLDivElement>();
  let offersList = $state<HTMLUListElement>();
  let pickerOpen = $state(false);
  let clearedOffers = $state<typeof buildSearch.offers | null>(null);

  const onOffer = $derived(new Set(offers.priced.map((offer) => offer.skillId)));
  const excludedOwned = $derived(supersededByOwned(owned, skillLookup));
  const lockedByParent = $derived(implicitlyLockedBy(offers.priced));

  const total = $derived(offers.priced.reduce((sum, offer) => sum + offer.cost, 0));
  const budget = $derived(Number(buildSearch.budget) || 0);
  /** The shop's order, so the list can be bought in one pass; `offers.priced` keeps the optimizer's order. */
  const inShopOrder = $derived(sortByGameOrder(offers.priced, (offer) => offer.skill));

  // Everything out on Global she could buy and does not have (or supersede) or have on offer yet.
  const availableSkills = $derived<ComboboxOption[]>(
    [...skillLookup.values()]
      .filter(
        (skill) =>
          isBuyableOfferSkill(skill, skillLookup, released) &&
          !excludedOwned.has(skill.skill_id) &&
          !onOffer.has(skill.skill_id)
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((skill) => ({
        value: String(skill.skill_id),
        label: skill.name,
        keywords: skillSearchKeywords(skill, skillLookup),
        image: skillIcon(skill.icon)
      }))
  );

  const options = $derived.by(() => {
    const name = query.trim().toLocaleLowerCase();
    if (!name) return availableSkills;

    const exact = availableSkills.find((option) => option.label.toLocaleLowerCase() === name);
    if (!exact) return availableSkills;

    return [exact, ...availableSkills.filter((option) => option !== exact)];
  });

  function clearOffers() {
    clearedOffers = structuredClone($state.snapshot(buildSearch.offers));
    buildSearch.offers = [];
  }

  function undoClearOffers() {
    if (!clearedOffers) return;
    buildSearch.offers = structuredClone($state.snapshot(clearedOffers));
    clearedOffers = null;
  }

  function addSkillId(skillId: number) {
    buildSearch.offers = addOfferWithPrerequisites({
      offers: buildSearch.offers,
      skillId,
      owned,
      skillLookup,
      released
    });
  }

  function add(value: string) {
    const skillId = Number(value);
    if (!Number.isInteger(skillId)) return;
    addSkillId(skillId);
  }

  function remove(skillId: number) {
    buildSearch.offers = removeOffer({ offers: buildSearch.offers, skillId, skillLookup });
  }

  function toggleLock(skillId: number) {
    const offer = buildSearch.offers.find((item) => item.skillId === skillId);
    if (offer) {
      offer.locked = !offer.locked;
      return;
    }

    const baseId = skillLookup.get(skillId)?.evolvesFrom;
    const base = buildSearch.offers.find((item) => item.skillId === baseId);
    if (!base) return;

    if (base.evolutionChoices?.[skillId] === 'locked') {
      delete base.evolutionChoices[skillId];
    } else {
      base.evolutionChoices = { ...base.evolutionChoices, [skillId]: 'locked' };
    }
  }

  /** Sets a skill's hint level (0 to 5) and syncs its white ○/◎ sibling in the same group. */
  function setHint(skillId: number, hint: number) {
    buildSearch.offers = setOfferHint({
      offers: buildSearch.offers,
      skillId,
      hint,
      skillLookup
    });
  }

  /** One hint level up or down, within 0 (no hint) and the highest level. */
  function stepHint(skillId: number, step: 1 | -1) {
    const offer = buildSearch.offers.find((item) => item.skillId === skillId);
    if (!offer) return;
    setHint(skillId, offer.hint + step);
  }

  function advanceHintFocus(current: HTMLInputElement, currentSkillId: number) {
    if (!offersList) return;
    const skill = skillLookup.get(currentSkillId);
    const syncedSiblings = new Set<number>(
      skill ? whiteHintSiblings(skill, skillLookup).map((sibling) => sibling.skill_id) : []
    );
    const inputs = [...offersList.querySelectorAll<HTMLInputElement>('[data-offer-hint-input]')];
    const start = inputs.indexOf(current);
    if (start < 0) return;

    const next = inputs
      .slice(start + 1)
      .find((candidate) => !syncedSiblings.has(Number(candidate.dataset.skillId)));
    if (next) {
      next.focus();
      next.select();
    } else {
      current.select();
    }
  }

  function handleHintKeydown(event: KeyboardEvent, skillId: number, currentHint: number) {
    const input = event.currentTarget as HTMLInputElement;
    if (/^[0-5]$/.test(event.key)) {
      event.preventDefault();
      setHint(skillId, Number(event.key));
      advanceHintFocus(input, skillId);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHint(skillId, Math.min(MAX_HINT, currentHint + 1));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHint(skillId, Math.max(0, currentHint - 1));
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      setHint(skillId, 0);
      input.select();
    }
  }

  function handleHintInput(event: Event, skillId: number) {
    const input = event.currentTarget as HTMLInputElement;
    const match = /[0-5](?!.*[0-5])/.exec(input.value);
    if (!match) {
      const current = buildSearch.offers.find((item) => item.skillId === skillId)?.hint ?? 0;
      input.value = String(current);
      return;
    }

    const digit = Number(match[0]);
    setHint(skillId, digit);
    input.value = String(digit);
    advanceHintFocus(input, skillId);
  }

  /** What an upgrade builds on, or which locked upgrade requires it, in words. */
  function detailNote(offer: PricedOffer) {
    const parts = [];
    if (offer.bundled)
      parts.push('includes ' + offer.bundled.map((skill) => skill.name).join(' and '));
    if (offer.buildsOn?.owned) parts.push('upgrades her ' + offer.buildsOn.skill.name);
    else if (offer.buildsOn) parts.push('needs ' + offer.buildsOn.skill.name + ' first');
    const parentLock = lockedByParent.get(offer.skillId);
    if (parentLock) parts.push('locked with ' + parentLock);
    return parts.join(', ');
  }

  $effect(() => {
    if (buildSearch.offers.length) clearedOffers = null;
  });
</script>

<!-- What everything on offer costs against her SP; on one line in the header when her SP sits in the Setup row. -->
{#snippet totals(inline: boolean)}
  <div
    class="totals"
    class:inline
  >
    <dl>
      <div class:over={total > budget}>
        <dt>On offer</dt>
        <dd><SkillPoints value={total} /></dd>
      </div>
      {#if offers.locked.length}
        <div
          class="locked-total"
          class:over={offers.lockedCost > budget}
        >
          <dt>Locked</dt>
          <dd><SkillPoints value={offers.lockedCost} /></dd>
        </div>
      {/if}
    </dl>
    <p>
      {total > budget
        ? (total - budget).toLocaleString('en-US') + ' SP over the budget, so the search chooses'
        : 'Everything fits'}
    </p>
  </div>
{/snippet}

<SimSection
  {number}
  title="Skills to buy"
  note="What she can buy, with the hints she has"
>
  {#snippet actions()}
    {#if !showBudget}{@render totals(true)}{/if}
    {#if clearedOffers && !buildSearch.offers.length}
      <Button
        variant="ghost"
        size="sm"
        icon="back"
        ariaLabel="Undo clear skills to buy"
        onclick={undoClearOffers}
      >
        Undo clear
      </Button>
    {:else if buildSearch.offers.length}
      <Button
        variant="ghost"
        size="sm"
        onclick={clearOffers}
      >
        Clear
      </Button>
    {/if}
  {/snippet}
  {#if showBudget}
    <div class="budget-row">
      <BuildBudget />
      {@render totals(false)}
    </div>
  {/if}
  <div class="add-row">
    <div
      class="add"
      bind:this={anchor}
    >
      <Combobox
        id="build-skill-search"
        label="Add a skill on offer"
        hideLabel
        placeholder="Type a skill name to add it..."
        prefixIcon="search"
        {options}
        bind:query
        action
        popupAnchor={anchor}
        maxResults={12}
        emptyText={skillLookup.size ? 'No skill matches.' : 'Skill data is loading...'}
        onchange={add}
      />
    </div>
    <Button
      variant="secondary"
      icon="grid"
      onclick={() => (pickerOpen = true)}
    >
      Shop skills
    </Button>
  </div>
  {#if offers.priced.length || offers.missing.length}
    <ul
      class="offers"
      aria-label="Skills on offer"
      bind:this={offersList}
    >
      {#each inShopOrder as offer (offer.skillId)}
        {@const freeEvo = isFreeEvoOffer(offer)}
        {@const subtext = detailNote(offer)}
        <!-- A bundled upgrade's cost includes the ranks below it, so its own base is not the price before the hint. -->
        {@const showsBasePrice = !freeEvo && offer.cost !== offer.base && offer.needs !== 'bundled'}
        <li
          class="offer tier-{skillTier(offer.skill)}"
          class:locked={offer.locked}
          class:implied-lock={!offer.locked && lockedByParent.has(offer.skillId)}
        >
          <img
            src={skillIcon(offer.skill.icon)}
            alt=""
            width="22"
            height="22"
            loading="lazy"
          />
          <span class="name">
            <strong>{offer.skill.name}</strong>
            {#if subtext}
              <small>{subtext}</small>
            {/if}
          </span>
          {#if freeEvo}
            <span
              class="hint-evo"
              title="Evolution costs 0 SP on top of its gold skill"
            >
              Evo
            </span>
          {:else}
            <div
              class="hint"
              role="group"
              aria-label={'Hint for ' + offer.skill.name}
            >
              <button
                type="button"
                aria-label={'Lower the hint for ' + offer.skill.name}
                disabled={offer.hint <= 0}
                onclick={() => stepHint(offer.skillId, -1)}
              >
                <Icon
                  name="minus"
                  size={14}
                />
              </button>
              <input
                class="hint-input"
                type="text"
                inputmode="numeric"
                maxlength="1"
                data-offer-hint-input
                data-skill-id={offer.skillId}
                title="Type 0 to 5 to set hint level and move to the next skill"
                aria-label={'Hint level for ' + offer.skill.name}
                value={String(offer.hint)}
                onfocus={(event) => event.currentTarget.select()}
                onkeydown={(event) => handleHintKeydown(event, offer.skillId, offer.hint)}
                oninput={(event) => handleHintInput(event, offer.skillId)}
              />
              <output
                class="sr-only"
                aria-live="polite"
              >
                {offer.hint}
              </output>
              <button
                type="button"
                aria-label={'Raise the hint for ' + offer.skill.name}
                disabled={offer.hint >= MAX_HINT}
                onclick={() => stepHint(offer.skillId, 1)}
              >
                <Icon
                  name="add"
                  size={14}
                />
              </button>
            </div>
          {/if}
          <!-- The hint discount and the price before it sit with the price, so the hint stepper can stay narrow. -->
          <span class="cost">
            {#if !freeEvo && (offer.hint || showsBasePrice)}
              <span class="saving">
                {#if offer.hint}
                  <span class="discount">−{HINT_DISCOUNT[offer.hint]}%</span>
                {/if}
                {#if showsBasePrice}
                  <s>{offer.base}</s>
                {/if}
              </span>
            {/if}
            <SkillPoints value={offer.cost} />
          </span>
          <span class="actions">
            <Button
              variant="secondary"
              size="sm"
              icon={offer.locked ? 'lock' : 'lock-open'}
              ariaPressed={Boolean(offer.locked)}
              ariaLabel={'Lock ' + offer.skill.name + ' so every build buys it'}
              title={offer.locked ? 'Every build buys it' : 'Lock it so every build buys it'}
              onclick={() => toggleLock(offer.skillId)}
            >
              <span class="lock-label">{offer.locked ? 'Locked' : 'Lock'}</span>
            </Button>
            <IconButton
              icon="close"
              size="sm"
              label={'Remove ' + offer.skill.name}
              onclick={() => remove(offer.skillId)}
            />
          </span>
        </li>
      {/each}
      {#each offers.missing as offer (offer.skillId)}
        <li class="offer missing">
          <span class="name">
            <strong>{skillLookup.get(offer.skillId)?.name ?? 'Skill ' + offer.skillId}</strong>
            <small>no cost data, so the search leaves it out</small>
          </span>
          <span class="actions">
            <IconButton
              icon="close"
              size="sm"
              label={'Remove skill ' + offer.skillId}
              onclick={() => remove(offer.skillId)}
            />
          </span>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty">
      Add the skills she can buy, and the search finds the best set within the budget.
    </p>
  {/if}
</SimSection>

<ShopSkillPickerDialog
  bind:open={pickerOpen}
  {skillLookup}
  {released}
  {owned}
  priced={offers.priced}
  context={courseContext}
  onadd={addSkillId}
  onremove={remove}
  onsethint={setHint}
  onclear={clearOffers}
/>

<style>
  @import './skill-offers.css';
  @import './skill-tier.css';
</style>
