import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import { fields } from '../../records/records-data';

interface RecordedFinish {
  rank: number;
  card: number;
  winner: number;
}

function numericId(value: unknown) {
  const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof id === 'number' && Number.isSafeInteger(id) && id >= 0 ? id : undefined;
}

function trainerId({ raw }: RaceRunner) {
  const viewer = numericId(raw.viewer_id ?? raw.viewerId);
  const trainer = numericId(raw.trainer_id ?? raw.trainerId);
  if (viewer && trainer && viewer !== trainer) return null;

  // A borrowed runner can have a different original owner.
  if (viewer) return viewer;
  if (trainer) return trainer;

  const owner = numericId(raw.owner_viewer_id ?? raw.ownerViewerId);
  return owner === 0 ? undefined : owner;
}

function playerGates(capture: ParsedRaceCapture) {
  const original = capture.original;
  const data = fields(original?.data) ? original.data : original;
  const gates = data?.own_gates ?? original?.own_gates;
  if (gates == null) return new Set<number>();
  if (!Array.isArray(gates) || gates.length !== 3) return undefined;

  const unique = new Set<number>();
  for (const value of gates) {
    const gate = numericId(value);
    if (!gate || gate > 9 || unique.has(gate)) return undefined;

    unique.add(gate);
  }

  return unique;
}

function playerRunners(capture: ParsedRaceCapture, accountId: string) {
  const gates = playerGates(capture);
  if (!gates) return undefined;

  const teams = new Map<number, RaceRunner[]>();
  const identified = new Set<RaceRunner>();
  const opponents = new Set<RaceRunner>();

  for (const runner of capture.runners) {
    const { raw } = runner;
    const id = trainerId(runner);
    if (id === null) return undefined;

    const gate = runner.index + 1;
    const frame = raw.frame_order ?? raw.frameOrder;
    if (frame != null && numericId(frame) !== gate) return undefined;

    const self = raw.is_self ?? raw.isSelf;
    if (id != null && String(id) !== accountId) opponents.add(runner);
    if (self === false) opponents.add(runner);

    if (gates.size && !gates.has(gate)) opponents.add(runner);

    const marked = runner.isPlayer || self === true || gates.has(gate);
    if (marked || String(id) === accountId) {
      identified.add(runner);
    }

    const value = raw.team_id ?? raw.teamId;
    if (value == null) continue;

    const team = numericId(value);
    if (team == null) return undefined;

    const members = teams.get(team) ?? [];
    members.push(runner);
    teams.set(team, members);
  }

  if (!identified.size) return undefined;

  let own = [...identified];
  if (teams.size) {
    const groups = [...teams.values()];
    if (groups.length !== 3 || groups.some((group) => group.length !== 3)) return undefined;

    const [match, conflict] = groups.filter((group) =>
      group.some((runner) => identified.has(runner))
    );
    if (!match || conflict) return undefined;

    own = match;
  }

  if (own.length !== 3 || own.some((runner) => opponents.has(runner))) return undefined;

  return own;
}

export function recordedFinish(
  capture: ParsedRaceCapture,
  accountId: string
): RecordedFinish | undefined {
  if (capture.detailed || capture.teamTrial || capture.runners.length !== 9) return undefined;
  if (!/^[1-9]\d*$/.test(accountId)) return undefined;

  const own = playerRunners(capture, accountId);
  if (!own) return undefined;

  const places = new Set<number>();
  let best: { rank: number; card: number } | undefined;
  let winner: number | undefined;

  for (const runner of capture.runners) {
    const rank = runner.result?.finishOrder;
    if (!rank || !Number.isInteger(rank) || rank < 1 || rank > 9 || places.has(rank))
      return undefined;

    const card = runner.cardId;
    if (!card || !Number.isSafeInteger(card) || card < 1) return undefined;

    places.add(rank);
    if (rank === 1) winner = card;
    if (own.includes(runner) && (!best || rank < best.rank)) best = { rank, card };
  }

  return best && winner != null ? { ...best, winner } : undefined;
}
