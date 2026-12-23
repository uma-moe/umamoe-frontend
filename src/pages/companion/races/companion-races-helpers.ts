import { parseRaceCaptures, type ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
import type { CourseData } from '@/pages/competitive/race-analysis/replay/replay-course';
import type { LiveRaceDataPayload, LiveRaceKind } from '../companion-live-state';
import type {
  RecordedRaceItem,
  RecordedRaceKind,
  RecordedRaceSource
} from './companion-races-client';

export type RaceKindFilter = 'all' | RecordedRaceKind;

export interface RaceSourceCounts {
  local: number;
  cloud: number;
  both: number;
}

const LIVE_RACE_KIND_LABELS: Record<LiveRaceKind, string> = {
  career: 'Career',
  cm: 'Champions Meeting',
  room_match: 'Room Match',
  tt: 'Team Trials',
  other: 'Live Race'
};

const RECORDED_RACE_KIND_LABELS: Record<RecordedRaceKind, string> = {
  cm: 'CM',
  room_match: 'Room Match',
  tt: 'Team Trials'
};

const RECORDED_RACE_SOURCE_LABELS: Record<RecordedRaceSource, string> = {
  local: 'Local',
  cloud: 'Cloud',
  both: 'Local / Cloud'
};

export function liveRaceKindLabel(kind: LiveRaceKind): string {
  return LIVE_RACE_KIND_LABELS[kind];
}

export function recordedRaceKindLabel(kind: RecordedRaceKind): string {
  return RECORDED_RACE_KIND_LABELS[kind];
}

export function recordedRaceSourceLabel(source: RecordedRaceSource): string {
  return RECORDED_RACE_SOURCE_LABELS[source];
}

export function recordedRaceCourseId(item: RecordedRaceItem): number | null {
  if (item.courseId !== null) return item.courseId;

  const summary = item.cloudRow?.summary;
  if (!summary || typeof summary !== 'object') return null;

  const candidate = Number(summary.course_id ?? summary.courseId);
  return Number.isSafeInteger(candidate) && candidate > 0 ? candidate : null;
}

export function liveRaceCourseId(liveRace: LiveRaceDataPayload): number | null {
  if (liveRace.course_id !== null && liveRace.course_id > 0) return liveRace.course_id;

  const candidate = Number(liveRace.summary.course_id ?? liveRace.summary.courseId);
  return Number.isSafeInteger(candidate) && candidate > 0 ? candidate : null;
}

export function formatCourseLabel(courseId: number | null, courses?: CourseData): string | null {
  if (courseId === null || courseId <= 0) return null;

  const course = courses?.courses[String(courseId)];
  if (!course) return `Course ${courseId}`;

  const trackName = courses.names[course.raceTrackId] ?? `Track ${course.raceTrackId}`;
  const distance = `${Math.round(course.distance).toLocaleString('en-US')} m`;
  const surface = course.surface === 1 ? 'Turf' : course.surface === 2 ? 'Dirt' : '';

  return surface ? `${trackName} ${distance} ${surface}` : `${trackName} ${distance}`;
}

export function formatLiveRaceHeadline(
  liveRace: LiveRaceDataPayload,
  courses?: CourseData
): string {
  const kindLabel = liveRaceKindLabel(liveRace.race_kind);
  const courseLabel = formatCourseLabel(liveRaceCourseId(liveRace), courses);
  return courseLabel ? `${kindLabel} at ${courseLabel}` : kindLabel;
}

export function formatRaceSummary(item: RecordedRaceItem, courses?: CourseData): string {
  const parts: string[] = [];

  if (item.cmId !== null) {
    parts.push(`CM ${item.cmId}`);
  }

  const courseLabel = formatCourseLabel(recordedRaceCourseId(item), courses);
  if (courseLabel) {
    parts.push(courseLabel);
  }

  if (item.rounds !== null && item.rounds > 0) {
    parts.push(item.rounds === 1 ? '1 round' : `${item.rounds} rounds`);
  }

  if (item.totalScore !== null) {
    parts.push(`${item.totalScore.toLocaleString('en-US')} pts`);
  }

  if (item.opponent) {
    parts.push(`vs ${item.opponent}`);
  }

  if (parts.length > 0) return parts.join(', ');

  if (item.raceId !== null) return `Race ${item.raceId}`;

  return item.localEntry?.fileName ?? '-';
}

export function formatRaceTimestamp(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '-';

  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '-';

  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) return '-';

  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function filterRecordedRaces(
  items: RecordedRaceItem[],
  filter: RaceKindFilter
): RecordedRaceItem[] {
  if (filter === 'all') return items;

  return items.filter((item) => item.kind === filter);
}

export function countRecordedRacesByKind(
  items: RecordedRaceItem[]
): Record<RaceKindFilter, number> {
  const counts: Record<RaceKindFilter, number> = {
    all: items.length,
    cm: 0,
    room_match: 0,
    tt: 0
  };

  for (const item of items) {
    counts[item.kind] += 1;
  }

  return counts;
}

export function countRecordedRacesBySource(items: RecordedRaceItem[]): RaceSourceCounts {
  const counts: RaceSourceCounts = {
    local: 0,
    cloud: 0,
    both: 0
  };

  for (const item of items) {
    counts[item.source] += 1;
  }

  return counts;
}

export function canShowLiveRacePayload(liveRace: LiveRaceDataPayload | null): boolean {
  if (!liveRace) return false;

  return Object.keys(liveRace.payload).length > 0;
}

function unwrapPayload(payload: unknown): unknown {
  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    if (!trimmed) {
      throw new Error('Race payload is empty.');
    }
    return JSON.parse(trimmed) as unknown;
  }

  return payload;
}

export function parseRacePayloadCaptures(
  payload: unknown,
  fileName: string,
  recordedAtMs?: number
): ParsedRaceCapture[] {
  const unwrapped = unwrapPayload(payload);
  if (unwrapped === null || typeof unwrapped !== 'object') {
    throw new Error('Race payload is missing or invalid.');
  }

  const parsed = parseRaceCaptures(unwrapped, fileName, recordedAtMs);
  if (parsed.length === 0) {
    throw new Error('No race rounds were found in this payload.');
  }

  return parsed;
}
