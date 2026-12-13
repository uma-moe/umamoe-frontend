import { describe, expect, it } from 'vitest';
import type { RaceScheduleEntry } from '@/lib/game-data/racing/race-schedule-import';
import type { GoalDay } from '../trainee-goals';
import { planAdditions, raceAgenda } from './race-agenda';

const deadline: GoalDay = {
  turn: 32,
  slotId: 'classic-4-2',
  year: 'Classic',
  date: 'Late Apr',
  choices: [{ kind: 'fans', name: 'Reach 5,000 fans' }]
};

const goal: GoalDay = {
  turn: 34,
  slotId: 'classic-5-2',
  year: 'Classic',
  date: 'Late May',
  choices: [
    { kind: 'race', name: 'Japanese Derby', grade: 'G1', placement: 'Win' },
    { kind: 'race', name: 'Japanese Oaks', grade: 'G1', placement: 'Win' }
  ]
};

const race: RaceScheduleEntry = {
  year: 2,
  turn: '04_02',
  program_id: 101,
  name: 'Satsuki Sho',
  grade: 'G1'
};

describe('career race agenda', () => {
  it('orders picks and goals by date and keeps a milestone on a race date', () => {
    const april = { ...race, turn: '04_01', program_id: 103, name: 'Oka Sho' };
    const plan = raceAgenda([deadline, goal], [race, april], null);

    const dates = plan.years[1]?.items.map(({ date, kind }) => [date, kind]);
    expect(dates).toEqual([
      ['Early Apr', 'added'],
      ['Late Apr', 'goal'],
      ['Late Apr', 'added'],
      ['Late May', 'goal']
    ]);
  });

  it('keeps alternative goal dates reserved and leaves deadlines available', () => {
    const plan = raceAgenda([deadline, goal], [], null);
    const alreadyRequired = { ...race, turn: '05_02', name: 'Japanese Oaks', program_id: 103 };
    const blocked = { ...race, turn: '05_02', name: 'Other race', program_id: 104 };

    const result = planAdditions(plan, [race, alreadyRequired, blocked]);

    expect(result.additions).toEqual([race]);
    expect(result.conflicts).toBe(1);
    expect(result.included).toBe(1);
  });

  it('preserves existing races and accepts at most one new race per open date', () => {
    const plan = raceAgenda([], [race], null);
    const occupied = { ...race, program_id: 105, name: 'Already occupied' };
    const next = { ...race, year: 3, program_id: 106, name: 'Senior race' };
    const concurrent = { ...next, program_id: 107, name: 'Other senior race' };

    const result = planAdditions(plan, [occupied, next, concurrent, { ...race, program_id: 108 }]);

    expect(result.additions).toEqual([next]);
    expect(result.conflicts).toBe(2);
    expect(result.included).toBe(1);
  });

  it('shows unresolved saved races for removal and skips unresolved imports', () => {
    const unknown = { ...race, turn: '', name: 'Race 101' };
    const plan = raceAgenda([], [unknown], null);

    const result = planAdditions(plan, [unknown]);

    expect(plan.undated).toEqual([unknown]);
    expect(result.unavailable).toBe(1);
    expect(result.additions).toEqual([]);
  });
});
