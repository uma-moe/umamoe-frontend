import type { CareerDraftTargets } from './career-draft-repository';
import {
  encodeBuildCode,
  type BuildCode,
  type BuildCodeRunner
} from '@/pages/simulator/setup/build/code/build-code';

const CODE_STRATEGY: Record<string, string> = {
  nige: 'Nige',
  senko: 'Senkou',
  sashi: 'Sasi',
  oikomi: 'Oikomi'
};

const STYLE_APTITUDE: Record<string, string> = {
  nige: 'nige',
  senko: 'senko',
  sashi: 'sasi',
  oikomi: 'oikomi'
};

export interface DraftPricingInput {
  cardId: number;
  style: string;
  targets: CareerDraftTargets;
}

/** The skills a plan wants bought, in priority order and without duplicates. */
export function wantedSkillIds(skills: CareerDraftTargets['skills']): number[] {
  return [...new Set([...skills.needed, ...skills.nice])];
}

export function draftToBuildCode(input: DraftPricingInput): BuildCode | null {
  const { targets } = input;
  const stats = [
    targets.min_speed,
    targets.min_stamina,
    targets.min_power,
    targets.min_guts,
    targets.min_wiz
  ];
  if (stats.every((value) => value <= 0)) return null;

  const styleAptitude = STYLE_APTITUDE[input.style];
  const runner: BuildCodeRunner = {
    outfitId: String(input.cardId),
    speed: targets.min_speed,
    stamina: targets.min_stamina,
    power: targets.min_power,
    guts: targets.min_guts,
    wisdom: targets.min_wiz,
    strategy: CODE_STRATEGY[input.style] ?? 'Senkou',
    aptitudes: styleAptitude ? [styleAptitude] : undefined,
    skills: wantedSkillIds(targets.skills).map(String)
  };

  return { uma1: runner, uma2: undefined };
}

export async function buildDraftOptimizerPath(input: DraftPricingInput): Promise<string | null> {
  const code = draftToBuildCode(input);
  if (!code) return null;
  const encoded = await encodeBuildCode(code);
  return `/simulator/skills?build=${encodeURIComponent(encoded)}`;
}
