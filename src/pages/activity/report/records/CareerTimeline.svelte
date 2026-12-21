<script lang="ts">
  import { activityDay, activityTime, wholeNumber } from '@/lib/activity/activity';
  import { snapshotDuration, timelineSpacing, type CareerReading } from './career-snapshots';

  interface Props {
    readings: CareerReading[];
    date: string;
    time: string;
  }

  let { readings, date, time }: Props = $props();

  const hasNeighbors = $derived(readings.some((reading) => reading.finishes != null));
  const spacing = $derived(timelineSpacing(readings));
</script>

<div class="timeline">
  <table aria-label={`Snapshots for ${date} ${time} UTC`}>
    <thead>
      <tr>
        <th scope="col">Time (UTC)</th>
        <th scope="col">Total fans</th>
        <th scope="col">Change</th>
        <th scope="col">
          <span class="long">Snapshot gap</span>
          <span class="short">Gap</span>
        </th>
        {#if hasNeighbors}
          <th scope="col">
            <span class="long">Finishes</span>
            <span class="short">Ends</span>
          </th>
          <th scope="col">Active</th>
        {/if}
      </tr>
    </thead>
    <tbody style:--units={spacing.units}>
      {#each readings as reading, index}
        <tr
          class:selected={reading.selected}
          aria-current={reading.selected ? 'true' : undefined}
          style:--previous={spacing.distances[index - 1] ?? 1}
          style:--next={spacing.distances[index] ?? 0}
        >
          <th scope="row">
            <span
              class="track"
              aria-hidden="true"
            ></span>
            {#if reading.time != null}
              {@const readingDay = activityDay(reading.time)}
              <time datetime={reading.time}>
                {#if reading.selected}
                  <span class="sr-only">Selected snapshot</span>
                {/if}
                {#if readingDay !== date}
                  {readingDay}
                {/if}
                {activityTime(reading.time, spacing.showSeconds)}
              </time>
            {:else}
              -
            {/if}
          </th>
          <td>{wholeNumber(reading.fans)}</td>
          <td class:muted={reading.change === 0}>
            {#if reading.change == null}
              -
            {:else}
              <strong
                class:positive={reading.change > 0}
                class:negative={reading.change < 0}
              >
                {reading.change > 0 ? '+' : ''}{wholeNumber(reading.change)}
              </strong>
            {/if}
          </td>
          <td>{snapshotDuration(reading.gap)}</td>
          {#if hasNeighbors}
            <td class:muted={!reading.finishes}>{reading.finishes ?? '-'}</td>
            <td class:muted={!reading.active}>{snapshotDuration(reading.active)}</td>
          {/if}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  @import './career-timeline.css';
</style>
