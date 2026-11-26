import type { RaceCourse } from '@/lib/game-data/racing/courses';
import { cmGet, loadTeamDetail, snapshotPath } from '@/pages/competitive/champions-meeting/cm-data';
import type {
  Build,
  Performer,
  Requirement,
  Runner,
  Summary,
  TeamSearchResponse
} from '@/pages/competitive/hakuraku-types';
import { simulatorUmaFromCm, type SimulatorUma } from '../../simulator-uma';
import { plausibleFanCount } from '../cm-room/cm-room';

export interface CmRunnerFilter {
  style?: number;
  card?: number;
  chara?: number;
}

export interface CmRunnerMatch {
  key: string;
  teamId: string;
  memberIndex: number;
  runner: Runner;
  teamWinRate: number;
  teamRaces: number;
  teamStyles: number[];
}

export interface CmRunnerPick {
  teamId: string;
  memberIndex: number;
  runner?: Runner;
}

/** Builds Hakuraku's 3-slot filter payload for finding real CM runners/teams matching a role or Uma. */
export function buildCmSearchSlots(filter: CmRunnerFilter): Requirement[] {
  const first: Requirement = {
    ...(filter.style ? { style: filter.style } : {}),
    ...(filter.card ? { card: filter.card } : filter.chara ? { chara: filter.chara } : {})
  };

  return [first, {}, {}];
}

export function runnerMatchesFilter(runner: Runner, filter: CmRunnerFilter): boolean {
  if (filter.style && runner.style !== filter.style) return false;
  if (filter.card && runner.card !== filter.card) return false;
  if (filter.chara && runner.chara !== filter.chara) return false;

  return true;
}

/** Pulls individual runners matching the active role/character filter from a page of captured CM teams. */
export function extractMatchingRunners(
  teams: Performer[],
  filter: CmRunnerFilter
): CmRunnerMatch[] {
  const matches: CmRunnerMatch[] = [];
  const seen = new Set<string>();

  for (const team of teams) {
    const teamWinRate = team.n > 0 ? team.wins / team.n : 0;
    const teamStyles = team.members.map((member) => member.style);

    for (let memberIndex = 0; memberIndex < team.members.length; memberIndex++) {
      const runner = team.members[memberIndex]!;
      if (!runnerMatchesFilter(runner, filter)) continue;

      const key = team.id + ':' + memberIndex;
      if (seen.has(key)) continue;
      seen.add(key);

      matches.push({
        key,
        teamId: team.id,
        memberIndex,
        runner,
        teamWinRate,
        teamRaces: team.n,
        teamStyles
      });
    }
  }

  return matches;
}

export async function searchCmTeams({
  snapshotId,
  filter,
  offset = 0,
  limit = 24,
  signal
}: {
  snapshotId: string;
  filter: CmRunnerFilter;
  offset?: number;
  limit?: number;
  signal: AbortSignal;
}): Promise<TeamSearchResponse> {
  const query = new URLSearchParams({
    slots: JSON.stringify(buildCmSearchSlots(filter)),
    players: 'unique',
    sort: 'lower',
    limit: String(limit),
    offset: String(offset)
  });

  const page = await cmGet<TeamSearchResponse>(
    snapshotPath(snapshotId, 'teams?' + query),
    signal,
    snapshotId
  );

  if (!Array.isArray(page.teams)) {
    throw new Error('Hakuraku returned an unexpected team list. Try again later.');
  }

  return page;
}

function hasFullBuild(runner: Runner | undefined): runner is Build {
  return (
    runner !== undefined &&
    Array.isArray(runner.stats) &&
    runner.stats.length === 5 &&
    Array.isArray(runner.skills) &&
    'aptitudes' in runner &&
    Array.isArray(runner.aptitudes) &&
    runner.aptitudes.length === 3
  );
}

/** Converts selected CM runners into simulator builds, fetching full team details only when missing. */
export async function materializeCmRunners({
  snapshotId,
  picks,
  summary,
  course,
  signal,
  random = Math.random
}: {
  snapshotId: string;
  picks: CmRunnerPick[];
  summary: Summary;
  course: RaceCourse;
  signal: AbortSignal;
  random?: () => number;
}): Promise<SimulatorUma[]> {
  const missingTeamIds = [
    ...new Set(picks.filter((pick) => !hasFullBuild(pick.runner)).map((pick) => pick.teamId))
  ];
  const details = new Map<string, Build[]>();

  if (missingTeamIds.length > 0) {
    const fetched = await Promise.all(
      missingTeamIds.map(async (teamId) => {
        const detail = await loadTeamDetail(snapshotId, teamId, signal);
        return [teamId, detail.team.members] as const;
      })
    );
    for (const [teamId, members] of fetched) details.set(teamId, members);
  }

  return picks.map((pick) => {
    const build = hasFullBuild(pick.runner)
      ? pick.runner
      : details.get(pick.teamId)?.[pick.memberIndex];
    if (!build || !hasFullBuild(build)) {
      throw new Error('A selected CM runner is missing her trained build.');
    }

    const uma = simulatorUmaFromCm(build, summary);
    uma.trainee.distanceAptitudes[course.distance_type - 1] = build.aptitudes[0];
    uma.trainee.groundAptitudes[course.surface - 1] = build.aptitudes[1];
    uma.fanCount = plausibleFanCount(random);
    uma.teamId = undefined;
    return uma;
  });
}
