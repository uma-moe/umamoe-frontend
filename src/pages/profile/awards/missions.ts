import { fields } from '../records/records-data';

export interface MissionStatus {
  complete: boolean;
  progress: number | null;
  date: string;
}

export function readMissions(records: unknown, routineDailies: ReadonlySet<number>) {
  if (!Array.isArray(records)) throw new Error('Invalid missions');
  const missions = new Map<number, MissionStatus>();
  for (const row of records) {
    if (!fields(row)) throw new Error('Invalid mission record');
    const meta = fields(row.meta_json) ? row.meta_json : {};
    if (row.kind !== 'mission' && !(row.kind === 'achievement' && meta.category === 'mission'))
      continue;
    const id = row.item_id;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) continue;
    if (routineDailies.has(id)) continue;

    const progress = meta.progress;
    if (
      progress != null &&
      (typeof progress !== 'number' || !Number.isSafeInteger(progress) || progress < 0)
    )
      continue;
    if (meta.completed != null && typeof meta.completed !== 'boolean') continue;
    missions.set(id, {
      complete: meta.completed === true || (!('completed' in meta) && !('progress' in meta)),
      progress: typeof progress === 'number' ? progress : null,
      date: typeof row.unlocked_at === 'string' ? row.unlocked_at : ''
    });
  }
  return missions;
}

export function missionGroup(type: number, name: string) {
  if (name.startsWith('Daily:')) return 'Event dailies';

  switch (type) {
    case 3:
      return 'Main';
    case 4:
      return 'Special';
    case 6:
      return 'Trainer';
    default:
      return 'Events';
  }
}

export interface MissionWindow {
  start: number;
  end: number;
}

const calendarDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric'
});

export function missionTiming(period: MissionWindow, now: number) {
  if (now < period.start) return 'Opens ' + calendarDate.format(period.start);

  const last = period.end - 1;
  if (now >= period.end) return 'Ended ' + calendarDate.format(last);
  if (new Date(last).getUTCFullYear() === 2050) return '';

  return 'Ends ' + calendarDate.format(last);
}

export function missionDates(period: MissionWindow) {
  const utcTime = (time: number) => new Date(time).toISOString().slice(0, 16).replace('T', ' ');
  if (new Date(period.end - 1).getUTCFullYear() === 2050) return '';

  return utcTime(period.start) + ' to ' + utcTime(period.end - 1) + ' UTC';
}
