import type { StaminaResult } from '../../../simulator-repository';

/** One mode of her races: how often it came up, and where. */
export interface HpMode {
  /** Its name in the simulator. */
  key: string;
  label: string;
  /** Share of races that had it, such as "43%". */
  races: string;
  detail: string;
  stretches: Array<{ at: number; length: number }>;
}

/** The modes that change what she spends on HP or how fast she runs, in the order races meet them. */
const MODES: Record<string, string> = {
  spot_struggle: 'Position fight',
  rushed: 'Rushed',
  pace_down: 'Pace down',
  pace_up: 'Pace up',
  speed_up: 'Speed up',
  overtake: 'Overtake',
  downhill: 'Downhill',
  duel: 'Duel'
};

/** Rarer modes say nothing about her usual race. */
const RARE = 0.02;
/** A section belongs to a mode's stretch from this share of its busiest section. */
const STRETCH_SHARE = 0.25;

/** Runs of neighbouring sections in which the mode is common, so two hills stay two stretches. */
function stretchesOf(seconds: number[], distance: number): HpMode['stretches'] {
  const section = distance / seconds.length;
  const common = Math.max(...seconds) * STRETCH_SHARE;
  const stretches: HpMode['stretches'] = [];

  seconds.forEach((value, index) => {
    if (value < common) return;

    const last = stretches.at(-1);
    const at = index * section;
    if (last && Math.abs(last.at + last.length - at) < 1) last.length += section;
    else stretches.push({ at, length: section });
  });

  return stretches;
}

export function hpModes(result: StaminaResult | undefined, distance: number): HpMode[] {
  return Object.entries(MODES).flatMap(([key, label]) => {
    const seconds = result?.mode_seconds?.[key];
    const share = result?.mode_races?.[key] ?? 0;
    if (!seconds?.length || share < RARE) return [];

    const races = Math.round(share * 100) + '%';
    const each = seconds.reduce((sum, value) => sum + value, 0) / share;

    return [
      {
        key,
        label,
        races,
        detail: label + ' in ' + races + ' of races, for ' + each.toFixed(1) + ' s each',
        stretches: stretchesOf(seconds, distance)
      }
    ];
  });
}
