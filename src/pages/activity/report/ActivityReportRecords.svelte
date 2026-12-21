<script lang="ts">
  import type { ActivityReport, ActivityScore } from '@/lib/activity/activity-types';
  import { buildProbeInsights } from '@/lib/activity/activity';
  import ActivityInsights from './ActivityInsights.svelte';
  import ShortCareers from './records/ShortCareers.svelte';
  import TopSessions from './records/TopSessions.svelte';

  interface Props {
    report: ActivityReport;
    score: ActivityScore;
  }

  let { report, score }: Props = $props();

  const probeInsights = $derived(buildProbeInsights(score.probe_metrics));
  const sessions = $derived(
    report.top_sessions?.length ? report.top_sessions : (report.top_online_streaks ?? [])
  );
  const careers = $derived(report.short_career_snapshots ?? []);
</script>

{#if sessions.length}
  <TopSessions {sessions} />
{/if}

{#if careers.length}
  <ShortCareers
    {careers}
    total={report.short_career_snapshots_total}
  />
{/if}

{#if probeInsights.length}
  <section class="detail-section">
    <header class="section-heading">
      <h3>Probe metrics</h3>
    </header>
    <ActivityInsights groups={probeInsights} />
  </section>
{/if}

<style>
  @import './activity-section.css';
</style>
