<script lang="ts">
  import type { HudDisplay } from '@/pages/companion/career/display/training-display';
  import Badge from '@/components/Badge.svelte';
  import type {
    CareerDeckBonuses,
    CareerOptionalRaceToday
  } from '@/pages/companion/career/career-race';
  import AptitudeGrade from './AptitudeGrade.svelte';
  import type { CareerScheduledRace } from './career-types';

  interface Props {
    show: HudDisplay['show'];
    races: CareerScheduledRace[];
    currentFans: number;
    deckBonuses?: CareerDeckBonuses | null;
    todayRaces?: CareerOptionalRaceToday[];
    consecutiveRaces?: number;
  }

  let {
    show,
    races,
    currentFans,
    deckBonuses = null,
    todayRaces = [],
    consecutiveRaces = 0
  }: Props = $props();

  let failedBanners = $state.raw<Set<string>>(new Set());

  function markBannerFailed(src: string | null | undefined): void {
    if (!src || failedBanners.has(src)) return;

    const next = new Set(failedBanners);
    next.add(src);
    failedBanners = next;
  }

  const nextRace = $derived(races[0] ?? null);
  const laterRaces = $derived(races.slice(1));
  const topTodayRaces = $derived(todayRaces.slice(0, 3));

  const showAptitudeHeading = $derived(
    show.raceAptitudes &&
      show.raceRewards &&
      topTodayRaces.some((race) => race.distanceGrade || race.groundGrade)
  );

  function countdownLabel(turnsUntil: number | null): string {
    if (turnsUntil === null) return 'Scheduled';
    if (turnsUntil <= 0) return 'This turn';
    if (turnsUntil === 1) return 'In 1 turn';
    return `In ${turnsUntil} turns`;
  }

  function gradeClass(grade: string | undefined): string {
    const clean = (grade ?? '').toLowerCase().replace('-', '');
    if (clean === 'g1' || clean === 'g2' || clean === 'g3') return `grade--${clean}`;
    return 'grade--op';
  }

  function formatCompactFans(fans: number | null): string {
    if (fans === null || fans <= 0) return '';
    if (fans >= 1000) {
      const k = fans / 1000;
      return `+${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10}k fans`;
    }
    return `+${fans} fans`;
  }
</script>

