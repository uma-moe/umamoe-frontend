import type { ParsedRaceCapture, RaceHorseFrame } from '../capture/race-capture-parser';
import { raceFrameAtTime, raceTimeAtDistance } from './race-replay';

/** Four source-order values per horse: distance, lane, speed, HP. Retain all observed frames. */
export interface RaceTrajectory {
  sample: number;
  seed: number;
  count: number;
  times: Float64Array;
  values: Float32Array;
  finishTimes: number[];
  finishValues: Float32Array;
}

export function compactRaceTrajectory(
  capture: ParsedRaceCapture,
  sources: number[],
  sample: number,
  interval = 0
): RaceTrajectory {
  const count = capture.runners.length,
    distance = capture.raceDistance!;

  const finishes = capture.runners.map((_, gate) =>
    raceTimeAtDistance(capture.frames, distance, gate)
  );

  if (
    !distance ||
    sources.length !== count ||
    new Set(sources).size !== count ||
    sources.some((source) => !Number.isInteger(source) || source < 0 || source >= count) ||
    finishes.some((time) => time === undefined)
  )
    throw new Error('A sampled replay is missing a runner or its finish. Retry the batch.');
  // ponytail: Coarse report frames omit subsecond excursions; use the full sampled replay to inspect them. Finishes remain exact.
  const frames =
    interval > 0
      ? capture.frames.filter(
          (frame, index) =>
            index === 0 ||
            index === capture.frames.length - 1 ||
            Math.floor((frame.time - capture.frames[0]!.time) / interval) >
              Math.floor((capture.frames[index - 1]!.time - capture.frames[0]!.time) / interval)
        )
      : capture.frames;

  const times = Float64Array.from(frames, (frame) => frame.time),
    values = new Float32Array(times.length * count * 4),
    finishTimes = Array<number>(count),
    finishValues = new Float32Array(count * 4);

  sources.forEach((source, gate) => {
    finishTimes[source] = finishes[gate]!;
    const horse = raceFrameAtTime(capture.frames, finishes[gate]!)!.horses[gate]!;
    finishValues.set([distance, horse.lanePosition, horse.speed, horse.hp], source * 4);
  });

  for (let frame = 0; frame < times.length; frame++) {
    for (let gate = 0; gate < count; gate++) {
      const finished = times[frame]! >= finishes[gate]!;
      const source = sources[gate]!,
        offset = source * 4;

      if (finished) {
        values.set(finishValues.subarray(offset, offset + 4), (frame * count + source) * 4);
        values[(frame * count + source) * 4 + 2] = 0;
        continue;
      }

      const horse = frames[frame]!.horses[gate]!;
      values.set(
        [Math.min(distance, horse.distance), horse.lanePosition, horse.speed, horse.hp],
        (frame * count + source) * 4
      );
    }
  }

  return { sample, seed: capture.randomSeed!, count, times, values, finishTimes, finishValues };
}

/** Compare runners within their own race; freeze the field when that race's winner finishes. */
export function raceFieldSpread(trajectories: RaceTrajectory[], time: number) {
  const count = trajectories[0]?.count ?? 0,
    gaps = Array.from({ length: count }, () => [] as number[]);

  for (const trajectory of trajectories) {
    const frame = trajectoryAtTime(trajectory, Math.min(time, ...trajectory.finishTimes));
    let leader = 0;
    for (let source = 0; source < count; source++) leader = Math.max(leader, frame[source * 4]!);
    for (let source = 0; source < count; source++)
      gaps[source]!.push(Math.max(0, leader - frame[source * 4]!));
  }

  return gaps.map((values, source) => ({ source, ...summarizeSpread(values) }));
}

function summarizeSpread(values: number[]) {
  values.sort((a, b) => a - b);
  const q = (p: number) => {
    const at = (values.length - 1) * p,
      left = Math.floor(at);

    return values[left]! + (values[Math.ceil(at)]! - values[left]!) * (at - left);
  };

  return {
    mean: values.reduce((a, b) => a + b, 0) / values.length,
    p10: q(0.1),
    p25: q(0.25),
    median: q(0.5),
    p75: q(0.75),
    p90: q(0.9)
  };
}

/** One runner's progress at the same elapsed time; finishers stay at their finish line. */
export function raceDistanceSpread(trajectories: RaceTrajectory[], time: number, source: number) {
  const values = trajectories.map((trajectory) => trajectoryAtTime(trajectory, time)[source * 4]!);
  return {
    ...summarizeSpread(values),
    values,
    finished: trajectories.filter((trajectory) => time >= trajectory.finishTimes[source]!).length
  };
}

