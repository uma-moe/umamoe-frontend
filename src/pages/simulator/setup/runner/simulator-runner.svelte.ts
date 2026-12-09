import { createSimulatorUma, restoreSimulatorUma, type SimulatorUma } from '../../simulator-uma';
import { createTrainee } from '../trainee';

/**
 * The runner the HP calculator and the Build optimizer share: her Uma, stats, aptitudes and skills, so picking her on
 * one tab picks her on the other. Saved in this browser, so a reload keeps her.
 */
export interface SimulatorRunnerState {
  uma: SimulatorUma;
}

const DEFAULT_RUNNER_NAME = 'Your runner';
const STORAGE_KEY = 'uma.simulator-runner.v1';

/** A fresh runner with no Uma picked, no learned skills, and default stats and aptitudes. */
export function createDefaultSimulatorRunner(): SimulatorUma {
  return createSimulatorUma(DEFAULT_RUNNER_NAME);
}

/** Whether `uma` still matches the clean default runner state with nothing entered or imported. */
export function isDefaultSimulatorRunner(uma: SimulatorUma): boolean {
  if (
    uma.cardId !== undefined ||
    uma.fanCount !== undefined ||
    uma.source !== undefined ||
    uma.skills.length > 0
  ) {
    return false;
  }

  const trimmedName = uma.name.trim();
  if (trimmedName !== '' && trimmedName !== DEFAULT_RUNNER_NAME && trimmedName !== 'Uma') {
    return false;
  }

  const baseline = createTrainee();
  const trainee = uma.trainee;
  for (const field of [
    'speed',
    'stamina',
    'power',
    'guts',
    'wisdom',
    'runningStyle',
    'motivation'
  ] as const) {
    if (String(trainee[field] ?? '') !== baseline[field]) return false;
  }

  for (const field of ['distanceAptitudes', 'styleAptitudes', 'groundAptitudes'] as const) {
    const current = trainee[field];
    const expected = baseline[field];
    if (current.length !== expected.length) return false;
    if (current.some((grade, index) => grade !== expected[index])) return false;
  }

  return true;
}

/** Resets the shared runner back to a fresh default runner. */
export function clearSimulatorRunner(): SimulatorUma {
  const fresh = createDefaultSimulatorRunner();
  simulatorRunner.uma = fresh;
  return fresh;
}

/** Each tab used to save its own runner inside its setup; these are read once, until the shared runner is saved. */
const TAB_STORAGE_KEYS = ['uma.build-search.v1', 'uma.hp-calculator.v1'];

type Loose = Record<string, unknown>;
const record = (value: unknown): Loose | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Loose) : undefined;

function readStored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    /* Storage can be unavailable or hold something else. */
    return null;
  }
}

/** The runner a tab's setup carries, from a whole-tab code or an older save, when it has a valid one. */
export function runnerFromSetup(setup: unknown): SimulatorUma | undefined {
  const fallback = createDefaultSimulatorRunner();
  const uma = restoreSimulatorUma(record(setup)?.uma, fallback);
  return uma === fallback ? undefined : uma;
}

/**
 * The tabs' older runners, preferring the first one with an Uma picked: the Build optimizer's, then the HP
 * calculator's. Without a pick, the first saved runner keeps the stats typed in.
 */
export function migrateTabRunners(setups: unknown[]): SimulatorUma | undefined {
  const runners = setups.flatMap((setup) => runnerFromSetup(setup) ?? []);
  return runners.find((uma) => uma.cardId !== undefined) ?? runners[0];
}

function restore(): SimulatorUma {
  const saved = runnerFromSetup({ uma: readStored(STORAGE_KEY) });
  if (saved) return saved;

  return migrateTabRunners(TAB_STORAGE_KEYS.map(readStored)) ?? createDefaultSimulatorRunner();
}

export const simulatorRunner = $state<SimulatorRunnerState>({ uma: restore() });

/** Saves the runner in this browser; call it from an effect so every change is kept. */
export function saveSimulatorRunner(): void {
  const data = JSON.stringify(simulatorRunner.uma);
  try {
    localStorage.setItem(STORAGE_KEY, data);
  } catch {
    /* Storage can be full or disabled; the runner still works for this visit. */
  }
}
