import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { SupportRosterEntry } from '../../../companion-repository';
import type { SupportCardPassiveBonuses } from '../../career-race';
import type { DraftDeckSlot } from '../career-setup-state';
import type { SetupTargetCoverageItem } from '../setup-coverage';
import { normalizeSkillSparkName } from '../skill-sparks';

export interface DeckCardCandidate {
  id: number;
  card: SupportCardPickerOption;
  owned: boolean;
  passive: SupportCardPassiveBonuses | null;
  newSkills: SetupTargetCoverageItem[];
  /** Keys of the new skills that come from card events, not training hints. */
  eventKeys: ReadonlySet<string>;
  lostSkillsByCard: ReadonlyMap<number, number>;
  parentOnlyCount: number;
}

export type DeckSuggestionOrder = 'skills' | 'training';

export function deckCardCandidates({
  targets,
  slots,
  hints,
  events,
  skills,
  cards,
  roster,
  passivesFor
}: {
  targets: readonly SetupTargetCoverageItem[];
  slots: readonly DraftDeckSlot[];
  hints: ReadonlyMap<number, number[]> | null;
  events: ReadonlyMap<number, number[]> | null;
  skills: ReadonlyMap<number, SkillData> | null;
  cards: ReadonlyMap<number, SupportCardPickerOption>;
  roster: ReadonlyMap<number, SupportRosterEntry>;
  passivesFor: (id: number) => SupportCardPassiveBonuses | null;
}): DeckCardCandidate[] {
  if (!hints?.size || targets.every((target) => target.deckCardIds.length > 0)) return [];

  // A parent spark does not remove the benefit of the first matching deck card.
  const bySkill = new Map<number, SetupTargetCoverageItem>();
  const byName = new Map<string, SetupTargetCoverageItem>();
  for (const target of targets) {
    if (target.skillId !== null) bySkill.set(target.skillId, target);
    byName.set(normalizeSkillSparkName(target.label), target);
  }

  function matchTargets(skillIds: readonly number[] = []) {
    const matches = new Set<SetupTargetCoverageItem>();
    for (const skillId of skillIds) {
      const name = skills?.get(skillId)?.name;
      const match =
        bySkill.get(skillId) ?? (name ? byName.get(normalizeSkillSparkName(name)) : undefined);
      if (match) matches.add(match);
    }

    return matches;
  }

  const exclusiveTargets = targets.filter((target) => target.deckCardIds.length === 1);
  const deckIds = new Set(slots.map((slot) => slot.supportCardId));
  const candidates: DeckCardCandidate[] = [];
  for (const id of new Set([...hints.keys(), ...(events?.keys() ?? [])])) {
    const card = cards.get(id);
    if (!card || deckIds.has(id)) continue;

    const hinted = matchTargets(hints.get(id));
    const matches = new Set([...hinted, ...matchTargets(events?.get(id))]);
    const newSkills = [...matches].filter((target) => target.deckCardIds.length === 0);
    if (!newSkills.length) continue;

    // Swapping loses only skills unique to the outgoing card and absent from its replacement.
    const lostSkillsByCard = new Map<number, number>();
    for (const target of exclusiveTargets) {
      const current = target.deckCardIds[0];
      if (current === undefined || matches.has(target)) continue;

      lostSkillsByCard.set(current, (lostSkillsByCard.get(current) ?? 0) + 1);
    }

    newSkills.sort((a, b) => a.parentSlots.length - b.parentSlots.length);
    candidates.push({
      id,
      card,
      owned: roster.has(id),
      passive: passivesFor(id),
      newSkills,
      eventKeys: new Set(
        newSkills.filter((target) => !hinted.has(target)).map((target) => target.key)
      ),
      lostSkillsByCard,
      parentOnlyCount: newSkills.filter((target) => target.parentSlots.length > 0).length
    });
  }

  return candidates;
}

export function rankDeckSuggestions(
  candidates: readonly DeckCardCandidate[],
  order: DeckSuggestionOrder
) {
  return [...candidates].sort((left, right) => {
    const skills = right.newSkills.length - left.newSkills.length;
    const training =
      (right.passive?.trainingEffectPct ?? -1) - (left.passive?.trainingEffectPct ?? -1);
    const priority = order === 'training' ? training || skills : skills || training;
    return (
      priority ||
      left.parentOnlyCount - right.parentOnlyCount ||
      Number(right.owned) - Number(left.owned) ||
      left.id - right.id
    );
  });
}