/** Interpolate at real elapsed simulation time, keeping finishers at the line. */
export function trajectoryAtTime(trajectory: RaceTrajectory, time: number): Float32Array {
  const { times, values, count } = trajectory,
    stride = count * 4;

  let low = 0,
    high = times.length - 1;

  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if (times[middle]! <= time) low = middle;
    else high = middle;
  }

  const fraction = Math.max(
    0,
    Math.min(1, (time - times[low]!) / Math.max(Number.EPSILON, times[high]! - times[low]!))
  );

  const frame = new Float32Array(stride);
  for (let source = 0; source < count; source++) {
    const offset = source * 4,
      finish = trajectory.finishTimes[source]!;

    if (time >= finish) {
      frame.set(trajectory.finishValues.subarray(offset, offset + 4), offset);
      frame[offset + 2] = 0;
      continue;
    }

    const finishing = times[high]! >= finish,
      alpha = finishing
        ? Math.max(0, (time - times[low]!) / Math.max(Number.EPSILON, finish - times[low]!))
        : fraction;

    for (let i = 0; i < 4; i++) {
      const start = values[low * stride + offset + i]!,
        end = finishing
          ? trajectory.finishValues[offset + i]!
          : values[high * stride + offset + i]!;

      frame[offset + i] = start + (end - start) * alpha;
    }
  }

  return frame;
}

export function meanRaceCapture(
  trajectories: RaceTrajectory[],
  reference: ParsedRaceCapture
): ParsedRaceCapture {
  if (!trajectories.length)
    throw new Error('Load the sampled trajectories before calculating their mean.');
  const count = reference.runners.length;
  if (trajectories.some((trajectory) => trajectory.count !== count))
    throw new Error('The sampled replay fields do not match.');
  const end = Math.max(...trajectories.flatMap((trajectory) => trajectory.finishTimes));
  const times = Array.from({ length: Math.ceil(end) }, (_, index) => index).concat(end);
  return {
    ...reference,
    fileName: 'Mean of ' + trajectories.length + ' simulations',
    randomSeed: undefined,
    events: [],
    detailed: undefined,
    // A mean has no actual race result, blocker, temptation event or skill activation.
    runners: reference.runners.map((runner) => ({ ...runner, result: undefined })),
    frames: times.map((time) => {
      const sums = new Float64Array(count * 4);
      for (const trajectory of trajectories) {
        const frame = trajectoryAtTime(trajectory, time);
        for (let i = 0; i < sums.length; i++) sums[i]! += frame[i]!;
      }

      const horses: RaceHorseFrame[] = Array.from({ length: count }, (_, source) => ({
        distance: sums[source * 4]! / trajectories.length,
        lanePosition: sums[source * 4 + 1]! / trajectories.length,
        speed: sums[source * 4 + 2]! / trajectories.length,
        hp: sums[source * 4 + 3]! / trajectories.length,
        temptationMode: 0,
        blockFrontHorseIndex: -1
      }));

      return { time, horses };
    })
  };
}

function trajectorySignal(
  trajectory: RaceTrajectory,
  frame: Float32Array,
  source: number,
  signal: string
): number {
  const offset = source * 4;
  if (signal === 'speed') return frame[offset + 2]! / 100;
  if (signal === 'hp')
    return (frame[offset + 3]! / Math.max(1, trajectory.values[offset + 3]!)) * 100;
  if (signal === 'gap') {
    let leader = 0;
    for (let runner = 0; runner < trajectory.count; runner++)
      leader = Math.max(leader, frame[runner * 4]!);
    return leader - frame[offset]!;
  }

  return frame[offset]!;
}

export function meanTrajectorySignal(
  trajectories: RaceTrajectory[],
  time: number,
  source: number,
  signal: string
): number {
  return (
    trajectories.reduce(
      (sum, trajectory) =>
        sum +
        trajectorySignal(
          trajectory,
          trajectoryAtTime(
            trajectory,
            signal === 'gap' ? Math.min(time, ...trajectory.finishTimes) : time
          ),
          source,
          signal
        ),
      0
    ) / trajectories.length
  );
}

/** Every runner's mean HP (% of her starting HP) and mean gap to her own race's leader, one value per time. */
export interface RaceSignalMeans {
  hp: Float64Array[];
  gap: Float64Array[];
}

/**
 * The same means as `meanTrajectorySignal`, for every runner in one pass over the races. A mean chart reads a runner's
 * line from here, so following another runner does not walk every race again.
 */
export function meanSignalSeries(
  trajectories: RaceTrajectory[],
  times: ArrayLike<number>
): RaceSignalMeans {
  const count = trajectories[0]?.count ?? 0;
  const hp = Array.from({ length: count }, () => new Float64Array(times.length)),
    gap = Array.from({ length: count }, () => new Float64Array(times.length));

  for (const trajectory of trajectories) {
    const winnerTime = Math.min(...trajectory.finishTimes);
    // Gaps freeze when the race's winner finishes, so every later time reads the same field.
    const frozenField = trajectoryAtTime(trajectory, winnerTime);

    for (let step = 0; step < times.length; step++) {
      const time = times[step]!;
      const frame = trajectoryAtTime(trajectory, time),
        field = time < winnerTime ? frame : frozenField;

      let leader = 0;
      for (let source = 0; source < count; source++) leader = Math.max(leader, field[source * 4]!);

      for (let source = 0; source < count; source++) {
        const offset = source * 4;
        hp[source]![step]! +=
          (frame[offset + 3]! / Math.max(1, trajectory.values[offset + 3]!)) * 100;
        gap[source]![step]! += leader - field[offset]!;
      }
    }
  }

  for (const series of [...hp, ...gap])
    for (let step = 0; step < series.length; step++) series[step]! /= trajectories.length;

  return { hp, gap };
}

