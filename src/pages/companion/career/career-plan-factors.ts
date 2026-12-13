import { factorMetadata, type FactorMetadata } from '@/lib/game-data/factors/factors';

export const BLUE_FACTOR_TEXT = {
  speed: 'Speed',
  stamina: 'Stamina',
  power: 'Power',
  guts: 'Guts',
  wiz: 'Wit'
} as const;

export const PINK_FACTOR_TEXT = {
  turf: 'Turf',
  dirt: 'Dirt',
  short: 'Sprint',
  mile: 'Mile',
  middle: 'Medium',
  long: 'Long',
  nige: 'Front Runner',
  senko: 'Pace Chaser',
  sashi: 'Late Surger',
  oikomi: 'End Closer'
} as const;

const CANONICAL_FACTOR_LABELS: ReadonlyMap<number, string> = new Map([
  [10, BLUE_FACTOR_TEXT.speed],
  [20, BLUE_FACTOR_TEXT.stamina],
  [30, BLUE_FACTOR_TEXT.power],
  [40, BLUE_FACTOR_TEXT.guts],
  [50, BLUE_FACTOR_TEXT.wiz],
  [110, PINK_FACTOR_TEXT.turf],
  [120, PINK_FACTOR_TEXT.dirt],
  [210, PINK_FACTOR_TEXT.nige],
  [220, PINK_FACTOR_TEXT.senko],
  [230, PINK_FACTOR_TEXT.sashi],
  [240, PINK_FACTOR_TEXT.oikomi],
  [310, PINK_FACTOR_TEXT.short],
  [320, PINK_FACTOR_TEXT.mile],
  [330, PINK_FACTOR_TEXT.middle],
  [340, PINK_FACTOR_TEXT.long]
]);

export function resolveFactorLabel(
  id: number,
  skillCatalog?: ReadonlyMap<number, { name: string }> | null
): string {
  const direct = factorMetadata(id)?.text;
  if (direct) return direct;
  if (id % 10 !== 0) {
    const base = factorMetadata(Math.floor(id / 10) * 10)?.text;
    if (base) return base;
  }
  const canonical = CANONICAL_FACTOR_LABELS.get(id);
  if (canonical) return canonical;
  const skillName = skillCatalog?.get(id)?.name;
  if (skillName) return skillName;
  return `Factor ${id}`;
}

function normalizeFactorText(text: string): string {
  return text.normalize('NFKC').trim().toLowerCase();
}

export interface FactorChoice<Key extends string> {
  key: Key;
  label: string;
  id: number | undefined;
}

const WHITE_FACTOR_TYPES = new Set([2, 3, 4]);
const WHITE_QUERY_MIN = 2;
const WHITE_RESULT_LIMIT = 8;

export function resolveFactorChoices<Key extends string>(
  texts: Readonly<Record<Key, string>>,
  catalog: readonly FactorMetadata[]
): FactorChoice<Key>[] {
  const idsByText = new Map(
    catalog.map((factor) => [normalizeFactorText(factor.text), Number(factor.id)])
  );
  const keys = Object.keys(texts) as Key[];

  return keys.map((key) => ({
    key,
    label: texts[key],
    id: idsByText.get(normalizeFactorText(texts[key]))
  }));
}

export function whiteFactorOptions(catalog: readonly FactorMetadata[]): FactorMetadata[] {
  return catalog.filter((factor) => WHITE_FACTOR_TYPES.has(Number(factor.type)));
}

export function searchWhiteFactors(
  catalog: readonly FactorMetadata[],
  query: string,
  picked: readonly number[],
  limit = WHITE_RESULT_LIMIT
): FactorMetadata[] {
  const needle = normalizeFactorText(query);
  if (needle.length < WHITE_QUERY_MIN) return [];

  const taken = new Set(picked);
  const matches: FactorMetadata[] = [];
  for (const factor of whiteFactorOptions(catalog)) {
    if (taken.has(Number(factor.id))) continue;
    if (!normalizeFactorText(factor.text).includes(needle)) continue;
    matches.push(factor);
    if (matches.length >= limit) break;
  }
  return matches;
}
