import type { FactorMetadata } from '@/lib/game-data/factors/factors';

/** The editor's blue spark keys and the factor catalog text each one stands for. */
export const BLUE_FACTOR_TEXT = {
  speed: 'Speed',
  stamina: 'Stamina',
  power: 'Power',
  guts: 'Guts',
  wiz: 'Wit'
} as const;

/** The editor's pink spark keys and the factor catalog text each one stands for. */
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

function normalizeFactorText(text: string): string {
  return text.normalize('NFKC').trim().toLowerCase();
}

/** An authoring key and its catalog factor id, or `undefined` when the catalog has no match. */
export interface FactorChoice<Key extends string> {
  key: Key;
  id: number | undefined;
}

/** The factor kinds that roll as white sparks: race, skill and scenario. Unique sparks never do. */
const WHITE_FACTOR_TYPES = new Set([2, 3, 4]);
const WHITE_QUERY_MIN = 2;
const WHITE_RESULT_LIMIT = 8;

/** Matches each authoring key to a catalog factor by text, so the editor only writes ids it found. */
export function resolveFactorChoices<Key extends string>(
  texts: Readonly<Record<Key, string>>,
  catalog: readonly FactorMetadata[]
): FactorChoice<Key>[] {
  const idsByText = new Map(
    catalog.map((factor) => [normalizeFactorText(factor.text), Number(factor.id)])
  );
  const keys = Object.keys(texts) as Key[];

  return keys.map((key) => ({ key, id: idsByText.get(normalizeFactorText(texts[key])) }));
}

export function whiteFactorOptions(catalog: readonly FactorMetadata[]): FactorMetadata[] {
  return catalog.filter((factor) => WHITE_FACTOR_TYPES.has(Number(factor.type)));
}

/** White sparks are picked by name out of a catalog too large to list, so the editor searches it. */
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
