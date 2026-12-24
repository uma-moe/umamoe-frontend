import { replayLobby } from '../../../collection/replays/public-replays';
import type { ReplayListEntry } from '../../../collection/replays/replay-summary';
import { raceWinner, type Field } from '../../race-fields';
import type { MeetingResult } from '../../results';
import type { LobbyOutcome } from '../win-rates';

export function separateFinalReplay(
  rows: ReplayListEntry[],
  outcomes: LobbyOutcome[]
): {
  overview?: ReplayListEntry;
  additional: ReplayListEntry[];
} {
  // A verified lineup or a private result has already been handled by linkMeetingReplays.
  if (outcomes.some((row) => row.round === 3)) return { additional: rows };

  const [overview, duplicate] = rows.filter((row) => replayLobby(row).round === 3);
  if (!overview?.share_id || duplicate) return { additional: rows };

  return { overview, additional: rows.filter((row) => row !== overview) };
}

function wonByLineup(field?: Field) {
  if (!field?.entrants.some((entry) => entry.own)) return undefined;

  return raceWinner(field)?.own;
}

export function meetingFinal({
  meeting,
  outcomes,
  overview
}: {
  meeting: MeetingResult;
  outcomes: LobbyOutcome[];
  overview?: ReplayListEntry;
}) {
  const round = meeting.rounds.find((row) => row.round === 3);
  const outcome = outcomes.find((row) => row.round === 3 && row.meeting === meeting.id);
  const visible = outcome?.detailsVisible !== false;
  const field = visible ? meeting.fields.find((race) => race.round === 3) : undefined;
  const recording = visible && overview?.cm_id === meeting.id ? overview : undefined;
  const place = round?.final != null && round.final > 0 ? round.final : undefined;
  const recordedWin = round?.wins === 1 && round.losses === 0;
  const recordedLoss = round?.wins === 0 && round.losses === 1;
  const won =
    recordedWin || recordedLoss
      ? recordedWin
      : (outcome?.won ?? field?.teamWon ?? wonByLineup(field));

  const recorded =
    recording || field?.replay || field?.entrants.some((runner) => runner.rank != null);
  if (place == null && won == null && !recorded) return undefined;

  return {
    place,
    won,
    group: round?.group,
    date: round?.date || recording?.recorded_at,
    field,
    recording
  };
}

export type MeetingFinalResult = NonNullable<ReturnType<typeof meetingFinal>>;
