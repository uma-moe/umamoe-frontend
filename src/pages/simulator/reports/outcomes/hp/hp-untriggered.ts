import { trackName } from '@/lib/game-data/racing/courses';
import {
  conditionHolds,
  parseConditions,
  type ConditionTerm
} from '@/lib/game-data/skills/skill-conditions';
import { MOTIVATION_MOD } from './hp-needed';

/** What a race and its runner settle before the start, numbered the way skill conditions number them. */
export interface HpRaceFacts {
  runningStyle: number;
  distanceType: number;
  surface: number;
  /** 1 right-handed, 2 left-handed. A straight course is neither. */
  rotation: number;
  ground: number;
  weather: number;
  season: number;
  trackId: number;
  distance: number;
}

/** Why a skill of hers stayed silent: this race rules it out, or it can trigger here and did not this time. */
export type SilentReason = { kind: 'ruled-out'; text: string } | { kind: 'missed' };

const STYLE_VALUES: Record<string, number> = { Nige: 1, Senko: 2, Sashi: 3, Oikomi: 4, Oonige: 1 };

/** The game counts a distance that divides by 400 m as a standard one. */
const STANDARD_DISTANCE_STEP = 400;

const SETTLED: Record<string, (race: HpRaceFacts) => number> = {
  running_style: (race) => race.runningStyle,
  distance_type: (race) => race.distanceType,
  ground_type: (race) => race.surface,
  rotation: (race) => race.rotation,
  ground_condition: (race) => race.ground,
  weather: (race) => race.weather,
  season: (race) => race.season,
  track_id: (race) => race.trackId,
  is_basis_distance: (race) => (race.distance % STANDARD_DISTANCE_STEP === 0 ? 1 : 0)
};

/** What the race settles a term's key at before the start, or `undefined` for one only the race decides. */
export function settledValue(key: string, race: HpRaceFacts): number | undefined {
  return SETTLED[key]?.(race);
}

/** What each value of a settled term is called, by its number, and the word that follows a list of them. */
const NAMED: Record<string, { names: string[]; noun?: string }> = {
  running_style: { names: ['', 'Front Runner', 'Pace Chaser', 'Late Surger', 'End Closer'] },
  distance_type: { names: ['', 'Sprint', 'Mile', 'Medium', 'Long'] },
  ground_type: { names: ['', 'Turf', 'Dirt'] },
  rotation: { names: ['', 'Right-handed', 'Left-handed'] },
  ground_condition: { names: ['', 'Firm', 'Good', 'Soft', 'Heavy'], noun: 'ground' },
  weather: { names: ['', 'Sunny', 'Cloudy', 'Rainy', 'Snowy'], noun: 'weather' },
  season: { names: ['', 'Spring', 'Summer', 'Autumn', 'Winter', 'Spring'] }
};

export function runningStyleValue(style: string): number {
  return STYLE_VALUES[style] ?? 0;
}

function anyOf(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';

  return names.slice(0, -1).join(', ') + ' or ' + names.at(-1);
}

/** What a term the race fails would have taken, such as "Good, Soft or Heavy ground only". */
function wantedText(key: string, terms: ConditionTerm[]): string {
  const named = NAMED[key];
  if (named !== undefined) {
    const wanted = named.names.filter(
      (name, value) => name !== '' && terms.some((term) => conditionHolds(term, value))
    );

    return [anyOf([...new Set(wanted)]), named.noun, 'only'].filter(Boolean).join(' ');
  }

  const exact = terms.filter((term) => term.op === '==');
  if (key === 'track_id' && exact.length > 0) {
    return anyOf(exact.map((term) => trackName(term.value))) + ' only';
  }

  if (key === 'is_basis_distance' && exact.length > 0) {
    return exact[0]!.value === 1 ? 'Standard distances only' : 'Non-standard distances only';
  }

  return 'Other races only';
}

/**
 * A skill triggers when any one alternative holds. The race rules it out when every alternative carries a term the
 * race or her style already fails, and the reason names what those terms would have taken.
 */
export function silentReason(conditions: string, race: HpRaceFacts): SilentReason {
  const failedByKey = new Map<string, ConditionTerm[]>();

  for (const terms of parseConditions(conditions)) {
    const failed = terms.filter((term) => {
      const settled = settledValue(term.key, race);
      return settled !== undefined && !conditionHolds(term, settled);
    });
    if (failed.length === 0) return { kind: 'missed' };

    for (const term of failed) {
      failedByKey.set(term.key, [...(failedByKey.get(term.key) ?? []), term]);
    }
  }

  const text = [...failedByKey].map(([key, terms]) => wantedText(key, terms)).join(', ');

  return { kind: 'ruled-out', text };
}

const WIT_ROLL = { ceiling: 100, penalty: 9000, floor: 20 };

/** The share of races in which a skill passes its wit roll, from her wit after mood. */
export function witActivationChance(wit: number, motivation: number): number {
  const raced = wit * (MOTIVATION_MOD[motivation] ?? 1);
  if (raced <= 0) return WIT_ROLL.floor / 100;

  return Math.max(WIT_ROLL.ceiling - WIT_ROLL.penalty / raced, WIT_ROLL.floor) / 100;
}
