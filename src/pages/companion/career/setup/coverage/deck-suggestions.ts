import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { SupportRosterEntry } from '../../../companion-repository';
import type { SupportCardPassiveBonuses } from '../../career-race';
import type { DraftDeckSlot } from '../career-setup-state';
import type { SetupTargetCoverageItem } from '../setup-coverage';
import { normalizeSkillSparkName } from '../skill-sparks';

export interface DeckHintCandidate {
  id: number;
  card: SupportCardPickerOption;
  owned: boolean;
  passive: SupportCardPassiveBonuses | null;
  newHints: SetupTargetCoverageItem[];
  lostHintsByCard: ReadonlyMap<number, number>;
  parentOnlyCount: number;
}

export type DeckSuggestionOrder = 'hints' | 'training';

export function deckHintCandidates({
  targets,
  slots,
  hints,
  skills,
  cards,
  roster,
  passivesFor
}: {
  targets: readonly SetupTargetCoverageItem[];
  slots: readonly DraftDeckSlot[];
  hints: ReadonlyMap<number, number[]> | null;
  skills: ReadonlyMap<number, SkillData> | null;
  cards: ReadonlyMap<number, SupportCardPickerOption>;
  roster: ReadonlyMap<number, SupportRosterEntry>;
  passivesFor: (id: number) => SupportCardPassiveBonuses | null;
}): DeckHintCandidate[] {
  if (!hints?.size || targets.every((target) => target.deckCardIds.length > 0)) return [];

  // A parent spark does not remove the benefit of the first matching deck hint.
  const bySkill = new Map<number, SetupTargetCoverageItem>();
  const byName = new Map<string, SetupTargetCoverageItem>();
  for (const target of targets) {
    if (target.skillId !== null) bySkill.set(target.skillId, target);
    byName.set(normalizeSkillSparkName(target.label), target);
  }

  const exclusiveHints = targets.filter((target) => target.deckCardIds.length === 1);
  const deckIds = new Set(slots.map((slot) => slot.supportCardId));
  const candidates: DeckHintCandidate[] = [];
  for (const [id, skillIds] of hints) {
    const card = cards.get(id);
    if (!card || deckIds.has(id)) continue;

    const matches = new Set<SetupTargetCoverageItem>();
    for (const skillId of skillIds) {
      const name = skills?.get(skillId)?.name;
      const match =
        bySkill.get(skillId) ?? (name ? byName.get(normalizeSkillSparkName(name)) : undefined);
      if (match) matches.add(match);
    }

    const newHints = [...matches].filter((target) => target.deckCardIds.length === 0);
    if (!newHints.length) continue;

    // Swapping loses only hints unique to the outgoing card and absent from its replacement.
    const lostHintsByCard = new Map<number, number>();
    for (const target of exclusiveHints) {
      const current = target.deckCardIds[0];
      if (current === undefined || matches.has(target)) continue;

      lostHintsByCard.set(current, (lostHintsByCard.get(current) ?? 0) + 1);
    }

    newHints.sort((a, b) => a.parentSlots.length - b.parentSlots.length);
    candidates.push({
      id,
      card,
      owned: roster.has(id),
      passive: passivesFor(id),
      newHints,
      lostHintsByCard,
      parentOnlyCount: newHints.filter((target) => target.parentSlots.length > 0).length
    });
  }

  return candidates;
}

export function rankDeckSuggestions(
  candidates: readonly DeckHintCandidate[],
  order: DeckSuggestionOrder
) {
  return [...candidates].sort((left, right) => {
    const hints = right.newHints.length - left.newHints.length;
    const training =
      (right.passive?.trainingEffectPct ?? -1) - (left.passive?.trainingEffectPct ?? -1);
    const priority = order === 'training' ? training || hints : hints || training;
    return (
      priority ||
      left.parentOnlyCount - right.parentOnlyCount ||
      Number(right.owned) - Number(left.owned) ||
      left.id - right.id
    );
  });
}
