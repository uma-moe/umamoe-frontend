<script lang="ts">
  import MetricBar from '@/components/data/MetricBar.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import {
    buildSessionRows,
    compactNumber,
    formatDuration,
    wholeNumber
  } from '@/lib/activity/activity';
  import type { SessionDisplayRow, TopSession } from '@/lib/activity/activity-types';

  let { sessions }: { sessions: TopSession[] } = $props();

  const days = $derived(buildSessionRows(sessions));
</script>

{#snippet sessionStats(row: SessionDisplayRow)}
  <span>
    <span class="sr-only">Active</span>
    {formatDuration(row.activeSeconds)}
  </span>
  <span class="extra">
    <span class="sr-only">Idle</span>
    {formatDuration(row.idleSeconds)}
  </span>
  <span class="extra">
    <span class="sr-only">Observed</span>
    {formatDuration(row.observedSeconds)}
  </span>
  <span class="extra">
    <span class="sr-only">Active share</span>
    {#if row.observedSeconds > 0}
      <MetricBar
        compact
        value={Math.round((100 * row.activeSeconds) / row.observedSeconds)}
      />
    {:else}
      -
    {/if}
  </span>
  <span>
    {wholeNumber(row.careers)}
    <span class="sr-only">careers</span>
  </span>
  <span
    class:gain={row.fanGain > 0}
    title={wholeNumber(row.fanGain)}
  >
    <span class="sr-only">Fan gain</span>
    <span class="extra">{row.fanGain > 0 ? '+' : ''}{wholeNumber(row.fanGain)}</span>
    <span class="abbreviated">{row.fanGain > 0 ? '+' : ''}{compactNumber(row.fanGain)}</span>
  </span>
{/snippet}

{#snippet daySummary(day: SessionDisplayRow)}
  <span class="fields">
    <span class="identity">
      {day.dayLabel}
      <span class="extra">{day.windowLabel}</span>
    </span>
    <span class="extra">
      {day.sessionCount}
      <span class="sr-only">sessions</span>
    </span>
    {@render sessionStats(day)}
  </span>
{/snippet}

{#snippet dayFacts(day: SessionDisplayRow)}
  <dl class="facts">
    <div>
      <dt>Window (UTC)</dt>
      <dd>{day.windowLabel}</dd>
    </div>
    <div>
      <dt>Sessions</dt>
      <dd>{day.sessionCount}</dd>
    </div>
    <div>
      <dt>Idle</dt>
      <dd>{formatDuration(day.idleSeconds)}</dd>
    </div>
    <div>
      <dt>Observed</dt>
      <dd>{formatDuration(day.observedSeconds)}</dd>
    </div>
  </dl>
{/snippet}

<section class="detail-section records sessions">
  <header class="section-heading">
    <h3>Top sessions</h3>
    <InspectPopover
      label="About top sessions"
      openOnHover
    >
      {#snippet trigger()}
        <InfoIcon />
      {/snippet}
      Days are ranked by active time. Observed time includes idle time within each session and excludes
      breaks between sessions.
    </InspectPopover>
    <span>{days.length} {days.length === 1 ? 'day' : 'days'}</span>
  </header>
  <div
    class="fields labels"
    aria-hidden="true"
  >
    <span>Day (UTC)</span>
    <span class="extra">Sessions</span>
    <span>Active</span>
    <span class="extra">Idle</span>
    <span class="extra">Observed</span>
    <span class="extra">Active share</span>
    <span>Careers</span>
    <span>Fan gain</span>
  </div>
  {#each days as day, index (day.key)}
    {#if day.sessions.length > 1}
      <Disclosure
        compact
        id={`sessions-${index}`}
        title={`Sessions for ${day.dayLabel} UTC, ${day.windowLabel}, ${day.sessionCount} sessions, ${formatDuration(day.activeSeconds)} active, ${formatDuration(day.idleSeconds)} idle, ${formatDuration(day.observedSeconds)} observed, ${day.careers} careers, ${wholeNumber(day.fanGain)} fans gained`}
      >
        {#snippet heading()}
          {@render daySummary(day)}
        {/snippet}
        {@render dayFacts(day)}
        {#each buildSessionRows(day.sessions) as session}
          <div class="fields session">
            <span>{session.windowLabel}</span>
            {@render sessionStats(session)}
          </div>
        {/each}
      </Disclosure>
    {:else}
      <div class="summary">{@render daySummary(day)}</div>
      {@render dayFacts(day)}
    {/if}
  {/each}
</section>

<style>
  @import '../activity-section.css';
  @import './record-list.css';
  @import './top-sessions.css';
</style>
