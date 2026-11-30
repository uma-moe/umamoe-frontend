import type { RaceCourse } from '@/lib/game-data/racing/courses';
import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import type { FocusedRace } from '@/pages/competitive/sessions/team/session-team-focus';
import type { MonteCarloResult } from '../../simulator-repository';
import { simulatorUmaSummary, type SimulatorUma } from '../../simulator-uma';

/** The race history lists this many sampled races; any of them, and any other seed, can still be replayed. */
export const RACE_HISTORY_LIMIT = 100;

/**
 * The batch's first races as the session's race history reads them: every runner with her finish, and the followed
 * runner's team (or she alone, in a field without teams) as the team the history leads each race with.
 */
export function simulatorRaceHistory(options: {
  result: MonteCarloResult;
  umas: SimulatorUma[];
  course?: RaceCourse;
  track?: ParsedRaceCapture['track'];
  followed: number;
  /** The colour a team id is drawn in when its runners carry none of their own. */
  teamColor: (teamId: number) => string;
}): FocusedRace[] {
  const { result, umas, course, track = {}, followed, teamColor } = options;
  const followedTeam = umas[followed]?.teamId;
  const entrants = umas.map((uma, source) => {
    const summary = simulatorUmaSummary(uma, source, course);
    const ownTeamColor = uma.teamId ? (uma.teamColor ?? teamColor(uma.teamId)) : undefined;

    return {
      ...summary,
      raw: ownTeamColor === undefined ? summary.raw : { ...summary.raw, team_color: ownTeamColor },
      sourceIndex: source,
      isPlayer: followedTeam ? uma.teamId === followedTeam : source === followed
    };
  });

  return Array.from({ length: Math.min(result.runs, RACE_HISTORY_LIMIT) }, (_, race) => {
    const order = result.finish_order[race] ?? [];
    const times = result.finish_times[race] ?? [];
    const winnerTime = times[order[0] ?? 0] ?? 0;

    const runners = entrants.map((entrant, source): RaceRunner => ({
      ...entrant,
      result: {
        finishOrder: order.indexOf(source) + 1,
        finishTime: times[source] ?? 0,
        finishDiffTime: (times[source] ?? 0) - winnerTime,
        runningStyle: Number(entrant.raw.runningStyle)
      }
    }));

    return {
      raceIndex: race,
      capture: {
        source: 'api',
        fileName: 'Race ' + (race + 1),
        courseId: course?.course_id,
        raceDistance: course?.distance,
        randomSeed: result.seeds[race],
        track,
        runners,
        frames: [],
        events: []
      },
      focusedRunners: runners.filter((runner) => runner.isPlayer)
    };
  });
}
