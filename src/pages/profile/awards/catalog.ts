import {
  courseLabel,
  loadMissions,
  loadProfileCatalog,
  type MissionReward,
  type ProfileCatalog
} from '@/lib/game-data/profile/profile-catalog';
import type { RaceScheduleYear } from '@/components/game/race-types';
import { percent, type Award } from '../records/records-data';
import type { Population } from '../records/collection-progress';
import { missionDates, missionGroup, type MissionStatus, type MissionWindow } from './missions';

export type Kind = 'title' | 'trophy' | 'mission';
export const labels = { title: 'Titles', trophy: 'Trophies', mission: 'Missions' };
export interface Progress extends MissionStatus {
  award?: Award;
}
export interface Entry {
  art?: string;
  reward?: MissionReward;
  banner?: number;
  rank?: number | null;
  id: number;
  name: string;
  group: string;
  detail: string;
  goal?: number;
  window?: MissionWindow;
  raceDates?: RaceDates;
}
export type MissionScope = 'all' | 'available';

export interface CatalogRecords {
  awards: Award[];
  missions: ReadonlyMap<number, MissionStatus>;
}

export function recordsByKind(records: CatalogRecords, kind: Kind): ReadonlyMap<number, Progress> {
  if (kind === 'mission') return records.missions;

  const result = new Map<number, Progress>();
  for (const award of records.awards) {
    if (award.kind === kind)
      result.set(award.id, { award, date: award.date, complete: true, progress: null });
  }
  return result;
}

type Source =
  | { kind: 'mission'; missions: Awaited<ReturnType<typeof loadMissions>> }
  | { kind: 'title' | 'trophy'; catalog: ProfileCatalog };

export async function loadEntries(
  kind: Kind,
  progress: ReadonlyMap<number, Progress>,
  catalog?: ProfileCatalog
) {
  if (kind === 'mission') return entriesFor({ kind, missions: await loadMissions() }, progress);

  const data = entriesFor({ kind, catalog: catalog ?? (await loadProfileCatalog()) }, progress);
  if (kind === 'trophy') {
    try {
      const { loadRaceSchedule } = await import('@/lib/game-data/racing/races');
      const dates = trophyDates(await loadRaceSchedule());
      for (const entry of data.entries) {
        entry.raceDates = dates.get(entry.group + ' ' + entry.name);
      }
    } catch (error) {
      console.warn('Race dates unavailable', error);
    }
  }

  return data;
}

interface RaceDates {
  firstSlot: number;
  labels: string[];
}

function trophyDates(schedule: RaceScheduleYear[]) {
  // Trophy IDs and race instance IDs differ. Match the exact Global name and grade.
  const dates = new Map<string, RaceDates>();
  let order = 0;
  for (const year of schedule) {
    for (const slot of year.slots) {
      order++;
      const date = year.label.replace(/ Year$/, '') + ' ' + slot.label;
      for (const race of slot.races) {
        const key = race.grade + ' ' + race.name;
        const start = dates.get(key) ?? { firstSlot: order, labels: [] };
        if (!start.labels.includes(date)) start.labels.push(date);

        dates.set(key, start);
      }
    }
  }

  return dates;
}

export function entriesFor(source: Source, progress: ReadonlyMap<number, Progress>) {
  const { kind } = source;
  const entries = catalogEntries(source);
  const ids = new Set(entries.map((row) => row.id));

  for (const id of progress.keys()) {
    if (ids.has(id)) continue;

    const name = {
      title: 'Unlisted title',
      trophy: 'Unlisted trophy',
      mission: 'Unlisted mission'
    }[kind];
    entries.push({
      id,
      name,
      detail: 'Outside the Global catalog',
      group: 'Other'
    });
  }

  return { entries, progress };
}

type Catalog = ReturnType<typeof entriesFor>;

function requiredTrophy(id: number, grade: string) {
  // Hard event copies and scenario finals occupy separate trophy series.
  return id > 0 && id < 5000 && ['G1', 'G2', 'G3'].includes(grade);
}

export function completionistWins(catalog: ProfileCatalog, records: ReadonlyMap<number, Progress>) {
  const byTrainee = new Map<number, number>();
  let total = 0;
  let unknown = 0;

  for (const [id, race] of catalog.trophies) {
    if (!requiredTrophy(id, 'G' + race.grade)) continue;

    total++;
    const record = records.get(id);
    if (!record?.complete) continue;

    const winners = record.award?.winners;
    if (!winners?.length) {
      unknown++;
      continue;
    }

    for (const winner of winners) byTrainee.set(winner, (byTrainee.get(winner) ?? 0) + 1);
  }

  return { byTrainee, total, unknown };
}

export type CompletionistWins = ReturnType<typeof completionistWins>;

export function completionist(data: Catalog, trainee: number) {
  const entries = data.entries.filter((entry) => requiredTrophy(entry.id, entry.group));
  const progress = new Map<number, Progress>();
  for (const entry of entries) {
    const row = data.progress.get(entry.id);
    if (row?.complete && row.award?.winners.includes(trainee)) progress.set(entry.id, row);
  }
  return { entries, progress };
}

