import { describe, expect, it } from 'vitest';
import { createTrainee } from '../setup/trainee';
import { buildTeamsRequest, MAX_TEAM_ROOMS, maxTeamRooms } from './teams-request';

const setup = {
  raceInstanceId: 800023,
  raceType: 0,
  season: 4,
  weather: 4,
  ground: 3,
  startTimeType: 1
};

const runner = () => ({ trainee: createTrainee(), skills: [{ skillId: 200531 }] });
const team = (name: string) => ({ name, runners: [runner(), runner(), runner()] });

describe('teams request', () => {
  it('sends every team as three runners with the race settings', () => {
    const body = buildTeamsRequest({
      courseId: 10611,
      seed: 42,
      rooms: 2_000,
      setup,
      teams: [team('Taking the Lead'), team('Early Lead')]
    });

    expect(body.course_id).toBe(10611);
    expect(body.seed).toBe(42);
    expect(body.rooms).toBe(2_000);
    expect(body.setup.ground_condition).toBe(3);
    expect(body.teams.map((sent) => sent.name)).toEqual(['Taking the Lead', 'Early Lead']);
    expect(body.teams[1]!.runners.map((sent) => sent.source_input_index)).toEqual([0, 1, 2]);
    expect(body.teams[1]!.runners[0]!.skills).toEqual([{ skill_id: 200531, level: 1 }]);
  });

  it('races the rooms of a picked CM course', () => {
    const teams = [team('Base')];

    const picked = buildTeamsRequest({
      courseId: 10811,
      sourceCourseId: 10506,
      seed: 0,
      rooms: 10,
      setup,
      teams
    });
    const closest = buildTeamsRequest({ courseId: 10811, seed: 0, rooms: 10, setup, teams });

    expect(picked.source_course_id).toBe(10506);
    expect('source_course_id' in closest).toBe(false);
  });

  it('caps shared rooms at 2,000 even for small team counts', () => {
    const teams = [team('A'), team('B'), team('C'), team('D'), team('E')];

    const body = buildTeamsRequest({ courseId: 10611, seed: 0, rooms: 9_999, setup, teams });

    expect(maxTeamRooms(1)).toBe(MAX_TEAM_ROOMS);
    expect(maxTeamRooms(5)).toBe(MAX_TEAM_ROOMS);
    expect(body.rooms).toBe(MAX_TEAM_ROOMS);
  });

  it('names a blank team by its place', () => {
    const body = buildTeamsRequest({
      courseId: 10611,
      seed: 0,
      rooms: 10,
      setup,
      teams: [team('Base'), team('   ')]
    });

    expect(body.teams[1]!.name).toBe('Team 2');
  });

  it('refuses a team that is not three runners', () => {
    const short = { name: 'Short', runners: [runner(), runner()] };

    expect(() =>
      buildTeamsRequest({ courseId: 10611, seed: 0, rooms: 10, setup, teams: [short] })
    ).toThrow('Short needs three runners.');
  });
});