export function trajectorySeries(
  trajectory: RaceTrajectory,
  source: number,
  signal: string
): number[][] {
  const stride = trajectory.count * 4;
  // ponytail: Background plots keep at most 241 points; use extrema buckets if subsecond spikes need inspection.
  const step = Math.max(1, Math.ceil(trajectory.times.length / 240));
  const indices = Array.from(
    { length: Math.ceil(trajectory.times.length / step) },
    (_, index) => index * step
  );

  if (indices.at(-1) !== trajectory.times.length - 1) indices.push(trajectory.times.length - 1);
  // Each point sits on a recorded frame, so it reads that frame directly; only gaps after the winner finishes need
  // the field frozen at her finish.
  const winnerTime = Math.min(...trajectory.finishTimes);
  const frozenField = signal === 'gap' ? trajectoryAtTime(trajectory, winnerTime) : undefined;

  return indices.map((frame) => {
    const time = trajectory.times[frame]!;
    const recorded = trajectory.values.subarray(frame * stride, (frame + 1) * stride);
    const field = frozenField !== undefined && time >= winnerTime ? frozenField : recorded;

    return [time, trajectorySignal(trajectory, field, source, signal)];
  });
}

export interface EnsembleBellCurve {
  /** Left edge of the sampled 1D KDE domain in metres. */
  min: number;
  /** Right edge of the sampled 1D KDE domain in metres. */
  max: number;
  /** Probability density (per metre) sampled uniformly across `[min, max]`. */
  density: Float32Array;
  /** Maximum density value in `density`. */
  peak: number;
}

export interface EnsembleRunnerSummary {
  source: number;
  meanDistance: number;
  p10Distance: number;
  p25Distance: number;
  medianDistance: number;
  p75Distance: number;
  p90Distance: number;
  meanLane: number;
  p10Lane: number;
  p25Lane: number;
  medianLane: number;
  p75Lane: number;
  p90Lane: number;
  finished: number;
  bellCurve?: EnsembleBellCurve;
}

/**
 * All sampled races evaluated at one elapsed time in flat runner-major typed arrays,
 * plus per-runner distance and lane summaries. Index `(source * races + race)` gives one race of one Uma.
 */
export interface EnsembleSampleFrame {
  count: number;
  races: number;
  distances: Float32Array;
  lanes: Float32Array;
  finished: Uint8Array;
  trailDistances?: Float32Array;
  trailLanes?: Float32Array;
  runners: EnsembleRunnerSummary[];
}

export type EnsembleSummaryDetail = 'leader' | 'median' | 'full';

export interface EnsembleSampleScratch {
  distances: Float32Array;
  lanes: Float32Array;
  finished: Uint8Array;
  trailDistances: Float32Array;
  trailLanes: Float32Array;
  distanceWork: Float32Array;
  laneWork: Float32Array;
  timeHints: Int32Array;
  trailHints: Int32Array;
  bellDensity: Float32Array[];
  bellRaw: Float32Array;
}

export interface SampleEnsembleOptions {
  /** Controls how much quantile/KDE work is done per frame ('full' includes bell curves). */
  summary?: EnsembleSummaryDetail;
  /** When non-empty, only these runner indices are interpolated and summarized. */
  visibleSources?: readonly number[];
  /**
   * Optional runner indices that still need exact medianDistance/medianLane when `summary` is `'leader'`
   * (for example, the single selected runner showing active skill callouts in stacked-dots mode).
   */
  medianSources?: ReadonlySet<number>;
  /** Reusable typed-array workspace to avoid per-frame allocations during 60 fps playback. */
  scratch?: EnsembleSampleScratch;
}

const BELL_BINS = 41;
const BELL_MIN_SPREAD_METRES = 0.25;
const BELL_MIN_BANDWIDTH = 0.35;

export function createEnsembleSampleScratch(): EnsembleSampleScratch {
  return {
    distances: new Float32Array(0),
    lanes: new Float32Array(0),
    finished: new Uint8Array(0),
    trailDistances: new Float32Array(0),
    trailLanes: new Float32Array(0),
    distanceWork: new Float32Array(0),
    laneWork: new Float32Array(0),
    timeHints: new Int32Array(0),
    trailHints: new Int32Array(0),
    bellDensity: [],
    bellRaw: new Float32Array(BELL_BINS)
  };
}

/**
 * Finds the lower bracket index for `time` in `times` with zero heap allocations.
 * Fast-paths regular 1-second telemetry prefixes and monotonic frame hints before binary search.
 */
