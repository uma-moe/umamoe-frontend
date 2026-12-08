import { describe, expect, it } from 'vitest';
import { createSimulatorUma } from '../../simulator-uma';
import {
  addTeamVariants,
  buildVariantTeam,
  clearTeams,
  importCmTeamsIntoCompare,
  removeTeam,
  restoreTeamCompare,
  teamCompare,
  teamProblem,
  variantSlotsFor,
  type TeamLineup
} from './team-lineups.svelte';

const uma = (cardId: number) => ({ ...createSimulatorUma('Uma ' + cardId), cardId });

describe('team lineups', () => {
  it('restores saved teams, dropping what is not a runner and capping a team at three', () => {
    const saved = {
      rooms: '3000',
      teams: [
        {
          name: 'Base',
          umas: [uma(100101), 'not a runner', uma(100201), uma(100301), uma(100401)]
        },
        'not a team'
      ]
    };

    const restored = restoreTeamCompare(saved);

    expect(restored.rooms).toBe('3000');
    expect(restored.source).toBe('');
    expect(restored.teams).toHaveLength(1);
    expect(restored.teams[0]!.umas.map((runner) => runner.cardId)).toEqual([
      100101, 100201, 100301
    ]);
  });

  it('restores the picked CM rooms, and the closest ones when the saved pick is not a course', () => {
    const teams = [{ name: 'Base', umas: [uma(100101)] }];

    const picked = restoreTeamCompare({ teams, source: '10506' });
    const broken = restoreTeamCompare({ teams, source: 'CM20' });

    expect(picked.source).toBe('10506');
    expect(broken.source).toBe('');
  });

  it('starts with two empty teams when nothing was saved', () => {
    const restored = restoreTeamCompare(null);

    expect(restored.teams.map((team) => team.name)).toEqual(['Team 1', 'Team 2']);
    expect(restored.teams.every((team) => team.umas.length === 0)).toBe(true);
  });

  it('keeps an explicitly cleared empty team list across reloads and allows removing down to zero', () => {
    const restored = restoreTeamCompare({ teams: [], rooms: '1500', source: '10506' });

    expect(restored.teams).toEqual([]);
    expect(restored.rooms).toBe('1500');
    expect(restored.source).toBe('10506');

    const previous = teamCompare.teams;
    try {
      const onlyTeam: TeamLineup = { id: 'solo', name: 'Solo', umas: [uma(100101)] };
      teamCompare.teams = [onlyTeam];
      removeTeam(onlyTeam);
      expect(teamCompare.teams).toEqual([]);

      teamCompare.teams = [
        { id: 't1', name: 'Team 1', umas: [uma(100101)] },
        { id: 't2', name: 'Team 2', umas: [uma(100201)] }
      ];
      clearTeams();
      expect(teamCompare.teams).toEqual([]);
    } finally {
      teamCompare.teams = previous;
    }
  });

  it('asks for three different characters', () => {
    const short: TeamLineup = { id: 'a', name: 'Short', umas: [uma(100101)] };
    const twice: TeamLineup = {
      id: 'b',
      name: 'Twice',
      umas: [uma(100101), uma(100102), uma(100201)]
    };

    const ready: TeamLineup = {
      id: 'c',
      name: 'Ready',
      umas: [uma(100101), uma(100201), uma(100301)]
    };

    expect(teamProblem(short)).toBe('Short needs 2 more runners.');
    expect(teamProblem(twice)).toMatch(/one character twice/);
    expect(teamProblem(ready)).toBeUndefined();
  });

  it('builds a variant team with fresh ids and inserts variants after the source team', () => {
    const first = uma(100101);
    const second = uma(100201);
    const third = uma(100301);
    const base: TeamLineup = { id: 'base', name: 'Base', umas: [first, second, third] };
    const other: TeamLineup = { id: 'other', name: 'Other', umas: [uma(100401)] };
    const updatedSecond = { ...second, skills: [{ skillId: 201051, level: 1 }] };

    const variant = buildVariantTeam(base, second.id, updatedSecond, '+ Taking the Lead');

    expect(variant.id).not.toBe(base.id);
    expect(variant.name).toBe('+ Taking the Lead');
    expect(variant.umas.map((runner) => runner.id)).not.toContain(second.id);
    expect(variant.umas[1]!.skills).toEqual([{ skillId: 201051, level: 1 }]);

    const previous = teamCompare.teams;
    try {
      teamCompare.teams = [base, other];
      const count = addTeamVariants(base, [variant]);

      expect(count).toBe(1);
      expect(teamCompare.teams.map((team) => team.name)).toEqual([
        'Base',
        '+ Taking the Lead',
        'Other'
      ]);

      const untouchedEmpty: TeamLineup = { id: 'empty-2', name: 'Team 2', umas: [] };
      teamCompare.teams = [base, untouchedEmpty];
      expect(variantSlotsFor(base)).toBe(7);

      const secondVariant = buildVariantTeam(base, second.id, updatedSecond, '+ Groundwork');
      addTeamVariants(base, [variant, secondVariant]);
      expect(teamCompare.teams.map((team) => team.name)).toEqual([
        'Base',
        '+ Taking the Lead',
        '+ Groundwork'
      ]);

      teamCompare.teams = [
        { id: 'e1', name: 'Team 1', umas: [] },
        { id: 'e2', name: 'Team 2', umas: [] }
      ];
      importCmTeamsIntoCompare([{ name: 'CM21 Team 1', umas: [first, second] }]);
      expect(teamCompare.teams.map((team) => team.name)).toEqual(['CM21 Team 1']);
      expect(teamCompare.teams[0]!.umas).toHaveLength(2);
    } finally {
      teamCompare.teams = previous;
    }
  });
});
