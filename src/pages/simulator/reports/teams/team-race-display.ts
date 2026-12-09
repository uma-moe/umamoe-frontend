import type { EnsembleRunnerGroup } from '@/pages/competitive/race-analysis/replay/ensemble/ReplayEnsembleRunners.svelte';
import { MAX_FIELD_RUNNERS } from '../../requests/race-sim-request';
import type { SimulatorUma } from '../../simulator-uma';
import { teamColor } from './team-comparison';

export interface ComparedTeamLineup {
  name: string;
  umas: SimulatorUma[];
}

export interface TeamRaceField {
  umas: SimulatorUma[];
  groups: EnsembleRunnerGroup[];
  includedTeams: number;
  totalTeams: number;
}

/**
 * Packs compared teams into one head-to-head Monte Carlo field (baseline first, capped at 18
 * runners) and disambiguates duplicate Uma names by appending their team name.
 */
export function buildTeamRaceField(
  teams: readonly ComparedTeamLineup[],
  baselineIndex: number
): TeamRaceField {
  const safeBaseline = baselineIndex >= 0 && baselineIndex < teams.length ? baselineIndex : 0;
  const orderedIndices = [
    ...(teams.length > 0 ? [safeBaseline] : []),
    ...teams.map((_, index) => index).filter((index) => index !== safeBaseline)
  ];

  const selected: Array<{ teamIndex: number; team: ComparedTeamLineup }> = [];
  let runnerCount = 0;

  for (const teamIndex of orderedIndices) {
    const team = teams[teamIndex];
    if (!team || team.umas.length === 0) continue;
    if (runnerCount + team.umas.length > MAX_FIELD_RUNNERS) continue;

    selected.push({ teamIndex, team });
    runnerCount += team.umas.length;
  }

  const nameCounts = new Map<string, number>();
  for (const { team } of selected) {
    for (const uma of team.umas) {
      nameCounts.set(uma.name, (nameCounts.get(uma.name) ?? 0) + 1);
    }
  }

  const umas: SimulatorUma[] = [];
  const groups: EnsembleRunnerGroup[] = [];

  for (const { teamIndex, team } of selected) {
    const color = teamColor(teamIndex);
    const teamId = teamIndex + 1;
    const indices: number[] = [];

    for (const uma of team.umas) {
      const slot = umas.length;
      const duplicate = (nameCounts.get(uma.name) ?? 0) > 1;
      const displayName = duplicate ? `${uma.name} (${team.name})` : uma.name;

      indices.push(slot);
      umas.push({
        ...uma,
        name: displayName,
        teamId,
        teamColor: color,
        frameOrder: undefined
      });
    }

    groups.push({
      id: 'compare-team-' + teamIndex,
      label: team.name,
      color,
      own: teamIndex === safeBaseline,
      indices
    });
  }

  return {
    umas,
    groups,
    includedTeams: selected.length,
    totalTeams: teams.length
  };
}
