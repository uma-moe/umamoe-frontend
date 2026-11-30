import { describe, expect, it } from 'vitest';
import type { ComparedMember, ComparedRaces, ComparedTeam } from '../../simulator-repository';
import { memberWins, roomSwing, runnerLead, spareHp, teamWins } from './team-rooms';

const estimate = { samples: 4, mean: 0, standard_error: 0 };

/** A runner's four rooms, described only by what the comparison reads. */
function races(room: Partial<ComparedRaces>): ComparedRaces {
  const every = <T>(value: T) => Array<T>(4).fill(value);

  return {
    place: every(5),
    finish_time: every(95),
    lengths_behind: every(2),
    max_hp: every(2000),
    final_hp: every(100),
    exhausted_at: every(null),
    spurt: every(1),
    spurt_start: every(1067),
    check_distance: every(1067),
    check_hp: every(900),
    need_hp: every(700),
    check_result: every(1),
    rushed_seconds: every(0),
    late_start: every(false),
    start_delay: every(0.05),
    hp_events: every([]),
    hp_curve: '',
    ...room
  };
}

const member = (room: Partial<ComparedRaces>): ComparedMember => ({
  win_rate: { ...estimate, ci: [0, 0] },
  place: estimate,
  seconds_behind: estimate,
  finish_time: estimate,
  lengths_behind: estimate,
  races: races(room),
  skills: []
});

const team = (name: string, places: number[][]): ComparedTeam => ({
  name,
  win_rate: { ...estimate, ci: [0, 0] },
  members: places.map((place) => member({ place }))
});

// The ace wins rooms 1 and 2, her teammate room 4, and nobody room 3.
const base = team('Base', [
  [1, 1, 3, 2],
  [4, 5, 2, 1],
  [7, 8, 9, 6]
]);

describe('team rooms', () => {
  it('counts a room as won when any of the three finished first', () => {
    expect(teamWins(base)).toEqual([true, true, false, true]);
    expect(memberWins(base)).toEqual([2, 1, 0]);
  });

  it('counts only the rooms that changed hands', () => {
    const variant = [true, false, true, true];

    expect(roomSwing(variant, teamWins(base))).toEqual({ gained: 1, lost: 1 });
    expect(roomSwing(teamWins(base), teamWins(base))).toEqual({ gained: 0, lost: 0 });
  });

  it('reads a runner against her counterpart and leaves out the rooms she finished the same', () => {
    const baseline = races({ finish_time: [95, 95, 95, 95] });
    const variant = races({ finish_time: [94.8, 95, 95.1, 94.9] });

    const lead = runnerLead(variant, baseline);

    expect(lead.rooms).toBe(4);
    expect(lead.ahead).toBe(2);
    expect(lead.behind).toBe(1);
    expect(lead.changed).toHaveLength(3);
    expect(lead.changed[0]).toBeCloseTo(0.2);
    expect(lead.mean).toBeCloseTo(0.05);
  });

  it('reads the HP to spare at the spurt check and skips rooms without one', () => {
    const checked = races({ check_hp: [900, 640, null, 700], need_hp: [700, 720, 720, null] });

    expect(spareHp(checked)).toEqual([200, -80]);
  });
});
