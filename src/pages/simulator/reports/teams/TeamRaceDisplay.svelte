<script lang="ts">
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import type { RaceSetupInput } from '../../requests/stamina-request';
  import OnDemandEnsembleReplay from '../replay/OnDemandEnsembleReplay.svelte';
  import { buildTeamRaceField, type ComparedTeamLineup } from './team-race-display';

  let {
    teams,
    baselineIndex,
    course,
    setup,
    seed,
    track = {}
  }: {
    teams: readonly ComparedTeamLineup[];
    baselineIndex: number;
    course: RaceCourse;
    setup: RaceSetupInput;
    seed: number;
    track?: ParsedRaceCapture['track'];
  } = $props();

  const field = $derived(buildTeamRaceField(teams, baselineIndex));

  const descriptionText = $derived.by(() => {
    const capNote =
      field.includedTeams < field.totalTeams
        ? ` Includes the baseline team and ${field.includedTeams - 1} other teams (18-runner field limit).`
        : '';

    return (
      'Races these compared teams head to head on the same course and conditions with randomized gates, stacking every race as distinct colored shapes per Uma with live skill overlays. Switch between Stacked dots, Density, and Spread, or toggle teams and individual Umas to compare matchups.' +
      capNote
    );
  });
</script>

<OnDemandEnsembleReplay
  id="team-compare-race-display"
  title="Race display"
  description={descriptionText}
  actionLabel="Watch races"
  emptyTitle="Watch these teams race together"
  emptyDetail="Simulate head-to-head races with randomized gates to overlay every Uma as colored dots and bell curves across the course."
  umas={field.umas}
  groups={field.groups}
  {course}
  {setup}
  {seed}
  {track}
/>
