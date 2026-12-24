import { trainerDisplayName } from '@/lib/profile/trainer-name';
export interface TeamTrialScore {
  rawScoreId: number;
  count: number;
  score: number;
  bonuses: { bonusId: number; score: number }[];
}

export type TeamTrialDateSource = 'capture' | 'assumed';

export interface TeamTrialRace {
  round: number;
  distanceType?: number;
  surface?: 'Turf' | 'Dirt';
  teamTotalScore?: number;
  winType?: number;
  supportCardBonus?: number;
  selfEvaluate?: number;
  opponentEvaluate?: number;
  teamScores: TeamTrialScore[];
  matchKey?: string;
  matchDate?: string;
  dateSource?: TeamTrialDateSource;
  lastModified?: number;
  opponent?: string;
  scenarioDecoded?: boolean;
  unmatchedTeam?: boolean;
}

export const TEAM_TRIALS_RACE_TYPE = 'TeamStadium';
export const TT_FILENAME_RE = /^TT-(\d{8})_\d{6}_\d{3}$/;
const DIRT_DISTANCE_TYPE = 5;
const MY_TEAM_ID = 1;

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : {};
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function finiteNumber(value: unknown): number | undefined {
  const number = Number(value);
  return value !== null && value !== undefined && Number.isFinite(number) ? number : undefined;
}

function trimmedText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function resolveTeamTrialMatchDate(
  fileName: string,
  lastModified?: number
): { date: string; source: TeamTrialDateSource } | undefined {
  const stem = fileName.replace(/\.(?:json(?:\.gz)?|gz)$/i, '');
  const match = TT_FILENAME_RE.exec(stem);
  if (match) {
    const raw = match[1]!;
    return {
      date: `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`,
      source: 'capture'
    };
  }
  if (lastModified !== undefined && Number.isFinite(lastModified)) {
    return {
      date: new Date(lastModified).toISOString().slice(0, 10),
      source: 'assumed'
    };
  }
  return undefined;
}

export function isTeamTrialCapture(value: unknown): boolean {
  const input = record(value);
  const data = Object.keys(record(input.data)).length ? record(input.data) : input;

  return Array.isArray(data.race_start_params_array) && Array.isArray(data.race_result_array);
}

function teamTrialData(value: unknown): JsonRecord {
  const input = record(value);
  return Object.keys(record(input.data)).length ? record(input.data) : input;
}

export function teamTrialScores(value: unknown): TeamTrialScore[] {
  return array(value).flatMap((item): TeamTrialScore[] => {
    const entry = record(item);
    const rawScoreId = finiteNumber(entry.raw_score_id);
    const score = finiteNumber(entry.score);
    if (rawScoreId === undefined || score === undefined) return [];

    const bonuses = array(entry.bonus_array).flatMap((bonusItem) => {
      const bonus = record(bonusItem);
      const bonusId = finiteNumber(bonus.score_bonus_id);
      const bonusScore = finiteNumber(bonus.bonus_score);

      return bonusId === undefined || bonusScore === undefined
        ? []
        : [{ bonusId, score: bonusScore }];
    });

    return [{ rawScoreId, count: finiteNumber(entry.num) ?? 1, score, bonuses }];
  });
}

export function teamTrialRunnerKey(runner: JsonRecord): string {
  return String(runner.viewer_id ?? 0) + ':' + String(runner.trained_chara_id ?? '');
}

export function teamTrialTeamRunnerKey(runner: JsonRecord): string {
  return String(runner.team_id ?? 0) + ':' + String(runner.trained_chara_id ?? '');
}

export interface TeamTrialRaceInput {
  input: JsonRecord;
  race: TeamTrialRace;
  runnerScores: Map<string, TeamTrialScore[]>;
  runnerScoresByTeam: Map<string, TeamTrialScore[]>;
  runnerFinishOrders: Map<string, number>;
}

