<script lang="ts">
  import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
  import Card from '@/components/cards/Card.svelte';
  import {
    statIcon,
    umaOutfitIcon,
    umaPortrait,
    supportCardHalf,
    skillIcon
  } from '@/lib/game-assets/art-links';
  import { skillRarity } from '@/lib/game-data/skills/skills';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import type { Catalog, Log } from './log-repository';
  import { alignDecks, signed, difference, statNames } from './compare';
  import { effectiveSp } from '../report/effective-sp';
  import { hintResults } from '../report/hints/hint-results';
  import { lineageLabel } from '../report/inheritance/expectation';
  import { recordedInheritance } from '../report/inheritance/activations';
  import { resolveHintSkill } from '../training-analysis';

  let { a, b, catalog }: { a: Log; b: Log; catalog: Catalog } = $props();
  const actions = [
    'speed',
    'stamina',
    'power',
    'guts',
    'wit',
    'rest',
    'race',
    'recreation',
    'infirmary'
  ] as const;
  const leftRolls = $derived(recordedRolls(a));
  const rightRolls = $derived(recordedRolls(b));
  const decks = $derived(alignDecks(a.deck, b.deck));
  const slots = $derived([
    { key: 'A', log: a },
    { key: 'B', log: b }
  ]);
  const builds = $derived(
    slots.map(({ key, log }) => {
      const other = key === 'A' ? b : a;
      const otherIds = new Set(other.buildSkills.map((skill) => skill.skillId));
      return {
        key,
        report: log.report,
        buildSkills: log.buildSkills,
        deck: key === 'A' ? decks.a : decks.b,
        other,
        skills: log.buildSkills.filter((skill) => !otherIds.has(skill.skillId))
      };
    })
  );
  const shared = $derived(
    a.buildSkills.filter((skill) => b.buildSkills.some((item) => item.skillId === skill.skillId))
  );

  function recordedRolls(log: Log) {
    const hints = hintResults(log.report);
    const events = recordedInheritance(log.run.turn_log).filter((event) => event.complete);

    return {
      received: hints.measuredTurns ? hints.gains.length : null,
      levels: hints.levels,
      classic: events.find((event) => event.turn === 31)?.hits.length ?? null,
      senior: events.find((event) => event.turn === 55)?.hits.length ?? null
    };
  }
</script>

