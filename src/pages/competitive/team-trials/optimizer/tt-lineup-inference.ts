import type { CharacterData } from '@/lib/game-data/characters';
import {
  resolveReplayCourses,
  type CourseData
} from '@/pages/competitive/race-analysis/replay/replay-course';
import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import { TT_FILENAME_RE } from '@/lib/race/capture/team-trial-capture';
import type { ProfileResponse, StadiumMember } from '@/pages/profile/profile-repository';
import {
  clampAptitudeNumber,
  computeBuildSignature,
  normalizeRunningStyleCode,
  normalizeSkillsForWire,
  resolveCharaId,
  resolveCharacterName,
  TT_CATEGORIES,
  TT_CATEGORY_META,
  type RunningStyleCode,
  type TtCategory,
  type TtVeteranAptitudes,
  type TtVeteranCandidate,
  type TtVeteranSkill,
  type TtVeteranStats
} from './tt-veterans';

export type TtSlotIndex = 0 | 1 | 2;

export interface TtSlot {
  category: TtCategory;
  slotIndex: TtSlotIndex;
  candidate: TtVeteranCandidate | null;
  runningStyleOverride: RunningStyleCode | null;
  locked: boolean;
  inferredSource: 'replay' | 'profile' | 'empty';
}

export interface TtLineupState {
  slots: Record<TtCategory, [TtSlot, TtSlot, TtSlot]>;
  inferenceSource: 'replay' | 'profile' | 'empty';
  matchKey: string | null;
  matchDate: string | null;
  supportCardBonus: number;
  selfEvaluate: number;
  opponentEvaluate: number;
  warnings: string[];
}

export interface TtCharaConflict {
  category: TtCategory;
  slotIndex: TtSlotIndex;
  slot: TtSlot;
}

