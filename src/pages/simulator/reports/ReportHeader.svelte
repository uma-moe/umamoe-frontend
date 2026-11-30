<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import { trackName, type RaceCourse } from '@/lib/game-data/racing/courses';
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import type { ReportSection } from './report-sections';

  /** The batch's course and conditions, with the tabs that jump to the report's sections: the race replay's header. */
  let {
    course,
    track,
    runs,
    detailedRuns = runs,
    runners,
    sections,
    current,
    heading = $bindable(),
    actions,
    tools,
    onjump
  }: {
    course?: RaceCourse;
    track: ParsedRaceCapture['track'];
    runs: number;
    /** The races that carry per-race detail, when a large batch keeps it for fewer than it ran. */
    detailedRuns?: number;
    runners: number;
    sections: ReportSection[];
    /** The section in view, which its tab marks. */
    current: string;
    /** The title element, which the page focuses when the results open. */
    heading?: HTMLElement;
    /** Actions on the whole batch, beside the title. */
    actions?: Snippet;
    /** Controls for the whole report, after its section tabs. */
    tools?: Snippet;
    onjump: (section: string) => void;
  } = $props();

  const turnNames: Record<number, string> = { 1: 'Right-handed', 2: 'Left-handed' };

  const title = $derived(course ? trackName(course.race_track_id) : 'Results');
  const courseLength = $derived(
    course
      ? course.distance.toLocaleString('en-US') + ' m' + (course.surface === 1 ? ' turf' : ' dirt')
      : undefined
  );
  const facts = $derived(
    [
      track.condition ? track.condition + ' ground' : undefined,
      track.weather,
      track.season,
      course ? (turnNames[course.turn] ?? 'Straight') : undefined,
      runners + ' runners'
    ].filter((fact) => fact !== undefined)
  );
  const racesLabel = $derived(runs.toLocaleString('en-US') + (runs === 1 ? ' race' : ' races'));
  const detailLabel = $derived(
    detailedRuns < runs
      ? 'details from the first ' + detailedRuns.toLocaleString('en-US')
      : undefined
  );
</script>

<header class="report-header">
  <div class="report-title">
    <span class="course-icon">
      <Icon
        name="course"
        size={18}
      />
    </span>
    <div class="title-text">
      <div class="title-line">
        <h2
          bind:this={heading}
          tabindex="-1"
        >
          {title}
          {#if courseLength}
            <span class="course-length">{courseLength}</span>
          {/if}
        </h2>
        <Badge tone="accent">{racesLabel}</Badge>
        {#if detailLabel}
          <span
            class="detail-runs"
            title={'Win rates, places, finish times, last spurts and HP results count all ' +
              runs.toLocaleString('en-US') +
              ' races. Uma details, the mean race, skills and matchups read the first ' +
              detailedRuns.toLocaleString('en-US') +
              ', the races the simulator keeps per-race data for.'}
          >
            {detailLabel}
          </span>
        {/if}
      </div>
      <p
        class="race-facts"
        title={facts.join(', ')}
      >
        {#each facts as fact (fact)}
          <span>{fact}</span>
        {/each}
      </p>
    </div>
  </div>
  {#if actions}
    <div class="header-actions">{@render actions()}</div>
  {/if}
  <div class="report-bar">
    <nav
      class="report-navigation"
      aria-label="Jump to results section"
    >
      <div class="report-links">
        {#each sections as section (section.id)}
          <button
            type="button"
            class="section-tab"
            aria-label={section.label}
            aria-current={current === section.id ? 'location' : undefined}
            onclick={() => onjump(section.id)}
          >
            <Icon
              name={section.icon}
              size={15}
            />
            <span class="tab-long">{section.label}</span>
            <span class="tab-short">{section.short}</span>
          </button>
        {/each}
      </div>
    </nav>
    {#if tools}
      <div class="report-tools">{@render tools()}</div>
    {/if}
  </div>
</header>

<style>
  @import './report-header.css';
</style>