{#snippet measure(label: string, left: number | null, right: number | null)}
  {@const gap = difference(left, right)}
  <div class="measure">
    <span>{label}</span>
    <strong>{left?.toLocaleString('en-US') ?? '-'}</strong>
    <strong>{right?.toLocaleString('en-US') ?? '-'}</strong>
    <strong
      class:a={(gap ?? 0) > 0}
      class:b={(gap ?? 0) < 0}
    >
      {signed(gap)}
    </strong>
  </div>
{/snippet}
{#snippet chip(id: number, level: number)}
  {@const skill = resolveHintSkill(catalog.skills, id)}
  <SkillChip
    compact
    name={skill?.name ?? 'Skill #' + id}
    icon={skillIcon(skill?.icon)}
    rarity={skillRarity(skill, false)}
    level={level > 1 ? level : undefined}
  />
{/snippet}
<div class="layout">
  <Card padding="sm">
    <div class="measure">
      <h2>Final stats</h2>
      <strong class="a">A</strong>
      <strong class="b">B</strong>
      <span>A - B</span>
    </div>
    {@render measure('Rating', a.run.rank_score, b.run.rank_score)}
    {@render measure(
      'Effective SP',
      effectiveSp(
        catalog.skills,
        a.buildSkills.map((skill) => skill.skillId)
      ),
      effectiveSp(
        catalog.skills,
        b.buildSkills.map((skill) => skill.skillId)
      )
    )}
    {@render measure(
      'Stat total',
      a.stats ? a.report.statSum : null,
      b.stats ? b.report.statSum : null
    )}
    {#each statNames as stat, index}
      {@const gap = difference(a.stats?.[index] ?? null, b.stats?.[index] ?? null)}
      <div class="measure">
        <span>
          <img
            src={statIcon(stat)}
            width="16"
            height="16"
            alt=""
          />
          {stat}
        </span>
        <strong>{a.stats?.[index] ?? '-'}</strong>
        <strong>{b.stats?.[index] ?? '-'}</strong>
        <strong
          class:a={(gap ?? 0) > 0}
          class:b={(gap ?? 0) < 0}
        >
          {signed(gap)}
        </strong>
      </div>
    {/each}
    {@render measure('Races', a.report.racesRun, b.report.racesRun)}
    {#if a.report.totalRainbows || b.report.totalRainbows}
      {@render measure('Friendship', a.report.totalRainbows, b.report.totalRainbows)}
    {/if}
    {@render measure('Fans', a.report.fans, b.report.fans)}
    {#if a.report.turns.length && b.report.turns.length}
      {#if leftRolls.received !== null || rightRolls.received !== null}
        {@render measure('Hints received', leftRolls.received, rightRolls.received)}
      {/if}
      {#if leftRolls.levels !== null || rightRolls.levels !== null}
        {@render measure('Hint levels', leftRolls.levels, rightRolls.levels)}
      {/if}
      {#if leftRolls.classic !== null || rightRolls.classic !== null}
        {@render measure('Classic sparks', leftRolls.classic, rightRolls.classic)}
      {/if}
      {#if leftRolls.senior !== null || rightRolls.senior !== null}
        {@render measure('Senior sparks', leftRolls.senior, rightRolls.senior)}
      {/if}
      <h2>Training choices</h2>
      {#each actions as action}
        {@const countA = a.report.actionCounts[action]}
        {@const countB = b.report.actionCounts[action]}
        {#if countA || countB}
          {@render measure(action.charAt(0).toUpperCase() + action.slice(1), countA, countB)}
        {/if}
      {/each}
    {/if}
  </Card>
  <div class="details">
    <Card padding="sm">
      <div class="deck-heading">
        <h2>Support decks</h2>
        {#if a.deck.length && b.deck.length}<small>{decks.shared} in common</small>{/if}
      </div>
      {#each builds as side}
        <div class="deck">
          <strong
            class:a={side.key === 'A'}
            class:b={side.key === 'B'}
          >
            {side.key}
          </strong>
          {#each side.deck as item, index}
            {@const name = catalog.supports.get(item.id)?.name ?? 'Card #' + item.id}
            {@const other = (side.key === 'A' ? decks.b : decks.a)[index]}
            {@const differentLevel = other?.lb != null && item.lb != null && item.lb !== other.lb}
            {@const differentCard = side.other.deck.length > 0 && index >= decks.shared}
            <div
              class="card"
              title={name}
            >
              <img
                alt={name}
                src={supportCardHalf(item.id)}
              />
              <small class:changed={differentCard || differentLevel}>
                {#if item.lb === null}
                  -
                {:else}
                  {item.lb === 4 ? 'MLB' : item.lb + ' LB'}
                {/if}
              </small>
            </div>
          {:else}
            <small class="none">No support cards recorded</small>
          {/each}
        </div>
      {/each}
      {#if a.deck.length && b.deck.length}
        <small>Shared cards line up first. Blue marks a different card or limit break.</small>
      {/if}
    </Card>
    <Card padding="sm">
      <h2>Parents and sparks</h2>
      {#each builds as side}
        <div class="parents">
          <strong
            class:a={side.key === 'A'}
            class:b={side.key === 'B'}
          >
            {side.key}
          </strong>
          <div class="ancestry">
            {#each side.report.parents as parent}
              {@const name =
                catalog.characters.get(parent.cardId)?.name ?? 'Trainee #' + parent.cardId}
              {@const position = lineageLabel(parent.positionId)}
              <span title={position ? position + ' / ' + name : name}>
                <Artwork
                  size="sm"
                  src={umaOutfitIcon(parent.cardId, outfitFrame(parent.potentialLevel))}
                  unframed
                  fallbackSrc={umaPortrait(parent.cardId)}
                  alt=""
                />
                <span class="name">{name}</span>
              </span>
            {:else}
              <small>No parents recorded</small>
            {/each}
          </div>
          {#if side.report.sparks}
            {@const sparks = side.report.sparks}
            <div class="sparks">
              <span class="a">{sparks.blueStars}★ {sparks.blueStat ?? 'Blue'}</span>
              <span class="pink">{sparks.pinkStars}★ {sparks.pinkType ?? 'Pink'}</span>
              <span>{sparks.whiteCount} white</span>
            </div>
          {/if}
        </div>
      {/each}
    </Card>
    <Card padding="sm">
      <h2>Learned skills</h2>
      {#each builds as side}
        <div class="skills">
          <strong
            class:a={side.key === 'A'}
            class:b={side.key === 'B'}
          >
            {side.other.buildSkills.length ? 'Only ' : ''}{side.key} ({side.skills.length})
          </strong>
          {#each side.skills as item}
            {@render chip(item.skillId, item.level)}
          {:else}
            <small>
              {side.buildSkills.length ? 'No differences' : 'No skills recorded'}
            </small>
          {/each}
        </div>
      {/each}
      {#if shared.length}
        <div class="skills">
          <strong>Both ({shared.length})</strong>
          {#each shared as item}
            {@render chip(item.skillId, 1)}
          {/each}
        </div>
      {/if}
    </Card>
  </div>
</div>

<style>
  @import './build-comparison.css';
</style>
