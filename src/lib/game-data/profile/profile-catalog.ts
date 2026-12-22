import { resourceCache } from '@/services/resources/resource-cache';

interface Course {
  venue: string | null;
  distance: number | null;
  ground: number | null;
}

interface Trophy extends Course {
  art?: string;
  name: string;
  grade: number;
  banner: number;
}

interface Title {
  art?: string;
  name: string;
  goal: string | null;
  rank: number | null;
}

export type MeetingCatalog = ReadonlyMap<number, Course & { name: string }>;

export type CompetitionRegion = 'global' | 'jp';

export interface CompetitionPhase {
  kind: 'cm' | 'loh';
  region: CompetitionRegion;
  id: number;
  phase: number;
  start: number;
  end: number;
}

export interface ProfileCatalog {
  competitions: CompetitionPhase[];
  meetings: MeetingCatalog;
  meetingsJp: MeetingCatalog;
  titles: ReadonlyMap<number, Title>;
  trophies: ReadonlyMap<number, Trophy>;
  routineDailies: ReadonlySet<number>;
}

export interface MissionReward {
  id: number;
  category: number;
  name: string | null;
  quantity: number;
  art: string | null;
  icon?: string;
}

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function row(value: unknown) {
  if (!isRow(value)) throw new Error('Invalid profile catalog entry');

  return value;
}

function integer(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('Invalid number in the profile catalog');
  }

  return value;
}

function text(value: unknown) {
  if (typeof value !== 'string') throw new Error('Invalid text in the profile catalog');

  return value;
}

const titlePath = /^\/art\/ui\/titles\/(?:heroes\/)?\d+\.webp$/;
const trophyPath = /^\/art\/races\/trophies\/(?:tracks\/)?\d+\.webp$/;
const rewardPath =
  /^\/art\/(?:items\/\d+|support-cards\/\d+\/half|characters\/\d+\/icon|umas\/\d+\/portrait)\.webp$/;
const rewardIconPath =
  /^\/art\/(?:items\/pieces\/\d+|ui\/titles\/(?:heroes\/)?\d+|umas\/\d+-\d+\/dress)\.webp$/;

function artwork(value: unknown, pattern: RegExp) {
  if (value == null) return undefined;
  if (typeof value !== 'string' || !pattern.test(value)) {
    throw new Error('Invalid profile catalog artwork');
  }

  return value;
}

function course(data: Row) {
  return {
    name: text(data.name),
    venue: data.venue == null ? null : text(data.venue),
    distance: data.distance == null ? null : integer(data.distance),
    ground: data.ground == null ? null : integer(data.ground)
  };
}

function indexById<T>(values: unknown, decode: (data: Row) => T) {
  if (!Array.isArray(values) || !values.length) throw new Error('Missing profile catalog');

  const entries = new Map<number, T>();
  for (const value of values) {
    const data = row(value);
    const id = integer(data.id);
    if (!id || entries.has(id)) throw new Error('Invalid profile catalog ID');

    entries.set(id, decode(data));
  }

  return entries;
}

function competitionPhases(entries: unknown): CompetitionPhase[] {
  if (!Array.isArray(entries)) return [];

  const phases: CompetitionPhase[] = [];
  for (const entry of entries) {
    if (!isRow(entry)) continue;

    const { kind, region, id, phase, start, end } = entry;
    if (kind !== 'cm' && kind !== 'loh') continue;
    if (region !== 'global' && region !== 'jp') continue;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) continue;
    if (typeof phase !== 'number' || !Number.isInteger(phase) || phase < 0) continue;
    if (phase > (kind === 'cm' ? 3 : 2)) continue;
    if (typeof start !== 'number' || typeof end !== 'number' || start >= end) continue;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) continue;

    phases.push({ kind, region, id, phase, start, end });
  }

  return phases;
}

function indexMeetings(
  entries: unknown,
  phases: CompetitionPhase[],
  region: CompetitionRegion
): MeetingCatalog {
  const meetings = indexById(entries, course);
  const counts = new Map<string, number>();
  for (const { name } of meetings.values()) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  // Cup names can repeat within one year, even on the same course.
  for (const [id, meeting] of meetings) {
    if (counts.get(meeting.name) === 1) continue;

    const first = phases.find(
      (row) => row.kind === 'cm' && row.region === region && row.id === id && row.phase === 1
    );
    const edition = first
      ? new Date(first.start).toLocaleDateString('en-GB', {
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC'
        })
      : '#' + id;
    meeting.name += ' (' + edition + ')';
  }

  return meetings;
}

export function readProfileCatalog(value: unknown): ProfileCatalog {
  const data = row(value);
  if (!Array.isArray(data.routineDailies)) throw new Error('Missing daily mission IDs');

  const competitions = competitionPhases(data.competitions);
  return {
    competitions,
    routineDailies: new Set(data.routineDailies.map(integer)),
    titles: indexById(data.titles, (title) => ({
      name: text(title.name),
      art: artwork(title.art, titlePath),
      goal: title.goal == null ? null : text(title.goal),
      rank: title.rank == null ? null : integer(title.rank)
    })),
    meetings: indexMeetings(data.meetings, competitions, 'global'),
    meetingsJp:
      Array.isArray(data.meetingsJp) && data.meetingsJp.length
        ? indexMeetings(data.meetingsJp, competitions, 'jp')
        : new Map(),
    trophies: indexById(data.trophies, (trophy) => ({
      ...course(trophy),
      art: artwork(trophy.art, trophyPath),
      grade: integer(trophy.grade),
      banner: integer(trophy.banner)
    }))
  };
}

function reward(value: unknown): MissionReward {
  const data = row(value);

  return {
    id: integer(data.id),
    category: integer(data.category),
    name: data.name == null ? null : text(data.name),
    quantity: integer(data.quantity),
    art: artwork(data.art, rewardPath) ?? null,
    icon: artwork(data.icon, rewardIconPath)
  };
}

export function readMissionCatalog(value: unknown) {
  if (!Array.isArray(value) || !value.length) throw new Error('Missing mission catalog');

  const seen = new Set<number>();
  return value.map((entry: unknown) => {
    const data = row(entry);
    const id = integer(data.id);
    const start = integer(data.start);
    const end = integer(data.end);
    if (!id || seen.has(id) || start >= end || !Number.isFinite(new Date(end).getTime())) {
      throw new Error('Invalid mission ID or schedule');
    }

    seen.add(id);
    return {
      id,
      start,
      end,
      type: integer(data.type),
      goal: integer(data.goal),
      name: text(data.name).replace(/\s+/g, ' '),
      reward: reward(data.reward)
    };
  });
}

export function loadProfileCatalog() {
  return resourceCache.load('profile_catalog', false, readProfileCatalog);
}

export function loadMissions() {
  return resourceCache.load('missions', false, readMissionCatalog);
}

export function courseLabel(course?: Course) {
  if (!course) return '';

  const surfaces: Record<number, string> = { 1: 'Turf', 2: 'Dirt' };
  const surface = surfaces[course.ground ?? 0];
  return [course.venue, surface, course.distance && course.distance.toLocaleString('en-US') + ' m']
    .filter(Boolean)
    .join(' ');
}
