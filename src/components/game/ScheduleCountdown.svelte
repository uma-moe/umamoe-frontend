<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import { SKILL_POINTS_ICON } from '@/lib/game-assets/art-links';
  import type {
    CareerDeckBonuses,
    CareerOptionalRaceToday
  } from '@/pages/companion/career/career-race';
  import AptitudeGrade from './AptitudeGrade.svelte';
  import type { CareerScheduledRace } from './career-types';

  interface Props {
    races: CareerScheduledRace[];
    currentFans: number;
    deckBonuses?: CareerDeckBonuses | null;
    todayRaces?: CareerOptionalRaceToday[];
    consecutiveRaces?: number;
  }

  let {
    races,
    currentFans,
    deckBonuses = null,
    todayRaces = [],
    consecutiveRaces = 0
  }: Props = $props();

  let failedBanners = $state.raw<Set<string>>(new Set());

  function markBannerFailed(src: string): void {
    if (failedBanners.has(src)) return;
    const next = new Set(failedBanners);
    next.add(src);
    failedBanners = next;
  }

  const nextRace = $derived(races[0] ?? null);
  const laterRaces = $derived(races.slice(1));
  const topTodayRaces = $derived(todayRaces.slice(0, 3));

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
      return `+${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10}k`;
    }
    return `+${fans}`;
  }
</script>

<div
  class="schedule-block"
  aria-label="Career goals and scheduled races"
