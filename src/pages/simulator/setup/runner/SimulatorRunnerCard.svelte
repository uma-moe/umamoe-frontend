<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import StatStrip from '@/components/game/StatStrip.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import SkillPoints, { LEARNED_SKILL_POINTS_NOTE } from '@/components/game/SkillPoints.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import {
    resolveEncodedSkill,
    skillPointTotal,
    skillRarity,
    type SkillData
  } from '@/lib/game-data/skills/skills';
  import { identity, stats, styleColors } from '@/pages/competitive/analysis-view';
  import { simulatorUmaSummary, type SimulatorUma } from '../../simulator-uma';
  import { generatedTag, untaggedName } from '../../simulator-roster.svelte';

  /** One runner's card: portrait, name, outfit and style, her stats, SP and skills, and the page's buttons for her. */
  let {
    uma,
    index,
    course,
    skills,
    characters,
    onedit,
    tools,
    corner
  }: {
    uma: SimulatorUma;
    index: number;
    course?: RaceCourse;
    skills: Map<number, SkillData>;
    characters: Map<number, CharacterData>;
    /** Opens her editor, from the skill list's edit button. */
    onedit: (uma: SimulatorUma) => void;
    /** Her buttons, as matching small bordered buttons. */
    tools: Snippet;
    /** A control on her portrait's lower right, such as her team. */
    corner?: Snippet;
  } = $props();

  const summary = $derived(simulatorUmaSummary(uma, index, course));
  const look = $derived(identity(summary));
  const encodedSkills = $derived(
    uma.skills.map((skill) => skill.skillId * 10 + (skill.level ?? 1))
  );
  const ranked = $derived(rankSkills(encodedSkills));
  const sp = $derived(skillPointTotal(skills, encodedSkills));
  const outfit = $derived(characters.get(uma.cardId ?? 0)?.subtitle);
  const tag = $derived(generatedTag(uma.name));
  const untagged = $derived(untaggedName(uma.name));

  /** Own unique first, then by base SP cost: the order the skill list shows. */
  function rankSkills(ids: number[]) {
    return ids
      .map((encoded) => {
        const { skill, inherited } = resolveEncodedSkill(skills, encoded);
        return {
          encoded,
          unique: skillRarity(skill, inherited) === 'unique-main',
          cost: skillPointTotal(skills, [encoded]) ?? -1
        };
      })
      .sort(
        (a, b) => Number(b.unique) - Number(a.unique) || b.cost - a.cost || a.encoded - b.encoded
      );
  }
</script>

<article
  class="runner"
  data-uma-id={uma.id}
  aria-label={uma.name}
>
  <Artwork
    src={look.image}
    alt=""
    size="sm"
  />
  <div class="identity">
    <h3 title={uma.name}>
      <span class="name">{untagged}</span>
      {#if tag}
        <span class="populated">{tag}</span>
      {/if}
    </h3>
    <p class="build">
      {#if outfit}
        <span
          class="outfit"
          title={outfit}
        >
          {outfit}
        </span>
      {/if}
      <span style:color={styleColors[Number(summary.raw.runningStyle)]}>{look.detail}</span>
    </p>
  </div>
  {#if corner}
    <span class="team-control">{@render corner()}</span>
  {/if}
  <div
    class="row-tools"
    role="group"
    aria-label={'Actions for ' + uma.name}
  >
    {@render tools()}
  </div>
  <div class="stats">
    <StatStrip
      items={stats(summary)}
      presentation="values"
      compact
      label={uma.name + ' build stats'}
    />
  </div>
  <div class="runner-meta">
    <SkillPoints
      value={sp}
      note={LEARNED_SKILL_POINTS_NOTE}
    />
    <span class="skill-summary">
      <InspectPopover
        label={'Skills for ' + uma.name}
        align="end"
      >
        {#snippet trigger()}
          <span class="skill-count">
            {uma.skills.length === 1 ? '1 skill' : uma.skills.length + ' skills'}<Icon
              name="chevron"
              size={11}
            />
          </span>
        {/snippet}
        <div class="skill-list-heading">
          <div>
            <strong>
              Learned skills <span>{uma.skills.length}</span>
            </strong>
            <small>{uma.name}</small>
          </div>
          <span title="Edit build and skills">
            <Button
              variant="secondary"
              size="sm"
              icon="edit"
              ariaLabel={'Edit skills for ' + uma.name}
              onclick={() => onedit(uma)}
            />
          </span>
        </div>
        {#if ranked.length}
          <ul class="all-skills">
            {#each ranked as item}
              {@const resolved = resolveEncodedSkill(skills, item.encoded)}
              <li
                class:owned-unique={item.unique}
                data-sp={item.cost}
              >
                <SkillChip
                  name={resolved.skill?.name ?? 'Skill ' + Math.floor(item.encoded / 10)}
                  icon={skillIcon(resolved.skill?.icon)}
                  rarity={skillRarity(resolved.skill, resolved.inherited)}
                  level={item.unique || resolved.level > 1 ? 'Lv ' + resolved.level : undefined}
                  compact
                  fill
                />
                <span class="skill-cost">
                  {#if item.unique}
                    Own unique
                  {:else}
                    <SkillPoints
                      value={item.cost >= 0 ? item.cost : null}
                      note={LEARNED_SKILL_POINTS_NOTE}
                    />
                  {/if}
                </span>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="empty-skills">No skills added yet.</p>
        {/if}
      </InspectPopover>
    </span>
  </div>
</article>

<style>
  @import './simulator-runner-card.css';
</style>