export function catalogProgress(
  data: Catalog,
  scope: MissionScope,
  now: number,
  known = data.progress.size > 0
) {
  const entries =
    scope === 'all'
      ? data.entries
      : data.entries.filter(({ window }) => window && window.start <= now && now < window.end);

  const categories = new Map<string, { total: number; completed: number }>();
  let completed = 0;
  let pending = 0;
  for (const entry of entries) {
    const category = categories.get(entry.group) ?? { total: 0, completed: 0 };
    category.total++;
    categories.set(entry.group, category);

    const record = data.progress.get(entry.id);
    if (!record) continue;

    if (record.complete) {
      category.completed++;
      completed++;
    } else pending++;
  }

  const groups = Array.from(categories, ([name, counts]) => ({ name, ...counts }));
  const all = { name: '', total: entries.length, completed };
  const options = [all, ...groups].map(({ name, total, completed }) => {
    const title = name || 'All categories';
    const count = total.toLocaleString('en-US');
    const summary = known ? completed.toLocaleString('en-US') + ' / ' + count : count;
    return { value: name, label: title, description: summary };
  });

  return { ...data, entries, completed, pending, groups, options };
}

export function completionRate(completed: number, total: number) {
  if (completed > 0 && completed * 1000 < total) return '<0.1%';
  if (completed < total && (total - completed) * 1000 < total) return '>99.9%';

  return percent(completed, total);
}

interface Selection {
  query: string;
  group: string;
  status: string;
  sort: string;
  population: Population;
  winnerName: (id: number) => string;
  now?: number;
}

export function filterCatalog(data: Catalog, selection: Selection) {
  const { group, status, sort, population, winnerName } = selection;
  const term = selection.query.toLowerCase().trim();
  const exactId = /^#\d+$/.test(term) ? Number(term.slice(1)) : null;
  const shown = data.entries.filter((entry) => {
    if (group && entry.group !== group) return false;

    const current = data.progress.get(entry.id);
    if (status === 'incomplete' && current?.complete) return false;
    if (status === 'complete' && !current?.complete) return false;
    if (status === 'started' && (!current || current.complete)) return false;
    if (!term) return true;
    if (exactId !== null) return entry.id === exactId;
    if (entry.raceDates?.labels.some((date) => date.toLowerCase().includes(term))) return true;

    if (
      [entry.name, entry.group, entry.detail, entry.reward?.name ?? '', String(entry.id)].some(
        (s) => s.toLowerCase().includes(term)
      )
    )
      return true;

    return current?.award?.winners.some((id) => winnerName(id).toLowerCase().includes(term));
  });

  if (sort === 'calendar') {
    const next = (entry: Entry) => entry.raceDates?.firstSlot ?? Number.MAX_SAFE_INTEGER;
    shown.sort((a, b) => next(a) - next(b));
  }

  if (sort === 'deadline') {
    const now = selection.now ?? Date.now();
    const deadline = (entry: Entry) => {
      const period = entry.window;
      if (
        !period ||
        now < period.start ||
        now >= period.end ||
        data.progress.get(entry.id)?.complete
      ) {
        return Number.MAX_SAFE_INTEGER;
      }

      return period.end;
    };

    shown.sort((a, b) => deadline(a) - deadline(b));
  }

  if (sort === 'closest') {
    const completion = (entry: Entry) => {
      const record = data.progress.get(entry.id);
      if (record?.complete || record?.progress == null || !entry.goal) return -1;

      return record.progress / entry.goal;
    };
    shown.sort((a, b) => completion(b) - completion(a));
  }

  if (sort === 'name') shown.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === 'id') {
    const priority = (entry: Entry) => {
      const record = data.progress.get(entry.id);
      if (!record) return 3;
      if (record.complete) return 2;

      const { window } = entry;
      const { now } = selection;
      if (window && now != null && (now < window.start || now >= window.end)) return 1;

      return 0;
    };
    shown.sort((a, b) => priority(a) - priority(b));
  }
  if (population.status === 'ready' && (sort === 'rare' || sort === 'common')) {
    const direction = sort === 'rare' ? 1 : -1;
    shown.sort(
      (a, b) =>
        direction * ((population.owners.get(a.id) ?? 0) - (population.owners.get(b.id) ?? 0)) ||
        a.id - b.id
    );
  }

  return shown;
}

function catalogEntries(source: Source): Entry[] {
  if (source.kind === 'mission') {
    return source.missions.map((m) => ({
      id: m.id,
      name: m.name,
      group: missionGroup(m.type, m.name),
      goal: m.goal,
      window: { start: m.start, end: m.end },
      detail: missionDates(m),
      reward: m.reward
    }));
  }

  if (source.kind === 'trophy') {
    return Array.from(source.catalog.trophies, ([id, race]) => ({
      id,
      name: race.name,
      art: race.art,
      group: race.grade ? 'G' + race.grade : 'Other',
      detail: courseLabel(race),
      banner: race.banner
    }));
  }

  return Array.from(source.catalog.titles, ([id, title]) => ({
    id,
    name: title.name,
    art: title.art,
    group: title.rank ? 'Rank ' + title.rank : 'Other',
    detail: title.goal ?? '',
    rank: title.rank
  }));
}