{#snippet raceDate(race: CareerScheduledRace, showCountdown = false)}
  {#if race.turn !== null}
    <span title={race.scheduleLabel}>T{race.turn}</span>
  {/if}
  <span class:calendar-date={race.turn !== null}>{race.scheduleLabel}</span>
  {#if showCountdown && race.turnsUntil !== null && race.turnsUntil >= 0}
    <span class="turns-away">({race.turnsUntil}t)</span>
  {/if}
{/snippet}

{#snippet skillPoints(points: number)}
  <span class="reward-sp">+{points} SP</span>
{/snippet}

<div
  class="schedule-block"
  class:no-banners={!show.raceBanners}
  aria-label="Career goals and scheduled races"
>
  {#if topTodayRaces.length > 0}
    <div
      class="schedule-section"
      aria-label="Optional races available this turn"
    >
      <div
        class="section-row-head"
        class:with-aptitudes={showAptitudeHeading}
      >
        <span class="section-label">Available this turn</span>
        <span
          class="aptitude-heading"
          aria-hidden="true"
        >
          <span>Dst</span>
          <span>Srf</span>
        </span>
        <span class="section-meta">
          {#if consecutiveRaces >= 2}
            <strong
              class="fan-warn"
              title="Running 3+ races consecutively risks fatigue (-10 stats, mood drop, or Skin Outbreak)"
            >
              {consecutiveRaces === 2 ? '3rd' : `${consecutiveRaces + 1}th`} race fatigue risk
            </strong>
          {:else}
            {deckBonuses?.hasMasterData ? '1st-place (-15 EN)' : 'Base 1st-place (-15 EN)'}
          {/if}
        </span>
      </div>
      <ul class="race-rows today">
        {#each topTodayRaces as race (race.programId)}
          <li
            title={`${race.name}, ${race.reward.statLabel}, +${race.reward.spGain} SP${race.reward.fanGain ? ', ' + formatCompactFans(race.reward.fanGain) : ''}`}
            class:is-locked={!race.eligible}
            class:is-mismatch={race.eligible && race.aptitudeFit === 'mismatch'}
          >
            <span class="race-left">
              {#if race.image && !failedBanners.has(race.image)}
                <img
                  class="race-banner-thumb"
                  src={race.image}
                  alt=""
                  width="28"
                  height="14"
                  decoding="async"
                  onerror={() => markBannerFailed(race.image)}
                />
              {:else}
                <span
                  class="race-banner-spacer"
                  aria-hidden="true"
                ></span>
              {/if}
              <span
                class={`grade-pill ${gradeClass(race.grade)}`}
                class:has-spark={race.hasG1Spark}
                title={race.hasG1Spark ? 'G1 spark available' : undefined}
              >
                {race.grade}
                {#if race.hasG1Spark}
                  <span class="sr-only">spark available</span>
                {/if}
              </span>
              <strong
                class="race-name"
                title={race.name}
              >
                {race.shortName}
              </strong>
              {#if !race.eligible}
                <span class="fan-warn">-{race.fanDeficit.toLocaleString('en-US')} fans</span>
              {:else if race.reward.clearsFanGate}
                <span class="gate-pill">Gate</span>
              {/if}
              {#if show.raceCourse && (race.distanceMeters || race.groundLabel)}
                <span class="race-course">
                  {[race.distanceMeters ? `${race.distanceMeters}m` : '', race.groundLabel ?? '']
                    .filter(Boolean)
                    .join(' ')}
                </span>
              {/if}
              {#if show.raceAptitudes && (race.distanceGrade || race.groundGrade)}
                <span
                  class="race-apts"
                  title={`Distance ${race.distanceGrade ?? '-'}, Surface ${race.groundGrade ?? '-'}`}
                >
                  <span class="apt-label">Dst</span>
                  {#if race.distanceGrade}
                    <AptitudeGrade
                      grade={race.distanceGrade}
                      label="Distance"
                      size="xs"
                    />
                  {:else}
                    <span>-</span>
                  {/if}
                  <span class="apt-label">Srf</span>
                  {#if race.groundGrade}
                    <AptitudeGrade
                      grade={race.groundGrade}
                      label="Surface"
                      size="xs"
                    />
                  {:else}
                    <span>-</span>
                  {/if}
                </span>
              {/if}
            </span>
            <span class="race-right">
              {#if show.raceRewards}
                <span
                  class="reward-txt"
                  title={`1st place: ${race.reward.statLabel}, +${race.reward.spGain} SP${race.reward.fanGain ? `, +${race.reward.fanGain.toLocaleString('en-US')} fans` : ''}`}
                >
                  <span class="reward-stat">{race.reward.statLabel}</span>
                  {@render skillPoints(race.reward.spGain)}
                  {#if race.reward.fanGain}
                    <span class="reward-fans">{formatCompactFans(race.reward.fanGain)}</span>
                  {/if}
                </span>
              {/if}
            </span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if nextRace}
    <div class="schedule-section">
      <div class="section-row-head">
        <span class="section-label">
          {races.some((race) => race.isPlanned) ? 'Upcoming goals & plan' : 'Upcoming goals'}
        </span>
        <Badge
          tone={nextRace.turnsUntil !== null && nextRace.turnsUntil <= 1 ? 'warning' : 'neutral'}
        >
          {countdownLabel(nextRace.turnsUntil)}
        </Badge>
      </div>

      <ul class="race-rows">
        <li class="is-next-race">
          <span class="race-left">
            <span
              class="kind-pill"
              class:is-goal={nextRace.isGoal}
              class:is-planned={!nextRace.isGoal && nextRace.isPlanned}
            >
              {nextRace.isGoal ? 'Goal' : nextRace.isPlanned ? 'Plan' : 'Res'}
            </span>
            {#if nextRace.badge.image && !failedBanners.has(nextRace.badge.image)}
              <img
                class="race-banner-thumb"
                src={nextRace.badge.image}
                alt=""
                width="28"
                height="14"
                decoding="async"
                onerror={() => markBannerFailed(nextRace.badge.image)}
              />
            {:else}
              <span
                class="race-banner-spacer"
                aria-hidden="true"
              ></span>
            {/if}
            <span class={`grade-pill ${gradeClass(nextRace.badge.grade)}`}>
              {nextRace.badge.grade}
            </span>
            <strong
              class="race-name"
              title={`${nextRace.badge.name} (${nextRace.badge.grade})`}
            >
              {nextRace.badge.name}
            </strong>
            {#if show.raceRequirements && nextRace.goalRequirement && nextRace.goalRequirement !== 'Goal'}
              <span
                class="race-req"
                title={nextRace.goalRequirement}
              >
                {nextRace.goalRequirement}
              </span>
            {/if}
          </span>
          <span class="race-right">
            {#if show.raceRewards && nextRace.rewardEstimate}
              <span class="reward-txt">
                <span class="reward-stat">{nextRace.rewardEstimate.statLabel}</span>
                {@render skillPoints(nextRace.rewardEstimate.spGain)}
              </span>
            {/if}
            {#if nextRace.needFanCount !== null && nextRace.fanDeficit > 0}
              <strong
                class="fan-warn"
                title={`${currentFans.toLocaleString('en-US')} / ${nextRace.needFanCount.toLocaleString('en-US')} fans`}
              >
                -{nextRace.fanDeficit.toLocaleString('en-US')} fans
              </strong>
            {/if}
            <span
              class="race-when"
              title={nextRace.needFanCount === null
                ? undefined
                : `${currentFans.toLocaleString('en-US')} / ${nextRace.needFanCount.toLocaleString('en-US')} fans`}
            >
              {@render raceDate(nextRace)}
            </span>
          </span>
        </li>

        {#each laterRaces as race (`${race.isGoal ? 'g' : race.isPlanned ? 'p' : 'r'}-${race.programId}-${race.turn ?? race.scheduleLabel}`)}
          <li>
            <span class="race-left">
              <span
                class="kind-pill"
                class:is-goal={race.isGoal}
                class:is-planned={!race.isGoal && race.isPlanned}
              >
                {race.isGoal ? 'Goal' : race.isPlanned ? 'Plan' : 'Res'}
              </span>
              {#if race.badge.image && !failedBanners.has(race.badge.image)}
                <img
                  class="race-banner-thumb"
                  src={race.badge.image}
                  alt=""
                  width="28"
                  height="14"
                  decoding="async"
                  onerror={() => markBannerFailed(race.badge.image)}
                />
              {:else}
                <span
                  class="race-banner-spacer"
                  aria-hidden="true"
                ></span>
              {/if}
              <span class={`grade-pill ${gradeClass(race.badge.grade)}`}>
                {race.badge.grade}
              </span>
              <span
                class="race-name race-name--sub"
                title={race.badge.name}
              >
                {race.badge.shortName ?? race.badge.name}
              </span>
              {#if show.raceRequirements && race.goalRequirement && race.goalRequirement !== 'Goal'}
                <span
                  class="race-req"
                  title={race.goalRequirement}
                >
                  {race.goalRequirement}
                </span>
              {/if}
            </span>
            <span class="race-right">
              {#if show.raceRewards && race.rewardEstimate}
                <span class="reward-txt reward-txt--muted">
                  {@render skillPoints(race.rewardEstimate.spGain)}
                </span>
              {/if}
              <span class="race-when">
                {@render raceDate(race, true)}
              </span>
            </span>
          </li>
        {/each}
      </ul>
    </div>
  {:else if topTodayRaces.length === 0}
    <p class="schedule-empty">No upcoming goals or reserved races recorded.</p>
  {/if}
</div>

<style>
  @import './schedule-countdown.css';
</style>
