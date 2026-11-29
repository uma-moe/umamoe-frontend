import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import { statKeys } from '../../analysis-view';

export const ALL_UPLOADED_TEAMS = 'all';

export type PlayerDetection =
  | { kind: 'explicit' }
  | { kind: 'viewer'; viewerId: number; trainerName?: string; races: number }
  | { kind: 'team-slot' }
  | { kind: 'single-team' }
  | { kind: 'none' };

export interface FocusedTeamOption {
  id: string;
  key: string;
  trainer: string;
  viewerId?: number;
  isPlayer: boolean;
  members: RaceRunner[];
  races: number[];
  wins: number;
  podiums: number;
  /** Races won by each member, aligned with `members`. */
  memberWins: number[];
  hasTeamIdOne: boolean;
}

export interface SessionTeamContext {
  detection: PlayerDetection;
  captures: ParsedRaceCapture[];
  teams: FocusedTeamOption[];
  playerTeams: FocusedTeamOption[];
  otherTeams: FocusedTeamOption[];
  defaultSelection: string;
}

export interface FocusedRace {
  /** Index into the session's `captures` array. */
  raceIndex: number;
  /** Capture with `isPlayer` reflecting the active team scope. */
  capture: ParsedRaceCapture;
  focusedRunners: RaceRunner[];
}

export interface TeamFocusScope {
  selectionId: string;
  label: string;
  isAllTeams: boolean;
  isPlayerFocus: boolean;
  team?: FocusedTeamOption;
  /** Every race in the active scope, carrying its original session index and scoped `isPlayer` flags. */
  races: FocusedRace[];
  /** Races where at least one focused/player runner appeared. */
  playerRaces: FocusedRace[];
  /** Convenience array of scoped captures aligned with `races`. */
  captures: ParsedRaceCapture[];
  wins: number;
  podiums: number;
  neutralUmaWinRate: number;
  neutralTop3Rate: number;
  neutralTeamWinRate?: number;
}