export function teamTrialRaceInputs(
  value: unknown,
  meta?: { fileName?: string; lastModified?: number }
): TeamTrialRaceInput[] {
  const data = teamTrialData(value);
  const starts = array(data.race_start_params_array);
  const results = array(data.race_result_array);
  const count = Math.min(starts.length, results.length);
  const firstHorses = array(record(starts[0]).race_horse_data_array).map(record);
  const opponentHorse = firstHorses.find((horse) => {
    const teamId = finiteNumber(horse.team_id);
    return teamId !== undefined && teamId !== 0 && teamId !== MY_TEAM_ID;
  });
  const opponent = trainerDisplayName(
    trimmedText(opponentHorse?.trainer_name),
    finiteNumber(opponentHorse?.viewer_id),
    'Unknown opponent'
  );
  const myHorses = firstHorses.filter((horse) => finiteNumber(horse.team_id) === MY_TEAM_ID);
  const myViewerIds = new Set(
    myHorses.map((horse) => horse.viewer_id).filter((id) => id !== undefined && id !== null)
  );
  const unmatchedTeam =
    firstHorses.length > 0 &&
    (myHorses.length === 0 || (myViewerIds.size > 0 && myViewerIds.size !== 1));
  const resolvedDate =
    meta?.fileName !== undefined
      ? resolveTeamTrialMatchDate(meta.fileName, meta.lastModified)
      : undefined;
  const supportCardBonus = finiteNumber(data.support_card_bonus ?? data.supportCardBonus);

  return Array.from({ length: count }, (_, index) => {
    const start = record(starts[index]);
    const result = record(results[index]);
    const runnerScores = new Map<string, TeamTrialScore[]>();
    const runnerScoresByTeam = new Map<string, TeamTrialScore[]>();
    const runnerFinishOrders = new Map<string, number>();

    for (const item of array(result.chara_result_array)) {
      const charaResult = record(item);
      const scores = teamTrialScores(charaResult.score_array);
      const hasViewerId = charaResult.viewer_id !== undefined && charaResult.viewer_id !== null;
      const key = teamTrialRunnerKey(charaResult);
      const teamKey = teamTrialTeamRunnerKey(charaResult);
      const finishOrder = finiteNumber(charaResult.finish_order);
      if (finishOrder !== undefined && finishOrder > 0) {
        if (hasViewerId) runnerFinishOrders.set(key, finishOrder);
        runnerFinishOrders.set(teamKey, finishOrder);
      }
      if (scores.length) {
        if (hasViewerId) runnerScores.set(key, scores);
        runnerScoresByTeam.set(teamKey, scores);
      }
    }

    const distanceType = finiteNumber(result.distance_type ?? result.distanceType);
    const surface: 'Turf' | 'Dirt' | undefined =
      distanceType === DIRT_DISTANCE_TYPE
        ? 'Dirt'
        : distanceType !== undefined
          ? 'Turf'
          : undefined;
    const selfEvaluate = finiteNumber(start.self_evaluate ?? start.selfEvaluate);
    const opponentEvaluate = finiteNumber(start.opponent_evaluate ?? start.opponentEvaluate);

    return {
      runnerScores,
      runnerScoresByTeam,
      runnerFinishOrders,
      race: {
        round: finiteNumber(result.round ?? start.round) ?? index + 1,
        distanceType,
        ...(surface ? { surface } : {}),
        teamTotalScore: finiteNumber(result.team_total_score),
        winType: finiteNumber(result.win_type),
        ...(supportCardBonus !== undefined ? { supportCardBonus } : {}),
        ...(selfEvaluate !== undefined ? { selfEvaluate } : {}),
        ...(opponentEvaluate !== undefined ? { opponentEvaluate } : {}),
        teamScores: teamTrialScores(result.team_score_array),
        matchKey: meta?.fileName,
        matchDate: resolvedDate?.date,
        dateSource: resolvedDate?.source,
        lastModified: meta?.lastModified,
        opponent,
        scenarioDecoded: true,
        unmatchedTeam
      },
      input: {
        race_horse_data_array: start.race_horse_data_array,
        race_scenario: result.race_scenario,
        course_id: start.course_id ?? start.courseId ?? result.course_id ?? result.courseId,
        race_instance_id:
          start.race_instance_id ??
          start.raceInstanceId ??
          result.race_instance_id ??
          result.raceInstanceId,
        season: start.season,
        weather: start.weather,
        ground_condition: start.ground_condition,
        random_seed: start.random_seed,
        race_type: TEAM_TRIALS_RACE_TYPE,
        horseACT_version: data.horseACT_version
      }
    };
  });
}
