import type { NeighborSnapshot, ShortCareerSnapshot } from '@/lib/activity/activity-types';
import { formatDuration } from '@/lib/activity/activity';

export interface CareerReading {
  time: string | null;
  fans: number;
  change: number | null;
  gap: number | null;
  finishes: number | null;
  active: number | null;
  selected: boolean;
}

export function timelineSpacing(readings: Pick<CareerReading, 'time' | 'gap'>[]) {
  const intervals: number[] = [];
  let previousTime: number | undefined;
  let shortest = Infinity;

  for (const [index, reading] of readings.entries()) {
    const time = reading.time == null ? undefined : Date.parse(reading.time);

    if (index > 0) {
      const elapsed = time != null && previousTime != null ? (time - previousTime) / 1000 : 0;
      const seconds = elapsed > 0 ? elapsed : (reading.gap ?? 0);
      intervals.push(seconds);

      if (seconds > 0) shortest = Math.min(shortest, seconds);
    }

    previousTime = time;
  }

  // One unit fits one label. Missing or coincident times still need a readable slot.
  const distances = intervals.map((seconds) => Math.max(1, seconds / shortest));
  const units = distances.reduce((total, distance) => total + distance, 1);

  return { distances, units, showSeconds: shortest < 60 };
}

export function snapshotDuration(seconds: number | null): string {
  if (seconds == null) return '-';
  if (seconds < 60) return `${seconds}s`;
  if (seconds >= 3600 || seconds % 60 === 0) return formatDuration(seconds);

  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function neighborReading(snapshot: NeighborSnapshot): CareerReading {
  return {
    time: snapshot.snapshot_time,
    fans: snapshot.fans,
    change: snapshot.fan_delta,
    gap: snapshot.gap_seconds,
    finishes: snapshot.career_count,
    active: snapshot.active_seconds,
    selected: false
  };
}

export function buildCareerTimelines(careers: ShortCareerSnapshot[]) {
  // Finish counts and active time are only supplied when a reading appears as a neighbor.
  const neighbors = new Map<number, NeighborSnapshot>();
  for (const career of careers) {
    for (const reading of career.prior_snapshots ?? []) neighbors.set(reading.snapshot_id, reading);
    for (const reading of career.next_snapshots ?? []) neighbors.set(reading.snapshot_id, reading);
  }

  return careers.map((career) => {
    const readings = (career.prior_snapshots ?? []).map(neighborReading);
    if (!readings.length) {
      readings.push({
        time: career.previous_snapshot_time,
        fans: career.previous_snapshot_fans,
        change: null,
        gap: null,
        finishes: null,
        active: null,
        selected: false
      });
    }

    const match = neighbors.get(career.snapshot_id);
    readings.push({
      time: career.snapshot_time,
      fans: career.current_fans,
      change: career.fan_gain,
      gap: career.snapshot_gap_seconds,
      finishes: match?.career_count ?? null,
      active: match?.active_seconds ?? null,
      selected: true
    });

    for (const next of career.next_snapshots ?? []) readings.push(neighborReading(next));

    return { career, readings };
  });
}
