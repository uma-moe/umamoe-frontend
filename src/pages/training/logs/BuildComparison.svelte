<script lang="ts">
  import { statIcon, umaPortrait, supportCardHalf, skillIcon } from '@/lib/game-assets/art-links';
  import { skillRarity } from '@/lib/game-data/skills/skills';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import type { Catalog, Log } from './log-repository';
  import { signed, difference, statNames } from './compare';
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
  const slots = $derived([
    { key: 'A', log: a },
    { key: 'B', log: b }
  ]);
  const builds = $derived(
    slots.map(({ key, log }) => {
      const other = key === 'A' ? b : a;
      const otherIds = new Set(other.report.learnedSkills.map((skill) => skill.skillId));
      return {
        key,
        report: log.report,
        deck: log.deck,
        other,
        skills: log.report.learnedSkills.filter((skill) => !otherIds.has(skill.skillId))
      };
    })
  );
  const shared = $derived(
    a.report.learnedSkills.filter((skill) =>
      b.report.learnedSkills.some((item) => item.skillId === skill.skillId)
    )
  );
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
  <section>
    <div class="measure">
      <h2>Final stats</h2>
      <strong class="a">A</strong>
      <strong class="b">B</strong>
      <span>A - B</span>
    </div>
    {@render measure('Rating', a.run.rank_score, b.run.rank_score)}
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
      <h2>Training choices</h2>
      {#each actions as action}
        {@const countA = a.report.actionCounts[action]}
        {@const countB = b.report.actionCounts[action]}
        {#if countA || countB}
          {@render measure(action.charAt(0).toUpperCase() + action.slice(1), countA, countB)}
        {/if}
      {/each}
    {/if}
  </section>
  <section>
    <h2>Support decks</h2>
    {#each builds as side}
      <div class="deck">
        <strong
          class:a={side.key === 'A'}
          class:b={side.key === 'B'}
        >
          {side.key}
        </strong>
        {#each side.deck as item}
          {@const name = catalog.supports.get(item.id)?.name ?? 'Card #' + item.id}
          {@const same = side.other.deck.some((card) => card.id === item.id && item.lb === card.lb)}
          <div
            class="card"
            title={name}
          >
            <img
              alt={name}
              src={supportCardHalf(item.id)}
            />
            <small class:changed={!same}>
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
    <small>
      Highlighted levels mark a different card or limit break. A dash means the level was not
      recorded.
    </small>
    <h2>Parents and sparks</h2>
    {#each builds as side}
      <div class="parents">
        <strong
          class:a={side.key === 'A'}
          class:b={side.key === 'B'}
        >
          {side.key}
        </strong>
        {#each side.report.parents as parent}
          {@const name = catalog.characters.get(parent.cardId)?.name ?? 'Trainee #' + parent.cardId}
          <span>
            <Artwork
              size="sm"
              shape="circle"
              src={umaPortrait(parent.cardId)}
              alt=""
            />{name}
          </span>
        {:else}
          <small>No parents recorded</small>
        {/each}
        {#if side.report.sparks}
          {@const sparks = side.report.sparks}
          <span class="a">{sparks.blueStars}★ {sparks.blueStat ?? 'Blue'}</span>
          <span class="pink">{sparks.pinkStars}★ {sparks.pinkType ?? 'Pink'}</span>
          <span>{sparks.whiteCount} white</span>
        {/if}
      </div>
    {/each}
    <h2>Learned skills</h2>
    {#each builds as side}
      <div class="skills">
        <strong
          class:a={side.key === 'A'}
          class:b={side.key === 'B'}
        >
          {side.other.report.learnedSkills.length ? 'Only ' : ''}{side.key} ({side.skills.length})
        </strong>
        {#each side.skills as item}{@render chip(item.skillId, item.level)}
        {:else}
          <small>
            {side.report.learnedSkills.length ? 'No differences' : 'No skills recorded'}
          </small>
        {/each}
      </div>
    {/each}
    {#if shared.length}
      <div class="skills">
        <strong>Both ({shared.length})</strong>
        {#each shared as item}{@render chip(item.skillId, 1)}
        {/each}
      </div>
    {/if}
  </section>
</div>

<style>
  @import './build-comparison.css';
</style>
