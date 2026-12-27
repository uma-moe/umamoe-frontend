import { OPPONENTS, RACE_TYPES } from '../../requests/stamina-request';
import { FIRED_PREFIX } from './hp-debuffs';
import { createHpPlan, DEBUFF_MODES, STAT_KEYS, type DebuffMode, type HpPlan } from './hp-plan';

/**
 * The HP calculator's own skill counts and race options, kept apart from the race field so nothing here changes the
 * race simulator's field. The runner, whose own skills race as she has them, is shared with the Build optimizer
 * (simulator-runner). Saved in this browser, so a reload or a discarded tab keeps the setup.
 */
export interface HpCalculatorState {
  plan: HpPlan;
  raceType: string;
}

const STORAGE_KEY = 'uma.hp-calculator.v1';

function defaults(): HpCalculatorState {
  return {
    plan: createHpPlan(),
    raceType: '0'
  };
}

type Loose = Record<string, unknown>;
const record = (value: unknown): Loose | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Loose) : undefined;

const count = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;

/** Formats the picker used to list, read as the format that simulates the same race. */
const RETIRED_RACE_TYPES = new Map([
  ['5', '0'],
  ['7', '6'],
  ['8', '0']
]);

/** A saved race format the picker still lists, or Champions Meeting. */
function restoreRaceType(saved: string): string {
  const replacement = RETIRED_RACE_TYPES.get(saved);
  if (replacement !== undefined) return replacement;

  const listed = RACE_TYPES.some((raceType) => String(raceType) === saved);
  return listed ? saved : '0';
}

/** Debuffs used to be counted by tier. These are the skills a tier stood for, one per distance; the race picks. */
const TIER_DEBUFFS = {
  gold: [201021, 201161, 201221],
  white: [201022, 201162, 201222],
  unique: [110301]
} as const;

const COUNT_KEY = new RegExp('^(' + FIRED_PREFIX + ')?[1-9][0-9]*$');

function restoreDebuffs(saved: unknown): HpPlan['debuffs'] {
  const debuffs: HpPlan['debuffs'] = {};
  for (const [key, value] of Object.entries(record(saved) ?? {})) {
    const owners = Math.min(OPPONENTS, count(value, 0));
    const keys =
      key in TIER_DEBUFFS ? TIER_DEBUFFS[key as keyof typeof TIER_DEBUFFS].map(String) : [key];

    for (const countKey of keys) {
      if (owners > 0 && COUNT_KEY.test(countKey)) debuffs[countKey] = owners;
    }
  }

  return debuffs;
}

/** Reads a saved plan over the defaults, keeping only fields of the right type. */
export function restorePlan(saved: unknown): HpPlan {
  const plan = createHpPlan(),
    data = record(saved);

  if (!data) return plan;
  for (const kind of ['recovery', 'speed', 'accel'] as const) {
    const group = record(data[kind]);
    if (!group) continue;
    for (const field of ['gold', 'white', 'unique'] as const)
      plan[kind][field] = count(group[field], plan[kind][field]);
  }

  const recovery = record(data.recovery);
  if (recovery) {
    plan.recovery.uniquePercent = count(recovery.uniquePercent, plan.recovery.uniquePercent);
    plan.recovery.uniqueLevel = count(recovery.uniqueLevel, plan.recovery.uniqueLevel);
  }

  const green = record(data.green);
  for (const stat of STAT_KEYS) {
    const item = record(green?.[stat]);
    if (item)
      plan.green[stat] = {
        gold: count(item.gold, 0),
        white: count(item.white, 0)
      };
  }

  plan.debuffs = restoreDebuffs(data.debuffs);
  // Older setups never said; the ones that count debuffs keep their counts.
  const counted = Object.keys(plan.debuffs).length > 0;
  plan.debuffMode =
    DEBUFF_MODES.find((mode) => mode === data.debuffMode) ?? (counted ? 'room' : 'usual');

  return plan;
}

/**
 * A saved or imported setup over the defaults, keeping only fields of the right type. Older setups also hold race
 * modes and a forced last spurt, which the simulated field decides now.
 */
export function restoreHpCalculator(saved: unknown): HpCalculatorState {
  const state = defaults();
  const data = record(saved);
  if (!data) return state;

  state.plan = restorePlan(data.plan);
  if (typeof data.raceType === 'string') state.raceType = restoreRaceType(data.raceType);

  return state;
}

function restore(): HpCalculatorState {
  try {
    return restoreHpCalculator(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    /* Storage can be unavailable or hold something else; start fresh then. */
    return defaults();
  }
}

export const hpCalculator = $state<HpCalculatorState>(restore());

const CHAMPIONS_MEETING = '0';

/** The ways to enter debuffs in the chosen race format: only Champions Meetings have usual ones to go by. */
export const debuffModes = (): readonly DebuffMode[] =>
  hpCalculator.raceType === CHAMPIONS_MEETING
    ? DEBUFF_MODES
    : DEBUFF_MODES.filter((mode) => mode !== 'usual');

export function debuffMode(): DebuffMode {
  const { debuffMode: chosen } = hpCalculator.plan;

  return debuffModes().includes(chosen) ? chosen : 'room';
}

/** Saves the setup in this browser; call it from an effect so every change is kept. */
export function saveHpCalculator(): void {
  const data = JSON.stringify(hpCalculator);
  try {
    localStorage.setItem(STORAGE_KEY, data);
  } catch {
    /* Storage can be full or disabled; the setup still works for this visit. */
  }
}
