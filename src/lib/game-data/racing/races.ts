import { raceBanner } from '@/lib/game-assets/art-links';
import { resourceCache } from '@/services/resources/resource-cache';
import type { RaceBadgeData, RaceGrade, RaceScheduleYear } from '@/components/game/race-types';

export type RaceYear = 'junior' | 'classic' | 'senior';

interface RaceProgram {
  program_id?: number;
  month: number;
  half: number;
  turn_label?: string;
  race_permission: number;
  need_fan_count?: number;
}

interface RaceWinSaddle {
  saddle_id: number;
  group_id?: number;
  win_saddle_type?: number;
  win_saddle_type_label?: string;
  required_race_instance_ids?: number[];
}

interface RaceMapping {
  race_id?: number;
  race_instance_id: number;
  thumbnail_id: number;
  grade: number;
  name: string;
  short_name: string;
  schedule: RaceProgram[];
  win_saddles?: RaceWinSaddle[];
}

interface RaceSlot {
  year: RaceYear;
  month: number;
  half: number;
  label: string;
}

export interface RaceHistoryEntry extends RaceBadgeData {
  raceInstanceId: number;
  year: RaceYear;
  yearLabel: string;
  month: number;
  half: number;
  turnLabel: string;
  position: number;
  won: boolean;
}

export interface OptimalRaceRecommendation {
  groupId: number;
  saddleId: number;
  raceInstanceId: number;
  name: string;
  shortName: string;
  scheduleLabel: string;
  year: RaceYear;
  month: number;
  half: number;
  image?: string;
  grade: RaceGrade;
  overlapsP1: boolean;
  overlapsP2: boolean;
  overlapCount: 1 | 2;
  affinityGain: 3 | 6;
}

const monthNames = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
];

const yearLabels: Record<RaceYear, string> = {
  junior: 'Junior Year',
  classic: 'Classic Year',
  senior: 'Senior Year'
};

const yearOrder: RaceYear[] = ['junior', 'classic', 'senior'];
const turnsPerYear = 24;
let raceMappingsPromise: Promise<RaceMapping[]> | undefined;
resourceCache.onUpdate((name) => {
  if (name === 'race_to_saddle_mapping') raceMappingsPromise = undefined;
});

function grade(value: number): RaceGrade {
  return value === 100 ? 'G1' : value === 200 ? 'G2' : 'G3';
}

function years(permission: number): RaceYear[] {
  if (permission === 1) return ['junior'];
  if (permission === 2) return ['classic'];
  if (permission === 3) return ['classic', 'senior'];
  if (permission === 4) return ['senior'];
  return [];
}

function raceImage(race: Pick<RaceMapping, 'thumbnail_id'>): string {
  return raceBanner(race.thumbnail_id);
}

function turnLabel(month: number, half: number): string {
  return `${monthNames[month - 1] ?? month} ${half === 1 ? 'Early' : 'Late'}`;
}

function slotKey(year: RaceYear, month: number, half: number): string {
  return `${year}:${month}:${half}`;
}

function raceBadge(race: RaceMapping, position?: number): RaceBadgeData {
  return {
    id: String(race.race_instance_id),
    name: race.name,
    shortName: race.short_name,
    grade: grade(race.grade),
    image: raceImage(race),
    placement: position
  };
}

function careerTurn(slot: Pick<RaceSlot, 'year' | 'month' | 'half'>): number {
  return yearOrder.indexOf(slot.year) * turnsPerYear + (slot.month - 1) * 2 + slot.half;
}

function programSlots(program: RaceProgram): RaceSlot[] {
  return years(program.race_permission).map((year) => ({
    year,
    month: program.month,
    half: program.half,
    label: program.turn_label?.trim() || turnLabel(program.month, program.half)
  }));
}

function raceSlots(race: RaceMapping): RaceSlot[] {
  const slots = new Map<string, RaceSlot>();
  for (const program of race.schedule ?? [])
    for (const slot of programSlots(program)) {
      const key = slotKey(slot.year, slot.month, slot.half);
      if (!slots.has(key)) slots.set(key, slot);
    }

  return [...slots.values()].sort((left, right) => careerTurn(left) - careerTurn(right));
}

// A crown saddle is a title for winning several races, each of which has its own saddle.
function isSingleRaceSaddle(saddle: RaceWinSaddle): boolean {
  return saddle.required_race_instance_ids?.length === 1;
}

async function raceMappings(): Promise<RaceMapping[]> {
  raceMappingsPromise ??= resourceCache
    .load<{ races: RaceMapping[] }>('race_to_saddle_mapping')
    .then((data) => data.races)
    .catch((error) => {
      raceMappingsPromise = undefined;
      throw error;
    });

  return raceMappingsPromise;
}