>
  {#if topTodayRaces.length > 0}
    <div
      class="schedule-section"
      aria-label="Optional races available this turn"
    >
      <div class="section-row-head">
        <span class="section-label">Available this turn</span>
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
      <ul class="race-rows">
        {#each topTodayRaces as race (race.programId)}
          <li
            class:is-locked={!race.eligible}
            class:is-mismatch={race.eligible && race.aptitudeFit === 'mismatch'}
          >
            <span class="race-left">
              <span class="kind-pill is-opt">Opt</span>
              {#if race.image && !failedBanners.has(race.image)}
                <img
                  class="race-banner-thumb"
                  src={race.image}
                  alt=""
                  width="28"
                  height="14"
                  decoding="async"
                  onerror={() => markBannerFailed(race.image!)}
                />
              {:else}
                <span
                  class="race-banner-spacer"
                  aria-hidden="true"
                ></span>
              {/if}
              <span class={`grade-pill ${gradeClass(race.grade)}`}>{race.grade}</span>
              <strong
                class="race-name"
                title={race.name}
              >
                {race.shortName}
              </strong>
              {#if race.distanceMeters || race.groundLabel}
                <span class="race-course">
                  {[race.distanceMeters ? `${race.distanceMeters}m` : '', race.groundLabel ?? '']
                    .filter(Boolean)
                    .join(' ')}
                </span>
              {/if}
              {#if race.distanceGrade || race.groundGrade}
                <span
                  class="race-apts"
                  title={`Aptitudes: Distance ${race.distanceGrade ?? '?'}, Track ${race.groundGrade ?? '?'}`}
                >
                  {#if race.distanceGrade}
                    <AptitudeGrade
                      grade={race.distanceGrade}
                      size="xs"
                    />
                  {/if}
                  {#if race.groundGrade}
                    <AptitudeGrade
                      grade={race.groundGrade}
                      size="xs"
                    />
                  {/if}
                </span>
              {/if}
            </span>
            <span class="race-right">
              <span
                class="reward-txt"
                title={`1st place: ${race.reward.statLabel}, +${race.reward.spGain} SP${race.reward.fanGain ? `, +${race.reward.fanGain.toLocaleString('en-US')} fans` : ''}`}
              >
                <span>{race.reward.statLabel}</span>
                <span class="reward-sp">
                  <img
                    src={SKILL_POINTS_ICON}
                    alt=""
                    width="11"
                    height="11"
                    decoding="async"
                  />
                  +{race.reward.spGain}
                </span>
                {#if race.reward.fanGain}
                  <span>{formatCompactFans(race.reward.fanGain)}</span>
                {/if}
              </span>
              {#if !race.eligible}
                <span class="fan-warn">-{race.fanDeficit.toLocaleString('en-US')}</span>
              {:else if race.reward.clearsFanGate}
                <span class="gate-pill">Gate</span>
              {:else if race.hasG1Spark}
                <span class="spark-pill">G1</span>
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
                onerror={() => markBannerFailed(nextRace.badge.image!)}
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
            {#if nextRace.goalRequirement && nextRace.goalRequirement !== 'Goal'}
              <span class="race-req">{nextRace.goalRequirement}</span>
            {/if}
          </span>
          <span class="race-right">
            {#if nextRace.rewardEstimate}
              <span class="reward-txt">
                <span>{nextRace.rewardEstimate.statLabel}</span>
                <span class="reward-sp">
                  <img
                    src={SKILL_POINTS_ICON}
                    alt=""
                    width="11"
                    height="11"
                    decoding="async"
                  />
                  +{nextRace.rewardEstimate.spGain}
                </span>
              </span>
            {/if}
            {#if nextRace.needFanCount !== null}
              {#if nextRace.fanDeficit > 0}
                <strong
                  class="fan-warn"
                  title={`${currentFans.toLocaleString('en-US')} / ${nextRace.needFanCount.toLocaleString('en-US')} fans`}
                >
                  -{nextRace.fanDeficit.toLocaleString('en-US')} fans
                </strong>
              {:else}
                <span class="fan-ok">Fans OK</span>
              {/if}
            {/if}
            <span class="race-when">
              {nextRace.turn !== null
                ? `T${nextRace.turn} ${nextRace.scheduleLabel}`
                : nextRace.scheduleLabel}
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
                  onerror={() => markBannerFailed(race.badge.image!)}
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
              <span class="race-name race-name--sub">
                {race.badge.shortName ?? race.badge.name}
              </span>
              {#if race.goalRequirement && race.goalRequirement !== 'Goal'}
                <span class="race-req">{race.goalRequirement}</span>
              {/if}
            </span>
            <span class="race-right">
              {#if race.rewardEstimate}
                <span class="reward-txt reward-txt--muted">
                  <span class="reward-sp">
                    <img
                      src={SKILL_POINTS_ICON}
                      alt=""
                      width="11"
                      height="11"
                      decoding="async"
                    />
                    +{race.rewardEstimate.spGain}
                  </span>
                </span>
              {/if}
              <span class="race-when">
                {race.turn !== null ? `T${race.turn} ${race.scheduleLabel}` : race.scheduleLabel}
                {#if race.turnsUntil !== null && race.turnsUntil >= 0}
                  ({race.turnsUntil}t)
                {/if}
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
  .schedule-block {
    container: schedule / inline-size;
    font-size: var(--font-sm);
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .schedule-section {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .section-row-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 18px;
  }

  .section-label {
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-muted);
  }

  .section-meta {
    font-size: var(--font-xs);
    color: var(--color-text-subtle);
    white-space: nowrap;
  }

  .race-rows {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .race-rows li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-height: 24px;
    padding: 3px 5px;
    border-bottom: 1px solid color-mix(in srgb, var(--border-subtle) 65%, transparent);
    font-size: var(--font-sm);
    font-variant-numeric: tabular-nums;
  }

  .race-rows li:last-child {
    border-bottom: 0;
  }

  .race-rows li.is-next-race {
    background: color-mix(in srgb, var(--surface-3) 55%, transparent);
  }

  .race-rows li.is-locked,
  .race-rows li.is-mismatch {
    opacity: 0.56;
  }

  .race-left,
  .race-right {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .race-left {
    flex: 1 1 auto;
  }

  .race-right {
    flex: none;
  }

  .race-banner-thumb,
  .race-banner-spacer {
    width: 28px;
    height: 14px;
    flex: none;
  }

  .race-banner-thumb {
    border-radius: 2px;
    object-fit: cover;
  }

  .grade-pill {
    box-sizing: border-box;
    min-width: 24px;
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: var(--font-xs);
    font-weight: 800;
    line-height: 1.1;
    text-align: center;
    flex: none;
  }

  .grade-pill.grade--g1 {
    background: color-mix(in srgb, var(--race-g1) 20%, transparent);
    color: var(--race-g1);
  }

  .grade-pill.grade--g2 {
    background: color-mix(in srgb, var(--race-g2) 20%, transparent);
    color: var(--race-g2);
  }

  .grade-pill.grade--g3 {
    background: color-mix(in srgb, var(--race-g3) 20%, transparent);
    color: var(--race-g3);
  }

  .kind-pill {
    box-sizing: border-box;
    min-width: 2.7em;
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: var(--font-xs);
    font-weight: 750;
    line-height: 1.1;
    text-align: center;
    flex: none;
  }

  .kind-pill.is-opt {
    background: color-mix(in srgb, var(--surface-3) 65%, transparent);
    color: var(--color-text-subtle);
  }

  .kind-pill.is-goal {
    background: var(--color-secondary-soft);
    color: var(--accent-success);
  }

  .kind-pill.is-planned {
    background: var(--color-accent-soft);
    color: var(--color-accent);
  }

  .race-name {
    font-weight: 700;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .race-name--sub {
    font-weight: 600;
  }

  .race-course,
  .race-req {
    font-size: var(--font-xs);
    color: var(--color-text-subtle);
    white-space: nowrap;
    flex: none;
  }

  .race-apts {
    display: inline-flex;
    align-items: center;
    gap: 1px;
    flex: none;
  }

  .race-apts :global(.aptitude--xs) {
    width: 14px;
    height: 14px;
  }

  .reward-txt {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--font-xs);
    font-weight: 650;
    color: var(--accent-success);
    white-space: nowrap;
  }

  .reward-txt--muted {
    color: var(--color-text-muted);
  }

  .reward-sp {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }

  .reward-sp img {
    width: 11px;
    height: 11px;
    object-fit: contain;
    flex: none;
  }

  .race-when {
    font-size: var(--font-xs);
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .fan-warn {
    font-size: var(--font-xs);
    color: var(--accent-error);
    font-weight: 750;
    white-space: nowrap;
  }

  .fan-ok {
    font-size: var(--font-xs);
    color: var(--accent-success);
    font-weight: 650;
    white-space: nowrap;
  }

  .gate-pill {
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: var(--color-warning-soft);
    color: var(--accent-warning);
    font-size: var(--font-xs);
    font-weight: 800;
  }

  .spark-pill {
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: var(--color-accent-soft);
    color: var(--stat-speed);
    font-size: var(--font-xs);
    font-weight: 800;
  }

  .schedule-empty {
    margin: 2px 0;
    font-size: var(--font-sm);
    color: var(--color-text-muted);
  }

  :global([data-stage-layout='tall']) .race-banner-thumb,
  :global([data-stage-layout='tall']) .race-banner-spacer,
  :global([data-stage-layout='tall']) .race-course {
    display: none;
  }

  :global([data-stage-layout='tall']) .race-rows li {
    padding: 3px 2px;
    gap: 4px;
    font-size: var(--font-xs);
  }

  @container schedule (max-width: 32em) {
    .race-banner-thumb,
    .race-banner-spacer,
    .race-course {
      display: none;
    }
  }
</style>
