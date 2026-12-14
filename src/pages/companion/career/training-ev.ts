import type { GmFacilityEvaluation } from './career-gm';

interface TrainingEvInput {
  totalCompensatedGain: number;
  skillPointGain: number;
  usefulBondGain: number;
  breakpoints: number;
  rainbowCount: number;
  hintCount: number;
  energyDelta: number | null;
  failRate: number | null;
  turn: number;
}

export interface BondProgress {
  total: number;
  useful: number;
  breakpoints: number;
}

function bondWeights(turn: number) {
  if (turn <= 24) return { progress: 1.45, breakpoint: 6 };
  if (turn <= 48) return { progress: 0.9, breakpoint: 4 };
  return { progress: 0.35, breakpoint: 2 };
}

// Outside Blue Wisdom only one hint can supply the extra bond on this training.
export function preferredHintBond(current: BondProgress, candidate: BondProgress, turn: number) {
  const weights = bondWeights(turn);
  const extraValue =
    (candidate.useful - current.useful) * weights.progress +
    (candidate.breakpoints - current.breakpoints) * weights.breakpoint;
  if (extraValue === 0) return candidate.total > current.total ? candidate : current;

  return extraValue > 0 ? candidate : current;
}

export function scoreFacilityEv(input: TrainingEvInput) {
  const weights = bondWeights(input.turn);
  const energy = input.energyDelta ?? 0;
  const rewards = {
    stats: input.totalCompensatedGain,
    skillPoints: input.skillPointGain * 0.55,
    bond: input.usefulBondGain * weights.progress,
    breakpoints: input.breakpoints * weights.breakpoint,
    rainbows: input.rainbowCount * 10,
    hints: input.hintCount * 6,
    energy: energy * (energy > 0 ? 1.15 : 0.25)
  };

  const subtotal = Object.values(rewards).reduce((sum, value) => sum + value, 0);
  const failPct = Math.max(0, Math.min(100, input.failRate ?? 0));
  const penalty = failPct >= 20 ? 55 : 35;
  const risk = (-(subtotal + penalty) * failPct) / 100;
  const evScore = Math.max(0, subtotal + risk);

  const evBreakdown = {
    ...rewards,
    risk,
    floor: evScore - (subtotal + risk),
    blueBurst: 0,
    doubleShard: 0,
    wisdomTarget: 0,
    ancestors: 0
  };

  return { evScore, evBreakdown };
}

export type TrainingEv = ReturnType<typeof scoreFacilityEv>;

export function applyGrandMastersEv(
  offer: TrainingEv,
  scenario: Pick<GmFacilityEvaluation, 'evParts' | 'evDelta'>
) {
  Object.assign(offer.evBreakdown, scenario.evParts);
  if (scenario.evDelta === 0) return;

  const adjusted = Math.round((offer.evScore + scenario.evDelta) * 10) / 10;
  if (adjusted < 0) offer.evBreakdown.floor -= adjusted;

  offer.evScore = Math.max(0, adjusted);
}
