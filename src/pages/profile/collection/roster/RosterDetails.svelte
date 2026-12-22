<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import {
    umaPortrait,
    umaStand,
    supportCardHalf,
    supportCardFull,
    skillIcon
  } from '@/lib/game-assets/art-links';
  import { supportBonuses } from './support-bonuses';
  import { skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
  import type { GameRegion } from '@/pages/companion/companion-repository';
  import { browseFilters, browsePath } from '@/pages/training/logs/browse-filters';
  import { ownerRate, type Population } from '../../records/collection-progress';
  import type { RosterEntry } from './roster';
  import type { loadCardSkills } from './card-skills';

  interface Props {
    item: RosterEntry;
    region: GameRegion;
    population: Population;
    owned: boolean;
    skills: ReturnType<typeof loadCardSkills>;
    retry: () => void;
    onclose: () => void;
  }

  let { item, region, population, owned, skills, retry, onclose }: Props = $props();

  const support = $derived(item.kind === 'support');
  const ownership = $derived(ownerRate(population, item.id));
  const training = $derived(
    browsePath(browseFilters({ region, order: 'best', [support ? 'support' : 'card']: item.id }))
  );
</script>

{#snippet chips(label: string, pool: SkillData[])}
  <h3>
    {label}
    <span>{pool.length}</span>
  </h3>
  <div class="chips">
    {#each pool as skill (skill.skill_id)}
      <SkillChip
        compact
        name={skill.name}
        icon={skillIcon(skill.icon)}
        rarity={skillRarity(skill, Boolean(skill.inherited))}
        level={skill.inherited ? 'Inherited' : undefined}
      />
    {/each}
  </div>
{/snippet}

{#snippet retrySkills()}
  <p>
    Some skill data couldn’t load.
    <Button
      variant="secondary"
      size="sm"
      onclick={retry}
    >
      Retry
    </Button>
  </p>
{/snippet}

<Dialog
  open
  title={item.name}
  {onclose}
  compact
  placement="top"
  maxWidth="540px"
>
  <div
    class="detail"
    class:trainee={!support}
  >
    <Artwork
      src={support ? supportCardFull(item.id) : umaStand(item.id)}
      fallbackSrc={support ? supportCardHalf(item.id) : umaPortrait(item.id)}
      alt={item.name}
      kind={support ? 'card' : 'character'}
      size="lg"
      shape="portrait"
    />
    <div class="overview">
      {#if item.subtitle}<strong>{item.subtitle}</strong>{/if}
      <span>
        {region === 'jp' ? 'JP' : 'Global'} / {item.kind === 'support'
          ? [item.rarity, item.type].filter(Boolean).join(' ')
          : 'Trainee'} / {owned ? 'Owned' : 'Missing'}
      </span>
      {#if owned && item.kind === 'support'}
        <div class="progress">
          <strong>Level {item.level ?? '-'}{item.currentCap ? ' / ' + item.currentCap : ''}</strong>
          {#if item.limitBreak !== null}<LimitBreak value={item.limitBreak} />{/if}
        </div>
        {#if item.currentCap}
          {#if item.level !== null}
            <progress
              aria-label="Card level"
              value={item.level}
              max={item.currentCap}
            ></progress>
          {/if}
          {#if item.xpToCap}
            <span>{item.xpToCap.toLocaleString('en-US')} XP to Lv {item.currentCap}</span>
          {/if}
          {#if item.nextCap}
            <span>Next limit break raises the cap to {item.nextCap}</span>
          {:else}
            <span>Max limit break</span>
          {/if}
        {/if}
      {:else if owned && item.kind === 'trainee' && item.potentialLevel !== null}
        <div class="progress">
          <strong>Potential Lv {item.potentialLevel} / 5</strong>
          <progress
            aria-label="Potential level"
            value={item.potentialLevel}
            max="5"
          ></progress>
        </div>
      {/if}
      {#if item.kind === 'trainee'}
        <div class="star-level">
          {#if owned && item.stars !== null}
            <strong>
              <span class="sr-only">{item.stars} stars</span>
              <b aria-hidden="true">{'★'.repeat(item.stars)}</b>
            </strong>
          {:else if owned}
            <span>Stars not synced</span>
          {/if}
          {#if item.baseRarity}<span>Base rarity {item.baseRarity}★</span>{/if}
        </div>
      {/if}
      {#if ownership}
        <span class="owners">
          <strong>{ownership.rate}</strong>
          owned, {ownership.label}
        </span>
      {/if}
    </div>
  </div>
  {#if item.kind === 'support'}
    {@const comparison = supportBonuses(item)}
    {#if comparison}
      <h3 class="bonuses-heading">
        Base bonuses <span>Excludes unique effects</span>
      </h3>
      <table
        class="bonuses"
        aria-label="Base support bonuses"
      >
        <thead>
          <tr class="table-heading">
            <th>Effect</th>
            {#each comparison.columns as column (column.level)}
              <th class="amount">
                {column.label}
                <br />
                Lv {column.level}
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each comparison.rows as bonus (bonus.name)}
            <tr>
              <th scope="row">{bonus.name}</th>
              {#each bonus.cells as cell}
                <td
                  class="amount"
                  class:raised={cell.improved}
                >
                  {cell.text}
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
  {#await skills}
    <Spinner
      centered
      label="Loading skill pool"
    />
  {:then lookup}
    {@const { pool, awakening, hintSkills, incomplete } = lookup(item)}
    {#if item.kind === 'trainee' && awakening.length}
      {@const hasHints = owned && item.hints !== null}
      <h3 class="awakening">
        Awakening skills
        {#if owned && item.hintTotal !== null}
          <span>
            {item.hintTotal} permanent {item.hintTotal === 1 ? 'hint level' : 'hint levels'}
          </span>
        {/if}
      </h3>
      <table aria-label="Awakening skills">
        <thead>
          <tr class="table-heading">
            <th>Potential</th>
            <th>Skill</th>
            {#if hasHints}
              <th class="amount">Hint Lv</th>
              <th class="amount">SP</th>
            {/if}
          </tr>
        </thead>
        <tbody>
          {#each awakening as row (row.skillId)}
            {@const next = item.potentialLevel !== null && row.level === item.potentialLevel + 1}
            <tr
              class:next
              class:locked={row.unlocked === false && !next}
            >
              <th scope="row">
                <div
                  class="level"
                  class:unlocked={row.unlocked}
                >
                  {#if row.unlocked !== null}
                    {#if next}
                      <Icon
                        name="arrow-right"
                        size={13}
                      />
                      <span class="sr-only">Next unlock</span>
                    {:else}
                      <Icon
                        name={row.unlocked ? 'check' : 'lock'}
                        size={13}
                      />
                      <span class="sr-only">{row.unlocked ? 'Unlocked' : 'Locked'}</span>
                    {/if}
                  {/if}
                  {row.level === null ? '-' : 'Lv ' + row.level}
                </div>
              </th>
              <td>
                {#if row.skill}
                  <SkillChip
                    compact
                    name={row.skill.name}
                    icon={skillIcon(row.skill.icon)}
                    rarity={skillRarity(row.skill, false)}
                  />
                {:else}
                  <span>Skill #{row.skillId}</span>
                {/if}
              </td>
              {#if hasHints}
                <td
                  class="amount"
                  class:raised={row.hint}
                >
                  {row.hint ?? '-'}
                </td>
                <td
                  class="amount"
                  class:raised={row.hint}
                >
                  {#if row.hint && row.cost !== null}
                    <span class="sr-only">Discounted from {row.skill?.baseCost} SP to</span>
                  {/if}
                  {row.cost ?? '-'}
                </td>
              {/if}
            </tr>
          {/each}
        </tbody>
      </table>
      {#if owned && !hasHints}
        <p>Permanent hints haven’t synced yet.</p>
      {:else if hasHints}
        <p>SP includes permanent hints only. Prerequisite skills cost extra.</p>
      {/if}
    {/if}
    {#if hintSkills.length}
      {@render chips('Training hints', hintSkills)}
    {/if}
    {#if pool.length}
      {@render chips(awakening.length || hintSkills.length ? 'Other skills' : 'Skill pool', pool)}
    {:else if !awakening.length && !hintSkills.length && !incomplete}
      <p>Skill data unavailable for this {support ? 'card' : 'outfit'}.</p>
    {/if}
    {#if incomplete}
      {@render retrySkills()}
    {/if}
  {:catch}
    {@render retrySkills()}
  {/await}
  {#snippet actions()}
    <Button
      size="sm"
      variant="secondary"
      onclick={onclose}
    >
      Close
    </Button>
    <Button
      size="sm"
      icon="chart"
      href={training}
    >
      Training logs
    </Button>
  {/snippet}
</Dialog>

<style>
  @import './roster-details.css';
  @import '@/components/data/table-heading.css';
</style>
