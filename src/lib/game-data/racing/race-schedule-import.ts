import { normalizeRaceName, type RaceProgramEntry, type RaceYear } from './races';

/** One planned race, identified by the game's `(year, program_id)` pair. The rest is denormalized for display. */
export interface RaceScheduleEntry {
  year: number;
  program_id: number;
  /** The catalog's month-half pair, such as `05_02` for late May. */
  turn: string;
  name: string;
  grade: string;
}

/** A planned race as the API stores it. The rest comes from the local race catalog. */
export type StoredRaceScheduleEntry = Pick<RaceScheduleEntry, 'year' | 'program_id'>;

/** A catalog race offered for one career year. */
export interface ScheduleCatalogRace {
  year: RaceYear;
  program: RaceProgramEntry;
}

export interface RaceHistoryImport {
  entries: RaceScheduleEntry[];
  unmatched: string[];
}

export const SCHEDULE_YEARS = [
  { id: 'junior', value: 1, label: 'Junior Year', shortLabel: 'Junior' },
  { id: 'classic', value: 2, label: 'Classic Year', shortLabel: 'Classic' },
  { id: 'senior', value: 3, label: 'Senior Year', shortLabel: 'Senior' }
] as const satisfies ReadonlyArray<{
  id: RaceYear;
  value: number;
  label: string;
  shortLabel: string;
}>;

