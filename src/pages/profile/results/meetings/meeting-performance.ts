import type { Round, Runner } from '../../records/records-data';
import { isFinishRank, type FinishPosition } from '../finish-position';
import { raceWinner, type Field, type RaceTrainer } from '../race-fields';

interface RunnerRecord {
  id: string;
  veteran?: number;
  card: number;
  starts: number;
  wins: number;
  podiums: number;
  placements: number;
  finish: FinishPosition | undefined;
}

export function recordedPerformance(fields: Field[]) {
  const starts = new Map<string, Omit<RunnerRecord, 'finish'> & { rankSum: number }>();
  const byRound = new Map<number, Map<number, number>>();
  const counted = new Set<string>();
  let races = 0;

  for (const race of fields) {
    const winner = raceWinner(race);
    if (!winner || (race.teamWon != null && race.teamWon !== winner.own)) continue;

    const own = race.entrants.filter((runner) => runner.own);
    if (!own.length || new Set(own.map((runner) => runner.card)).size !== own.length) continue;

    if (race.round != null) {
      const key = race.round + '/' + race.number;
      if (counted.has(key)) continue;

      counted.add(key);
      if (winner.own) {
        const wins = byRound.get(race.round) ?? new Map<number, number>();
        wins.set(winner.card, (wins.get(winner.card) ?? 0) + 1);
        byRound.set(race.round, wins);
      }
    }

    races++;
    for (const { card, veteran, rank } of own) {
      // An outfit can represent multiple veterans, so keep unidentified starts separate.
      const id = veteran == null ? 'card:' + card : 'veteran:' + veteran;
      const row = starts.get(id) ?? {
        id,
        veteran,
        card,
        starts: 0,
        wins: 0,
        podiums: 0,
        placements: 0,
        rankSum: 0
      };

      row.starts++;
      if (rank === 1) row.wins++;

      if (isFinishRank(rank)) {
        row.rankSum += rank;
        row.placements++;
        if (rank <= 3) row.podiums++;
      }

      starts.set(id, row);
    }
  }

  const runners = Array.from(starts.values(), ({ rankSum, ...row }): RunnerRecord => ({
    ...row,
    finish: row.placements
      ? { average: rankSum / row.placements, count: row.placements }
      : undefined
  }));
  runners.sort((a, b) => b.wins - a.wins || b.starts - a.starts);
  return { races, runners, byRound };
}

export function unsyncedRunners(
  recorded: RunnerRecord[],
  synced: readonly Runner[],
  runnerCard: (runner: Runner) => number | undefined
) {
  if (!synced.length) return recorded;

  const veterans = new Set(synced.map((runner) => runner.veteran));
  const cards = new Set(synced.map(runnerCard));

  return recorded.filter(({ veteran, card }) => {
    if (veteran != null) return !veterans.has(veteran);

    // Every synced outfit must be known to rule out counting these starts twice.
    return !cards.has(undefined) && !cards.has(card);
  });
}

export function leadingRunners(round: Round, wins?: ReadonlyMap<number, number>) {
  if (!wins?.size) return [];

  // A partial set of winning lineups can put the wrong runner in first place.
  const counted = [...wins.values()].reduce((total, value) => total + value, 0);
  if (counted !== round.wins) return [];

  const best = Math.max(...wins.values());
  return [...wins].filter(([, count]) => count === best).map(([card]) => ({ card, wins: best }));
}

export function opposingTrainers(races: Field[]) {
  const trainers = new Map<string, RaceTrainer & { matches: number[]; wins: number }>();
  for (const [index, race] of races.entries()) {
    if (!race.trainers || !race.entrants.some((runner) => runner.own)) continue;

    const winner = raceWinner(race);
    for (const trainer of race.trainers) {
      if (!race.entrants.some((runner) => runner.team === trainer.team && !runner.own)) continue;

      const record = trainers.get(trainer.id) ?? { ...trainer, matches: [], wins: 0 };
      record.name = trainer.name ?? record.name;
      record.hasProfile ||= trainer.hasProfile;
      record.matches.push(index);
      if (winner?.team === trainer.team) record.wins++;

      trainers.set(trainer.id, record);
    }
  }

  return [...trainers.values()].sort(
    (a, b) => b.matches.length - a.matches.length || b.wins - a.wins
  );
}
