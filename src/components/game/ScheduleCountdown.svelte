<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import type {
    CareerDeckBonuses,
    CareerOptionalRaceToday
  } from '@/pages/companion/career/career-race';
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

  function deckBonusTooltip(bonuses: CareerDeckBonuses): string {
    const bp = bonuses.nextRaceBreakpoint;
    if (bp) {
      return `Deck Race Bonus +${bonuses.raceBonusPct}% (need +${bp.deficitPct}% to hit ${bp.targetPct}%: ${bp.benefit}). Fan Bonus +${bonuses.fanBonusPct}%.`;
    }
    return `Deck Race Bonus +${bonuses.raceBonusPct}% · Fan Bonus +${bonuses.fanBonusPct}%.`;
  }
</script>

<section
  class="schedule-card"
  aria-label="Career goals and scheduled races"
>
  <header class="schedule-head">
    <div class="schedule-title-group">
      <h3>Goals &amp; Schedule</h3>
      {#if !nextRace && topTodayRaces.length === 0}
        <span class="schedule-subtitle">Reserve races in-game for countdowns &amp; fan checks</span>
      {/if}
    </div>
    <div class="schedule-head-right">
      {#if deckBonuses?.hasMasterData}
        <span
          class="deck-bonus-pill"
          title={deckBonusTooltip(deckBonuses)}
        >
          Race +{deckBonuses.raceBonusPct}% · Fan +{deckBonuses.fanBonusPct}%
        </span>
      {/if}
      {#if nextRace}
        <Badge
          tone={nextRace.turnsUntil !== null && nextRace.turnsUntil <= 1 ? 'warning' : 'neutral'}
        >
          {countdownLabel(nextRace.turnsUntil)}
        </Badge>
      {/if}
    </div>
  </header>

  {#if topTodayRaces.length > 0}
    <div
      class="today-races-box"
      aria-label="Optional races available this turn"
    >
      <div class="today-races-head">
        <span class="today-kicker">Available This Turn</span>
        <span class="today-meta">
          {#if consecutiveRaces >= 2}
            <strong
              class="fan-warn"
              title="Running 3+ races consecutively risks fatigue (-10 stats, mood drop, or Skin Outbreak)"
            >
              {consecutiveRaces === 2 ? '3rd' : `${consecutiveRaces + 1}th`} race fatigue risk!
            </strong>
            ·
          {/if}
          {deckBonuses?.hasMasterData ? '1st-place rewards · -15E' : 'Base 1st-place · -15E'}
        </span>
      </div>
      <ul class="today-races-list">
        {#each topTodayRaces as race (race.programId)}
          <li
            class:is-locked={!race.eligible}
            class:is-mismatch={race.eligible && race.aptitudeFit === 'mismatch'}
          >
            <span class="today-left">
              <span class={`schedule-grade-pill ${gradeClass(race.grade)}`}>{race.grade}</span>
              <strong
                class="today-name"
                title={race.name}
              >
                {race.shortName}
              </strong>
              {#if race.distanceMeters || race.groundLabel}
                <span class="today-course">
                  {[race.distanceMeters ? `${race.distanceMeters}m` : '', race.groundLabel ?? '']
                    .filter(Boolean)
                    .join(' ')}
                  {#if race.distanceGrade || race.groundGrade}
                    ({race.distanceGrade ?? '?'}/{race.groundGrade ?? '?'})
                  {/if}
                </span>
              {/if}
            </span>
            <span class="today-right">
              <span
                class="reward-pill"
                title={`1st place: ${race.reward.statLabel}, +${race.reward.spGain} SP${race.reward.fanGain ? `, +${race.reward.fanGain.toLocaleString('en-US')} fans` : ''}${race.reward.hintChancePct ? `, ${race.reward.hintChancePct}% race skill hint` : ''}`}
              >
                {race.reward.statLabel} · +{race.reward.spGain} SP{#if race.reward.fanGain}
                  · {formatCompactFans(race.reward.fanGain)} fans{/if}
              </span>
              {#if !race.eligible}
                <span class="fan-warn">-{race.fanDeficit.toLocaleString('en-US')}</span>
              {:else if race.reward.clearsFanGate}
                <span class="gate-pill">Gate</span>
              {:else if race.hasG1Spark}
                <span class="spark-pill">G1★</span>
              {/if}
            </span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if nextRace}
    <div class="schedule-next">
      <div class="schedule-next-top">
        <span
          class="schedule-kind-pill"
          class:is-goal={nextRace.isGoal}
        >
          {nextRace.isGoal ? 'Goal' : 'Reserved'}
        </span>
        <span class={`schedule-grade-pill ${gradeClass(nextRace.badge.grade)}`}>
          {nextRace.badge.grade}
        </span>
        <strong
          class="schedule-next-title"
          title={`${nextRace.badge.name} (${nextRace.badge.grade})`}
        >
          {nextRace.badge.name}
        </strong>
        {#if nextRace.rewardEstimate}
          <span
            class="reward-pill"
            title={deckBonuses?.hasMasterData
              ? `Expected 1st-place reward with +${deckBonuses.raceBonusPct}% Race Bonus: ${nextRace.rewardEstimate.statLabel} (${nextRace.rewardEstimate.totalStats} total), +${nextRace.rewardEstimate.spGain} SP, -15E`
              : `Base 1st-place reward (local master.mdb needed for deck Race Bonus): ${nextRace.rewardEstimate.statLabel} (${nextRace.rewardEstimate.totalStats} total), +${nextRace.rewardEstimate.spGain} SP, -15E`}
          >
            {nextRace.rewardEstimate.statLabel} · +{nextRace.rewardEstimate.spGain} SP
          </span>
        {/if}
        <span class="schedule-next-when">
          {nextRace.turn !== null
            ? `T${nextRace.turn}, ${nextRace.scheduleLabel}`
            : nextRace.scheduleLabel}
        </span>
        {#if nextRace.needFanCount !== null}
          {#if nextRace.fanDeficit > 0}
            <strong
              class="fan-warn"
              title={`${currentFans.toLocaleString('en-US')} / ${nextRace.needFanCount.toLocaleString('en-US')} fans`}
            >
              +{nextRace.fanDeficit.toLocaleString('en-US')} fans
            </strong>
          {:else}
            <span
              class="fan-ok"
              title={`${nextRace.needFanCount.toLocaleString('en-US')} fans met`}
            >
              Fans OK
            </span>
          {/if}
        {/if}
        {#if nextRace.goalRequirement && nextRace.goalRequirement !== 'Goal'}
          <span class="schedule-req">{nextRace.goalRequirement}</span>
        {/if}
      </div>
    </div>

    {#if laterRaces.length > 0}
      <ul class="schedule-list">
        {#each laterRaces as race (`${race.isGoal ? 'g' : 'r'}-${race.programId}-${race.turn ?? race.scheduleLabel}`)}
          <li>
            <span class="race-mini-left">
              <span
                class="schedule-kind-pill"
                class:is-goal={race.isGoal}
              >
                {race.isGoal ? 'Goal' : 'Res'}
              </span>
              <span class="race-mini-title">{race.badge.shortName ?? race.badge.name}</span>
              {#if race.goalRequirement && race.goalRequirement !== 'Goal'}
                <span class="race-mini-req">{race.goalRequirement}</span>
              {/if}
            </span>
            <span class="race-mini-right">
              {#if race.rewardEstimate}
                <span
                  class="reward-pill reward-pill--mini"
                  title={`Expected 1st-place: ${race.rewardEstimate.statLabel}, +${race.rewardEstimate.spGain} SP`}
                >
                  {race.rewardEstimate.statLabel} · +{race.rewardEstimate.spGain}SP
                </span>
              {/if}
              <span class="race-mini-when">
                {race.turn !== null ? `T${race.turn}, ${race.scheduleLabel}` : race.scheduleLabel}
                {#if race.turnsUntil !== null && race.turnsUntil >= 0}
                  ({race.turnsUntil}t)
                {/if}
              </span>
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</section>

<style>
  .schedule-card {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 7px 9px;
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
  }

  .schedule-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .schedule-title-group {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
  }

  .schedule-head h3 {
    margin: 0;
    font-size: 12px;
    font-weight: 750;
    white-space: nowrap;
  }

  .schedule-subtitle {
    font-size: 10px;
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .schedule-next {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 8px;
    border: 1px solid color-mix(in srgb, var(--color-success) 32%, var(--border-subtle));
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .schedule-next-top {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .schedule-grade-pill {
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: 9px;
    font-weight: 850;
    line-height: 1.25;
    white-space: nowrap;
    flex: none;
  }

  .schedule-grade-pill.grade--g1 {
    background: color-mix(in srgb, var(--race-g1) 20%, transparent);
    color: var(--race-g1);
  }

  .schedule-grade-pill.grade--g2 {
    background: color-mix(in srgb, var(--race-g2) 20%, transparent);
    color: var(--race-g2);
  }

  .schedule-grade-pill.grade--g3 {
    background: color-mix(in srgb, var(--race-g3) 20%, transparent);
    color: var(--race-g3);
  }

  .schedule-next-title {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11.5px;
    font-weight: 750;
    color: var(--color-text);
  }

  .schedule-kind-pill {
    padding: 1px 5px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: 8.5px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    white-space: nowrap;
    flex: none;
  }

  .schedule-kind-pill.is-goal {
    border-color: color-mix(in srgb, var(--color-success) 42%, var(--border-subtle));
    background: color-mix(in srgb, var(--color-success) 16%, transparent);
    color: var(--color-success);
  }

  .schedule-req {
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--stat-speed) 16%, transparent);
    color: var(--stat-speed);
    font-size: 9.5px;
    font-weight: 750;
    white-space: nowrap;
    flex: none;
  }

  .schedule-next-when {
    font-size: 10.5px;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex: none;
  }

  .fan-warn {
    font-size: 10px;
    color: var(--color-danger);
    font-weight: 700;
    white-space: nowrap;
    flex: none;
  }

  .fan-ok {
    font-size: 10px;
    color: var(--color-success);
    font-weight: 600;
    white-space: nowrap;
    flex: none;
  }

  .schedule-list {
    display: flex;
    flex-direction: column;
    gap: 3px;
    flex: 1 1 auto;
    max-height: 210px;
    overflow-y: auto;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  :global([data-stage-layout='tall']) .schedule-list {
    max-height: none;
    overflow-y: visible;
  }

  .schedule-list li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 2px 6px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-size: 10.5px;
    flex: none;
  }

  .race-mini-left {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .race-mini-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 650;
    color: var(--color-text);
  }

  .race-mini-req {
    font-size: 9px;
    font-weight: 700;
    color: var(--color-text-muted);
    white-space: nowrap;
    flex: none;
  }

  .race-mini-when {
    flex: none;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .schedule-head-right {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
  }

  .deck-bonus-pill {
    padding: 1px 6px;
    border: 1px solid color-mix(in srgb, var(--stat-speed) 38%, var(--border-subtle));
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--stat-speed) 12%, var(--surface-2));
    color: var(--stat-speed);
    font-size: 9.5px;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .today-races-box {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 5px 7px;
    border: 1px solid color-mix(in srgb, var(--stat-speed) 32%, var(--border-subtle));
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .today-races-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    line-height: 1.1;
  }

  .today-kicker {
    font-size: 9px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--stat-speed);
  }

  .today-meta {
    font-size: 9.5px;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .today-races-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .today-races-list li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 2px 5px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-1);
    font-size: 10.5px;
    font-variant-numeric: tabular-nums;
  }

  .today-races-list li.is-locked,
  .today-races-list li.is-mismatch {
    opacity: 0.65;
  }

  .today-left,
  .today-right,
  .race-mini-right {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .today-left {
    flex: 1 1 auto;
  }

  .today-right,
  .race-mini-right {
    flex: none;
  }

  .today-name {
    font-weight: 700;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .today-course {
    font-size: 9.5px;
    color: var(--color-text-muted);
    white-space: nowrap;
    flex: none;
  }

  .reward-pill {
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--color-success) 14%, transparent);
    color: var(--color-success);
    font-size: 9.5px;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex: none;
  }

  .reward-pill--mini {
    font-size: 9px;
    padding: 0 4px;
  }

  .gate-pill {
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--color-warning) 20%, transparent);
    color: var(--color-warning);
    font-size: 8.5px;
    font-weight: 800;
    white-space: nowrap;
    flex: none;
  }

  .spark-pill {
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--stat-speed) 18%, transparent);
    color: var(--stat-speed);
    font-size: 8.5px;
    font-weight: 800;
    white-space: nowrap;
    flex: none;
  }
</style>