const MONTH_LABELS = [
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

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function identityKey(entry: Pick<RaceScheduleEntry, 'year' | 'program_id'>): string {
  return `${entry.year}:${entry.program_id}`;
}

function catalogKey(name: string, year: RaceYear, month: number, half: number): string {
  return `${normalizeRaceName(name)}|${year}|${month}|${half}`;
}

/** The only way an entry is built, so it always carries the catalog's name, grade and turn. */
export function scheduleEntryFor(program: RaceProgramEntry, year: RaceYear): RaceScheduleEntry {
  const scheduleYear = SCHEDULE_YEARS.find((option) => option.id === year);
  if (!scheduleYear) throw new Error(`Unknown career year: ${year}`);

  return {
    year: scheduleYear.value,
    program_id: program.programId,
    turn: `${pad2(program.month)}_${pad2(program.half)}`,
    name: program.name,
    grade: program.grade
  };
}

/**
 * Fills name, grade and turn from the catalog and sorts by career turn. A race the catalog lacks
 * keeps a placeholder, so saving the schedule again does not drop it.
 */
export function resolveScheduleEntries(
  stored: readonly StoredRaceScheduleEntry[],
  programs: ReadonlyMap<number, RaceProgramEntry>
): RaceScheduleEntry[] {
  const resolved = stored.map((entry) => {
    const program = programs.get(entry.program_id);
    const year = SCHEDULE_YEARS.find((option) => option.value === entry.year);
    if (program && year && program.years.includes(year.id))
      return scheduleEntryFor(program, year.id);

    return { ...entry, turn: '', name: `Race ${entry.program_id}`, grade: '-' };
  });

  return mergeScheduleEntries([], resolved);
}

/** Reads like `Classic May Late`, and falls back to the raw turn when it is not a month-half pair. */
export function scheduleEntryWhen(entry: Pick<RaceScheduleEntry, 'year' | 'turn'>): string {
  const year =
    SCHEDULE_YEARS.find((option) => option.value === entry.year)?.shortLabel ??
    `Year ${entry.year}`;
  const [month, half] = entry.turn.split('_').map(Number);
  const monthLabel = month === undefined ? undefined : MONTH_LABELS[month - 1];
  if (monthLabel === undefined || (half !== 1 && half !== 2)) return `${year} ${entry.turn}`;

  return `${year} ${monthLabel} ${half === 1 ? 'Early' : 'Late'}`;
}

/**
 * Every race a schedule can hold, one row per year it runs in, in career order.
 * Scenario variants share a name and turn under several program ids, and the lowest id is the base race.
 */
export function scheduleCatalog(
  programs: ReadonlyMap<number, RaceProgramEntry>
): ScheduleCatalogRace[] {
  const canonical = new Map<string, ScheduleCatalogRace>();
  for (const program of programs.values())
    for (const year of program.years) {
      const key = catalogKey(program.name, year, program.month, program.half);
      const current = canonical.get(key);
      if (!current || program.programId < current.program.programId)
        canonical.set(key, { year, program });
    }

  const yearIndex = (year: RaceYear) => SCHEDULE_YEARS.findIndex((option) => option.id === year);
  return [...canonical.values()].sort(
    (left, right) =>
      yearIndex(left.year) - yearIndex(right.year) ||
      left.program.month - right.program.month ||
      left.program.half - right.program.half ||
      left.program.grade.localeCompare(right.program.grade) ||
      left.program.name.localeCompare(right.program.name)
  );
}

/** Adds entries that are not already scheduled for their `(year, program_id)`, then sorts by career turn. */
export function mergeScheduleEntries(
  current: readonly RaceScheduleEntry[],
  added: readonly RaceScheduleEntry[]
): RaceScheduleEntry[] {
  const merged = new Map(current.map((entry) => [identityKey(entry), entry]));
  for (const entry of added)
    if (!merged.has(identityKey(entry))) merged.set(identityKey(entry), entry);

  return [...merged.values()].sort(
    (left, right) => left.year - right.year || left.turn.localeCompare(right.turn)
  );
}

function parseYear(value: unknown): RaceYear | undefined {
  const numeric = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (typeof numeric === 'number')
    return SCHEDULE_YEARS.find((option) => option.value === numeric)?.id;
  if (typeof value !== 'string') return undefined;

  const label = value.trim().toLowerCase();
  return SCHEDULE_YEARS.find(
    (option) => option.label.toLowerCase() === label || option.id === label
  )?.id;
}

/** The export writes turns as `MM_HH`: month 01-12, then half 01 (early) or 02 (late). */
function parseTurn(value: unknown): { month: number; half: number } | undefined {
  if (typeof value !== 'string') return undefined;

  const match = /^(\d{1,2})_(\d{1,2})$/.exec(value.trim());
  if (!match) return undefined;

  const month = Number(match[1]);
  const half = Number(match[2]);
  if (month < 1 || month > 12 || (half !== 1 && half !== 2)) return undefined;

  return { month, half };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describeHistoryRow(row: unknown, index: number): string {
  if (!isRecord(row) || typeof row.raceName !== 'string') return `Row ${index + 1}`;

  return `${row.raceName} (${String(row.year)}, ${String(row.turn)})`;
}

function resolveHistoryRow(
  row: unknown,
  catalog: ReadonlyMap<string, ScheduleCatalogRace>
): ScheduleCatalogRace | undefined {
  if (!isRecord(row) || typeof row.raceName !== 'string') return undefined;

  const year = parseYear(row.year);
  const turn = parseTurn(row.turn);
  if (!year || !turn) return undefined;

  return catalog.get(catalogKey(row.raceName, year, turn.month, turn.half));
}

/**
 * Turns a race history export (`raceName`, `grade`, `year`, `turn`, `position`) into schedule entries.
 * A race resolves by its name plus year plus turn, `position` is ignored, and repeats of the same
 * `(year, program_id)` keep the first. Throws when the export is not a list.
 */
export function importRaceHistory(
  json: unknown,
  programs: ReadonlyMap<number, RaceProgramEntry>
): RaceHistoryImport {
  if (!Array.isArray(json)) throw new Error('A race history export is a list of races.');

  const catalog = new Map<string, ScheduleCatalogRace>();
  for (const race of scheduleCatalog(programs)) {
    const { name, shortName, month, half } = race.program;
    for (const alias of [name, shortName])
      if (alias) catalog.set(catalogKey(alias, race.year, month, half), race);
  }

  const resolved: RaceScheduleEntry[] = [];
  const unmatched: string[] = [];
  json.forEach((row: unknown, index) => {
    const race = resolveHistoryRow(row, catalog);
    if (race) resolved.push(scheduleEntryFor(race.program, race.year));
    else unmatched.push(describeHistoryRow(row, index));
  });

  return { entries: mergeScheduleEntries([], resolved), unmatched };
}
