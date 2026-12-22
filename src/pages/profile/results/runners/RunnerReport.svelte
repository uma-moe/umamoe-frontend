<script lang="ts">
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Button from '@/components/controls/Button.svelte';
  import StatStrip from '@/components/game/StatStrip.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import { skillIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import {
    loadSkills,
    resolveEncodedSkill,
    sortEncodedSkills,
    skillRarity
  } from '@/lib/game-data/skills/skills';
  import { encodedSkills } from '@/lib/profile/veterans/profile-veterans';
  import { runningStyleName } from '@/lib/profile/profile-display';
  import { ordinalPlace } from '@/lib/race/replay/race-display';
  import { statFields } from '../../veterans/roster/roster-options';
  import { veteranStatTiles } from '../../veterans/roster/roster-records';
  import ProfileVeteranSupportDeck from '../../veterans/details/ProfileVeteranSupportDeck.svelte';
  import type { ProfileVeteran } from '../../profile-repository';
  import { percent, type Runner } from '../../records/records-data';
  import type { RaceResult } from '../results';
  import RaceRunnerBuild from '../RaceRunnerBuild.svelte';
  import MeetingReplay from '../meetings/MeetingReplay.svelte';
  import { runnerStarts, type RunnerStart } from './runner-starts';

  interface Props {
    event: RaceResult;
    runner: Runner;
    card?: number;
    name: string;
    veteran?: ProfileVeteran;
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    onclose: () => void;
  }

  let { event, runner, card, name, veteran, accountId, characters, onclose }: Props = $props();
  let selected = $state.raw<{ view: 'build' | 'replay'; start: RunnerStart }>();
  const starts = $derived(runnerStarts(event, runner, card));
  const topThree = $derived(runner.wins + runner.second + runner.third);
  const unplaced = $derived(
    runner.races != null && runner.races >= topThree ? runner.races - topThree : null
  );
  const places = $derived([
    { label: '1st', count: runner.wins },
    { label: '2nd', count: runner.second },
    { label: '3rd', count: runner.third },
    { label: 'Outside top 3', count: unplaced }
  ]);
  const stats = $derived(
    veteran
      ? veteranStatTiles(veteran).filter((stat) =>
          statFields.some(({ id }) => stat.id === id && veteran[id] != null)
        )
      : []
  );
  const skills = $derived(veteran ? encodedSkills(veteran) : []);
  const catalog = $derived(skills.length ? loadSkills() : undefined);
</script>

<Dialog
  open
  title={name}
  description={event.title + (runner.style ? ' / ' + runningStyleName(runner.style) : '')}
  image={card ? umaPortrait(card) : undefined}
  maxWidth="680px"
  maxHeight="90dvh"
  placement="top"
  {onclose}
>
  <div class="report">
    <dl class="summary">
      <div>
        <dt>Win rate</dt>
        <dd>{percent(runner.wins, runner.races)}</dd>
      </div>
      <div>
        <dt>Starts</dt>
        <dd>{runner.races ?? '-'}</dd>
      </div>
      <div>
        <dt>Top 3</dt>
        <dd>{percent(topThree, runner.races)}</dd>
      </div>
      {#if veteran?.rank_score != null}<div>
          <dt>Rating</dt>
          <dd>{veteran.rank_score.toLocaleString()}</dd>
        </div>{/if}
    </dl>
    <section>
      <h3>Placements</h3>
      <div
        class="placements"
        aria-hidden="true"
      >
        {#if runner.races && unplaced != null}
          {#each places as place}
            <span
              hidden={!place.count}
              style:flex-grow={place.count ?? 0}
            ></span>
          {/each}
        {/if}
      </div>
      <dl class="legend">
        {#each places as place}
          <div>
            <dt>{place.label}</dt>
            <dd>{place.count ?? '-'}</dd>
          </div>
        {/each}
      </dl>
    </section>
    {#if stats.length || skills.length}
      <section>
        <h3>Veteran build</h3>
        {#if stats.length}
          <StatStrip
            items={stats}
            label="Runner stats"
            presentation="inline"
            framed
          />
        {/if}
        {#if veteran && (veteran.support_card_list?.length || veteran.support_cards?.length)}
          <ProfileVeteranSupportDeck {veteran} />
        {/if}
        {#if catalog}
          <h3>
            Learned skills <small>{skills.length}</small>
          </h3>
          {#await catalog}
            <small role="status">Loading skills...</small>
          {:then data}
            <div class="skills">
              {#each sortEncodedSkills(data, skills) as id}
                {@const { skill, level, inherited } = resolveEncodedSkill(data, id)}
                <SkillChip
                  name={skill?.name ?? 'Skill ' + id}
                  icon={skillIcon(skill?.icon)}
                  level={'Lv.' + level}
                  rarity={skillRarity(skill, inherited)}
                  compact
                />
              {/each}
            </div>
          {:catch}
            <small role="alert">Skill names are unavailable.</small>
          {/await}
        {/if}
      </section>
    {/if}

    {#if runner.finishes.length > starts.filter((start) => start.entry.rank != null).length}
      <section>
        <h3>
          Finish order <small>{runner.finishes.length} recorded</small>
        </h3>
        <ol class="finishes">
          {#each runner.finishes as rank, i}
            <li
              title={'Start ' + (i + 1)}
              class:win={rank === 1}
              class:podium={rank === 2 || rank === 3}
            >
              {ordinalPlace(rank)}
            </li>
          {/each}
        </ol>
      </section>
    {/if}

    {#if starts.length}
      <section>
        <h3>
          Race results <small>{starts.length} matched</small>
        </h3>
        <div class="starts">
          {#each starts as start}
            {@const { race, entry, label } = start}
            <div class="start">
              <div>
                <strong>{label}</strong>
                {#if entry.gate || entry.style}
                  <small>
                    {[
                      entry.gate && 'Gate ' + entry.gate,
                      entry.style && runningStyleName(entry.style)
                    ]
                      .filter(Boolean)
                      .join(' / ')}
                  </small>
                {/if}
              </div>
              <strong class:win={entry.rank === 1}>
                {entry.rank ? ordinalPlace(entry.rank) : '-'}
              </strong>
              {#if race.replay}
                <Button
                  size="sm"
                  variant="secondary"
                  ariaLabel={'Build for ' + label}
                  onclick={() => (selected = { view: 'build', start })}
                >
                  Build
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon="play"
                  ariaLabel={'Replay ' + label}
                  onclick={() => (selected = { view: 'replay', start })}
                >
                  Replay
                </Button>
              {/if}
            </div>
          {/each}
        </div>
      </section>
    {:else if !runner.finishes.length}
      <small>Individual finishes weren’t recorded for this runner.</small>
    {/if}
  </div>
</Dialog>

{#if selected?.view === 'build'}
  <RaceRunnerBuild
    {accountId}
    {characters}
    race={selected.start.race}
    entry={selected.start.entry}
    onclose={() => (selected = undefined)}
  />
{:else if selected?.view === 'replay' && selected.start.race.replay}
  <MeetingReplay
    {accountId}
    {characters}
    race={{ ...selected.start.race.replay, title: event.title }}
    onclose={() => (selected = undefined)}
  />
{/if}

<style>
  @import './runner-report.css';
</style>
