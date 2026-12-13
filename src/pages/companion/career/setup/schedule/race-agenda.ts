import type { RaceBadgeData, RaceScheduleYear } from '@/components/game/race-types';
import {
  MONTH_LABELS,
  SCHEDULE_YEARS,
  scheduleEntryFor,
  type RaceScheduleEntry
} from '@/lib/game-data/racing/race-schedule-import';
import {
  normalizeRaceName,
  type OptimalRaceRecommendation,
  type RaceProgramEntry
} from '@/lib/game-data/racing/races';
import { parseScheduleTurnCode, resolveScheduleEntryProgram } from '../career-setup-state';
import type { GoalDay } from '../trainee-goals';

type Programs = ReadonlyMap<number, RaceProgramEntry> | null;

interface AgendaDate {
  slotId: string;
  date: string;
  order: number;
}

type AgendaItem = AgendaDate &
  (
    | { kind: 'goal'; day: GoalDay }
    | { kind: 'added'; entry: RaceScheduleEntry; program: RaceProgramEntry | null }
  );

function raceDate(entry: RaceScheduleEntry, program: RaceProgramEntry | null): AgendaDate | null {
  const year = SCHEDULE_YEARS.find((item) => item.value === entry.year);
  const slot = program ?? parseScheduleTurnCode(entry.turn);
  if (!year || !slot) return null;

  return {
    slotId: [year.id, slot.month, slot.half].join('-'),
    date: (slot.half === 1 ? 'Early ' : 'Late ') + MONTH_LABELS[slot.month - 1],
    order: (year.value - 1) * 24 + (slot.month - 1) * 2 + slot.half
  };
}

export function raceAgenda(
  goals: readonly GoalDay[],
  entries: readonly RaceScheduleEntry[],
  programs: Programs
) {
  const years = SCHEDULE_YEARS.map((year) => ({ ...year, items: new Array<AgendaItem>() }));
  const required = new Map<string, string[]>();
  const planned = new Map<string, RaceScheduleEntry[]>();
  const undated: RaceScheduleEntry[] = [];

  for (const day of goals) {
    const year = years.find((item) => item.shortLabel === day.year);
    if (!year) continue;

    year.items.push({ kind: 'goal', day, slotId: day.slotId, date: day.date, order: day.turn });
    const races = day.choices.filter((choice) => choice.kind === 'race');
    // Fan and results deadlines still allow a race on that turn.
    if (races.length)
      required.set(
        day.slotId,
        races.map((race) => race.name)
      );
  }

  for (const entry of entries) {
    const program = resolveScheduleEntryProgram(entry, programs);
    const date = raceDate(entry, program);
    const year = years.find((item) => item.value === entry.year);
    if (!date || !year) {
      undated.push(entry);
      continue;
    }

    year.items.push({ kind: 'added', entry, program, ...date });
    const existing = planned.get(date.slotId) ?? [];
    existing.push(entry);
    planned.set(date.slotId, existing);
  }

  for (const year of years) {
    year.items.sort((a, b) => a.order - b.order);
  }

  return { years, undated, required, planned };
}

type Agenda = ReturnType<typeof raceAgenda>;

export function planAdditions(agenda: Agenda, candidates: readonly RaceScheduleEntry[]) {
  const additions: RaceScheduleEntry[] = [];
  const bySlot = new Map<string, RaceScheduleEntry>();
  let unavailable = 0;
  let conflicts = 0;
  let included = 0;

  for (const entry of candidates) {
    const date = raceDate(entry, null);
    if (!date) {
      unavailable++;
      continue;
    }

    const slot = date.slotId;
    const planned = agenda.planned.get(slot);
    const goals = agenda.required.get(slot);
    const pending = bySlot.get(slot);
    if (goals || planned || pending) {
      const sameName = (name: string) => normalizeRaceName(name) === normalizeRaceName(entry.name);
      const matched =
        goals?.some(sameName) ||
        planned?.some((race) => sameName(race.name)) ||
        (pending && sameName(pending.name));
      if (matched) included++;
      else conflicts++;
      continue;
    }

    bySlot.set(slot, entry);
    additions.push(entry);
  }

  return { additions, unavailable, conflicts, included };
}

export function parentRaceEntries(
  recommendations: readonly OptimalRaceRecommendation[],
  programs: Programs
) {
  if (!programs) return [];

  const entries: RaceScheduleEntry[] = [];
  for (const rec of recommendations) {
    if (rec.month <= 0 || rec.half <= 0) continue;

    let match: RaceProgramEntry | undefined;
    for (const program of programs.values()) {
      if (program.raceInstanceId !== rec.raceInstanceId || !program.years.includes(rec.year))
        continue;

      match ??= program;
      if (program.month === rec.month && program.half === rec.half) {
        match = program;
        break;
      }
    }

    if (match) entries.push(scheduleEntryFor(match, rec.year));
  }

  return entries;
}

export function programDetails(program: RaceProgramEntry) {
  let surface = program.surface;
  if (program.ground === 1) surface = 'Turf';
  if (program.ground === 2) surface = 'Dirt';

  const length = program.distance ? program.distance.toLocaleString('en-US') + ' m' : '';
  return {
    course: [surface, length].filter(Boolean).join(' '),
    needFans: program.needFanCount ?? program.needFans
  };
}

export function availableRaces(years: RaceScheduleYear[], programs: Programs) {
  const byDate = new Map<string, RaceProgramEntry>();
  for (const program of programs?.values() ?? []) {
    for (const year of program.years) {
      const key = `${year}-${program.month}-${program.half}:${program.raceInstanceId}`;
      const current = byDate.get(key);
      if (!current || program.programId < current.programId) byDate.set(key, program);
    }
  }

  return years.flatMap((year) =>
    year.slots.flatMap((slot) =>
      slot.races.map((race: RaceBadgeData) => {
        const key = `${slot.id}:${race.id}`;
        const program = byDate.get(key);
        const details = program ? programDetails(program) : undefined;
        const yearLabel = year.label.replace(' Year', '');
        const description = [
          race.name,
          race.shortName,
          race.grade,
          yearLabel,
          slot.label,
          details?.course,
          program?.distance
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return {
          key,
          race,
          yearId: year.id,
          yearLabel,
          slotId: slot.id,
          date: slot.label,
          program,
          details,
          description
        };
      })
    )
  );
}