function bracketLowIndex(
  times: Float64Array,
  time: number,
  hints: Int32Array | undefined,
  race: number
): number {
  const last = times.length - 1;
  if (last <= 0) return 0;

  if (hints) {
    const hint = hints[race]!;
    if (hint >= 0 && hint < last) {
      if (times[hint]! <= time && time <= times[hint + 1]!) return hint;
      if (hint + 1 < last && times[hint + 1]! <= time && time <= times[hint + 2]!) {
        const next = hint + 1;
        hints[race] = next;
        return next;
      }
      if (hint > 0 && times[hint - 1]! <= time && time <= times[hint]!) {
        const prev = hint - 1;
        hints[race] = prev;
        return prev;
      }
    }
  }

  // O(1) fast path for integer-second telemetry grids (`times[i] === i`).
  const guess = time >= 0 ? Math.min(last - 1, Math.floor(time)) : 0;
  if (times[guess]! <= time && time <= times[guess + 1]!) {
    if (hints) hints[race] = guess;
    return guess;
  }

  let low = 0;
  let high = last;
  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if (times[middle]! <= time) low = middle;
    else high = middle;
  }

  if (hints) hints[race] = low;
  return low;
}

/** In-place iterative Hoare quickselect (O(N) average, zero allocations) for quantiles. */
export function quickselect(
  values: Float32Array,
  k: number,
  left = 0,
  right = values.length - 1
): number {
  let lo = left;
  let hi = right;

  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    // Median-of-three pivot avoids worst-case quadratic behavior on nearly sorted data.
    if (values[mid]! < values[lo]!) {
      const t = values[lo]!;
      values[lo] = values[mid]!;
      values[mid] = t;
    }
    if (values[hi]! < values[lo]!) {
      const t = values[lo]!;
      values[lo] = values[hi]!;
      values[hi] = t;
    }
    if (values[mid]! < values[hi]!) {
      const t = values[mid]!;
      values[mid] = values[hi]!;
      values[hi] = t;
    }

    const pivot = values[hi]!;
    let i = lo;
    let j = hi - 1;

    for (;;) {
      while (i <= j && values[i]! < pivot) i++;
      while (j >= i && values[j]! > pivot) j--;
      if (i >= j) break;

      const t = values[i]!;
      values[i] = values[j]!;
      values[j] = t;
      i++;
      j--;
    }

    const t = values[i]!;
    values[i] = values[hi]!;
    values[hi] = t;

    if (k === i) return values[i]!;
    if (k < i) hi = i - 1;
    else lo = i + 1;
  }

  return values[lo]!;
}

function quantileAt(values: Float32Array, count: number, p: number, leftBound = 0): number {
  const at = (count - 1) * p;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  const start = leftBound < lo ? leftBound : 0;
  const vLo = quickselect(values, lo, start, count - 1);
  if (hi === lo) return vLo;

  let vHi = values[hi]!;
  for (let i = lo + 1; i < count; i++) {
    if (values[i]! < vHi) vHi = values[i]!;
  }

  return vLo + (vHi - vLo) * (at - lo);
}

function summarizeQuickQuantiles(values: Float32Array, count: number) {
  let total = 0;
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let i = 0; i < count; i++) {
    const v = values[i]!;
    total += v;
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }

  const mean = total / count;
  let sqDiff = 0;
  for (let i = 0; i < count; i++) {
    const d = values[i]! - mean;
    sqDiff += d * d;
  }

  const std = Math.sqrt(sqDiff / count);
  // Compute quantiles in ascending order so earlier partitions shrink subsequent searches.
  const last = count - 1;
  const p10 = quantileAt(values, count, 0.1, 0);
  const p25 = quantileAt(values, count, 0.25, Math.floor(last * 0.1));
  const median = quantileAt(values, count, 0.5, Math.floor(last * 0.25));
  const p75 = quantileAt(values, count, 0.75, Math.floor(last * 0.5));
  const p90 = quantileAt(values, count, 0.9, Math.floor(last * 0.75));

  return { mean, std, min: minVal, max: maxVal, p10, p25, median, p75, p90 };
}

/**
 * Computes a smooth 1D Gaussian KDE distribution curve along the track distance in O(N + B*K)
 * using linear binning plus Gaussian convolution, revealing both bell curves and bimodal splits.
 */
