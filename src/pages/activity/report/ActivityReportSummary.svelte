<script lang="ts">
  import { trainerDisplayName } from '@/lib/profile/trainer-name';
  import type { ActivityScore } from '@/lib/activity/activity-types';
  import {
    averageCareersPerDay,
    compactNumber,
    decimalNumber,
    formatDuration,
    primarySessionSeconds,
    scoreBand,
    scoreTone,
    shortCareerWindowCount,
    verdictLabel,
    wholeNumber
  } from '@/lib/activity/activity';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { hoverIntentPreload } from '@/routes/hover-preload';
  import ActivityAccountStatus from '../ActivityAccountStatus.svelte';

  let { score }: { score: ActivityScore } = $props();

  const name = $derived(trainerDisplayName(score.trainer_name, score.viewer_id));
  const date = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
  const last20 = $derived(score.career_rate_breakdown?.last_20);
</script>

{#snippet timestamp(value?: string | null)}
  {#if value && Number.isFinite(Date.parse(value))}
    <time
      datetime={value}
      title={new Date(value).toLocaleString()}
    >
      {date.format(new Date(value))}
    </time>
  {:else}
    -
  {/if}
{/snippet}

<section class="detail-section report-lead tone-{scoreTone(score.suspicion_score)}">
  <header>
    <div class="trainer">
      <div>
        <h2 title={name}>{name}</h2>
      </div>
      <div>
        {#if score.circle_id != null}
          <a
            href={`/circles/${score.circle_id}`}
            use:hoverIntentPreload
          >
            {score.circle_name || 'Club'}
          </a>
        {:else}
          <span>{score.circle_name ?? 'No current club'}</span>
        {/if}
        <ActivityAccountStatus {score} />
      </div>
    </div>

    <dl class="observations">
      <div>
        <dt>Last seen</dt>
        <dd>{@render timestamp(score.last_seen)}</dd>
      </div>
      <div>
        <dt>Last fan gain</dt>
        <dd>{@render timestamp(score.last_active_at)}</dd>
      </div>
      <div>
        <dt>Last login</dt>
        <dd>{@render timestamp(score.last_login_at)}</dd>
      </div>
    </dl>

    <div class="report-score">
      <span>Suspicion score</span>
      <div>
        <strong>{score.suspicion_score}</strong>
        /100
        <span>{scoreBand(score.suspicion_score)}</span>
      </div>
    </div>
  </header>

  <div class="interpretation">
    <strong>{verdictLabel(score.evidence?.verdict)}</strong>
    <div>
      Scores cannot prove botting.
      <InspectPopover
        label="Score limitations"
        openOnHover
      >
        {#snippet trigger()}
          <InfoIcon />
        {/snippet}
        <p>
          These estimates use periodic club snapshots. Even an extreme score can reflect an outlier.
        </p>
        {#each score.evidence?.caveats ?? [] as caveat}
          <p>{caveat}</p>
        {/each}
      </InspectPopover>
    </div>
  </div>

  <dl class="summary-metrics">
    <div>
      <dt>Fan gain</dt>
      <dd title={wholeNumber(score.total_fan_gain)}>{compactNumber(score.total_fan_gain)}</dd>
    </div>
    <div>
      <dt>3d gain</dt>
      <dd>+{compactNumber(score.recent_fan_gain_3d)}</dd>
    </div>
    <div>
      <dt>Peak fans/min</dt>
      <dd>{compactNumber(score.peak_fans_per_minute)}</dd>
    </div>
    <div>
      <dt>Observed</dt>
      <dd>{score.days_observed}d</dd>
    </div>
    <div>
      <dt title={last20 ? 'Careers per hour over the last 20 careers' : undefined}>Careers/hr</dt>
      <dd>{decimalNumber(last20?.careers_per_hour ?? score.careers_per_active_hour)}</dd>
    </div>
    <div>
      <dt>Careers/day</dt>
      <dd>{decimalNumber(averageCareersPerDay(score))}</dd>
    </div>
    <div>
      <dt>{score.max_online_streak_seconds != null ? 'Max streak' : 'Max session'}</dt>
      <dd>{formatDuration(primarySessionSeconds(score))}</dd>
    </div>
    <div>
      <dt>Hour slots</dt>
      <dd>{score.distinct_weekly_hour_buckets}/168</dd>
    </div>
  </dl>

  {#if score.short_high_fan_careers || score.short_fan_gain_score}
    <div class="short-careers">
      <div class="section-heading">
        <h3>Careers under 15 min</h3>
        <InspectPopover
          label="About short careers"
          openOnHover
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <p>
            High-fan careers gain at least 90K fans per estimated minute. Shorter windows carry more
            weight. The contribution to the total score is capped at 35.
          </p>
        </InspectPopover>
      </div>
      <dl>
        <div>
          <dt>High-fan</dt>
          <dd>
            {wholeNumber(score.short_high_fan_careers)} / {wholeNumber(
              shortCareerWindowCount(score)
            )}
          </dd>
        </div>
        <div>
          <dt>Avg gain</dt>
          <dd>{compactNumber(score.short_career_avg_fan_gain)}</dd>
        </div>
        <div>
          <dt>P95 gain</dt>
          <dd>{compactNumber(score.short_career_p95_fan_gain)}</dd>
        </div>
        <div>
          <dt>Weight</dt>
          <dd>{decimalNumber(score.short_fan_gain_score)}</dd>
        </div>
      </dl>
    </div>
  {/if}
</section>

<style>
  @import '../activity-metrics.css';
  @import '../activity-tones.css';
  @import './activity-section.css';
  @import './activity-report-summary.css';
</style>