const CATEGORY_BY_DISTANCE_TYPE: Readonly<Record<number, TtCategory>> = {
  1: 'sprint',
  2: 'mile',
  3: 'medium',
  4: 'long',
  5: 'dirt'
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asInt(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

function validAptitude(value: unknown): number | null {
  const num = asInt(value);
  return num !== null && num >= 1 && num <= 8 ? num : null;
}

function categoryFromMeters(meters: number, surface?: number | 'Turf' | 'Dirt'): TtCategory {
  if (surface === 2 || surface === 'Dirt') return 'dirt';
  if (meters <= 1400) return 'sprint';
  if (meters <= 1800) return 'mile';
  if (meters <= 2400) return 'medium';
  return 'long';
}

export function resolveCaptureCategory(
  capture: ParsedRaceCapture,
  courses?: CourseData
): TtCategory | null {
  const tt = capture.teamTrial;
  if (tt?.distanceType !== undefined && Object.hasOwn(CATEGORY_BY_DISTANCE_TYPE, tt.distanceType)) {
    return CATEGORY_BY_DISTANCE_TYPE[tt.distanceType]!;
  }
  const course = capture.courseId ? courses?.courses[capture.courseId] : undefined;
  if (course) {
    return categoryFromMeters(course.distance, course.surface);
  }
  if (tt?.surface === 'Dirt') return 'dirt';
  if (capture.raceDistance && capture.raceDistance > 0) {
    return categoryFromMeters(capture.raceDistance, tt?.surface);
  }
  return null;
}

function captureTimestampOrder(
  matchKey: string,
  captures: readonly ParsedRaceCapture[]
): {
  isCaptureTimestamp: number;
  captureStamp: string;
  lastModified: number;
  matchKey: string;
} {
  let hasCapture = false;
  let maxModified = 0;
  for (const capture of captures) {
    const tt = capture.teamTrial;
    if (tt?.dateSource === 'capture') hasCapture = true;
    if (tt?.lastModified !== undefined && tt.lastModified > maxModified) {
      maxModified = tt.lastModified;
    }
  }
  const stem = matchKey.replace(/\.(?:json(?:\.gz)?|gz)$/i, '');
  const matched = TT_FILENAME_RE.test(stem);
  return {
    isCaptureTimestamp: hasCapture || matched ? 1 : 0,
    captureStamp: matched ? stem : '',
    lastModified: maxModified,
    matchKey
  };
}

function compareMatchOrder(
  a: ReturnType<typeof captureTimestampOrder>,
  b: ReturnType<typeof captureTimestampOrder>
): number {
  if (a.isCaptureTimestamp !== b.isCaptureTimestamp) {
    return b.isCaptureTimestamp - a.isCaptureTimestamp;
  }
  if (a.captureStamp !== b.captureStamp) {
    return b.captureStamp.localeCompare(a.captureStamp);
  }
  if (a.lastModified !== b.lastModified) {
    return b.lastModified - a.lastModified;
  }
  return b.matchKey.localeCompare(a.matchKey);
}

function runnerTeamId(runner: RaceRunner): number | null {
  return asInt(runner.raw.team_id ?? runner.raw.teamId);
}

function runnerTeamMemberId(runner: RaceRunner): number | null {
  return runner.teamMemberId ?? asInt(runner.raw.team_member_id ?? runner.raw.teamMemberId);
}

function extractPlayerRunners(capture: ParsedRaceCapture): RaceRunner[] {
  const hasExplicitTeams = capture.runners.some((r) => runnerTeamId(r) !== null);
  const indexed = capture.runners
    .map((runner, arrayOrder) => ({ runner, arrayOrder }))
    .filter(({ runner }) => (hasExplicitTeams ? runnerTeamId(runner) === 1 : runner.isPlayer));

  indexed.sort((a, b) => {
    const ma = runnerTeamMemberId(a.runner);
    const mb = runnerTeamMemberId(b.runner);
    if (ma !== null && mb !== null && ma !== mb) return ma - mb;
    if (ma !== null && mb === null) return -1;
    if (ma === null && mb !== null) return 1;
    return a.arrayOrder - b.arrayOrder;
  });

  return indexed.slice(0, 3).map((entry) => entry.runner);
}

function runnerStatsTuple(runner: RaceRunner): TtVeteranStats | null {
  const speed = asInt(runner.stats.speed ?? runner.raw.speed);
  const stamina = asInt(runner.stats.stamina ?? runner.raw.stamina);
  const power = asInt(runner.stats.power ?? runner.raw.power ?? runner.raw.pow);
  const guts = asInt(runner.stats.guts ?? runner.raw.guts);
  const wisdom = asInt(runner.stats.wit ?? runner.raw.wiz ?? runner.raw.wisdom);

  if (
    speed === null ||
    stamina === null ||
    power === null ||
    guts === null ||
    wisdom === null ||
    speed <= 0 ||
    stamina <= 0 ||
    power <= 0 ||
    guts <= 0 ||
    wisdom <= 0
  ) {
    return null;
  }

  return {
    speed: Math.min(3000, Math.max(1, speed)),
    stamina: Math.min(3000, Math.max(1, stamina)),
    power: Math.min(3000, Math.max(1, power)),
    guts: Math.min(3000, Math.max(1, guts)),
    wisdom: Math.min(3000, Math.max(1, wisdom))
  };
}

function runnerMatchesVeteran(runner: RaceRunner, veteran: TtVeteranCandidate): boolean {
  if (
    runner.trainedCharaId !== undefined &&
    runner.trainedCharaId > 0 &&
    veteran.trainedCharaId !== null &&
    veteran.trainedCharaId === runner.trainedCharaId
  ) {
    return true;
  }

  const cardId = runner.cardId ?? asInt(runner.raw.card_id ?? runner.raw.cardId);
  const stats = runnerStatsTuple(runner);
  if (!cardId || !stats) return false;

  return (
    veteran.cardId === cardId &&
    veteran.stats.speed === stats.speed &&
    veteran.stats.stamina === stats.stamina &&
    veteran.stats.power === stats.power &&
    veteran.stats.guts === stats.guts &&
    veteran.stats.wisdom === stats.wisdom
  );
}

function extractReplaySkills(runner: RaceRunner): TtVeteranSkill[] {
  const raw = runner.raw;
  const rawSkills = Array.isArray(raw.skill_array) ? raw.skill_array : null;
  const cardId = runner.cardId ?? asInt(raw.card_id ?? raw.cardId) ?? undefined;
  const npcType = asInt(raw.npc_type);
  const mobId = asInt(raw.mob_id);
  const isMob = npcType === 0 || npcType === 3 || (mobId !== null && mobId !== 0);
  const ownUnique =
    cardId !== undefined && cardId >= 100_000 && cardId < 200_000 && cardId % 100 > 0
      ? 100_000 + 10_000 * ((cardId % 100) - 1) + (Math.floor(cardId / 100) % 1000) * 10 + 1
      : undefined;
  const renumberInherited =
    !isMob && cardId !== undefined && (ownUnique === undefined || ownUnique < 200_000);

  const collected: TtVeteranSkill[] = [];
  if (rawSkills) {
    for (const entry of rawSkills) {
      const skillId =
        typeof entry === 'number'
          ? asInt(entry)
          : isRecord(entry)
            ? asInt(entry.skill_id ?? entry.skillId ?? entry.id)
            : null;
      if (skillId === null || skillId <= 0) continue;
      const level = typeof entry === 'number' ? 1 : isRecord(entry) ? (asInt(entry.level) ?? 1) : 1;
      const isInherited =
        renumberInherited && skillId >= 100_000 && skillId < 200_000 && skillId !== ownUnique;
      collected.push({ skill_id: isInherited ? skillId + 800_000 : skillId, level });
    }
  } else {
    for (const skillId of runner.skillIds) {
      if (skillId <= 0) continue;
      const isInherited =
        renumberInherited && skillId >= 100_000 && skillId < 200_000 && skillId !== ownUnique;
      collected.push({ skill_id: isInherited ? skillId + 800_000 : skillId, level: 1 });
    }
  }

  return normalizeSkillsForWire(collected);
}

function replayRunnerCandidate(
  runner: RaceRunner,
  slottedCategory: TtCategory,
  characters?: ReadonlyMap<number, CharacterData>
): TtVeteranCandidate | null {
  const stats = runnerStatsTuple(runner);
  if (!stats) return null;

  const raw = runner.raw;
  const cardId = runner.cardId ?? asInt(raw.card_id ?? raw.cardId) ?? 0;
  const charaId = resolveCharaId(
    cardId,
    characters,
    runner.charaId ?? asInt(raw.chara_id ?? raw.charaId)
  );
  if (cardId <= 0 && charaId <= 0) return null;

  const meta = TT_CATEGORY_META[slottedCategory];
  const runningStyle = normalizeRunningStyleCode(
    raw.running_style ?? raw.runningStyle ?? runner.result?.runningStyle ?? 1
  );
  const styleIndex = runningStyle === 5 ? 0 : Math.min(3, Math.max(0, runningStyle - 1));

  const distance: [number, number, number, number] = [
    validAptitude(raw.proper_distance_short ?? raw.properDistanceShort) ??
      (meta.distanceIndex === 0 ? 7 : 5),
    validAptitude(raw.proper_distance_mile ?? raw.properDistanceMile) ??
      (meta.distanceIndex === 1 ? 7 : 5),
    validAptitude(raw.proper_distance_middle ?? raw.properDistanceMiddle) ??
      (meta.distanceIndex === 2 ? 7 : 5),
    validAptitude(raw.proper_distance_long ?? raw.properDistanceLong) ??
      (meta.distanceIndex === 3 ? 7 : 5)
  ];

  const ground: [number, number] = [
    validAptitude(raw.proper_ground_turf ?? raw.properGroundTurf) ??
      (meta.groundIndex === 0 ? 7 : 5),
    validAptitude(raw.proper_ground_dirt ?? raw.properGroundDirt) ??
      (meta.groundIndex === 1 ? 7 : 1)
  ];

  const running_style: [number, number, number, number] = [
    validAptitude(raw.proper_running_style_nige ?? raw.properRunningStyleNige) ??
      (styleIndex === 0 ? 7 : 5),
    validAptitude(raw.proper_running_style_senko ?? raw.properRunningStyleSenko) ??
      (styleIndex === 1 ? 7 : 5),
    validAptitude(raw.proper_running_style_sashi ?? raw.properRunningStyleSashi) ??
      (styleIndex === 2 ? 7 : 5),
    validAptitude(raw.proper_running_style_oikomi ?? raw.properRunningStyleOikomi) ??
      (styleIndex === 3 ? 7 : 5)
  ];

  const aptitudes: TtVeteranAptitudes = { distance, running_style, ground };
  const skills = extractReplaySkills(runner);
  const trainedCharaId = runner.trainedCharaId ?? asInt(raw.trained_chara_id ?? raw.trainedCharaId);
  const buildSignature = computeBuildSignature({
    cardId,
    stats,
    runningStyle,
    aptitudes,
    skills
  });

  const resolvedName = resolveCharacterName(
    cardId,
    characters,
    runner.name.startsWith('Runner ') ? null : runner.name
  );

  return {
    id:
      trainedCharaId !== null && trainedCharaId > 0
        ? `trained:${trainedCharaId}`
        : `replay:${buildSignature}`,
    source: 'replay',
    sources: ['replay'],
    trainedCharaId: trainedCharaId !== null && trainedCharaId > 0 ? trainedCharaId : null,
    cardId,
    charaId,
    name: resolvedName.name,
    subtitle: resolvedName.subtitle,
    rankScore: asInt(raw.rank_score ?? raw.rankScore),
    scenarioId: asInt(raw.scenario_id ?? raw.scenarioId),
    fans: asInt(raw.fan_count ?? raw.fans) ?? 0,
    wins: Math.max(0, asInt(raw.single_mode_win_count ?? raw.wins) ?? 0),
    runningStyle,
    stats,
    aptitudes,
    skills,
    buildSignature
  };
}

export function createEmptyLineup(
  inferredSource: 'replay' | 'profile' | 'empty' = 'empty'
): TtLineupState {
  const makeSlots = (category: TtCategory): [TtSlot, TtSlot, TtSlot] => [
    {
      category,
      slotIndex: 0,
      candidate: null,
      runningStyleOverride: null,
      locked: false,
      inferredSource
    },
    {
      category,
      slotIndex: 1,
      candidate: null,
      runningStyleOverride: null,
      locked: false,
      inferredSource
    },
    {
      category,
      slotIndex: 2,
      candidate: null,
      runningStyleOverride: null,
      locked: false,
      inferredSource
    }
  ];

  return {
    slots: {
      sprint: makeSlots('sprint'),
      mile: makeSlots('mile'),
      medium: makeSlots('medium'),
      long: makeSlots('long'),
      dirt: makeSlots('dirt')
    },
    inferenceSource: inferredSource,
    matchKey: null,
    matchDate: null,
    supportCardBonus: 0,
    selfEvaluate: 0,
    opponentEvaluate: 0,
    warnings: []
  };
}

export function inferLineupFromCaptures(
  captures: readonly ParsedRaceCapture[],
  veterans: readonly TtVeteranCandidate[],
  characters?: ReadonlyMap<number, CharacterData>,
  courses?: CourseData
): { lineup: TtLineupState; replayCandidates: TtVeteranCandidate[] } {
  const byMatch = new Map<string, ParsedRaceCapture[]>();
  for (const capture of captures) {
    if (!capture.teamTrial || capture.teamTrial.unmatchedTeam) continue;
    const matchKey = capture.teamTrial.matchKey ?? capture.fileName;
    const group = byMatch.get(matchKey);
    if (group) group.push(capture);
    else byMatch.set(matchKey, [capture]);
  }

  if (byMatch.size === 0) {
    return { lineup: createEmptyLineup('empty'), replayCandidates: [] };
  }

  const orderedMatches = [...byMatch.entries()]
    .map(([matchKey, matchCaptures]) => ({
      matchKey,
      captures: matchCaptures,
      order: captureTimestampOrder(matchKey, matchCaptures)
    }))
    .sort((a, b) => compareMatchOrder(a.order, b.order));

  const newest = orderedMatches[0]!;
  const lineup = createEmptyLineup('replay');
  lineup.matchKey = newest.matchKey;
  lineup.matchDate =
    newest.captures.find((c) => c.teamTrial?.matchDate)?.teamTrial?.matchDate ?? null;

  const warnings: string[] = [];
  const replayCandidates: TtVeteranCandidate[] = [];
  const seenCharaIds = new Set<number>();

  let supportCardBonus = 0;
  let selfEvaluate = 0;
  let opponentEvaluate = 0;

  for (const roundCapture of newest.captures) {
    const tt = roundCapture.teamTrial;
    if (tt?.supportCardBonus !== undefined && tt.supportCardBonus > supportCardBonus) {
      supportCardBonus = tt.supportCardBonus;
    }
    if (tt?.selfEvaluate !== undefined && tt.selfEvaluate > selfEvaluate) {
      selfEvaluate = tt.selfEvaluate;
    }
    if (tt?.opponentEvaluate !== undefined && tt.opponentEvaluate > opponentEvaluate) {
      opponentEvaluate = tt.opponentEvaluate;
    }

    const category = resolveCaptureCategory(roundCapture, courses);
    if (!category) {
      warnings.push(`Could not determine distance category for round ${tt?.round ?? '?'}.`);
      continue;
    }

    const playerRunners = extractPlayerRunners(roundCapture);
    for (let slotIndex = 0; slotIndex < 3; slotIndex += 1) {
      const runner = playerRunners[slotIndex];
      if (!runner) continue;
      const matched = veterans.find((v) => runnerMatchesVeteran(runner, v));
      let candidate = matched ?? replayRunnerCandidate(runner, category, characters);
      if (!candidate) continue;

      if (!matched) {
        replayCandidates.push(candidate);
      }

      if (candidate.charaId > 0 && seenCharaIds.has(candidate.charaId)) {
        warnings.push(
          `Skipped duplicate character ${candidate.name} in ${TT_CATEGORY_META[category].label} slot ${slotIndex + 1}.`
        );
        continue;
      }
      if (candidate.charaId > 0) seenCharaIds.add(candidate.charaId);

      const replayStyle = asInt(runner.raw.running_style ?? runner.raw.runningStyle);
      const normalizedReplayStyle =
        replayStyle !== null && replayStyle >= 1 && replayStyle <= 5
          ? (replayStyle as RunningStyleCode)
          : null;
      const styleOverride =
        normalizedReplayStyle !== null && normalizedReplayStyle !== candidate.runningStyle
          ? normalizedReplayStyle
          : null;

      lineup.slots[category][slotIndex] = {
        category,
        slotIndex: slotIndex as TtSlotIndex,
        candidate,
        runningStyleOverride: styleOverride,
        locked: false,
        inferredSource: 'replay'
      };
    }
  }

  lineup.supportCardBonus = supportCardBonus;
  lineup.selfEvaluate = selfEvaluate;
  lineup.opponentEvaluate = opponentEvaluate;
  lineup.warnings = warnings;

  return { lineup, replayCandidates };
}

function stadiumMemberMatchesVeteran(
  member: StadiumMember & { trained_chara_id?: number | null },
  veteran: TtVeteranCandidate
): boolean {
  const trainedId = asInt(member.trained_chara_id);
  if (
    trainedId !== null &&
    trainedId > 0 &&
    veteran.trainedCharaId !== null &&
    veteran.trainedCharaId === trainedId
  ) {
    return true;
  }
  if (!member.card_id) return false;
  return (
    veteran.cardId === member.card_id &&
    veteran.stats.speed === member.speed &&
    veteran.stats.stamina === member.stamina &&
    veteran.stats.power === member.power &&
    veteran.stats.guts === member.guts &&
    veteran.stats.wisdom === member.wiz
  );
}

function candidateFromStadiumMember(
  member: StadiumMember & { trained_chara_id?: number | null; fans?: number | null },
  category: TtCategory,
  characters?: ReadonlyMap<number, CharacterData>
): TtVeteranCandidate | null {
  if (
    member.speed == null ||
    member.stamina == null ||
    member.power == null ||
    member.guts == null ||
    member.wiz == null ||
    member.card_id == null
  ) {
    return null;
  }
  const meta = TT_CATEGORY_META[category];
  const cardId = member.card_id;
  const charaId = resolveCharaId(cardId, characters);
  if (charaId <= 0) return null;

  const runningStyle = normalizeRunningStyleCode(member.running_style ?? 1);
  const stats: TtVeteranStats = {
    speed: Math.min(3000, Math.max(1, Math.trunc(member.speed))),
    stamina: Math.min(3000, Math.max(1, Math.trunc(member.stamina))),
    power: Math.min(3000, Math.max(1, Math.trunc(member.power))),
    guts: Math.min(3000, Math.max(1, Math.trunc(member.guts))),
    wisdom: Math.min(3000, Math.max(1, Math.trunc(member.wiz)))
  };
  const aptitudes: TtVeteranAptitudes = {
    distance: [
      clampAptitudeNumber(member.proper_distance_short, meta.distanceIndex === 0 ? 7 : 5),
      clampAptitudeNumber(member.proper_distance_mile, meta.distanceIndex === 1 ? 7 : 5),
      clampAptitudeNumber(member.proper_distance_middle, meta.distanceIndex === 2 ? 7 : 5),
      clampAptitudeNumber(member.proper_distance_long, meta.distanceIndex === 3 ? 7 : 5)
    ],
    running_style: [
      clampAptitudeNumber(member.proper_running_style_nige, 5),
      clampAptitudeNumber(member.proper_running_style_senko, 5),
      clampAptitudeNumber(member.proper_running_style_sashi, 5),
      clampAptitudeNumber(member.proper_running_style_oikomi, 5)
    ],
    ground: [
      clampAptitudeNumber(member.proper_ground_turf, meta.groundIndex === 0 ? 7 : 5),
      clampAptitudeNumber(member.proper_ground_dirt, meta.groundIndex === 1 ? 7 : 1)
    ]
  };
  const skills = normalizeSkillsForWire(
    (member.skills ?? []).map((encoded) => ({
      skill_id: Math.floor(encoded / 10),
      level: encoded % 10 || 1
    }))
  );
  const trainedCharaId = asInt(member.trained_chara_id);
  const buildSignature = computeBuildSignature({
    cardId,
    stats,
    runningStyle,
    aptitudes,
    skills
  });
  const resolvedName = resolveCharacterName(cardId, characters);

  return {
    id:
      trainedCharaId !== null && trainedCharaId > 0
        ? `trained:${trainedCharaId}`
        : `stadium:${buildSignature}`,
    source: 'stadium',
    sources: ['stadium'],
    trainedCharaId: trainedCharaId !== null && trainedCharaId > 0 ? trainedCharaId : null,
    cardId,
    charaId,
    name: resolvedName.name,
    subtitle: resolvedName.subtitle,
    rankScore: member.rank_score,
    scenarioId: member.scenario_id ?? null,
    fans: member.fans ?? 0,
    wins: 0,
    runningStyle,
    stats,
    aptitudes,
    skills,
    buildSignature
  };
}

export function inferLineupFromProfile(
  profile: ProfileResponse | null | undefined,
  veterans: readonly TtVeteranCandidate[],
  characters?: ReadonlyMap<number, CharacterData>
): { lineup: TtLineupState; stadiumCandidates: TtVeteranCandidate[] } {
  const members = profile?.team_stadium ?? [];
  if (!members.length) {
    return { lineup: createEmptyLineup('empty'), stadiumCandidates: [] };
  }

  const lineup = createEmptyLineup('profile');
  const stadiumCandidates: TtVeteranCandidate[] = [];
  const seenCharaIds = new Set<number>();

  const grouped = new Map<
    TtCategory,
    Array<StadiumMember & { member_id?: number | null; trained_chara_id?: number | null }>
  >();
  for (const rawMember of members) {
    const member = rawMember as StadiumMember & {
      member_id?: number | null;
      trained_chara_id?: number | null;
    };
    const category =
      member.distance_type !== null &&
      Object.hasOwn(CATEGORY_BY_DISTANCE_TYPE, member.distance_type)
        ? CATEGORY_BY_DISTANCE_TYPE[member.distance_type]!
        : null;
    if (!category) continue;
    const list = grouped.get(category);
    if (list) list.push(member);
    else grouped.set(category, [member]);
  }

  for (const category of TT_CATEGORIES) {
    const group = grouped.get(category) ?? [];
    group.sort((a, b) => (a.member_id ?? a.id) - (b.member_id ?? b.id));
    for (let slotIndex = 0; slotIndex < Math.min(3, group.length); slotIndex += 1) {
      const member = group[slotIndex]!;
      const matched = veterans.find((v) => stadiumMemberMatchesVeteran(member, v));
      const candidate = matched ?? candidateFromStadiumMember(member, category, characters);
      if (!candidate) continue;
      if (!matched) stadiumCandidates.push(candidate);
      if (candidate.charaId > 0 && seenCharaIds.has(candidate.charaId)) continue;
      if (candidate.charaId > 0) seenCharaIds.add(candidate.charaId);

      lineup.slots[category][slotIndex] = {
        category,
        slotIndex: slotIndex as TtSlotIndex,
        candidate,
        runningStyleOverride: null,
        locked: false,
        inferredSource: 'profile'
      };
    }
  }

  return { lineup, stadiumCandidates };
}

export async function inferActiveLineup(options: {
  captures: readonly ParsedRaceCapture[];
  veterans: readonly TtVeteranCandidate[];
  profile?: ProfileResponse | null;
  characters?: ReadonlyMap<number, CharacterData>;
  courses?: CourseData;
}): Promise<{ lineup: TtLineupState; extraCandidates: TtVeteranCandidate[] }> {
  const ttCaptures = options.captures.filter(
    (capture) => capture.teamTrial !== undefined && !capture.teamTrial.unmatchedTeam
  );

  if (ttCaptures.length > 0) {
    const unresolved = ttCaptures.filter(
      (c) => c.teamTrial?.distanceType === undefined && !c.courseId && c.raceInstanceId
    );
    if (unresolved.length > 0) {
      try {
        await resolveReplayCourses(unresolved);
      } catch {
        undefined;
      }
    }
    const { lineup, replayCandidates } = inferLineupFromCaptures(
      ttCaptures,
      options.veterans,
      options.characters,
      options.courses
    );
    return { lineup, extraCandidates: replayCandidates };
  }

  if (options.profile?.team_stadium?.length) {
    const { lineup, stadiumCandidates } = inferLineupFromProfile(
      options.profile,
      options.veterans,
      options.characters
    );
    return { lineup, extraCandidates: stadiumCandidates };
  }

  return { lineup: createEmptyLineup('empty'), extraCandidates: [] };
}

export function cloneLineup(lineup: TtLineupState): TtLineupState {
  const slots = {} as Record<TtCategory, [TtSlot, TtSlot, TtSlot]>;
  for (const category of TT_CATEGORIES) {
    slots[category] = [
      { ...lineup.slots[category][0] },
      { ...lineup.slots[category][1] },
      { ...lineup.slots[category][2] }
    ];
  }
  return {
    ...lineup,
    slots,
    warnings: [...lineup.warnings]
  };
}

export function slotEffectiveRunningStyle(slot: TtSlot): RunningStyleCode {
  if (slot.runningStyleOverride !== null) return slot.runningStyleOverride;
  return slot.candidate?.runningStyle ?? 1;
}

export function candidateWithRunningStyle(
  candidate: TtVeteranCandidate,
  style: RunningStyleCode
): TtVeteranCandidate {
  if (candidate.runningStyle === style) return candidate;
  const buildSignature = computeBuildSignature({
    cardId: candidate.cardId,
    stats: candidate.stats,
    runningStyle: style,
    aptitudes: candidate.aptitudes,
    skills: candidate.skills
  });
  return {
    ...candidate,
    runningStyle: style,
    buildSignature
  };
}

export function slotEffectiveCandidate(slot: TtSlot): TtVeteranCandidate | null {
  if (!slot.candidate) return null;
  if (
    slot.runningStyleOverride === null ||
    slot.runningStyleOverride === slot.candidate.runningStyle
  ) {
    return slot.candidate;
  }
  return candidateWithRunningStyle(slot.candidate, slot.runningStyleOverride);
}

export function findCharaConflict(
  lineup: TtLineupState,
  charaId: number,
  excludeCategory?: TtCategory,
  excludeSlotIndex?: TtSlotIndex
): TtCharaConflict | null {
  if (charaId <= 0) return null;
  for (const category of TT_CATEGORIES) {
    for (let slotIndex = 0; slotIndex < 3; slotIndex += 1) {
      if (category === excludeCategory && slotIndex === excludeSlotIndex) continue;
      const slot = lineup.slots[category][slotIndex]!;
      if (slot.candidate && slot.candidate.charaId === charaId) {
        return { category, slotIndex: slotIndex as TtSlotIndex, slot };
      }
    }
  }
  return null;
}

export function assignSlot(
  lineup: TtLineupState,
  category: TtCategory,
  slotIndex: TtSlotIndex,
  candidate: TtVeteranCandidate,
  options?: { swapWithConflict?: boolean }
): TtLineupState {
  const next = cloneLineup(lineup);
  const previousTarget = next.slots[category][slotIndex];
  const conflict = findCharaConflict(next, candidate.charaId, category, slotIndex);

  if (conflict) {
    if (options?.swapWithConflict && previousTarget.candidate) {
      next.slots[conflict.category][conflict.slotIndex] = {
        ...next.slots[conflict.category][conflict.slotIndex],
        candidate: previousTarget.candidate,
        runningStyleOverride: null,
        locked: false
      };
    } else {
      next.slots[conflict.category][conflict.slotIndex] = {
        ...next.slots[conflict.category][conflict.slotIndex],
        candidate: null,
        runningStyleOverride: null,
        locked: false
      };
    }
  }

  next.slots[category][slotIndex] = {
    ...next.slots[category][slotIndex],
    candidate,
    runningStyleOverride: null
  };

  return next;
}

export function clearSlot(
  lineup: TtLineupState,
  category: TtCategory,
  slotIndex: TtSlotIndex
): TtLineupState {
  const next = cloneLineup(lineup);
  next.slots[category][slotIndex] = {
    ...next.slots[category][slotIndex],
    candidate: null,
    runningStyleOverride: null,
    locked: false
  };
  return next;
}

export function toggleSlotLock(
  lineup: TtLineupState,
  category: TtCategory,
  slotIndex: TtSlotIndex
): TtLineupState {
  const next = cloneLineup(lineup);
  next.slots[category][slotIndex] = {
    ...next.slots[category][slotIndex],
    locked: !next.slots[category][slotIndex].locked
  };
  return next;
}

export function setCategoryAce(
  lineup: TtLineupState,
  category: TtCategory,
  slotIndex: TtSlotIndex
): TtLineupState {
  if (slotIndex === 0) return lineup;
  const next = cloneLineup(lineup);
  const currentAce = next.slots[category][0];
  const promoted = next.slots[category][slotIndex];
  next.slots[category][0] = {
    ...promoted,
    slotIndex: 0
  };
  next.slots[category][slotIndex] = {
    ...currentAce,
    slotIndex
  };
  return next;
}

export function setSlotRunningStyle(
  lineup: TtLineupState,
  category: TtCategory,
  slotIndex: TtSlotIndex,
  style: RunningStyleCode | null
): TtLineupState {
  const next = cloneLineup(lineup);
  const slot = next.slots[category][slotIndex];
  next.slots[category][slotIndex] = {
    ...slot,
    runningStyleOverride:
      style !== null && slot.candidate && style === slot.candidate.runningStyle ? null : style
  };
  return next;
}

export function isLineupModified(current: TtLineupState, baseline: TtLineupState): boolean {
  for (const category of TT_CATEGORIES) {
    for (let slotIndex = 0; slotIndex < 3; slotIndex += 1) {
      const a = current.slots[category][slotIndex]!;
      const b = baseline.slots[category][slotIndex]!;
      if (
        (a.candidate?.buildSignature ?? null) !== (b.candidate?.buildSignature ?? null) ||
        a.runningStyleOverride !== b.runningStyleOverride ||
        a.locked !== b.locked
      ) {
        return true;
      }
    }
  }
  return false;
}
