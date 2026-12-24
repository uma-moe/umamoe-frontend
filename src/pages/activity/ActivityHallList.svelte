<script lang="ts">
  import { trainerDisplayName } from '@/lib/profile/trainer-name';
  import { virtualScroll, type VirtualRange } from '@/lib/virtual-scroll';
  import type { ActivityHall, ActivitySort } from '@/lib/activity/activity-types';
  import {
    compactNumber,
    formatDuration,
    scoreBand,
    scoreTone,
    verdictLabel,
    wholeNumber
  } from '@/lib/activity/activity';
  import ContentAd from '@/layouts/ads/ContentAd.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { hoverIntentPreload } from '@/routes/hover-preload';
  import ActivityAccountStatus from './ActivityAccountStatus.svelte';
  import { extraSortMetric } from './activity-sort-metric';

  interface Props {
    hall: ActivityHall;
    sortBy: ActivitySort;
  }

  let { hall, sortBy }: Props = $props();
  let virtualRange = $state<VirtualRange>({ start: 0, end: 0 });
</script>

<section
  use:virtualScroll={{
    items: hall.entries,
    searchText: (entry) =>
      [
        entry.trainer_name,
        entry.viewer_id,
        entry.circle_name,
        scoreBand(entry.suspicion_score),
        verdictLabel(entry.evidence?.verdict),
        ...(entry.evidence?.reasons ?? []).map((reason) => reason.label)
      ].join(' '),
    key: (entry) => entry.viewer_id,
    estimate: 68,
    onrange: (range) => (virtualRange = range)
  }}
  aria-label="Activity reports"
  class="activity-list"
>
  {#each hall.entries.slice(virtualRange.start, virtualRange.end) as entry, localIndex (entry.viewer_id)}
    {@const index = virtualRange.start + localIndex}
    {@const name = trainerDisplayName(entry.trainer_name, entry.viewer_id)}
    {@const href = `/activity/${entry.viewer_id}${typeof window === 'undefined' ? '' : window.location.search}`}
    {@const reasons = entry.evidence?.reasons
      ?.slice(0, 2)
      .map((reason) => reason.label)
      .join(', ')}
    {@const sortMetric = extraSortMetric(entry, sortBy)}
    <div data-virtual-index={index}>
      <article class="activity-row tone-{scoreTone(entry.suspicion_score)}">
        <strong class="rank">#{hall.page * hall.limit + index + 1}</strong>

        <div
          class="row-score"
          title={`Suspicion score ${entry.suspicion_score}/100`}
        >
          <span class="sr-only">Suspicion score</span>
          <strong>{entry.suspicion_score}</strong>
          <span class="sr-only">out of 100</span>
          <span>{scoreBand(entry.suspicion_score)}</span>
          <i aria-hidden="true">
            <b style:width={`${entry.suspicion_score}%`}></b>
          </i>
        </div>

        <div class="identity">
          <div class="trainer">
            <a
              {href}
              use:hoverIntentPreload
              title={name}
            >
              {name}
            </a>
          </div>
          <div class="club">
            {#if entry.circle_id != null}
              <a
                href={`/circles/${entry.circle_id}`}
                use:hoverIntentPreload
                title={entry.circle_name ?? undefined}
              >
                {entry.circle_name || 'Club'}
              </a>
              {#if entry.circle_monthly_rank != null}
                <span>#{entry.circle_monthly_rank}</span>
              {/if}
            {:else}
              <span>No current club</span>
            {/if}
          </div>
          <small>
            <span class="verdict">{verdictLabel(entry.evidence?.verdict)}</span>
            <ActivityAccountStatus score={entry} />
            {#if reasons}
              <span
                class="reasons"
                title={reasons}
              >
                {reasons}
              </span>
            {/if}
          </small>
        </div>

        <dl class:with-sort={Boolean(sortMetric)}>
          <div>
            <dt>Observed</dt>
            <dd>{entry.days_observed}d</dd>
          </div>
          <div>
            <dt>Careers</dt>
            <dd>{wholeNumber(entry.total_careers)}</dd>
          </div>
          <div>
            <dt>Fan gain</dt>
            <dd title={wholeNumber(entry.total_fan_gain)}>{compactNumber(entry.total_fan_gain)}</dd>
          </div>
          <div>
            <dt>Active</dt>
            <dd>{formatDuration(entry.total_active_seconds)}</dd>
          </div>
          <div>
            <dt>Careers/hr</dt>
            <dd>{entry.careers_per_active_hour.toFixed(1)}</dd>
          </div>
          {#if sortMetric}
            <div>
              <dt>{sortMetric.label}</dt>
              <dd>{sortMetric.value}</dd>
            </div>
          {/if}
        </dl>

        <div class="open">
          <Button
            variant="row-accent"
            icon="arrow-right"
            {href}
            ariaLabel={`Open activity report for ${name}`}
          />
        </div>
      </article>
      {#if index === 14 || index === 34}
        <ContentAd
          routeId="activity"
          index={index === 14 ? 1 : 2}
        />
      {/if}
    </div>
  {/each}
</section>

<style>
  @import './activity-metrics.css';
  @import './activity-tones.css';
  @import './activity-hall-list.css';
</style>
