<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import {
    activityDay,
    activityTime,
    compactNumber,
    decimalNumber,
    parsedNumber,
    wholeNumber
  } from '@/lib/activity/activity';
  import type { ShortCareerSnapshot } from '@/lib/activity/activity-types';
  import CareerTimeline from './CareerTimeline.svelte';
  import { buildCareerTimelines, snapshotDuration } from './career-snapshots';

  interface Props {
    careers: ShortCareerSnapshot[];
    total?: number;
  }

  let { careers, total }: Props = $props();

  const count = $derived(total ?? careers[0]?.total_count ?? careers.length);
  const timelines = $derived(buildCareerTimelines(careers));
</script>

<section class="detail-section records careers">
  <header class="section-heading">
    <h3>Short careers</h3>
    <InspectPopover
      label="About short career snapshots"
      openOnHover
    >
      {#snippet trigger()}
        <InfoIcon />
      {/snippet}
      <p>
        Length and fans per minute are estimates across several finishes. A rate of at least 90K
        fans per minute counts as high-fan.
      </p>
      <p>
        Finish gap measures time since the previous career ended. Snapshot gap measures time between
        readings. Markers follow elapsed time. Very uneven intervals may be compressed to keep the
        labels readable.
      </p>
    </InspectPopover>
    <span>
      {#if count > careers.length}
        {careers.length} of
      {/if}
      {wholeNumber(count)}
      {count === 1 ? 'career' : 'careers'}
    </span>
  </header>
  <div
    class="fields labels"
    aria-hidden="true"
  >
    <span>Time (UTC)</span>
    <span>Avg length</span>
    <span>Fan gain</span>
    <span>Fans/min</span>
    <span class="extra">Finish gap</span>
    <span class="extra">Score</span>
    <span class="extra">Rate</span>
  </div>

  {#each timelines as { career, readings }, index (career.snapshot_id)}
    {@const date = activityDay(career.snapshot_time)}
    {@const time = activityTime(career.snapshot_time)}
    {@const length = snapshotDuration(career.career_length_seconds)}
    {@const rate = parsedNumber(career.fans_per_minute)}
    {@const gap = snapshotDuration(career.previous_career_gap_seconds)}
    {@const score = decimalNumber(parsedNumber(career.short_training_score))}
    {@const status = career.is_high_fan_short ? 'High-fan' : 'Below rate'}
    <Disclosure
      id={`career-${career.snapshot_id}`}
      title={`Snapshot details for ${date} ${time} UTC, ${length} average, ${wholeNumber(career.fan_gain)} fans gained, ${wholeNumber(rate)} fans per minute, ${status}, finish gap ${gap}, score ${score}`}
      open={index === 0}
      compact
    >
      {#snippet heading()}
        <span class="fields">
          <time
            class="identity"
            datetime={career.snapshot_time}
          >
            {date}
            <span>{time}</span>
          </time>
          <span>{length}</span>
          <span class="gain">+{compactNumber(career.fan_gain)}</span>
          <span class:high={career.is_high_fan_short}>{compactNumber(rate)}</span>
          <span class="extra">{gap}</span>
          <span class="extra">{score}</span>
          <span class="extra">
            <Badge tone={career.is_high_fan_short ? 'warning' : 'neutral'}>{status}</Badge>
          </span>
        </span>
      {/snippet}

      <dl class="facts">
        <div>
          <dt>Finish gap</dt>
          <dd>{gap}</dd>
        </div>
        <div>
          <dt>Score</dt>
          <dd>{score}</dd>
        </div>
        <div>
          <dt>Rate</dt>
          <dd class:high={career.is_high_fan_short}>{status}</dd>
        </div>
      </dl>
      <CareerTimeline
        {readings}
        {date}
        {time}
      />
    </Disclosure>
  {/each}
</section>

<style>
  @import '../activity-section.css';
  @import './record-list.css';

  .careers {
    --columns: 1.3fr repeat(4, 1fr) 0.7fr 1fr;
  }

  time span {
    margin-inline-start: var(--space-1);
  }

  .high {
    color: var(--accent-warning);
  }

  .extra :global(.badge) {
    justify-content: center;
    min-height: 20px;
    min-width: 76px;
  }

  @container activity (max-width: 740px) {
    .careers {
      --columns: minmax(84px, 1.35fr) repeat(3, 1fr);
    }

    time span {
      margin-inline-start: 0;
    }
  }
</style>
