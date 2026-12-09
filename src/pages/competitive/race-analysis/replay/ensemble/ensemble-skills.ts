import { resolveEncodedSkill, skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
import type { MonteCarloResult, SimulatorProc } from '@/pages/simulator/simulator-repository';
import type { SkillRarity } from '../stage/canvas/skill-chip-colors';

export interface EnsembleSkillSummary {
  source: number;
  skillId: number;
  name: string;
  rarity: SkillRarity;
  debuff: boolean;
  /** Fraction of races in which this skill activated at least once (0 to 1). */
  rate: number;
  startMedian: number;
  startP25: number;
  startP75: number;
  /** Median active duration in seconds (0 for instant skills like recoveries). */
  duration: number;
  distanceMedian: number;
  distanceP25: number;
  distanceP75: number;
  /** Half-second binned share (0 to 1) of races where this skill is active at each bin. */
  activeBins: Float32Array;
  binStart: number;
  binStep: number;
}

export interface EnsembleSkillTrack {
  byRunner: Map<number, EnsembleSkillSummary[]>;
  runs: number;
}

export interface ActiveEnsembleSkill {
  skill: EnsembleSkillSummary;
  /** Share of races with this skill active at the inspected time (0 to 1). */
  share: number;
}

const BIN_STEP_SECONDS = 0.5;
/** Instant skills (recoveries, immediate effects) remain visible briefly when they trigger. */
const INSTANT_DISPLAY_SECONDS = 1.6;

function isRivalDebuff(result: MonteCarloResult, run: number, proc: SimulatorProc): boolean {
  const trace = result.skill_procs?.[run];
  if (!trace) return false;

  const ownSlot = 1 << proc[0];
  const slice = trace.effects.slice(proc[8], proc[8] + proc[9]);
  return (
    slice.length > 0 &&
    slice.every(([, , targets, value]) => (targets & ownSlot) === 0 && value < 0)
  );
}

function sortedQuantile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const at = (sorted.length - 1) * p;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
}

/**
 * Builds a compact per-runner timeline of non-passive skill activations across all sampled races
 * so live playback can feed the race viewer's skill callouts in O(1) per runner per frame.
 */