export interface RaceQueryValue {
  id: number;
  name: string;
  shortName: string;
  image?: string;
  aliases?: string[];
  searchText?: string;
  saddleIds: number[];
  grade?: RaceGrade;
}

export function normalizeRaceName(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

export async function loadRaceFactorImages(): Promise<Map<string, string>> {
  const images = new Map(
    Object.entries({
      kawasakikinen: 1107,
      zennipponjunioryushun: 1108,
      kashiwakinen: 1109,
      mcnambuhai: 1110
    }).map(([name, thumbnail_id]) => [name, raceImage({ thumbnail_id })])
  );

  for (const race of await raceMappings()) {
    if (!Number.isInteger(race.thumbnail_id) || race.thumbnail_id <= 0) continue;
    for (const name of [race.name, race.short_name])
      if (name) images.set(normalizeRaceName(name), raceImage(race));
  }

  for (const [alias, name] of Object.entries({
    jdderby: 'japandirtderby',
    jbclclassic: 'jbcladiesclassic'
  })) {
    const image = images.get(name);
    if (image) images.set(alias, image);
  }

  return images;
}

export async function loadRaceQueryValues(): Promise<RaceQueryValue[]> {
  return (await raceMappings()).flatMap((race) => {
    const saddleIds = [
      ...new Set(
        (race.win_saddles ?? [])
          .map((win) => win.saddle_id)
          .filter((id) => Number.isInteger(id) && id > 0)
      )
    ].sort((a, b) => a - b);

    const aliases = [
      ...new Set(
        [race.short_name, String(race.race_instance_id), race.race_id?.toString()].filter(
          (value): value is string => Boolean(value)
        )
      )
    ];

    const requiredIds = (race.win_saddles ?? []).flatMap(
      (win) => win.required_race_instance_ids ?? []
    );

    return saddleIds.length
      ? [
          {
            id: race.race_instance_id,
            name: race.name,
            shortName: race.short_name,
            image: raceImage(race),
            aliases,
            searchText: [race.name, ...aliases, ...saddleIds, ...requiredIds].join(' '),
            saddleIds,
            grade: [100, 200, 300].includes(race.grade) ? grade(race.grade) : undefined
          }
        ]
      : [];
  });
}

export async function loadRaceSchedule(query = ''): Promise<RaceScheduleYear[]> {
  const data = { races: await raceMappings() };

  const search = query.trim().toLowerCase();
  const slots = new Map<
    string,
    {
      year: 'junior' | 'classic' | 'senior';
      month: number;
      half: number;
      races: RaceScheduleYear['slots'][number]['races'];
    }
  >();

  for (const race of data.races ?? []) {
    if (
      search &&
      !`${race.name} ${race.short_name} ${grade(race.grade)}`.toLowerCase().includes(search)
    )
      continue;
    for (const schedule of race.schedule ?? [])
      for (const year of years(schedule.race_permission)) {
        const key = `${year}:${schedule.month}:${schedule.half}`;
        const slot = slots.get(key) ?? {
          year,
          month: schedule.month,
          half: schedule.half,
          races: []
        };

        if (!slot.races.some((entry) => entry.id === String(race.race_instance_id))) {
          slot.races.push({
            id: String(race.race_instance_id),
            name: race.name,
            shortName: race.short_name,
            grade: grade(race.grade),
            image: raceImage(race)
          });
        }

        slots.set(key, slot);
      }
  }

  return (
    [
      ['junior', 'Junior Year'],
      ['classic', 'Classic Year'],
      ['senior', 'Senior Year']
    ] as const
  ).map(([id, label]) => ({
    id,
    label,
    slots: [...slots.values()]
      .filter((slot) => slot.year === id)
      .sort((left, right) => left.month - right.month || left.half - right.half)
      .map((slot) => ({
        id: `${id}-${slot.month}-${slot.half}`,
        label: `${slot.half === 1 ? 'Early' : 'Late'} ${monthNames[slot.month - 1]}`,
        races: slot.races.sort(
          (left, right) =>
            left.grade.localeCompare(right.grade) || left.name.localeCompare(right.name)
        )
      }))
  }));
}

/** Angular Veteran filters match selected race instances through their
 * single-race win-saddle ids. Keep that compatibility index beside the
 * demand-loaded schedule so the large mapping never enters the base shell. */
export async function loadRaceSaddleIndex(): Promise<Map<number, number[]>> {
  const data = { races: await raceMappings() };

  return new Map(
    (data.races ?? []).map((race) => [
      race.race_instance_id,
      (race.win_saddles ?? []).filter(isSingleRaceSaddle).map((saddle) => saddle.saddle_id)
    ])
  );
}

/** Saved wins claim their first free calendar slot in array order. */
export function assignRaceWinSlots(
  schedule: readonly RaceScheduleYear[],
  saddleIndex: ReadonlyMap<number, number[]>,
  wins: readonly number[]
): Array<{ key: string; winIndex: number }> {
  const slots = schedule.flatMap((year) => year.slots);
  const usedSlots = new Set<string>();
  const selected: Array<{ key: string; winIndex: number }> = [];
  for (const [winIndex, saddleId] of wins.entries()) {
    for (const slot of slots) {
      if (usedSlots.has(slot.id)) continue;
      const race = slot.races.find((race) => saddleIndex.get(Number(race.id))?.includes(saddleId));
      if (!race) continue;
      usedSlots.add(slot.id);
      selected.push({ key: `${slot.id}:${race.id}`, winIndex });
      break;
    }
  }

  return selected;
}

export interface G1RaceBannerEntry {
  groupId: number;
  saddleId: number;
  raceInstanceId: number;
  name: string;
  shortName: string;
  image: string;
  grade: RaceGrade;
  order: number;
}

export async function loadG1RaceBannerIndex(): Promise<{
  groupBySaddle: Map<number, number>;
  bannerByGroup: Map<number, G1RaceBannerEntry>;
}> {
  const groupBySaddle = new Map<number, number>();
  const bannerByGroup = new Map<number, G1RaceBannerEntry>();
  for (const race of await raceMappings()) {
    const slot = raceSlots(race)[0];
    const order = slot ? careerTurn(slot) : 999;
    for (const saddle of race.win_saddles ?? []) {
      const type = Number(saddle.win_saddle_type);
      const label = String(saddle.win_saddle_type_label ?? '').toUpperCase();
      const groupId = Number(saddle.group_id);
      if (!Number.isFinite(groupId) || (type !== 3 && label !== 'G1')) continue;
      groupBySaddle.set(Number(saddle.saddle_id), groupId);
      if (!bannerByGroup.has(groupId)) {
        bannerByGroup.set(groupId, {
          groupId,
          saddleId: Number(saddle.saddle_id),
          raceInstanceId: race.race_instance_id,
          name: race.name,
          shortName: race.short_name,
          image: raceImage(race),
          grade: grade(race.grade),
          order
        });
      }
    }
  }
  return { groupBySaddle, bannerByGroup };
}

export async function loadG1SaddleGroups(): Promise<Map<number, number>> {
  const groups = new Map<number, number>();
  for (const race of await raceMappings())
    for (const saddle of race.win_saddles ?? []) {
      if (
        (saddle.win_saddle_type === 3 || saddle.win_saddle_type_label?.toUpperCase() === 'G1') &&
        Number.isFinite(saddle.group_id)
      )
        groups.set(saddle.saddle_id, saddle.group_id!);
    }

  return groups;
}

interface RaceCalendar {
  entries: RaceHistoryEntry[];
  isFree: (slot: RaceSlot) => boolean;
  record: (race: RaceMapping, slot: RaceSlot, position: number) => void;
}

function createRaceCalendar(): RaceCalendar {
  const usedSlots = new Set<string>();
  const entries: RaceHistoryEntry[] = [];
  return {
    entries,
    isFree: (slot) => !usedSlots.has(slotKey(slot.year, slot.month, slot.half)),
    record: (race, slot, position) => {
      usedSlots.add(slotKey(slot.year, slot.month, slot.half));
      entries.push({
        ...raceBadge(race, position),
        raceInstanceId: race.race_instance_id,
        year: slot.year,
        yearLabel: yearLabels[slot.year],
        month: slot.month,
        half: slot.half,
        turnLabel: slot.label,
        position,
        won: position === 1
      });
    }
  };
}

/** Results are listed in career order, so each race belongs after the one before it.
 * Returns the race instances that were run. */
function recordRunResults(
  calendar: RaceCalendar,
  programs: ReadonlyMap<number, { race: RaceMapping; program: RaceProgram }>,
  runRaceIds: readonly number[]
): Set<number> {
  const runRaceInstanceIds = new Set<number>();
  let latestTurn = 0;
  for (const result of runRaceIds) {
    const scheduled = programs.get(Math.floor(Number(result) / 100));
    const position = Number(result) % 100;
    if (!scheduled || position <= 0) continue;

    const freeSlots = programSlots(scheduled.program).filter(calendar.isFree);
    const slot = freeSlots.find((candidate) => careerTurn(candidate) > latestTurn) ?? freeSlots[0];
    if (!slot) continue;

    calendar.record(scheduled.race, slot, position);
    runRaceInstanceIds.add(scheduled.race.race_instance_id);
    latestTurn = Math.max(latestTurn, careerTurn(slot));
  }

  return runRaceInstanceIds;
}

/** Saddles carry no year, so a race with one possible turn claims it before a repeatable one. */
function recordSaddleWins(calendar: RaceCalendar, wonRaces: readonly RaceMapping[]): void {
  const wins = wonRaces.map((race) => ({ race, slots: raceSlots(race) }));
  wins.sort((left, right) => left.slots.length - right.slots.length);

  for (const win of wins) {
    const slot = win.slots.find(calendar.isFree);
    if (slot) calendar.record(win.race, slot, 1);
  }
}

export interface RaceProgramEntry extends RaceBadgeData {
  programId: number;
  baseProgramId?: number;
  raceInstanceId: number;
  month: number;
  half: number;
  turnLabel: string;
  years: RaceYear[];
  needFanCount?: number;
  courseId?: number;
  startTime?: number;
  distance?: number;
  ground?: number;
  fanCount?: number;
  fillyOnly?: boolean;
  hasG1Spark?: boolean;
  g1SaddleId?: number;
  g1GroupId?: number;
}

export async function loadRaceProgramLookup(): Promise<Map<number, RaceProgramEntry>> {
  const programs = new Map<number, RaceProgramEntry>();
  for (const race of await raceMappings()) {
    const g1Saddle =
      (race.win_saddles ?? []).find(
        (saddle) =>
          (saddle.win_saddle_type === 3 || saddle.win_saddle_type_label?.toUpperCase() === 'G1') &&
          isSingleRaceSaddle(saddle)
      ) ??
      (race.win_saddles ?? []).find(
        (saddle) =>
          saddle.win_saddle_type === 3 || saddle.win_saddle_type_label?.toUpperCase() === 'G1'
      );
    const g1SaddleId =
      g1Saddle && Number.isInteger(g1Saddle.saddle_id) && g1Saddle.saddle_id > 0
        ? g1Saddle.saddle_id
        : undefined;
    const g1GroupId =
      g1Saddle && typeof g1Saddle.group_id === 'number' && Number.isFinite(g1Saddle.group_id)
        ? g1Saddle.group_id
        : undefined;
    for (const program of race.schedule ?? []) {
      if (!program.program_id) continue;
      programs.set(program.program_id, {
        ...raceBadge(race),
        programId: program.program_id,
        raceInstanceId: race.race_instance_id,
        month: program.month,
        half: program.half,
        turnLabel: program.turn_label?.trim() || turnLabel(program.month, program.half),
        years: years(program.race_permission),
        needFanCount:
          typeof program.need_fan_count === 'number' && Number.isFinite(program.need_fan_count)
            ? program.need_fan_count
            : undefined,
        ...(g1SaddleId !== undefined ? { hasG1Spark: true, g1SaddleId } : {}),
        ...(g1GroupId !== undefined ? { g1GroupId } : {})
      });
    }
  }
  return programs;
}

/** Resolve the compact Angular race-results and win-saddle payloads through
 * the same race schedule data used by filters and the planner. */
export async function loadRaceHistory(
  winSaddleIds: readonly number[],
  runRaceIds: readonly number[]
): Promise<RaceHistoryEntry[]> {
  const programs = new Map<number, { race: RaceMapping; program: RaceProgram }>();
  const raceBySaddle = new Map<number, RaceMapping>();
  for (const race of await raceMappings()) {
    for (const program of race.schedule ?? [])
      if (program.program_id) programs.set(program.program_id, { race, program });

    for (const saddle of race.win_saddles ?? [])
      if (isSingleRaceSaddle(saddle)) raceBySaddle.set(saddle.saddle_id, race);
  }

  const calendar = createRaceCalendar();
  const runRaceInstanceIds = recordRunResults(calendar, programs, runRaceIds);

  // A run result already places its race, so the saddle for it must not add the race again.
  const saddleOnlyWins = winSaddleIds
    .map((saddleId) => raceBySaddle.get(Number(saddleId)))
    .filter(
      (race): race is RaceMapping =>
        race !== undefined && !runRaceInstanceIds.has(race.race_instance_id)
    );

  recordSaddleWins(calendar, saddleOnlyWins);
  return calendar.entries.sort((left, right) => careerTurn(left) - careerTurn(right));
}

export function raceHistorySchedule(entries: readonly RaceHistoryEntry[]): RaceScheduleYear[] {
  return yearOrder.map((id) => ({
    id,
    label: yearLabels[id],
    slots: entries
      .filter((entry) => entry.year === id)
      .map((entry) => ({
        id: `${id}-${entry.month}-${entry.half}-${entry.raceInstanceId}`,
        label: entry.turnLabel,
        races: [{ ...entry }]
      }))
  }));
}

/** Angular assigns +3 affinity for a G1 shared with one parent and +6 when
 * both P1 and P2 share the same saddle group. */
export async function loadOptimalRaceRecommendations(
  p1Wins: readonly number[],
  p2Wins: readonly number[]
): Promise<OptimalRaceRecommendation[]> {
  const races = await raceMappings();
  const groupBySaddle = await loadG1SaddleGroups();
  const raceByGroup = new Map<number, { race: RaceMapping; saddleId: number }>();
  for (const race of races)
    for (const saddle of race.win_saddles ?? []) {
      const type = Number(saddle.win_saddle_type);
      const label = String(saddle.win_saddle_type_label ?? '').toLocaleUpperCase();
      const groupId = Number(saddle.group_id);
      if (!Number.isFinite(groupId) || (type !== 3 && label !== 'G1')) continue;
      groupBySaddle.set(Number(saddle.saddle_id), groupId);
      if (!raceByGroup.has(groupId))
        raceByGroup.set(groupId, { race, saddleId: Number(saddle.saddle_id) });
    }

  const p1Groups = new Set(
    p1Wins
      .map(Number)
      .map((id) => groupBySaddle.get(id))
      .filter((id): id is number => id !== undefined)
  );

  const p2Groups = new Set(
    p2Wins
      .map(Number)
      .map((id) => groupBySaddle.get(id))
      .filter((id): id is number => id !== undefined)
  );

  const recommendations = [...new Set([...p1Groups, ...p2Groups])]
    .flatMap((groupId) => {
      const source = raceByGroup.get(groupId);
      if (!source) return [];
      const overlapsP1 = p1Groups.has(groupId);
      const overlapsP2 = p2Groups.has(groupId);
      const overlapCount = (overlapsP1 && overlapsP2 ? 2 : 1) as 1 | 2;
      const slot = raceSlots(source.race)[0];
      return [
        {
          groupId,
          saddleId: source.saddleId,
          raceInstanceId: source.race.race_instance_id,
          name: source.race.name,
          shortName: source.race.short_name,
          scheduleLabel: slot?.label ?? '',
          year: slot?.year ?? 'senior',
          month: slot?.month ?? 0,
          half: slot?.half ?? 0,
          image: raceImage(source.race),
          grade: grade(source.race.grade),
          overlapsP1,
          overlapsP2,
          overlapCount,
          affinityGain: (overlapCount * 3) as 3 | 6
        }
      ];
    })
    .sort(
      (left, right) =>
        right.overlapCount - left.overlapCount ||
        left.raceInstanceId - right.raceInstanceId ||
        left.name.localeCompare(right.name)
    );

  const usedSlots = new Set<string>();
  return recommendations.map((recommendation) => {
    const race = raceByGroup.get(recommendation.groupId)!.race;
    const slot = raceSlots(race).find(
      (candidate) => !usedSlots.has(slotKey(candidate.year, candidate.month, candidate.half))
    );

    // Match Angular's scheduler: higher-priority recommendations claim the
    // first free turn; a race with no remaining turn is not placed on the calendar.
    if (!slot) return { ...recommendation, month: 0, half: 0, scheduleLabel: '' };

    usedSlots.add(slotKey(slot.year, slot.month, slot.half));
    return {
      ...recommendation,
      year: slot.year,
      month: slot.month,
      half: slot.half,
      scheduleLabel: slot.label
    };
  });
}

export function optimalRaceSchedule(
  recommendations: readonly OptimalRaceRecommendation[]
): RaceScheduleYear[] {
  return yearOrder.map((id) => ({
    id,
    label: yearLabels[id],
    slots: recommendations
      .filter((race) => race.year === id && race.month > 0)
      .sort((left, right) => left.month - right.month || left.half - right.half)
      .map((race) => {
        return {
          id: `${id}-${race.month}-${race.half}-${race.groupId}`,
          label: race.scheduleLabel,
          races: [
            {
              id: String(race.raceInstanceId),
              name: race.name,
              shortName: race.shortName,
              grade: race.grade,
              image: race.image,
              affinityGain: race.affinityGain
            }
          ]
        };
      })
  }));
}
