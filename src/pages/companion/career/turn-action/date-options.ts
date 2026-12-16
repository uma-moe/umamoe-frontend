import type { CareerDeckPartner } from '@/components/game/career-types';
import type { ChoiceRewardOptionPayload } from '../../companion-live-state';
import { parseBranchGains, type ParsedBranchDeltas } from '../career-events';

const NO_ACTIVE_CONDITIONS: ReadonlySet<number> = new Set();

export interface DateOption {
  partnerName: string;
  datesLeft: number;
  /** Energy the date grants, before the trainee's energy cap. */
  averageEnergy: number;
  energyRange: { min: number; max: number };
  /** Energy the trainee can actually keep right now. */
  averageUsableEnergy: number;
  averageMood: number;
  score: number;
}

type DateReward = Omit<DateOption, 'partnerName' | 'datesLeft'>;

type DatePartner = Pick<
  CareerDeckPartner,
  'name' | 'supportCardId' | 'isFriendOrGroup' | 'chainStep'
>;

/** Next available date per pal/group card, scored by its average reward. */
export function buildDateOptions(params: {
  deckPartners: readonly DatePartner[];
  supportChains: ReadonlyMap<number, readonly number[]> | undefined;
  eventEffectsCache: ReadonlyMap<number, ChoiceRewardOptionPayload[]> | undefined;
  energy: number;
  maxEnergy: number;
}): DateOption[] {
  const { supportChains, eventEffectsCache } = params;
  if (!supportChains || !eventEffectsCache || eventEffectsCache.size === 0) return [];

  const options: DateOption[] = [];

  for (const partner of params.deckPartners) {
    if (!partner.isFriendOrGroup || partner.supportCardId === null) continue;

    const chain = supportChains.get(partner.supportCardId) ?? [];
    const unlockIndex = chain.findIndex((storyId) => unlocksDate(eventEffectsCache.get(storyId)));
    if (unlockIndex < 0) continue;

    const chainStep = partner.chainStep ?? 0;
    const datesUnlocked = chainStep > unlockIndex;
    const nextDateStoryId = chain[chainStep];
    if (!datesUnlocked || nextDateStoryId === undefined) continue;

    const choices = eventEffectsCache.get(nextDateStoryId);
    if (!choices || choices.length === 0) continue;

    const reward = averageBestChoice(choices, {
      energyHeadroom: Math.max(0, params.maxEnergy - params.energy)
    });

    // Assumes every chain event after the unlock is a date. The rewards data has no date marker.
    options.push({ partnerName: partner.name, datesLeft: chain.length - chainStep, ...reward });
  }

  return options.sort((a, b) => b.score - a.score);
}

function unlocksDate(choices: ChoiceRewardOptionPayload[] | undefined): boolean {
  if (!choices) return false;

  return choices.some((choice) =>
    choice.branches.some(
      (branch) =>
        parseBranchGains(branch.gains, NO_ACTIVE_CONDITIONS).unlocksRecreationCharaId !== null
    )
  );
}

// The player picks a choice, the game rolls the branch, so take the best choice's branch average.
function averageBestChoice(
  choices: readonly ChoiceRewardOptionPayload[],
  context: { energyHeadroom: number }
): DateReward {
  let best: DateReward | null = null;

  for (const choice of choices) {
    const outcomes = choice.branches.map((branch) =>
      parseBranchGains(branch.gains, NO_ACTIVE_CONDITIONS)
    );
    if (outcomes.length === 0) continue;

    const energies = outcomes.map((outcome) => outcome.energyDelta);
    const usableEnergies = energies.map((energy) => Math.min(energy, context.energyHeadroom));
    const candidate = {
      averageEnergy: average(energies),
      energyRange: { min: Math.min(...energies), max: Math.max(...energies) },
      averageUsableEnergy: average(usableEnergies),
      averageMood: average(outcomes.map((outcome) => outcome.moodDelta)),
      score: average(outcomes.map((outcome) => scoreOutcome(outcome, context)))
    };

    if (!best || candidate.score > best.score) best = candidate;
  }

  return (
    best ?? {
      averageEnergy: 0,
      energyRange: { min: 0, max: 0 },
      averageUsableEnergy: 0,
      averageMood: 0,
      score: 0
    }
  );
}

// Same weights as training EV so a date can be compared with a training offer.
function scoreOutcome(outcome: ParsedBranchDeltas, context: { energyHeadroom: number }): number {
  const stats = outcome.statDeltas.reduce((sum, delta) => sum + delta, 0) + outcome.randomStatTotal;
  const energy = Math.min(outcome.energyDelta, context.energyHeadroom);
  const hints = outcome.skillGains.length;

  return stats + outcome.spDelta * 0.55 + energy * (energy > 0 ? 1.15 : 0.25) + hints * 6;
}

function average(values: readonly number[]): number {
  if (values.length === 0) return 0;

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