export function buildEnsembleSkillTrack({
  result,
  skillCatalog,
  startTime = 0,
  endTime,
  timeAtDistance
}: {
  result: MonteCarloResult;
  skillCatalog?: Map<number, SkillData>;
  startTime?: number;
  endTime: number;
  timeAtDistance?: (distance: number) => number | undefined;
}): EnsembleSkillTrack | undefined {
  const runs = Math.max(1, result.runs);
  const span = Math.max(1, endTime - startTime);
  const binCount = Math.max(2, Math.ceil(span / BIN_STEP_SECONDS) + 1);
  const byRunner = new Map<number, EnsembleSkillSummary[]>();

  if (result.skill_procs && result.skill_procs.length > 0) {
    const grouped = new Map<
      string,
      {
        source: number;
        skillId: number;
        debuff: boolean;
        starts: number[];
        distances: number[];
        durations: number[];
        runsTriggered: Set<number>;
        counts: Int32Array;
        stamps: Int32Array;
      }
    >();

    const traceCount = result.skill_procs.length;
    const denom = Math.max(1, traceCount);

    for (let run = 0; run < traceCount; run++) {
      const trace = result.skill_procs[run];
      if (!trace) continue;

      for (const proc of trace.activations) {
        const source = proc[0];
        const skillId = proc[1];
        const start = proc[4];
        const dist = proc[5];
        const rawDuration = proc[6];
        // Negative duration marks always-on passive skills.
        if (rawDuration < 0) continue;

        const key = `${source}:${skillId}`;
        let entry = grouped.get(key);
        if (!entry) {
          entry = {
            source,
            skillId,
            debuff: isRivalDebuff(result, run, proc),
            starts: [],
            distances: [],
            durations: [],
            runsTriggered: new Set(),
            counts: new Int32Array(binCount),
            stamps: new Int32Array(binCount)
          };
          grouped.set(key, entry);
        }

        entry.starts.push(start);
        entry.distances.push(dist);
        if (rawDuration > 0) entry.durations.push(rawDuration);
        entry.runsTriggered.add(run);

        const activeSpan = rawDuration > 0 ? rawDuration : INSTANT_DISPLAY_SECONDS;
        const fromBin = Math.max(
          0,
          Math.min(binCount - 1, Math.floor((start - startTime) / BIN_STEP_SECONDS))
        );
        const toBin = Math.max(
          fromBin,
          Math.min(binCount - 1, Math.ceil((start + activeSpan - startTime) / BIN_STEP_SECONDS))
        );
        const runStamp = run + 1;
        for (let b = fromBin; b <= toBin; b++) {
          if (entry.stamps[b] !== runStamp) {
            entry.stamps[b] = runStamp;
            entry.counts[b]!++;
          }
        }
      }
    }

    for (const entry of grouped.values()) {
      entry.starts.sort((a, b) => a - b);
      entry.distances.sort((a, b) => a - b);
      entry.durations.sort((a, b) => a - b);

      const resolved = skillCatalog ? resolveEncodedSkill(skillCatalog, entry.skillId) : undefined;
      const activeBins = new Float32Array(binCount);
      for (let b = 0; b < binCount; b++) {
        activeBins[b] = entry.counts[b]! / denom;
      }

      const summary: EnsembleSkillSummary = {
        source: entry.source,
        skillId: entry.skillId,
        name: resolved?.skill?.name ?? 'Skill ' + entry.skillId,
        rarity: skillRarity(resolved?.skill, resolved?.inherited ?? false),
        debuff: entry.debuff,
        rate: entry.runsTriggered.size / denom,
        startMedian: sortedQuantile(entry.starts, 0.5),
        startP25: sortedQuantile(entry.starts, 0.25),
        startP75: sortedQuantile(entry.starts, 0.75),
        duration: entry.durations.length > 0 ? sortedQuantile(entry.durations, 0.5) : 0,
        distanceMedian: sortedQuantile(entry.distances, 0.5),
        distanceP25: sortedQuantile(entry.distances, 0.25),
        distanceP75: sortedQuantile(entry.distances, 0.75),
        activeBins,
        binStart: startTime,
        binStep: BIN_STEP_SECONDS
      };

      const list = byRunner.get(entry.source) ?? [];
      list.push(summary);
      byRunner.set(entry.source, list);
    }
  } else if (result.skills && result.skills.length > 0 && timeAtDistance) {
    // Fallback when only aggregate skill summaries are present (no per-race skill_procs).
    for (const row of result.skills) {
      if (row.mean_activation_distance_m == null || row.trigger_probability <= 0) continue;

      const start = timeAtDistance(row.mean_activation_distance_m);
      if (start === undefined) continue;

      const resolved = skillCatalog ? resolveEncodedSkill(skillCatalog, row.skill_id) : undefined;
      const activeBins = new Float32Array(binCount);
      const fromBin = Math.max(
        0,
        Math.min(binCount - 1, Math.floor((start - startTime) / BIN_STEP_SECONDS))
      );
      const toBin = Math.max(
        fromBin,
        Math.min(binCount - 1, Math.ceil((start + 2.5 - startTime) / BIN_STEP_SECONDS))
      );
      for (let b = fromBin; b <= toBin; b++) activeBins[b] = row.trigger_probability;

      const summary: EnsembleSkillSummary = {
        source: row.source_input_index,
        skillId: row.skill_id,
        name: resolved?.skill?.name ?? 'Skill ' + row.skill_id,
        rarity: skillRarity(resolved?.skill, resolved?.inherited ?? false),
        debuff: false,
        rate: row.trigger_probability,
        startMedian: start,
        startP25: start,
        startP75: start,
        duration: 2.5,
        distanceMedian: row.mean_activation_distance_m,
        distanceP25: Math.max(0, row.mean_activation_distance_m - 15),
        distanceP75: row.mean_activation_distance_m + 15,
        activeBins,
        binStart: startTime,
        binStep: BIN_STEP_SECONDS
      };

      const list = byRunner.get(row.source_input_index) ?? [];
      list.push(summary);
      byRunner.set(row.source_input_index, list);
    }
  }

  if (byRunner.size === 0) return undefined;

  for (const list of byRunner.values()) {
    list.sort((a, b) => b.rate - a.rate || a.startMedian - b.startMedian);
  }

  return { byRunner, runs };
}

/** O(1) per-skill lookup of skills actively firing for one runner at `time`. */
export function activeEnsembleSkillsAt(
  track: EnsembleSkillTrack | undefined,
  source: number,
  time: number,
  minShare = 0.12
): ActiveEnsembleSkill[] {
  if (!track) return [];

  const skills = track.byRunner.get(source);
  if (!skills?.length) return [];

  const active: ActiveEnsembleSkill[] = [];
  for (const skill of skills) {
    const pos = (time - skill.binStart) / skill.binStep;
    const idx = Math.round(pos);
    if (idx < 0 || idx >= skill.activeBins.length) continue;

    const share = skill.activeBins[idx]!;
    if (share >= minShare) active.push({ skill, share });
  }

  active.sort((a, b) => b.share - a.share || b.skill.rate - a.skill.rate);
  return active;
}
