import { percent, type Round } from '../records/records-data';

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function teamRecord(wins: unknown, losses: unknown) {
  if (!isCount(wins) || !isCount(losses)) return null;

  const races = wins + losses;
  if (!races || !Number.isSafeInteger(races)) return null;

  return { wins, losses, races, rate: percent(wins, races), label: wins + 'W / ' + losses + 'L' };
}

export type TeamRecord = NonNullable<ReturnType<typeof teamRecord>>;

export function combinedRecord(items: readonly { record: TeamRecord | null }[]) {
  let wins = 0;
  let losses = 0;

  for (const { record } of items) {
    if (!record) continue;

    wins += record.wins;
    losses += record.losses;
  }

  return teamRecord(wins, losses);
}

export function meetingRecord(rounds: Round[]) {
  let wins = 0;
  let losses = 0;
  let first = 0;
  let second = 0;

  for (const round of rounds) {
    if (round.wins == null && round.losses == null && round.final != null) continue;
    if (!isCount(round.wins) || !isCount(round.losses)) return { record: null, fullEntry: false };

    wins += round.wins;
    losses += round.losses;

    if (round.round === 1) first += round.wins + round.losses;
    if (round.round === 2) second += round.wins + round.losses;
  }

  return {
    record: teamRecord(wins, losses),
    fullEntry: first === 40 && second === 40 && wins + losses <= 81
  };
}
