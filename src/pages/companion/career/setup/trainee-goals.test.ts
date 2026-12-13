import { describe, expect, it } from 'vitest';
import type { MasterRouteGoal } from '../local-master';
import { traineeGoals } from './trainee-goals';

describe('trainee career goals', () => {
  it('shows Agnes Digital’s six races and the separate G1 placement deadline', () => {
    const route = traineeGoals({ cardId: 101901, scenarioId: 1, region: 'global' });

    expect(route.raceCount).toBe(6);
    expect(route.fixedRaces).toHaveLength(6);
    expect(route.days.map((day) => day.turn)).toEqual([12, 28, 33, 37, 46, 60, 68]);
    expect(route.days[0]).toMatchObject({
      slotId: 'junior-6-2',
      date: 'Late Jun',
      choices: [{ grade: 'Debut', placement: 'Run', course: 'Dirt 1,600 m', needFans: 0 }]
    });
    expect(route.fixedRaces[2]).toMatchObject({
      name: 'NHK Mile Cup',
      grade: 'G1',
      course: 'Turf 1,600 m',
      needFans: 5000,
      placement: 'Top 5'
    });
    expect(route.milestones).toMatchObject([
      {
        turn: 60,
        year: 'Senior',
        date: 'Late Jun',
        choices: [{ kind: 'results', name: 'Top 3 in 3 G1 races' }]
      }
    ]);
    expect(route.fixedRaces.at(-1)).toMatchObject({ name: 'Tenno Sho (Autumn)', placement: 'Win' });
  });

  it('keeps Oguri Cap’s fan and placement goals out of the mandatory races', () => {
    const route = traineeGoals({ cardId: 100602, scenarioId: null, region: 'global' });

    expect(route.milestones).toMatchObject([
      { turn: 24, slotId: 'junior-12-2', choices: [{ kind: 'fans', name: 'Reach 3,000 fans' }] },
      { turn: 60, choices: [{ kind: 'results', name: 'Top 3 in 2 G1 races' }] }
    ]);
    expect(route.fixedRaces).toHaveLength(6);
    expect(route.raceCount).toBe(6);
  });

  it('counts alternative races on the same turn once and leaves both out of fixed races', () => {
    const route = traineeGoals({ cardId: 100901, scenarioId: 1, region: 'global' });
    const choice = route.days.find((day) => day.turn === 34);
    const mandatory = route.fixedRaces.map((race) => race.name);

    expect(choice?.choices.map((goal) => goal.name)).toEqual([
      'Japanese Oaks',
      'Tokyo Yushun (Japanese Derby)'
    ]);
    expect(route.raceCount).toBe(9);
    expect(mandatory).toHaveLength(8);
    expect(mandatory).not.toContain('Japanese Oaks');
    expect(mandatory).not.toContain('Tokyo Yushun (Japanese Derby)');
  });

  it('merges duplicate programs for one race while retaining repeats in different years', () => {
    const route = traineeGoals({ cardId: 101601, scenarioId: 1, region: 'global' });
    const spring = route.days.find((day) => day.turn === 56);
    const arima = route.fixedRaces.filter((race) => race.name === 'Arima Kinen');

    expect(spring?.choices).toMatchObject([{ name: 'Tenno Sho (Spring)' }]);
    expect(arima.map((race) => race.placement)).toEqual(['Top 3', 'Win']);
  });

  it('replaces post-debut trainee goals with annual Result Points deadlines in Trackblazer', () => {
    const route = traineeGoals({ cardId: 100601, scenarioId: 4, region: 'global' });

    expect(route.fixedRaces).toMatchObject([{ grade: 'Debut' }]);
    expect(route.milestones.map((day) => day.turn)).toEqual([24, 48, 72]);
    for (const day of route.milestones) {
      expect(day.choices).toMatchObject([{ kind: 'scenario' }]);
    }
  });

  it.each([6, 13])('omits regular goals when scenario %i replaces the route', (scenarioId) => {
    const route = traineeGoals({ cardId: 101901, scenarioId, region: 'jp' });

    expect(route.days).toEqual([]);
    expect(route.fixedRaces).toEqual([]);
  });

  it('uses the connected game’s route and placement with bundled course details', () => {
    const localRace: MasterRouteGoal = {
      turn: 33,
      scenarioGroupId: 100,
      conditionType: 1,
      conditionId: 164,
      value1: 2,
      value2: 0,
      raceName: 'Local NHK Mile Cup',
      grade: 100,
      thumbnailId: 1007
    };
    const localRoutes = new Map([[1019, [localRace]]]);

    const route = traineeGoals({ cardId: 101901, scenarioId: 1, region: 'global', localRoutes });

    expect(route.days).toHaveLength(1);
    expect(route.fixedRaces).toMatchObject([
      { name: 'Local NHK Mile Cup', placement: 'Top 2', course: 'Turf 1,600 m', needFans: 5000 }
    ]);
  });

  it('offers a JP-only trainee’s route in JP using English names for shared programs', () => {
    const plan = { cardId: 113201, scenarioId: 1 };
    const global = traineeGoals({ ...plan, region: 'global' });
    const jp = traineeGoals({ ...plan, region: 'jp' });
    const choice = jp.days.find((day) => day.turn === 31);

    expect(global.days).toEqual([]);
    expect(choice?.choices).toMatchObject([
      { name: 'Oka Sho', placement: 'Top 5' },
      { name: 'Wasurenagusa Sho', placement: 'Win' }
    ]);
  });

  it('fills missing JBC metadata from the bundle without picking a variable distance', () => {
    const group: MasterRouteGoal = {
      turn: 69,
      scenarioGroupId: 100,
      conditionType: 1,
      conditionId: 20002,
      value1: 1,
      value2: 0,
      raceName: null,
      grade: null,
      thumbnailId: null
    };
    const localRoutes = new Map([[1052, [group]]]);

    const route = traineeGoals({ cardId: 105201, scenarioId: 1, region: 'global', localRoutes });
    const jbc = route.days.find((day) => day.turn === 69);

    expect(jbc?.choices).toMatchObject([
      { name: 'JBC Sprint', grade: 'G1', course: 'Dirt', needFans: 12000 }
    ]);
  });
});
