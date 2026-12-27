import { courseLabel } from '@/lib/game-data/profile/profile-catalog';
import type { RaceReplayRow } from '@/pages/companion/companion-repository';
import { fields } from '../../records/records-data';
import { readFields, type Entrant } from '../../results/race-fields';
import type { LobbyOutcome } from '../../results/meetings/win-rates';
import { replaySourceName } from './replay-sources';

type ReplayMetadata = Pick<
  RaceReplayRow,
  'account_id' | 'cm_id' | 'race_kind' | 'summary' | 'replay_id'
>;

export type ReplayListEntry = ReplayMetadata &
  Pick<RaceReplayRow, 'recorded_at' | 'race_id' | 'verification' | 'verification_reason'> &
  (
    | (Pick<RaceReplayRow, 'visibility' | 'share_id'> & { storage?: 'cloud' | 'both' })
    | { storage: 'local'; visibility: null; share_id: null }
  );

function integer(value: unknown, min = 1, max = Number.MAX_SAFE_INTEGER) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
    ? value
    : undefined;
}

function readOverview(row: ReplayMetadata) {
  const summary = fields(row.summary) ? row.summary : {};
  const data = fields(summary.overview) ? summary.overview : summary;
  return {
    summary,
    data,
    course: integer(data.course_id ?? summary.course_id),
    instance: integer(data.race_instance_id ?? summary.race_instance_id),
    distance: integer(data.distance ?? summary.distance)
  };
}

export async function replayCourses(rows: ReplayMetadata[]) {
  const labels = new Map<string, string>();
  const entries = rows.map((row) => ({ id: row.replay_id, ...readOverview(row) }));
  if (!entries.some((entry) => entry.course || entry.instance)) return labels;

  const { loadReplayCourses, resolveRaceCourseIds } =
    await import('@/pages/competitive/race-analysis/replay/replay-course');
  const [data, byInstance] = await Promise.all([
    loadReplayCourses(),
    resolveRaceCourseIds(entries.filter((entry) => !entry.course).map((entry) => entry.instance))
  ]);

  for (const entry of entries) {
    const id = entry.course ?? (entry.instance && byInstance.get(entry.instance));
    const course = id && data.courses[id];
    if (!course) continue;

    labels.set(
      entry.id,
      courseLabel({
        venue: data.names[course.raceTrackId] ?? null,
        distance: course.distance,
        ground: course.surface
      })
    );
  }

  return labels;
}

interface ReplayRunner {
  card: number;
  rank?: number;
}

function recordedLineup(cards: unknown, ranks: unknown, limit: number): ReplayRunner[] {
  if (!Array.isArray(cards)) return [];

  const places = Array.isArray(ranks) && ranks.length === cards.length ? ranks : [];
  const runners: ReplayRunner[] = [];
  for (const [index, raw] of cards.slice(0, limit).entries()) {
    const card = integer(raw);
    if (card == null) continue;

    const rank = integer(places[index], 2, 18);
    runners.push({ card, rank });
  }

  return runners;
}

function fieldLineup(
  entrants: Entrant[],
  winner: number | undefined,
  limit: number
): ReplayRunner[] {
  const first =
    entrants.find((runner) => runner.rank === 1 && runner.card === winner) ??
    entrants.find((runner) => runner.rank == null && runner.card === winner);

  return entrants
    .filter((runner) => runner !== first)
    .sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER))
    .slice(0, limit)
    .map(({ card, rank }) => ({ card, rank: integer(rank, 2, 18) }));
}

function ownerFinish(data: Record<string, unknown>, entrants: Entrant[], lineup: ReplayRunner[]) {
  const rank = integer(data.best_rank, 1, integer(data.runner_count, 1, 18) ?? 18);
  if (rank != null) {
    const card = integer(data.best_card_id);
    if (card != null) return { rank, card };

    const [match, duplicate] = lineup.filter((runner) => runner.rank === rank);
    return { rank, card: duplicate ? undefined : match?.card };
  }

  let best: { rank: number; card: number } | undefined;
  let incomplete = false;
  for (const runner of entrants) {
    if (!runner.own) continue;
    if (runner.rank == null) {
      incomplete = true;
      continue;
    }

    if (runner.rank === 1) return { rank: 1, card: runner.card };
    if (!best || runner.rank < best.rank) best = { rank: runner.rank, card: runner.card };
  }

  return incomplete ? undefined : best;
}

interface SummaryInput {
  cupView?: boolean;
  row: ReplayMetadata;
  outcomes: ReadonlyMap<string, LobbyOutcome>;
}

export function replaySummary({ row, outcomes, cupView = false }: SummaryInput) {
  const source = replaySourceName(row.race_kind);
  const { summary, data, distance } = readOverview(row);
  const recordedMeeting = integer(row.cm_id) ?? integer(summary.cm_id);
  const linked = source.value === 'cm' ? outcomes.get(row.replay_id) : undefined;
  const outcome =
    recordedMeeting == null || linked?.meeting === recordedMeeting ? linked : undefined;
  const entrants =
    outcome?.field?.entrants ?? readFields([summary], row.account_id)[0]?.entrants ?? [];
  const [first, duplicate] = entrants.filter((runner) => runner.rank === 1);
  const winner =
    integer(data.winner_card_id ?? summary.winner_card_id) ?? (duplicate ? undefined : first?.card);
  const bundle = source.value === 'team_trials' && data.rounds !== 1;
  const fieldSize = winner == null ? 9 : 8;
  const limit = cupView ? fieldSize : 5;
  let lineup = recordedLineup(data.lineup_card_ids, bundle ? undefined : data.lineup_ranks, limit);
  if (!bundle) {
    if (!lineup.length) lineup = fieldLineup(entrants, winner, limit);
    if (winner != null) lineup.unshift({ card: winner, rank: 1 });
  }

  return {
    meetingId: recordedMeeting ?? outcome?.meeting,
    distance: distance ? distance.toLocaleString('en-US') + ' m' : '',
    lineup,
    ownerBest: bundle ? undefined : ownerFinish(data, entrants, lineup),
    winner: bundle ? undefined : winner,
    averageFinishMs: bundle ? undefined : integer(data.average_finish_ms, 1, 0xffffffff),
    runners: entrants.map((runner) => runner.card)
  };
}
