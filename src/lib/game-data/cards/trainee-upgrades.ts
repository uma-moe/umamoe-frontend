export interface TraineeHintLevel {
  skill_id: number;
  level: number;
}

export interface TraineeUpgrades {
  rarity?: number;
  hint_levels?: TraineeHintLevel[];
}

const maxPermanentHints = 32;

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function readTraineeLevel(value: unknown): number | undefined {
  if (!isInteger(value) || value < 1 || value > 5) return undefined;
  return value;
}

export function outfitFrame(potentialLevel: unknown): 'gold' | 'normal' {
  const level = readTraineeLevel(potentialLevel);
  return level !== undefined && level >= 3 ? 'gold' : 'normal';
}

function readHint(value: unknown): TraineeHintLevel | undefined {
  if (!value || typeof value !== 'object' || !('skill_id' in value) || !('level' in value)) {
    return undefined;
  }

  const { skill_id, level } = value;
  if (!isInteger(skill_id) || skill_id <= 0) return undefined;
  if (!isInteger(level) || level < 0 || level > 5) return undefined;

  return { skill_id, level };
}

function readHintLevels(value: unknown): TraineeHintLevel[] | undefined {
  if (!Array.isArray(value) || value.length > maxPermanentHints) return undefined;

  // Only a complete list can replace known hints. An empty list confirms there are none.
  const hints: TraineeHintLevel[] = [];
  const seen = new Set<number>();
  for (const entry of value) {
    const hint = readHint(entry);
    if (!hint || seen.has(hint.skill_id)) return undefined;

    seen.add(hint.skill_id);
    hints.push(hint);
  }

  return hints;
}

export function readTraineeUpgrades(row: Record<string, unknown>): TraineeUpgrades {
  const upgrades: TraineeUpgrades = {};
  const rarity = readTraineeLevel(row.rarity);
  const hints = readHintLevels(row.hint_levels);

  if (rarity !== undefined) upgrades.rarity = rarity;
  if (hints !== undefined) upgrades.hint_levels = hints;

  return upgrades;
}
