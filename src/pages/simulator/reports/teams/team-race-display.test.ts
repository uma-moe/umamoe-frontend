import { describe, expect, it } from 'vitest';
import { createSimulatorUma } from '../../simulator-uma';
import { buildTeamRaceField } from './team-race-display';

function makeTeam(name: string, runnerNames: string[]) {
  return {
    name,
    umas: runnerNames.map((runnerName) => createSimulatorUma(runnerName))
  };
}

describe('buildTeamRaceField', () => {
  it('orders the baseline team first, preserves unique names, and suffixes duplicate Uma names with team names', () => {
    const teams = [
      makeTeam('Baseline', ['Oguri Cap', 'Gold Ship', 'Seiun Sky']),
      makeTeam('Spurt Variant', ['Oguri Cap', 'Mejiro McQueen', 'Seiun Sky'])
    ];

    const field = buildTeamRaceField(teams, 1);

    expect(field.includedTeams).toBe(2);
    expect(field.totalTeams).toBe(2);
    expect(field.umas.map((uma) => uma.name)).toEqual([
      'Oguri Cap (Spurt Variant)',
      'Mejiro McQueen',
      'Seiun Sky (Spurt Variant)',
      'Oguri Cap (Baseline)',
      'Gold Ship',
      'Seiun Sky (Baseline)'
    ]);
    expect(field.groups).toHaveLength(2);
    expect(field.groups[0]).toMatchObject({
      label: 'Spurt Variant',
      own: true,
      indices: [0, 1, 2]
    });
    expect(field.groups[1]).toMatchObject({
      label: 'Baseline',
      own: false,
      indices: [3, 4, 5]
    });
  });

  it('caps the combined head-to-head field at 18 runners (6 teams of 3)', () => {
    const teams = Array.from({ length: 8 }, (_, index) =>
      makeTeam('Team ' + (index + 1), ['Uma A' + index, 'Uma B' + index, 'Uma C' + index])
    );

    const field = buildTeamRaceField(teams, 3);

    expect(field.umas).toHaveLength(18);
    expect(field.includedTeams).toBe(6);
    expect(field.totalTeams).toBe(8);
    expect(field.groups[0]?.label).toBe('Team 4');
    expect(field.groups[0]?.own).toBe(true);
  });
});
