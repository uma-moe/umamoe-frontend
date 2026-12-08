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
  const stats = [targets.speed, targets.stamina, targets.power, targets.guts, targets.wiz];
  if (stats.every((value) => value <= 0)) return null;

  const styleAptitude = STYLE_APTITUDE[input.style];
  const runner: BuildCodeRunner = {
    outfitId: String(input.cardId),
    speed: targets.speed,
    stamina: targets.stamina,
    power: targets.power,
    guts: targets.guts,
    wisdom: targets.wiz,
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