function computeBellCurve(
  values: Float32Array,
  count: number,
  stats: { min: number; max: number; std: number; p25: number; p75: number },
  rawBins: Float32Array,
  outDensity: Float32Array
): EnsembleBellCurve | undefined {
  if (count < 2) return undefined;

  const span = stats.max - stats.min;
  if (!Number.isFinite(span) || span < BELL_MIN_SPREAD_METRES) return undefined;

  const iqr = stats.p75 - stats.p25;
  const robustSigma = iqr > 1e-4 ? Math.min(stats.std, iqr / 1.34) : stats.std;
  const bandwidth = Math.max(
    BELL_MIN_BANDWIDTH,
    Math.min(span * 0.42, 1.06 * Math.max(robustSigma, 0.2) * Math.pow(count, -0.2))
  );

  const pad = bandwidth * 2.3;
  const domainMin = Math.max(0, stats.min - pad);
  const domainMax = stats.max + pad;
  const domainSpan = domainMax - domainMin;
  if (domainSpan <= 1e-4) return undefined;

  const lastBin = BELL_BINS - 1;
  const step = domainSpan / lastBin;
  const invStep = 1 / step;
  rawBins.fill(0);

  for (let i = 0; i < count; i++) {
    const pos = (values[i]! - domainMin) * invStep;
    const lo = Math.max(0, Math.min(lastBin, Math.floor(pos)));
    const frac = pos - lo;
    if (lo < lastBin) {
      rawBins[lo]! += 1 - frac;
      rawBins[lo + 1]! += frac;
    } else {
      rawBins[lastBin]! += 1;
    }
  }

  const sigmaBins = Math.max(0.75, bandwidth * invStep);
  const radius = Math.min(lastBin, Math.ceil(sigmaBins * 3));
  const invTwoSigmaSq = 1 / (2 * sigmaBins * sigmaBins);
  const normFactor = 1 / (count * step);

  let kernelSum = 0;
  for (let k = -radius; k <= radius; k++) {
    kernelSum += Math.exp(-(k * k) * invTwoSigmaSq);
  }
  const invKernel = normFactor / Math.max(1e-9, kernelSum);

  let peak = 0;
  for (let i = 0; i < BELL_BINS; i++) {
    let acc = 0;
    const kStart = Math.max(-radius, -i);
    const kEnd = Math.min(radius, lastBin - i);
    for (let k = kStart; k <= kEnd; k++) {
      acc += rawBins[i + k]! * Math.exp(-(k * k) * invTwoSigmaSq);
    }

    const density = acc * invKernel;
    outDensity[i] = density;
    if (density > peak) peak = density;
  }

  // Taper edges smoothly to zero so the bell curve meets the baseline cleanly.
  outDensity[0] = 0;
  outDensity[lastBin] = 0;

  if (peak <= 0) return undefined;

  return {
    min: domainMin,
    max: domainMax,
    density: outDensity,
    peak
  };
}

const trajectoryMinFinish = new WeakMap<RaceTrajectory, number>();

function minFinishTime(trajectory: RaceTrajectory): number {
  const cached = trajectoryMinFinish.get(trajectory);
  if (cached !== undefined) return cached;

  let min = Infinity;
  const finishTimes = trajectory.finishTimes;
  for (let i = 0; i < finishTimes.length; i++) {
    const f = finishTimes[i]!;
    if (f < min) min = f;
  }
  trajectoryMinFinish.set(trajectory, min);
  return min;
}

/**
 * Evaluate every runner across every sampled race at `time` without per-dot object allocations.
 * When `trailSeconds > 0`, also samples each runner's trailing position for short motion wakes.
 */
