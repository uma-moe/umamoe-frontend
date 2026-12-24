import { replayLobby } from '../../collection/replays/public-replays';
import type { ReplayListEntry } from '../../collection/replays/replay-summary';
import { fields } from '../../records/records-data';
import { readMeetingFields, trainersForLineup, type Field } from '../race-fields';
import type { LobbyOutcome } from './win-rates';

function recordedField(row: ReplayListEntry): Field | undefined {
  const { round, race } = replayLobby(row);
  const overview = row.summary.overview;
  if (!round || !race || !row.share_id || !row.cm_id || !fields(overview)) return;

  const runners = overview.runners;
  if (!Array.isArray(runners) || runners.length !== 9 || !runners.every(fields)) return;

  const trainers = Array.isArray(overview.trainers) ? overview.trainers.filter(fields) : [];
  const members = runners.map((runner) => {
    const [trainer, duplicate] = trainers.filter(
      (entry) =>
        entry.team_id === runner.team_id &&
        Array.isArray(entry.gates) &&
        entry.gates.includes(runner.frame_order)
    );
    if (!trainer || duplicate) return runner;

    return {
      ...runner,
      trainer_id: trainer.trainer_id,
      trainer_name: trainer.trainer_name,
      has_profile: trainer.has_profile
    };
  });

  const [field] = readMeetingFields(
    [{ round_no: round, race_num: race, runners: members }],
    row.account_id
  );
  if (
    !field ||
    field.entrants.length !== 9 ||
    field.entrants.filter((runner) => runner.own).length !== 3
  )
    return;
  const gates = new Set(field.entrants.map((runner) => runner.gate));
  if (gates.size !== 9 || field.entrants.some((runner) => runner.gate == null || runner.gate > 9))
    return;
  const teams = new Set(field.entrants.map((runner) => runner.team));
  if (teams.size !== 3) return;
  for (const team of teams) {
    if (field.entrants.filter((runner) => runner.team === team).length !== 3) return;
  }

  field.replay = { meeting: row.cm_id, round, race, shareId: row.share_id };
  return field;
}

function sharedField(outcome: LobbyOutcome, row: ReplayListEntry) {
  const recorded = recordedField(row);
  const simulated = outcome.field;
  if (!recorded || !simulated) return simulated ?? recorded;

  // Gate and card identify a runner even when a capture uses different team numbering.
  const entrants = recorded.entrants.map((entry) => {
    const match = simulated.entrants.find(
      (runner) => runner.gate === entry.gate && runner.card === entry.card
    );
    if (!match || match.own !== entry.own) return null;

    return { ...match, ...entry, rank: entry.rank ?? match.rank };
  });

  if (entrants.some((entry) => !entry)) return undefined;

  return {
    ...recorded,
    entrants: entrants.filter((entry) => entry !== null),
    trainers: trainersForLineup(recorded, simulated)
  };
}

export function linkMeetingReplays(outcomes: LobbyOutcome[], rows: ReplayListEntry[]) {
  const recordings: Field[] = [];
  if (!rows.length) return { outcomes, additional: rows, recordings };

  const remaining = new Set(rows);
  const links = rows.map((row) => ({ row, ...replayLobby(row) }));
  const linked = outcomes.map((outcome) => {
    const matches = links.filter(({ row, round, race }) => {
      if (row.cm_id !== outcome.meeting) return false;
      if (outcome.shareId) return row.share_id === outcome.shareId;

      return round === outcome.round && race === outcome.race;
    });

    if (!outcome.detailsVisible) {
      for (const match of matches) remaining.delete(match.row);
      return outcome;
    }

    const [match, duplicate] = matches;
    if (!match?.row.share_id || duplicate) return outcome;

    const field = sharedField(outcome, match.row);
    if (!field && !outcome.shareId) return outcome;

    remaining.delete(match.row);
    return { ...outcome, field: field ?? outcome.field, shareId: match.row.share_id };
  });

  for (const { row, round, race } of links) {
    if (!remaining.has(row) || !round || !race) continue;
    if (
      outcomes.some(
        (entry) => entry.meeting === row.cm_id && entry.round === round && entry.race === race
      )
    )
      continue;
    if (
      links.some(
        (other) =>
          other.row !== row &&
          other.row.cm_id === row.cm_id &&
          other.round === round &&
          other.race === race
      )
    )
      continue;

    const field = recordedField(row);
    if (!field) continue;

    recordings.push(field);
    remaining.delete(row);
  }

  return { outcomes: linked, additional: Array.from(remaining), recordings };
}
