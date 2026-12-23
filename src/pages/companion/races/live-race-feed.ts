import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import { ordinalPlace } from '@/lib/race/replay/race-display';

export type LiveRaceEventKind = 'phase' | 'skill' | 'rushed' | 'finish';

export interface LiveRaceEvent {
  id: string;
  time: number;
  kind: LiveRaceEventKind;
  title: string;
  detail?: string;
  runnerIndex?: number;
  runnerName?: string;
  gate?: number;
}

const SKILL_EVENT_TYPE = 3;

const EVENT_KIND_ORDER: Record<LiveRaceEventKind, number> = {
  phase: 0,
  rushed: 1,
  skill: 2,
  finish: 3
};

const PHASE_THRESHOLDS = [
  { key: 'mid', title: 'Mid-race', fraction: 1 / 6 },
  { key: 'late', title: 'Late-race', fraction: 2 / 3 },
  { key: 'final', title: 'Final stretch', fraction: 5 / 6 }
] as const;

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00.0';

  const totalTenths = Math.floor(seconds * 10 + 1e-6);
  const minutes = Math.floor(totalTenths / 600);
  const wholeSeconds = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;

  return `${minutes}:${String(wholeSeconds).padStart(2, '0')}.${tenths}`;
}

function recordedCrossingTime(runner: RaceRunner): number | undefined {
  const raw = runner.result?.finishTimeRaw;
  if (raw !== undefined && Number.isFinite(raw) && raw > 0) return raw;

  const fallback = runner.result?.finishTime;
  if (fallback !== undefined && Number.isFinite(fallback) && fallback > 0) return fallback;

  return undefined;
}

function runnerDisplayName(runner: RaceRunner | undefined, runnerIndex: number): string {
  if (runner?.name) return runner.name;
  return `Gate ${runnerIndex + 1}`;
}

function compareEventsChronological(
  a: LiveRaceEvent,
  b: LiveRaceEvent,
  finishOrder?: ReadonlyMap<string, number>
): number {
  const timeDiff = a.time - b.time;
  if (timeDiff !== 0) return timeDiff;

  const kindDiff = EVENT_KIND_ORDER[a.kind] - EVENT_KIND_ORDER[b.kind];
  if (kindDiff !== 0) return kindDiff;

  if (a.kind === 'finish' && b.kind === 'finish' && finishOrder) {
    const rankDiff = (finishOrder.get(a.id) ?? Infinity) - (finishOrder.get(b.id) ?? Infinity);
    if (rankDiff !== 0) return rankDiff;
  }

  return (a.gate ?? 0) - (b.gate ?? 0) || a.id.localeCompare(b.id);
}

