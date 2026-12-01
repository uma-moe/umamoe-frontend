/**
 * Builds the `/api/sim/teams` body: teams of three, each raced in the same real CM rooms on the same seeds.
 *
 * Pure: no Svelte and no network. The simulator seats each team itself, so team ids and gates sent here are only
 * there to keep the runner shape the other requests use.
 */

import { buildRaceSetup, type RaceSetup, type RaceSetupInput } from './stamina-request';
import {
  buildFieldRunners,
  type FieldRunner,
  type MonteCarloRunnerInput
} from './race-sim-request';

export const TEAM_SIZE = 3;
export const MAX_TEAMS = 8;
export const DEFAULT_ROOMS = 2_000;
/** Every team races the same shared CM rooms, capped at 2,000 rooms per comparison. */
export const MAX_TEAM_ROOMS = 2_000;
/** The simulator races at most this many rooms per request, counted over every team. */
export const MAX_TEAM_RACES = 20_000;
/** The simulator takes names up to 120 bytes; 40 characters stay under it in any script. */
export const MAX_TEAM_NAME = 40;

export interface TeamsForm {
  courseId: number;
  /** The CM course whose rooms the teams race. Left out, the simulator takes the closest course with rooms. */
  sourceCourseId?: number;
  seed: number;
  rooms: number;
  setup: RaceSetupInput;
  teams: Array<{ name: string; runners: MonteCarloRunnerInput[] }>;
}

export interface TeamsBody {
  course_id: number;
  source_course_id?: number;
  seed: number;
  rooms: number;
  setup: RaceSetup;
  teams: Array<{ name: string; runners: FieldRunner[] }>;
}

/** The most shared rooms `teamCount` teams can race in one request. */
export function maxTeamRooms(teamCount: number): number {
  return Math.min(MAX_TEAM_ROOMS, Math.floor(MAX_TEAM_RACES / Math.max(1, teamCount)));
}

/** A team's name as sent: trimmed and cut to the limit, or its place in the list when left blank. */
export function teamName(name: string, index: number): string {
  const trimmed = name.trim().slice(0, MAX_TEAM_NAME).trim();
  return trimmed || 'Team ' + (index + 1);
}

export function buildTeamsRequest(form: TeamsForm): TeamsBody {
  if (form.teams.length < 1 || form.teams.length > MAX_TEAMS)
    throw new Error('Compare 1 to ' + MAX_TEAMS + ' teams.');

  const teams = form.teams.map((team, index) => {
    const name = teamName(team.name, index);
    if (team.runners.length !== TEAM_SIZE) throw new Error(name + ' needs three runners.');

    const runners = team.runners.map((runner) => ({ ...runner, teamId: 1, frameOrder: undefined }));
    return { name, runners: buildFieldRunners(runners, TEAM_SIZE) };
  });

  const rooms = Number.isFinite(form.rooms) ? Math.round(form.rooms) : DEFAULT_ROOMS;
  const sourceCourseId =
    form.sourceCourseId !== undefined &&
    Number.isInteger(form.sourceCourseId) &&
    form.sourceCourseId > 0
      ? form.sourceCourseId
      : undefined;

  return {
    course_id: Math.max(0, Math.round(form.courseId)),
    ...(sourceCourseId === undefined ? {} : { source_course_id: sourceCourseId }),
    seed: Number.isFinite(form.seed) ? Math.trunc(form.seed) | 0 : 0,
    rooms: Math.min(maxTeamRooms(teams.length), Math.max(1, rooms)),
    setup: buildRaceSetup(form.setup),
    teams
  };
}
