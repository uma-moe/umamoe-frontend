import { maxSupportCardLevel, resolveSupportCardLevel } from '@/pages/companion/career/career-race';

interface SupportLevelInput {
  grade: number | null;
  limitBreak: number | null;
  level?: number | null;
  experience?: number | null;
  levelsMap?: ReadonlyMap<number, number[]> | null;
}

function inRange(value: number | null | undefined, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function supportLevels({
  grade,
  limitBreak,
  level,
  experience,
  levelsMap
}: SupportLevelInput) {
  const exp = inRange(experience, 0, Number.MAX_SAFE_INTEGER) ? experience : null;
  // Login uploads without an explicit level are stored as level 1, even for upgraded cards.
  const loginDefault = level === 1 && exp !== null && exp > 0;
  const recorded = inRange(level, 1, 50) && !loginDefault ? level : null;
  const unknownCaps = { level: recorded, currentCap: null, nextCap: null, xpToCap: null };

  if (!inRange(grade, 1, 3) || !inRange(limitBreak, 0, 4)) return unknownCaps;

  const currentCap = maxSupportCardLevel(grade, limitBreak);
  if (recorded !== null && recorded > currentCap) return unknownCaps;

  const nextCap = limitBreak < 4 ? maxSupportCardLevel(grade, limitBreak + 1) : null;
  const caps = { currentCap, nextCap };
  if (recorded === currentCap) return { ...caps, level: recorded, xpToCap: 0 };

  const thresholds = levelsMap?.get(grade);
  const target = thresholds?.[currentCap - 1];
  if (exp === null || !thresholds || !inRange(target, 1, Number.MAX_SAFE_INTEGER)) {
    return { ...caps, level: recorded, xpToCap: null };
  }

  const resolved = resolveSupportCardLevel({
    rarity: grade,
    limitBreak,
    exp,
    levelsMap: levelsMap ?? undefined
  });
  const current = recorded ?? (resolved.exact ? resolved.level : null);
  const matches = resolved.exact && current === resolved.level;

  return { ...caps, level: current, xpToCap: matches ? Math.max(0, target - exp) : null };
}