export function sampleEnsembleFrame(
  trajectories: RaceTrajectory[],
  time: number,
  trailSeconds = 0,
  options?: SampleEnsembleOptions
): EnsembleSampleFrame {
  const races = trajectories.length;
  const count = trajectories[0]?.count ?? 0;
  const total = count * races;

  if (races === 0 || count === 0) {
    return {
      count,
      races,
      distances: new Float32Array(0),
      lanes: new Float32Array(0),
      finished: new Uint8Array(0),
      runners: []
    };
  }

  const withTrails = trailSeconds > 0;
  const summaryDetail: EnsembleSummaryDetail = options?.summary ?? 'full';
  const scratch = options?.scratch;

  let distances: Float32Array;
  let lanes: Float32Array;
  let finished: Uint8Array;
  let trailDistances: Float32Array | undefined;
  let trailLanes: Float32Array | undefined;
  let distanceBuffer: Float32Array;
  let laneBuffer: Float32Array;
  let timeHints: Int32Array | undefined;
  let trailHints: Int32Array | undefined;
  let bellRaw: Float32Array;

  if (scratch) {
    if (scratch.distances.length < total) scratch.distances = new Float32Array(total);
    if (scratch.lanes.length < total) scratch.lanes = new Float32Array(total);
    if (scratch.finished.length < total) scratch.finished = new Uint8Array(total);
    if (scratch.distanceWork.length < races) scratch.distanceWork = new Float32Array(races);
    if (scratch.laneWork.length < races) scratch.laneWork = new Float32Array(races);
    if (scratch.timeHints.length < races) scratch.timeHints = new Int32Array(races);

    distances = scratch.distances.subarray(0, total);
    lanes = scratch.lanes.subarray(0, total);
    finished = scratch.finished.subarray(0, total);
    distanceBuffer = scratch.distanceWork;
    laneBuffer = scratch.laneWork;
    timeHints = scratch.timeHints;
    bellRaw = scratch.bellRaw;

    if (withTrails) {
      if (scratch.trailDistances.length < total) scratch.trailDistances = new Float32Array(total);
      if (scratch.trailLanes.length < total) scratch.trailLanes = new Float32Array(total);
      if (scratch.trailHints.length < races) scratch.trailHints = new Int32Array(races);

      trailDistances = scratch.trailDistances.subarray(0, total);
      trailLanes = scratch.trailLanes.subarray(0, total);
      trailHints = scratch.trailHints;
    }

    while (scratch.bellDensity.length < count) {
      scratch.bellDensity.push(new Float32Array(BELL_BINS));
    }
  } else {
    distances = new Float32Array(total);
    lanes = new Float32Array(total);
    finished = new Uint8Array(total);
    trailDistances = withTrails ? new Float32Array(total) : undefined;
    trailLanes = withTrails ? new Float32Array(total) : undefined;
    distanceBuffer = new Float32Array(races);
    laneBuffer = new Float32Array(races);
    bellRaw = new Float32Array(BELL_BINS);
  }

  const activeSources =
    options?.visibleSources && options.visibleSources.length > 0
      ? options.visibleSources
      : undefined;
  const allVisible = !activeSources || activeSources.length === count;
  const activeCount = activeSources ? activeSources.length : count;
  const medianSources = options?.medianSources;

  for (let race = 0; race < races; race++) {
    const trajectory = trajectories[race]!;
    const times = trajectory.times;
    const values = trajectory.values;
    const finishTimes = trajectory.finishTimes;
    const finishValues = trajectory.finishValues;
    const stride = trajectory.count * 4;
    const lastIdx = times.length - 1;
    const minFin = minFinishTime(trajectory);

    const low = bracketLowIndex(times, time, timeHints, race);
    const high = low < lastIdx ? low + 1 : lastIdx;
    const tLow = times[low]!;
    const tHigh = times[high]!;
    const span = tHigh - tLow;
    const fraction = span > Number.EPSILON ? Math.max(0, Math.min(1, (time - tLow) / span)) : 0;
    const lowFrameBase = low * stride;
    const highFrameBase = high * stride;

    let trailTime = 0;
    let trailLowBase = 0;
    let trailHighBase = 0;
    let trailTLow = 0;
    let trailTHigh = 0;
    let trailFraction = 0;
    if (withTrails && trailDistances && trailLanes) {
      const startTime = times[0] ?? 0;
      trailTime = time - trailSeconds;
      if (trailTime < startTime) trailTime = startTime;
      const tLowIdx = bracketLowIndex(times, trailTime, trailHints, race);
      const tHighIdx = tLowIdx < lastIdx ? tLowIdx + 1 : lastIdx;
      trailTLow = times[tLowIdx]!;
      trailTHigh = times[tHighIdx]!;
      const tSpan = trailTHigh - trailTLow;
      trailFraction =
        tSpan > Number.EPSILON ? Math.max(0, Math.min(1, (trailTime - trailTLow) / tSpan)) : 0;
      trailLowBase = tLowIdx * stride;
      trailHighBase = tHighIdx * stride;
    }

    // Fast path for the 95% of the race where no runner has approached their finish line yet.
    if (tHigh < minFin) {
      if (allVisible && !withTrails) {
        for (
          let source = 0, slot = race, offset = 0;
          source < count;
          source++, slot += races, offset += 4
        ) {
          const lowOff = lowFrameBase + offset;
          const highOff = highFrameBase + offset;
          const d0 = values[lowOff]!;
          const l0 = values[lowOff + 1]!;
          distances[slot] = d0 + (values[highOff]! - d0) * fraction;
          lanes[slot] = l0 + (values[highOff + 1]! - l0) * fraction;
          finished[slot] = 0;
        }
      } else if (allVisible && trailDistances && trailLanes) {
        for (
          let source = 0, slot = race, offset = 0;
          source < count;
          source++, slot += races, offset += 4
        ) {
          const lowOff = lowFrameBase + offset;
          const highOff = highFrameBase + offset;
          const d0 = values[lowOff]!;
          const l0 = values[lowOff + 1]!;
          distances[slot] = d0 + (values[highOff]! - d0) * fraction;
          lanes[slot] = l0 + (values[highOff + 1]! - l0) * fraction;
          finished[slot] = 0;

          const tLowOff = trailLowBase + offset;
          const tHighOff = trailHighBase + offset;
          const td0 = values[tLowOff]!;
          const tl0 = values[tLowOff + 1]!;
          trailDistances[slot] = td0 + (values[tHighOff]! - td0) * trailFraction;
          trailLanes[slot] = tl0 + (values[tHighOff + 1]! - tl0) * trailFraction;
        }
      } else {
        for (let idx = 0; idx < activeCount; idx++) {
          const source = activeSources![idx]!;
          const offset = source * 4;
          const slot = source * races + race;
          const lowOff = lowFrameBase + offset;
          const highOff = highFrameBase + offset;
          const d0 = values[lowOff]!;
          const l0 = values[lowOff + 1]!;
          distances[slot] = d0 + (values[highOff]! - d0) * fraction;
          lanes[slot] = l0 + (values[highOff + 1]! - l0) * fraction;
          finished[slot] = 0;

          if (withTrails && trailDistances && trailLanes) {
            const tLowOff = trailLowBase + offset;
            const tHighOff = trailHighBase + offset;
            const td0 = values[tLowOff]!;
            const tl0 = values[tLowOff + 1]!;
            trailDistances[slot] = td0 + (values[tHighOff]! - td0) * trailFraction;
            trailLanes[slot] = tl0 + (values[tHighOff + 1]! - tl0) * trailFraction;
          }
        }
      }
      continue;
    }

    for (let idx = 0; idx < activeCount; idx++) {
      const source = activeSources ? activeSources[idx]! : idx;
      const offset = source * 4;
      const slot = source * races + race;
      const finish = finishTimes[source]!;

      if (time >= finish) {
        finished[slot] = 1;
        distances[slot] = finishValues[offset]!;
        lanes[slot] = finishValues[offset + 1]!;
      } else {
        finished[slot] = 0;
        const lowOff = lowFrameBase + offset;
        const d0 = values[lowOff]!;
        const l0 = values[lowOff + 1]!;
        if (tHigh >= finish) {
          const denom = finish - tLow;
          const alpha =
            time > tLow ? (time - tLow) / (denom > Number.EPSILON ? denom : Number.EPSILON) : 0;
          distances[slot] = d0 + (finishValues[offset]! - d0) * alpha;
          lanes[slot] = l0 + (finishValues[offset + 1]! - l0) * alpha;
        } else {
          const highOff = highFrameBase + offset;
          distances[slot] = d0 + (values[highOff]! - d0) * fraction;
          lanes[slot] = l0 + (values[highOff + 1]! - l0) * fraction;
        }
      }

      if (withTrails && trailDistances && trailLanes) {
        if (trailTime >= finish) {
          trailDistances[slot] = finishValues[offset]!;
          trailLanes[slot] = finishValues[offset + 1]!;
        } else {
          const lowOff = trailLowBase + offset;
          const d0 = values[lowOff]!;
          const l0 = values[lowOff + 1]!;
          if (trailTHigh >= finish) {
            const denom = finish - trailTLow;
            const alpha =
              trailTime > trailTLow
                ? (trailTime - trailTLow) / (denom > Number.EPSILON ? denom : Number.EPSILON)
                : 0;
            trailDistances[slot] = d0 + (finishValues[offset]! - d0) * alpha;
            trailLanes[slot] = l0 + (finishValues[offset + 1]! - l0) * alpha;
          } else {
            const highOff = trailHighBase + offset;
            trailDistances[slot] = d0 + (values[highOff]! - d0) * trailFraction;
            trailLanes[slot] = l0 + (values[highOff + 1]! - l0) * trailFraction;
          }
        }
      }
    }
  }

  const runners: EnsembleRunnerSummary[] = new Array(count);
  const activeMask = activeSources ? new Uint8Array(count) : undefined;
  if (activeMask && activeSources) {
    for (const source of activeSources) {
      if (source >= 0 && source < count) activeMask[source] = 1;
    }
  }

  const medianLeft = Math.floor((races - 1) * 0.5);
  let bestLeaderP90 = -Infinity;

  for (let source = 0; source < count; source++) {
    if (activeMask && activeMask[source] === 0) {
      runners[source] = {
        source,
        meanDistance: 0,
        p10Distance: 0,
        p25Distance: 0,
        medianDistance: 0,
        p75Distance: 0,
        p90Distance: 0,
        meanLane: 0,
        p10Lane: 0,
        p25Lane: 0,
        medianLane: 0,
        p75Lane: 0,
        p90Lane: 0,
        finished: 0
      };
      continue;
    }

    const base = source * races;
    const needRunnerMedian =
      summaryDetail === 'median' ||
      (summaryDetail === 'leader' && Boolean(medianSources?.has(source)));

    let finishedCount = 0;
    let distSum = 0;
    let laneSum = 0;

    if (summaryDetail === 'leader' && !needRunnerMedian) {
      let maxDist = -Infinity;
      for (let race = 0; race < races; race++) {
        const slot = base + race;
        const d = distances[slot]!;
        distanceBuffer[race] = d;
        distSum += d;
        if (d > maxDist) maxDist = d;
        laneSum += lanes[slot]!;
        finishedCount += finished[slot]!;
      }

      // Skip quickselect when even this runner's farthest race trails the current front p90.
      const p90Distance =
        maxDist > bestLeaderP90 ? quantileAt(distanceBuffer, races, 0.9, 0) : maxDist;
      if (p90Distance > bestLeaderP90) bestLeaderP90 = p90Distance;
      const meanDistance = distSum / races;
      const meanLane = laneSum / races;
      runners[source] = {
        source,
        meanDistance,
        p10Distance: meanDistance,
        p25Distance: meanDistance,
        medianDistance: meanDistance,
        p75Distance: p90Distance,
        p90Distance,
        meanLane,
        p10Lane: meanLane,
        p25Lane: meanLane,
        medianLane: meanLane,
        p75Lane: meanLane,
        p90Lane: meanLane,
        finished: finishedCount
      };
      continue;
    }

    for (let race = 0; race < races; race++) {
      const slot = base + race;
      const d = distances[slot]!;
      const l = lanes[slot]!;
      distanceBuffer[race] = d;
      laneBuffer[race] = l;
      distSum += d;
      laneSum += l;
      finishedCount += finished[slot]!;
    }

    if (needRunnerMedian) {
      const medianDistance = quantileAt(distanceBuffer, races, 0.5, 0);
      const p90Distance = quantileAt(distanceBuffer, races, 0.9, medianLeft);
      const medianLane = quantileAt(laneBuffer, races, 0.5, 0);
      runners[source] = {
        source,
        meanDistance: distSum / races,
        p10Distance: medianDistance,
        p25Distance: medianDistance,
        medianDistance,
        p75Distance: p90Distance,
        p90Distance,
        meanLane: laneSum / races,
        p10Lane: medianLane,
        p25Lane: medianLane,
        medianLane,
        p75Lane: medianLane,
        p90Lane: medianLane,
        finished: finishedCount
      };
      continue;
    }

    const dist = summarizeQuickQuantiles(distanceBuffer, races);
    const lane = summarizeQuickQuantiles(laneBuffer, races);
    const bellOut = scratch ? scratch.bellDensity[source]! : new Float32Array(BELL_BINS);
    const bellCurve = computeBellCurve(distanceBuffer, races, dist, bellRaw, bellOut);

    runners[source] = {
      source,
      meanDistance: dist.mean,
      p10Distance: dist.p10,
      p25Distance: dist.p25,
      medianDistance: dist.median,
      p75Distance: dist.p75,
      p90Distance: dist.p90,
      meanLane: lane.mean,
      p10Lane: lane.p10,
      p25Lane: lane.p25,
      medianLane: lane.median,
      p75Lane: lane.p75,
      p90Lane: lane.p90,
      finished: finishedCount,
      ...(bellCurve ? { bellCurve } : {})
    };
  }

  return {
    count,
    races,
    distances,
    lanes,
    finished,
    ...(trailDistances && trailLanes ? { trailDistances, trailLanes } : {}),
    runners
  };
}

