import type { ComparedRaces, ComparedTeam } from '../../simulator-repository';

/** Under this many seconds apart, a runner finished a room the same on both teams. */
const SAME_FINISH_SECONDS = 1e-6;

/** Whether the team won each room: one of its runners finished first. */
export function teamWins(team: ComparedTeam): boolean[] {
  const rooms = team.members[0]?.races.place.length ?? 0;

  return Array.from({ length: rooms }, (_, room) =>
    team.members.some((member) => member.races.place[room] === 1)
  );
}

/** The rooms each of the team's runners won, in the order the team lists them. */
export function memberWins(team: ComparedTeam): number[] {
  return team.members.map((member) => member.races.place.filter((place) => place === 1).length);
}

/** Rooms that changed hands between a team and the baseline; the rest went the same way for both. */
export interface RoomSwing {
  /** Rooms the team won that the baseline lost. */
  gained: number;
  /** Rooms the team lost that the baseline won. */
  lost: number;
}

export function roomSwing(wins: boolean[], baselineWins: boolean[]): RoomSwing {
  const swing: RoomSwing = { gained: 0, lost: 0 };
  const rooms = Math.min(wins.length, baselineWins.length);

  for (let room = 0; room < rooms; room++) {
    if (wins[room] === baselineWins[room]) continue;

    if (wins[room]) swing.gained++;
    else swing.lost++;
  }

  return swing;
}

/** How one runner finished against the same runner on the baseline team, over the rooms both raced. */
export interface RunnerLead {
  /** Seconds she finished earlier in every room her finish changed in; negative where she was later. */
  changed: number[];
  ahead: number;
  behind: number;
  rooms: number;
  /** Her average lead over every room, unchanged ones included. */
  mean: number;
}

export function runnerLead(races: ComparedRaces, baseline: ComparedRaces): RunnerLead {
  const rooms = Math.min(races.finish_time.length, baseline.finish_time.length);
  const changed: number[] = [];
  let ahead = 0,
    behind = 0,
    sum = 0;

  for (let room = 0; room < rooms; room++) {
    const lead = baseline.finish_time[room]! - races.finish_time[room]!;
    if (Math.abs(lead) <= SAME_FINISH_SECONDS) continue;

    changed.push(lead);
    sum += lead;
    if (lead > 0) ahead++;
    else behind++;
  }

  return { changed, ahead, behind, rooms, mean: rooms > 0 ? sum / rooms : 0 };
}

/**
 * HP she had over what a full spurt needs when her spurt was decided, in every room that reached the check:
 * negative where she was short of it.
 */
export function spareHp(races: ComparedRaces): number[] {
  const spare: number[] = [];

  for (let room = 0; room < races.check_hp.length; room++) {
    const held = races.check_hp[room],
      needed = races.need_hp[room];

    if (held === null || held === undefined || needed === null || needed === undefined) continue;

    spare.push(held - needed);
  }

  return spare;
}
