<script lang="ts">
  import type { Snippet } from 'svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { characterIcon } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { CompetitionPhase } from '@/lib/game-data/profile/profile-catalog';
  import { getParseTier } from '@/pages/training/training-analysis';
  import { percent, recordDate } from '../records/records-data';
  import { cmStanding } from './cm-score';
  import type { CmScores } from './cm-scores.svelte';
  import CompetitionMethod from './CompetitionMethod.svelte';
  import { activePhase, scheduleTime, phaseLabel, reportProgress } from './competition-progress';
  import { leagueTier } from './leagues/league-score';
  import { leagueProgress, type RaceResult } from './results';

  interface Props {
    item: RaceResult;
    current: CompetitionPhase[];
    characters: ReadonlyMap<number, CharacterData>;
    scores?: CmScores;
    actions?: Snippet<[RaceResult]>;
    onrefresh: (event: number) => void;
  }

  let { item, current, characters, scores, actions, onrefresh }: Props = $props();

  const numberFormat = new Intl.NumberFormat('en-US');
  const league = $derived(item.kind === 'loh' ? item.league : undefined);
  const progress = $derived(league && leagueProgress(league));
  const standing = $derived(
    item.kind === 'cm'
      ? cmStanding({ ...item.meeting, record: item.record }, scores?.benchmarks)
      : null
  );
  const synced = $derived(reportProgress(item));
  const live = $derived(!synced.finished && activePhase(current, item.id, synced.region));
  const phase = $derived(live ? phaseLabel(item.kind, live.phase) : synced.phase);
  const date = $derived(recordDate(synced.updated));
  const details = $derived(
    [
      item.subtitle,
      league?.leagueRank != null && league.leagueRank > 0 && leagueTier(league.leagueRank),
      live && 'Ends ' + scheduleTime(live.end + 1),
      live && synced.phase && synced.phase !== phase && 'Recorded ' + synced.phase,
      !live && date !== '-' && 'Updated ' + date
    ].filter((text): text is string => Boolean(text))
  );
</script>

<div class="report-summary parse-colors">
  <div class="heading">
    <div class="identity">
      <h2 title={item.title}>{item.title}</h2>
      {#if live}
        <strong
          class="status"
          title={date === '-' ? undefined : 'Updated ' + date}
        >
          In progress / {phase}
        </strong>
      {:else if phase && !synced.finished}
        <span class="phase">{phase}</span>
      {/if}
    </div>
    {#if details.length}
      <small title={details.join(' / ')}>
        {#each details as detail}
          <span>{detail}</span>
        {/each}
      </small>
    {/if}
  </div>
  <div class="metrics">
    {#if item.kind === 'loh'}
      <div>
        <div class="value">
          <strong class="primary">
            {league?.score == null ? '-' : numberFormat.format(league.score) + ' pts'}
          </strong>
          <CompetitionMethod />
        </div>
        <small>
          {league?.rank != null ? 'Rank #' + numberFormat.format(league.rank) : 'League score'}
        </small>
      </div>
    {:else if item.record}
      <div>
        <strong>{item.record.label}</strong>
        <small>Record</small>
      </div>
    {/if}
    {#if item.kind === 'cm' || item.record}
      <div>
        <strong>{item.record?.races ?? '-'}</strong>
        <small>{item.record?.races === 1 ? 'Race' : 'Races'}</small>
      </div>
      <div>
        <strong class:primary={item.kind === 'cm'}>
          {item.record ? item.record.rate + ' WR' : '-'}
        </strong>
        <small>{item.kind === 'cm' ? 'Whole cup' : item.record?.label}</small>
      </div>
    {/if}
    {#if item.kind === 'cm' && scores && (standing || scores.status === 'error')}
      <div>
        <div class="value">
          <strong style:color={standing ? getParseTier(standing.rank).color : undefined}>
            {standing ? 'P' + standing.rank : '-'}
          </strong>
          <CompetitionMethod
            {scores}
            trainers={standing?.trainers}
          />
        </div>
        <small>{standing?.provisional ? 'Provisional' : 'CM score'}</small>
      </div>
    {/if}
  </div>
  <div class="actions">
    {@render actions?.(item)}
  </div>
  <div class="refresh">
    <IconButton
      variant="toolbar"
      icon="refresh"
      label="Refresh results"
      title="Refresh results"
      size="sm"
      onclick={() => onrefresh(item.id)}
    />
  </div>
</div>
{#if progress}
  <div class="perfect">
    <span>
      Perfect score <strong>{numberFormat.format(progress.perfect)}</strong>
    </span>
    <progress
      value={progress.score}
      max={progress.perfect}
      aria-label="Points toward perfect score"
    ></progress>
    <b>{percent(progress.score, progress.perfect)}</b>
    <span>
      <strong>{numberFormat.format(progress.shortfall)}</strong>
      {progress.shortfall === 1 ? 'point' : 'points'} short
    </span>
  </div>
{/if}
{#if league}
  <div class="league">
    {#if league.honor}
      <span>
        <Artwork
          size="xs"
          shape="circle"
          alt=""
          src={characterIcon(league.honor)}
        />
        Hero
        <strong>{characters.get(league.honor * 100 + 1)?.name ?? '#' + league.honor}</strong>
      </span>
    {/if}
    {#if league.perfect != null && !progress}
      <span>
        Perfect score <strong>{numberFormat.format(league.perfect)}</strong>
      </span>
    {/if}
    {#if league.gauge != null}
      <span>
        Hero gauge <strong>{league.gauge}</strong>
      </span>
    {/if}
  </div>
{/if}
{#if item.kind === 'loh' && !league?.extra && !item.runners.length && !item.record && !item.fields.length}
  <small class="waiting">
    {live ? 'Waiting for the first race results.' : 'No individual race results recorded.'}
  </small>
{/if}

<style>
  @import '../../training/report/parse-colors.css';
  @import './competition-summary.css';
</style>