function positiveInteger(value: unknown): number | undefined {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

export function runnerViewerId(runner: RaceRunner): number | undefined {
  return positiveInteger(runner.raw.viewer_id ?? runner.raw.viewerId);
}

export function runnerTeamId(runner: RaceRunner): number | undefined {
  return positiveInteger(runner.raw.team_id ?? runner.raw.teamId);
}

/** Identifies one distinct Uma build by card, running style, base stats and learned skills. */
export function umaBuildKey(runner: RaceRunner): string {
  const identity = runner.cardId ?? runner.charaId ?? runner.name;
  const style = runner.result?.runningStyle ?? Number(runner.raw.runningStyle ?? 0);
  const stats = statKeys.map((key) => runner.stats[key] ?? 0).join('.');
  const skills = [...runner.skillIds].sort((a, b) => a - b).join('.');

  return `${identity}:${style}:${stats}:${skills}`;
}

function memberOrder(left: RaceRunner, right: RaceRunner): number {
  const styleDiff = (left.result?.runningStyle ?? 99) - (right.result?.runningStyle ?? 99);
  if (styleDiff !== 0) return styleDiff;

  return umaBuildKey(left).localeCompare(umaBuildKey(right));
}

function teamOptionKey(members: RaceRunner[]): string {
  const viewerId = members.map(runnerViewerId).find((value) => value !== undefined);
  const owner = viewerId !== undefined ? `v:${viewerId}` : `t:${members[0]?.trainerName ?? ''}`;
  const roster = members.map(umaBuildKey).sort().join('|');

  return `${owner}::${roster}`;
}

/**
 * Infers the player's `viewer_id` when captures omit `player_team_member_array`.
 * Requires appearing in at least two races and strictly more races than any other trainer.
 */
export function inferDominantViewerId(
  captures: ParsedRaceCapture[]
): { viewerId: number; trainerName?: string; races: number } | undefined {
  const counts = new Map<number, { races: number; trainerName?: string }>();

  for (const capture of captures) {
    const seenInRace = new Set<number>();

    for (const runner of capture.runners) {
      const viewerId = runnerViewerId(runner);
      if (viewerId === undefined || seenInRace.has(viewerId)) continue;

      seenInRace.add(viewerId);
      const current = counts.get(viewerId);
      if (current) {
        current.races += 1;
        if (!current.trainerName && runner.trainerName) current.trainerName = runner.trainerName;
      } else {
        counts.set(viewerId, { races: 1, trainerName: runner.trainerName });
      }
    }
  }

  const ranked = [...counts.entries()].sort((left, right) => right[1].races - left[1].races);
  const top = ranked[0];
  if (!top || top[1].races < 2) return undefined;

  const second = ranked[1];
  if (second && second[1].races === top[1].races) return undefined;

  return { viewerId: top[0], trainerName: top[1].trainerName, races: top[1].races };
}

function explicitPlayerViewerId(captures: ParsedRaceCapture[]): number | undefined {
  for (const capture of captures) {
    for (const runner of capture.runners) {
      if (!runner.isPlayer) continue;
      const viewerId = runnerViewerId(runner);
      if (viewerId !== undefined) return viewerId;
    }
  }

  return undefined;
}

function hasTeamSlotOne(captures: ParsedRaceCapture[]): boolean {
  return captures.some((capture) => capture.runners.some((runner) => runnerTeamId(runner) === 1));
}

function resolveCapturesWithPlayer(captures: ParsedRaceCapture[]): {
  detection: PlayerDetection;
  resolved: ParsedRaceCapture[];
} {
  const hasExplicit = captures.some((capture) => capture.runners.some((runner) => runner.isPlayer));
  const inferred = inferDominantViewerId(captures);

  if (hasExplicit) {
    const fillViewerId = explicitPlayerViewerId(captures) ?? inferred?.viewerId;
    const resolved =
      fillViewerId === undefined
        ? captures
        : captures.map((capture) => {
            if (capture.runners.some((runner) => runner.isPlayer)) return capture;
            if (!capture.runners.some((runner) => runnerViewerId(runner) === fillViewerId))
              return capture;

            return {
              ...capture,
              runners: capture.runners.map((runner) =>
                runnerViewerId(runner) === fillViewerId ? { ...runner, isPlayer: true } : runner
              )
            };
          });

    return { detection: { kind: 'explicit' }, resolved };
  }

  if (inferred) {
    const resolved = captures.map((capture) => {
      if (!capture.runners.some((runner) => runnerViewerId(runner) === inferred.viewerId)) {
        return capture;
      }

      return {
        ...capture,
        runners: capture.runners.map((runner) =>
          runnerViewerId(runner) === inferred.viewerId ? { ...runner, isPlayer: true } : runner
        )
      };
    });

    return { detection: { kind: 'viewer', ...inferred }, resolved };
  }

  // Fallback for mixed CM API captures without player_team_member_array or a repeating viewer_id:
  // the game seats the recording player's team in team_id = 1.
  if (hasTeamSlotOne(captures)) {
    const resolved = captures.map((capture) => {
      if (!capture.runners.some((runner) => runnerTeamId(runner) === 1)) return capture;

      return {
        ...capture,
        runners: capture.runners.map((runner) =>
          runnerTeamId(runner) === 1 ? { ...runner, isPlayer: true } : runner
        )
      };
    });

    return { detection: { kind: 'team-slot' }, resolved };
  }

  // Solo or single-team captures without team metadata have only one side to analyze.
  if (
    captures.length > 0 &&
    captures.every((capture) => capture.runners.length > 0 && raceTeams(capture).length === 1)
  ) {
    const resolved = captures.map((capture) => ({
      ...capture,
      runners: capture.runners.map((runner) => ({ ...runner, isPlayer: true }))
    }));

    return { detection: { kind: 'single-team' }, resolved };
  }

  return { detection: { kind: 'none' }, resolved: captures };
}

/** Splits one race into its constituent teams (by team_id, viewer_id, explicit player flag, or trainer). */
export function raceTeams(capture: ParsedRaceCapture): RaceRunner[][] {
  if (capture.runners.length === 0) return [];

  const byTeamId = new Map<number, RaceRunner[]>();
  for (const runner of capture.runners) {
    const teamId = runnerTeamId(runner);
    if (teamId !== undefined) byTeamId.set(teamId, [...(byTeamId.get(teamId) ?? []), runner]);
  }

  if (byTeamId.size > 0) return [...byTeamId.values()];

  const byViewerId = new Map<number, RaceRunner[]>();
  for (const runner of capture.runners) {
    const viewerId = runnerViewerId(runner);
    if (viewerId !== undefined) {
      byViewerId.set(viewerId, [...(byViewerId.get(viewerId) ?? []), runner]);
    }
  }

  if (byViewerId.size > 0) return [...byViewerId.values()];

  const playerRunners = capture.runners.filter((runner) => runner.isPlayer);
  if (playerRunners.length > 0) {
    const others = capture.runners.filter((runner) => !runner.isPlayer);
    return others.length > 0 ? [playerRunners, others] : [playerRunners];
  }

  const byTrainer = new Map<string, RaceRunner[]>();
  for (const runner of capture.runners) {
    const trainer = runner.trainerName?.trim();
    if (trainer) byTrainer.set(trainer, [...(byTrainer.get(trainer) ?? []), runner]);
  }

  if (byTrainer.size > 0) return [...byTrainer.values()];

  return [capture.runners];
}

export function buildSessionTeamContext(captures: ParsedRaceCapture[]): SessionTeamContext {
  const { detection, resolved } = resolveCapturesWithPlayer(captures);
  const byKey = new Map<string, FocusedTeamOption>();

  resolved.forEach((capture, raceIndex) => {
    for (const group of raceTeams(capture)) {
      const ordered = [...group].sort(memberOrder);
      const key = teamOptionKey(ordered);
      const isPlayer = ordered.some((runner) => runner.isPlayer);
      const viewerId = ordered.map(runnerViewerId).find((value) => value !== undefined);
      const hasTeamIdOne = ordered.some((runner) => runnerTeamId(runner) === 1);
      const trainer =
        ordered.find((runner) => runner.trainerName)?.trainerName ??
        (isPlayer ? 'Your team' : 'Team ' + (runnerTeamId(ordered[0]!) ?? byKey.size + 1));

      const team = byKey.get(key) ?? {
        id: 'team:' + key,
        key,
        trainer,
        viewerId,
        isPlayer,
        members: ordered,
        races: [],
        wins: 0,
        podiums: 0,
        memberWins: ordered.map(() => 0),
        hasTeamIdOne
      };

      team.isPlayer = team.isPlayer || isPlayer;
      team.hasTeamIdOne = team.hasTeamIdOne || hasTeamIdOne;
      team.races.push(raceIndex);

      const finishes = ordered
        .map((runner) => runner.result?.finishOrder)
        .filter((order): order is number => order !== undefined);
      const best = finishes.length > 0 ? Math.min(...finishes) : undefined;

      if (best !== undefined && best <= 3) team.podiums += 1;

      const winner = ordered.find((runner) => runner.result?.finishOrder === 1);
      if (winner) {
        team.wins += 1;
        const winnerBuild = umaBuildKey(winner);
        const memberIndex = team.members.findIndex((member) => umaBuildKey(member) === winnerBuild);
        if (memberIndex >= 0) {
          team.memberWins[memberIndex] = (team.memberWins[memberIndex] ?? 0) + 1;
        }
      }

      byKey.set(key, team);
    }
  });

  const compareTeams = (left: FocusedTeamOption, right: FocusedTeamOption) =>
    Number(right.isPlayer) - Number(left.isPlayer) ||
    right.races.length - left.races.length ||
    Number(right.hasTeamIdOne) - Number(left.hasTeamIdOne) ||
    right.wins - left.wins ||
    left.trainer.localeCompare(right.trainer);

  const teams = [...byKey.values()].sort(compareTeams);
  const playerTeams = teams.filter((team) => team.isPlayer);
  const otherTeams = teams.filter((team) => !team.isPlayer);

  return {
    detection,
    captures: resolved,
    teams,
    playerTeams,
    otherTeams,
    defaultSelection: ALL_UPLOADED_TEAMS
  };
}

/** Resolves the active team filter to the races and focused runners across every session tab. */
export function scopeToTeamFocus(context: SessionTeamContext, selectedId: string): TeamFocusScope {
  const selectedTeam =
    selectedId === ALL_UPLOADED_TEAMS
      ? undefined
      : context.teams.find((team) => team.id === selectedId);
  const effectiveId = selectedTeam ? selectedTeam.id : ALL_UPLOADED_TEAMS;
  const isAllTeams = effectiveId === ALL_UPLOADED_TEAMS;

  const races: FocusedRace[] = [];

  if (isAllTeams) {
    context.captures.forEach((capture, raceIndex) => {
      const focusedRunners = capture.runners.filter((runner) => runner.isPlayer);
      races.push({ raceIndex, capture, focusedRunners });
    });
  } else if (selectedTeam) {
    const raceSet = new Set(selectedTeam.races);
    context.captures.forEach((capture, raceIndex) => {
      if (!raceSet.has(raceIndex)) return;

      const matching = raceTeams(capture).find(
        (group) => teamOptionKey([...group].sort(memberOrder)) === selectedTeam.key
      );
      if (!matching || matching.length === 0) return;

      const focusedIndices = new Set(matching.map((runner) => runner.index));
      const scopedCapture: ParsedRaceCapture = {
        ...capture,
        runners: capture.runners.map((runner) => ({
          ...runner,
          isPlayer: focusedIndices.has(runner.index)
        }))
      };
      const focusedRunners = scopedCapture.runners
        .filter((runner) => runner.isPlayer)
        .sort(memberOrder);

      races.push({ raceIndex, capture: scopedCapture, focusedRunners });
    });
  }

  const playerRaces = races.filter((race) => race.focusedRunners.length > 0);
  let wins = 0;
  let podiums = 0;
  let totalRunners = 0;
  let totalTeams = 0;

  for (const race of playerRaces) {
    totalRunners += race.capture.runners.length;
    totalTeams += raceTeams(race.capture).length;

    const finishes = race.focusedRunners
      .map((runner) => runner.result?.finishOrder)
      .filter((order): order is number => order !== undefined);
    const best = finishes.length > 0 ? Math.min(...finishes) : undefined;

    if (best === 1) wins += 1;
    if (best !== undefined && best <= 3) podiums += 1;
  }

  const neutralUmaWinRate = totalRunners > 0 ? (playerRaces.length / totalRunners) * 100 : 0;
  const neutralTop3Rate = Math.min(100, neutralUmaWinRate * 3);
  const neutralTeamWinRate =
    totalTeams > 0 && totalTeams > playerRaces.length
      ? (playerRaces.length / totalTeams) * 100
      : undefined;

  const label = isAllTeams ? 'All uploaded teams' : (selectedTeam?.trainer ?? 'Selected team');

  return {
    selectionId: effectiveId,
    label,
    isAllTeams,
    isPlayerFocus: isAllTeams ? context.playerTeams.length > 0 : Boolean(selectedTeam?.isPlayer),
    team: selectedTeam,
    races,
    playerRaces,
    captures: races.map((race) => race.capture),
    wins,
    podiums,
    neutralUmaWinRate,
    neutralTop3Rate,
    neutralTeamWinRate
  };
}