/** Joint distance/lane observations: a point always comes from one runner in one race. */
export function racePositionClouds(trajectories: RaceTrajectory[], time: number) {
  const rows = Array.from({ length: trajectories[0]?.count ?? 0 }, (_, source) => ({
    source,
    points: [] as { sample: number; distance: number; lane: number }[],
    distance: 0,
    lane: 0,
    finished: 0
  }));

  for (const trajectory of trajectories) {
    const frame = trajectoryAtTime(trajectory, time);
    for (const row of rows) {
      const distance = frame[row.source * 4]!,
        lane = frame[row.source * 4 + 1]!;

      row.points.push({ sample: trajectory.sample, distance, lane });
      row.distance += distance;
      row.lane += lane;
      row.finished += Number(time >= trajectory.finishTimes[row.source]!);
    }
  }

  return rows.map((row) => ({
    ...row,
    distance: row.distance / trajectories.length,
    lane: row.lane / trajectories.length
  }));
}

/** Spread the preview across the batch's original seed order; do not select by outcome. */
export function trajectoryPreviewSamples(runs: number, limit = 24): number[] {
  const count = Math.min(runs, limit);
  return Array.from({ length: count }, (_, index) =>
    count === 1 ? 0 : Math.round((index * (runs - 1)) / (count - 1))
  );
}

