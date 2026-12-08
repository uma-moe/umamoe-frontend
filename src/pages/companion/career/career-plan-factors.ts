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