export function buildLiveRaceTimeline(
  capture: ParsedRaceCapture,
  options: { skillNames: Map<number, string>; distanceMax: number }
): LiveRaceEvent[] {
  const { skillNames, distanceMax } = options;
  const events: LiveRaceEvent[] = [];
  const runnerByIndex = new Map(capture.runners.map((runner) => [runner.index, runner]));

  for (let i = 0; i < capture.events.length; i += 1) {
    const event = capture.events[i]!;
    if (event.type !== SKILL_EVENT_TYPE) continue;
    if (!Number.isFinite(event.frameTime)) continue;

    const runnerIndex = event.params[0];
    const skillId = event.params[1];
    if (runnerIndex === undefined || !Number.isInteger(runnerIndex)) continue;
    if (skillId === undefined || !Number.isFinite(skillId)) continue;

    const runner = runnerByIndex.get(runnerIndex);
    const title = skillNames.get(skillId) ?? `Skill #${skillId}`;

    events.push({
      id: `skill-${i}-${runnerIndex}-${skillId}`,
      time: event.frameTime,
      kind: 'skill',
      title,
      runnerIndex,
      runnerName: runnerDisplayName(runner, runnerIndex),
      gate: runnerIndex + 1
    });
  }

  const prevTemptation = new Map<number, number>();
  const emittedPhases = new Set<string>();
  const frameFinishTimes = new Map<number, number>();

  for (let frameIndex = 0; frameIndex < capture.frames.length; frameIndex += 1) {
    const frame = capture.frames[frameIndex]!;
    if (!Number.isFinite(frame.time)) continue;

    let leaderDistance = 0;

    for (const runner of capture.runners) {
      const horse = frame.horses[runner.index];
      if (!horse) continue;

      if (horse.distance > leaderDistance) {
        leaderDistance = horse.distance;
      }

      const previousMode = prevTemptation.get(runner.index) ?? 0;
      const currentMode = horse.temptationMode ?? 0;
      if (previousMode === 0 && currentMode > 0) {
        events.push({
          id: `rushed-${runner.index}-${frameIndex}`,
          time: frame.time,
          kind: 'rushed',
          title: 'Rushed',
          runnerIndex: runner.index,
          runnerName: runnerDisplayName(runner, runner.index),
          gate: runner.index + 1
        });
      }
      prevTemptation.set(runner.index, currentMode);

      if (distanceMax > 0 && horse.distance >= distanceMax && !frameFinishTimes.has(runner.index)) {
        frameFinishTimes.set(runner.index, frame.time);
      }
    }

    if (distanceMax > 0) {
      for (const phase of PHASE_THRESHOLDS) {
        if (emittedPhases.has(phase.key)) continue;

        const thresholdDistance = distanceMax * phase.fraction;
        if (leaderDistance >= thresholdDistance) {
          emittedPhases.add(phase.key);
          events.push({
            id: `phase-${phase.key}`,
            time: frame.time,
            kind: 'phase',
            title: phase.title,
            detail: `${Math.round(thresholdDistance).toLocaleString('en-US')} m`
          });
        }
      }
    }
  }

  const finishCrossings: { runner: RaceRunner; time: number }[] = [];
  for (const runner of capture.runners) {
    const crossingTime = recordedCrossingTime(runner) ?? frameFinishTimes.get(runner.index);
    if (crossingTime === undefined) continue;

    finishCrossings.push({ runner, time: crossingTime });
  }

  // Assign crossing labels strictly in crossing order so nothing leaks before a runner crosses.
  finishCrossings.sort(
    (a, b) =>
      a.time - b.time ||
      (a.runner.result?.finishOrder ?? Infinity) - (b.runner.result?.finishOrder ?? Infinity) ||
      a.runner.index - b.runner.index
  );

  const finishRanks = new Map<string, number>();

  for (let i = 0; i < finishCrossings.length; i += 1) {
    const { runner, time } = finishCrossings[i]!;
    const id = `finish-${runner.index}`;
    finishRanks.set(id, i + 1);
    events.push({
      id,
      time,
      kind: 'finish',
      title: `Finished ${ordinalPlace(i + 1)}`,
      detail: formatClock(time),
      runnerIndex: runner.index,
      runnerName: runnerDisplayName(runner, runner.index),
      gate: runner.index + 1
    });
  }

  return events.sort((a, b) => compareEventsChronological(a, b, finishRanks));
}

export function visibleLiveRaceEvents(
  timeline: readonly LiveRaceEvent[],
  currentTime: number
): LiveRaceEvent[] {
  const visible = timeline.filter((event) => event.time <= currentTime);
  // Keep chronological order for same-time ties (e.g. 1st before 2nd) while surfacing newer times first.
  visible.sort((a, b) => {
    if (b.time !== a.time) return b.time - a.time;
    return EVENT_KIND_ORDER[b.kind] - EVENT_KIND_ORDER[a.kind];
  });
  return visible;
}

export function liveRacePhaseLabel(
  leaderDistance: number,
  distanceMax: number,
  finished: boolean
): string {
  if (finished) return 'Finished';
  if (!Number.isFinite(leaderDistance) || leaderDistance <= 0) return 'At gate';

  if (distanceMax > 0) {
    if (leaderDistance >= distanceMax * (5 / 6)) return 'Final stretch';
    if (leaderDistance >= distanceMax * (2 / 3)) return 'Late-race';
    if (leaderDistance >= distanceMax * (1 / 6)) return 'Mid-race';
  }

  return 'Opening';
}

export function pickLiveInitialRunner(capture: ParsedRaceCapture): string {
  const byGate = [...capture.runners].sort((a, b) => a.index - b.index);
  const playerRunner = byGate.find((runner) => runner.isPlayer);
  return playerRunner ? String(playerRunner.index) : '0';
}