/** Report curves share elapsed time. Gaps stay paired within each original race. */
export function raceSignalSpreads(trajectories: RaceTrajectory[], steps = 80) {
  const count = trajectories[0]?.count ?? 0,
    end = Math.max(0, ...trajectories.flatMap((trajectory) => trajectory.finishTimes));

  const times = Array.from({ length: steps + 1 }, (_, step) => (step / steps) * end);
  const runners = Array.from({ length: count }, (_, source) => ({
    source,
    speed: [] as (ReturnType<typeof summarizeSpread> | null)[],
    hp: [] as ReturnType<typeof summarizeSpread>[],
    gap: [] as ReturnType<typeof summarizeSpread>[]
  }));

  const winnerTimes = trajectories.map((trajectory) => Math.min(...trajectory.finishTimes));
  // ponytail: 81 checkpoints keep report curves cheap; inspect the full replay for brief spikes.
  for (const time of times) {
    const samples = runners.map(() => ({
      speed: [] as number[],
      hp: [] as number[],
      gap: [] as number[]
    }));

    trajectories.forEach((trajectory, sample) => {
      const frame = trajectoryAtTime(trajectory, time),
        field =
          time <= winnerTimes[sample]! ? frame : trajectoryAtTime(trajectory, winnerTimes[sample]!);

      let leader = 0;
      for (let source = 0; source < count; source++) leader = Math.max(leader, field[source * 4]!);
      for (let source = 0; source < count; source++) {
        const row = samples[source]!,
          offset = source * 4;

        if (time < trajectory.finishTimes[source]!) row.speed.push(frame[offset + 2]! / 100);
        row.hp.push((frame[offset + 3]! / Math.max(1, trajectory.values[offset + 3]!)) * 100);
        row.gap.push(Math.max(0, leader - field[offset]!));
      }
    });

    runners.forEach((runner, source) => {
      const row = samples[source]!;
      runner.speed.push(row.speed.length ? summarizeSpread(row.speed) : null);
      runner.hp.push(summarizeSpread(row.hp));
      runner.gap.push(summarizeSpread(row.gap));
    });
  }

  return { end, times, runners };
}
