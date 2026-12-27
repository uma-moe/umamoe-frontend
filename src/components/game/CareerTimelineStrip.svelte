<script lang="ts">
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { SKILL_POINTS_ICON, statIcon } from '@/lib/game-assets/art-links';
  import type { HudDisplay } from '@/pages/companion/career/display/training-display';
  import {
    careerYears,
    countdown,
    milestoneName,
    nextCareerGoal,
    timelineMarkers
  } from './career-progress';
  import {
    CAREER_STAT_KEYS,
    type CareerTimelineMilestone,
    type CareerTurnLogEntry
  } from './career-types';

  interface Props {
    hud: HudDisplay;
    turn: number;
    maxTurns: number;
    milestones: CareerTimelineMilestone[];
    turnLog: CareerTurnLogEntry[];
  }

  let { hud, turn, maxTurns, milestones, turnLog }: Props = $props();

  const total = $derived(Math.max(1, maxTurns));
  const current = $derived(Math.min(total, Math.max(0, turn)));
  const years = $derived(careerYears(total));
  const remaining = $derived(total - current);
  const show = $derived(hud.show);
  const visibleMilestones = $derived(
    milestones.filter((item) => {
      if (item.kind === 'summer') return show.timelineCamps;
      if (item.kind === 'scenario') return show.timelineScenario;
      if (item.kind === 'fans') return show.timelineFans;

      return true;
    })
  );
  const schedule = $derived(timelineMarkers(visibleMilestones, total));
  const nextRace = $derived(
    schedule.markers.find((marker) => marker.isRace && marker.turn > current)
  );
  const goal = $derived(show.timelineGoal ? nextCareerGoal(visibleMilestones, current) : undefined);

  function position(turns: number) {
    return `${(turns / total) * 100}%`;
  }

  function compactCalendar(label: string): string {
    return label
      .replace(/^Junior\s+/i, 'Jr ')
      .replace(/^Classic\s+/i, 'Cl ')
      .replace(/^Senior\s+/i, 'Sr ')
      .replace(/\s+Early$/i, ' E')
      .replace(/\s+Late$/i, ' L')
      .trim();
  }
</script>

<section
  class="timeline-band"
  aria-label="Scenario timeline and turn log"
