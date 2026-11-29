<script lang="ts">
  import {
    formatRaceTime,
    hpRemainingColor,
    ordinalPlace,
    runningStyleIcon
  } from '@/lib/race/replay/race-display';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import AptitudeTile from '@/components/game/AptitudeTile.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import StatStrip from '@/components/game/StatStrip.svelte';
  import { portrait, styleColors } from '@/pages/competitive/analysis-view';
  import { theme } from '@/stores/theme';
  import { formatShare, type FieldRow } from '../overview/field-overview';
  import { raceAptitudes, runnerStatItems, runnerStyle, runnerStyleId } from '../runner-profile';
  import type { StaminaRunner } from '../outcomes/stamina-report';
  import { simulatorTeamColor, simulatorTeamLabel } from '../../simulator-roster.svelte';
  import type { SimulatorUma } from '../../simulator-uma';

  /** Who the followed runner is, what she was built with and how her races end. */
  let {
    uma,
    row,
    runs,
    course,
    stamina
  }: {
    uma: SimulatorUma;
    row: FieldRow;
    runs: number;
    course?: RaceCourse;
    /** Her stamina against what her races needed. */
    stamina: StaminaRunner;
  } = $props();

  const styleId = $derived(runnerStyleId(uma));
  const styleBadge = $derived(runningStyleIcon(styleId));
  const aptitudes = $derived(raceAptitudes(uma, course));

  const finishedPlaces = $derived(
    row.places.flatMap((count, index) => (count > 0 ? [index + 1] : []))
  );
  const bestPlace = $derived(finishedPlaces[0]);
  const worstPlace = $derived(finishedPlaces.at(-1));

  const finish = $derived(row.outcome.finish.count > 0 ? row.outcome.finish : undefined);
  const staminaNeeded = $derived(stamina.needed?.median);
  const hasEnoughStamina = $derived(
    stamina.stamina !== undefined && staminaNeeded !== undefined && stamina.stamina >= staminaNeeded
  );

  const fullSpurt = $derived(row.outcome.fullSpurtRate);
  const hpLasts = $derived(
    row.outcome.exhaustedRate === null ? undefined : 100 - row.outcome.exhaustedRate
  );
</script>

<section
  class="runner-profile"
  aria-label={uma.name + ' profile'}
  style:--runner-color={styleColors[styleId] ?? styleColors[0]}
>
  <div class="profile-zones">
    <section
      class="profile-zone profile-identity"
      aria-label="Runner"
    >
      <div class="identity-title">
        <Artwork
          src={portrait(uma.cardId)}
          alt=""
          size="sm"
        />
        <div>
          <h3>{uma.name}</h3>
          <p class="entry">
            {runnerStyle(uma)}
            {#if uma.teamId}
              <i
                class="team-dot"
                style:background={uma.teamColor ?? simulatorTeamColor(uma.teamId)}
                aria-hidden="true"
              ></i>
              {simulatorTeamLabel(uma.teamId, uma.teamColor)}
            {/if}
          </p>
        </div>
        {#if styleBadge}
          <img
            class="style-badge"
            src={styleBadge}
            alt=""
            width="36"
            height="36"
          />
        {/if}
      </div>
      <dl class="zone-metrics">
        <div
          class="metric"
          class:winner={row.wins > 0}
        >
          <dt>Record</dt>
          <dd>
            <strong>{formatShare(row.winRate)}</strong>
            <small>{row.wins}/{runs} wins, top 3 {formatShare(row.top3)}</small>
          </dd>
        </div>
        {#if row.averagePlace !== undefined}
          <div
            class="metric"
            class:podium={row.averagePlace <= 3}
          >
            <dt>Average</dt>
            <dd>
              <strong>#{row.averagePlace.toFixed(1)}</strong>
              {#if bestPlace !== undefined && worstPlace !== undefined}
                <small>
                  {bestPlace === worstPlace
                    ? ordinalPlace(bestPlace)
                    : ordinalPlace(bestPlace) + ' to ' + ordinalPlace(worstPlace)}
                </small>
              {/if}
            </dd>
          </div>
        {/if}
      </dl>
    </section>

    <section
      class="profile-zone profile-build"
      aria-label="Build"
    >
      <h3>Build</h3>
      <StatStrip
        items={runnerStatItems(uma)}
        label={uma.name + ' stats'}
        presentation="tiles"
        compact
      />
      <div
        class="race-aptitudes"
        aria-label="Aptitudes for this race"
      >
        {#each aptitudes as aptitude (aptitude.key)}
          <AptitudeTile
            label={aptitude.label}
            grade={aptitude.grade}
            title={aptitude.label + ' ' + aptitude.grade}
          />
        {/each}
      </div>
    </section>

    <section
      class="profile-zone profile-race"
      aria-label="Race"
    >
      <h3>Race</h3>
      <dl class="race-metrics">
        <div class="metric">
          <dt>Finish</dt>
          <dd>
            <strong>{finish ? formatRaceTime(finish.median, 2) : '-'}</strong>
            {#if finish}
              <small>
                {formatRaceTime(finish.min, 2)} to {formatRaceTime(finish.max, 2)}
              </small>
            {/if}
          </dd>
        </div>
        <div
          class="metric"
          class:good={hasEnoughStamina}
        >
          <dt>Stamina needed</dt>
          <dd>
            <strong>
              {staminaNeeded === undefined
                ? '-'
                : Math.round(staminaNeeded).toLocaleString('en-US')}
            </strong>
            {#if stamina.stamina !== undefined}
              <small>
                has {stamina.stamina.toLocaleString('en-US')}{#if stamina.covered !== undefined},
                  enough in {formatShare(stamina.covered)}{/if}
              </small>
            {/if}
          </dd>
        </div>
        <div class="metric">
          <dt>Last spurt</dt>
          <dd>
            {#if fullSpurt === null}
              <strong>-</strong>
            {:else}
              <strong style:color={hpRemainingColor(fullSpurt, $theme === 'dark')}>
                {formatShare(fullSpurt)}
              </strong>
              <small>{row.outcome.spurt.label}</small>
            {/if}
          </dd>
        </div>
        <div class="metric">
          <dt>HP result</dt>
          <dd>
            {#if hpLasts === undefined}
              <strong>-</strong>
            {:else}
              <strong style:color={hpRemainingColor(hpLasts, $theme === 'dark')}>
                {formatShare(hpLasts)}
              </strong>
              <small>{row.outcome.stamina.label}</small>
            {/if}
          </dd>
        </div>
      </dl>
    </section>
  </div>
</section>

<style>
  @import './report-runner-profile.css';
</style>