>
  <div class="timeline-row">
    <div class="turn-readout">
      <span
        class="turn-count"
        role="progressbar"
        aria-label="Career progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={current}
        aria-valuetext={`Turn ${current} of ${total}`}
      >
        Turn {current}/{total}
      </span>
      {#if show.timelineRemaining}
        <span class="turns-left">{remaining} {remaining === 1 ? 'turn' : 'turns'} left</span>
      {/if}
    </div>

    <div class="milestones">
      <InspectPopover label="Career milestones">
        {#snippet trigger()}
          <span class="timeline-scale">
            {#if show.timelineYears}
              <span class="timeline-years">
                {#each years as year (year.start)}
                  <span
                    style:--start={position(year.start - 1)}
                    aria-current={current >= year.start && current <= year.end ? 'step' : undefined}
                    title={`${year.label}, turns ${year.start}-${year.end}`}
                  >
                    <span class="year-name">{year.label}</span>
                    <span class="year-short">{year.short}</span>
                  </span>
                {/each}
              </span>
            {/if}

            <span
              class="progress-track"
              title="Career milestones"
              style:--turn-width={position(1)}
            >
              <span class="progress-fill">
                <span
                  class="elapsed"
                  style:width={position(current)}
                ></span>
                {#if nextRace}
                  {@const distance = nextRace.turn - current}
                  <span
                    class="until-race"
                    title={distance === 1 ? 'Race next turn' : `Next race in ${distance} turns`}
                    style:width={position(distance - 0.5)}
                  ></span>
                {/if}
                {#if show.timelineYears}
                  {#each years as year (year.start)}
                    {#if year.start > 1}
                      <span
                        class="year-boundary"
                        style:left={position(year.start - 1)}
                      ></span>
                    {/if}
                  {/each}
                {/if}
              </span>

              {#each schedule.spans as span}
                <span
                  class="event-span"
                  class:past={span.end < current}
                  class:scenario={span.kind === 'scenario'}
                  style:left={position(span.start - 1)}
                  style:width={position(span.end - span.start + 1)}
                  title={span.title}
                ></span>
              {/each}
              {#each schedule.markers as marker (marker.turn)}
                <span
                  class="event-marker"
                  class:race-marker={marker.isRace}
                  class:past={marker.turn < current}
                  class:next={marker === nextRace}
                  title={marker.title}
                  style:left={position(marker.turn - 0.5)}
                >
                  {#each marker.kinds as kind (kind)}
                    <span class={kind}></span>
                  {/each}
                </span>
              {/each}
            </span>
          </span>
          {#if goal}
            {@const timing = countdown(goal.turn - current)}
            <span
              class="timeline-goal"
              title={`${milestoneName(goal)}, ${timing}`}
            >
              <span class="goal-name">{goal.label}</span>
              <span class="goal-short">Goal</span>
              <span class="goal-time">{timing}</span>
              <span class="goal-compact-time">
                {goal.turn > current ? `${goal.turn - current}t` : 'Now'}
              </span>
            </span>
          {/if}
        {/snippet}
        <h3>Career milestones</h3>
        <ol class="milestone-list">
          {#each milestones as item}
            <li
              class:past={item.completed}
              aria-current={item.isCurrent ? 'step' : undefined}
            >
              <span class="range">T{item.turn}{item.endTurn ? `-${item.endTurn}` : ''}</span>
              <span>
                {milestoneName(item)}
                {#if item.isCurrent}
                  <strong>Now</strong>
                {:else if item.isRace && (item.endTurn ?? item.turn) === nextRace?.turn}
                  <strong>Next race</strong>
                {/if}
              </span>
            </li>
          {:else}
            <li>No milestones scheduled.</li>
          {/each}
        </ol>
      </InspectPopover>
    </div>

    <div class="turn-log">
      <InspectPopover
        label="Turn log"
        align="end"
      >
        {#snippet trigger()}
          Log
        {/snippet}
        <h3>Turn log{turnLog.length ? ` (${turnLog.length})` : ''}</h3>
        {#if turnLog.length === 0}
          <p class="turn-log-empty">Completed turns will appear here.</p>
        {:else}
          <div class="turn-log-scroll">
            <table class="turn-log-table">
              <thead>
                <tr>
                  <th scope="col">Turn</th>
                  <th scope="col">Action / Events</th>
                  <th scope="col">Stat Gains</th>
                  <th
                    scope="col"
                    class="log-num"
                  >
                    SP
                  </th>
                  <th
                    scope="col"
                    class="log-num"
                  >
                    Energy
                  </th>
                  <th
                    scope="col"
                    class="log-num"
                  >
                    Fans
                  </th>
                </tr>
              </thead>
              <tbody>
                {#each turnLog as entry, idx (`log-${entry.turn}-${idx}`)}
                  <tr>
                    <td
                      class="log-turn"
                      title={`Turn ${entry.turn} (${entry.calendarLabel})`}
                    >
                      <span class="log-turn-inline">
                        <strong>T{entry.turn}</strong>
                        <span class="log-cal">{compactCalendar(entry.calendarLabel)}</span>
                      </span>
                    </td>
                    <td class="log-action">
                      <div class="log-action-inner">
                        <span>{entry.actionLabel}</span>
                        {#each entry.eventTitles as title (`ev-${title}`)}
                          <span class="log-tag">{title}</span>
                        {/each}
                        {#each entry.gainedSkills as skill (`sk-${skill}`)}
                          <span class="log-tag log-tag--skill">+{skill}</span>
                        {/each}
                      </div>
                    </td>
                    <td class="log-stats">
                      {#if entry.statDeltas.some((d) => d !== 0)}
                        <span class="log-stat-list">
                          {#each CAREER_STAT_KEYS as key, statIdx (key)}
                            {@const d = entry.statDeltas[statIdx] ?? 0}
                            {#if d !== 0}
                              <span
                                class="log-stat-item"
                                class:is-neg={d < 0}
                              >
                                <img
                                  src={statIcon(key)}
                                  alt=""
                                  width="11"
                                  height="11"
                                  decoding="async"
                                />
                                <span>{d > 0 ? `+${d}` : d}</span>
                              </span>
                            {/if}
                          {/each}
                        </span>
                      {:else}
                        <span class="log-muted">-</span>
                      {/if}
                    </td>
                    <td class="log-num">
                      {#if entry.spDelta !== 0}
                        <span
                          class="log-sp-val"
                          class:is-pos={entry.spDelta > 0}
                          class:is-neg={entry.spDelta < 0}
                        >
                          <img
                            src={SKILL_POINTS_ICON}
                            alt=""
                            width="11"
                            height="11"
                            decoding="async"
                          />
                          <span>
                            {entry.spDelta > 0
                              ? `+${entry.spDelta.toLocaleString('en-US')}`
                              : entry.spDelta.toLocaleString('en-US')}
                          </span>
                        </span>
                      {:else}
                        <span class="log-muted">-</span>
                      {/if}
                    </td>
                    <td
                      class="log-num"
                      class:is-pos={entry.energyDelta > 0}
                      class:is-neg={entry.energyDelta < 0}
                    >
                      {entry.energyDelta === 0
                        ? '-'
                        : entry.energyDelta > 0
                          ? `+${entry.energyDelta}`
                          : entry.energyDelta}
                    </td>
                    <td class="log-num">
                      {#if entry.fanDelta > 0}
                        <span class="is-pos">+{entry.fanDelta.toLocaleString('en-US')}</span>
                      {:else}
                        <span class="log-muted">-</span>
                      {/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
      </InspectPopover>
    </div>
  </div>
</section>

<style>
  @import './career-timeline-strip.css';
</style>
