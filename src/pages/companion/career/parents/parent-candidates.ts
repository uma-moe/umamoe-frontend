import type { InheritanceRecord } from '@/lib/inheritance/search/inheritance-search';
import { factorOptions } from '@/lib/game-data/factors/factors';
import type { SelectableParent } from '@/lib/veterans/parents/parent-picker';
import {
  rankFollowedFriendPairs,
  rankLocalLineagePairs,
  rankRemoteBorrowPairs,
  rankSingleParentBranches,
  followedFriendToParent,
  summarizeParentBranch,
  type LineageSearch,
  type FollowedFriendRental,
  type LineageAffinityContext,
  type LineageBranchSummary,
  type LineageCandidate,
  type LineageGoal,
  type LineageTargets
} from '../setup/setup-parent-lineage';
import type { PreCareerPinSlot, PreCareerPinState } from '../setup/setup-library';
import { normalizeSkillSparkName } from '../setup/skill-sparks';
import { sameCharacter, type ParentMode, type ParentPool } from './parent-pins';

export function pinnedVeteran(pin: PreCareerPinSlot, veterans: SelectableParent[]) {
  if (pin.isFriend) return null;

  return (
    veterans.find(
      (parent) =>
        parent.pickerId === pin.pickerId ||
        (pin.trainedCharaId != null && parent.trained_chara_id === pin.trainedCharaId)
    ) ?? null
  );
}

export function pinnedPartner({
  pin,
  veterans,
  followedRentals,
  rental
}: {
  pin: PreCareerPinSlot;
  veterans: SelectableParent[];
  followedRentals: readonly FollowedFriendRental[];
  rental: LineageBranchSummary | null;
}) {
  const local = pinnedVeteran(pin, veterans);
  if (local) return summarizeParentBranch(local);
  if (pin.pickerId === rental?.parent.pickerId) return rental;

  if (!pin.isFollowed) return null;
  const friend = followedRentals.find(
    (row) =>
      row.trainerViewerId === pin.viewerId &&
      row.cardId === pin.cardId &&
      (pin.trainedCharaId == null || row.trainedCharaId === pin.trainedCharaId)
  );
  if (!friend) return null;

  return summarizeParentBranch(followedFriendToParent(friend), {
    trainerName: friend.trainerName,
    trainerId: friend.trainerViewerId,
    isFollowed: true
  });
}

export function parentSearch(
  query: string,
  name: (id: number | null) => string
): LineageSearch | undefined {
  const text = query.trim().toLowerCase();
  if (!text) return undefined;

  const skill = normalizeSkillSparkName(text);
  const whiteIds = new Set<number>();
  for (const factor of factorOptions('skills-races')) {
    if (skill && normalizeSkillSparkName(factor.text).includes(skill))
      whiteIds.add(Number(factor.id));
  }

  function matches(branch: LineageBranchSummary) {
    if (name(branch.self.cardId).toLowerCase().includes(text)) return true;
    if (branch.memo?.toLowerCase().includes(text)) return true;
    if (branch.borrowTrainerName?.toLowerCase().includes(text)) return true;
    if (branch.borrowTrainerId?.includes(text)) return true;
    for (const id of whiteIds) {
      if (branch.whiteByFactor.has(id)) return true;
    }

    return false;
  }

  return { whiteIds, matches };
}

export function whiteSparkMatches(candidate: LineageCandidate, mode: ParentMode) {
  const whites = candidate.targetBreakdown.filter(
    (item) => item.tone === 'white' && item.stars > 0
  );
  if (mode === 'pairs' || !candidate.parentTwo) return { whites, added: null };

  const fixed = mode === 'slot1' ? candidate.parentTwo : candidate.parentOne;
  const additional = whites.filter((item) => !fixed.whiteByFactor.has(item.factorId));
  if (candidate.goal === 'loop') return { whites, added: additional.length };

  const shared = whites.filter((item) => fixed.whiteByFactor.has(item.factorId));
  return { whites: [...additional, ...shared], added: additional.length };
}

export function pairPreview(ranked: readonly LineageCandidate[], limit: number) {
  if (ranked.length <= limit) return ranked;

  const outfits = new Set<string>();
  const preview: LineageCandidate[] = [];
  const variants: LineageCandidate[] = [];

  for (const candidate of ranked) {
    const first = candidate.parentOne.self.cardId;
    const second = candidate.parentTwo?.self.cardId;
    if (!first || !second) return ranked.slice(0, limit);

    // Swapping two owned veterans does not change the pair. A rental must stay in P2.
    const owned = candidate.mode === 'local-pairs';
    const key = owned && first > second ? second + '/' + first : first + '/' + second;
    if (outfits.has(key)) {
      variants.push(candidate);
      continue;
    }

    outfits.add(key);
    preview.push(candidate);
    if (preview.length === limit) return preview;
  }

  return preview.concat(variants.slice(0, limit - preview.length));
}

export function parentOptions({
  search,
  traineeCardId,
  targets,
  goal,
  affinity,
  mode,
  pool,
  pins,
  locked,
  lockedParentTwo,
  veterans,
  followedRentals,
  borrowRecords
}: {
  search?: LineageSearch;
  traineeCardId: number;
  targets: LineageTargets;
  goal: LineageGoal;
  affinity: LineageAffinityContext;
  mode: ParentMode;
  pool: ParentPool;
  pins: PreCareerPinState;
  locked: SelectableParent | null;
  lockedParentTwo?: LineageBranchSummary | null;
  veterans: SelectableParent[];
  followedRentals: readonly FollowedFriendRental[];
  borrowRecords: InheritanceRecord[];
}): LineageCandidate[] {
  const input = { traineeCardId, targets, goal, affinity, search, limit: 60 };
  if (mode === 'slot1' && lockedParentTwo) {
    return rankLocalLineagePairs({ ...input, veterans, lockedParentTwo }).candidates;
  }

  if (mode === 'slot1' || (mode === 'slot2' && !locked && pool === 'veterans')) {
    const other = mode === 'slot1' ? pins.slot2 : pins.slot1;
    const available = veterans.filter((parent) => !sameCharacter(parent.card_id, other?.cardId));
    return rankSingleParentBranches({ ...input, veterans: available });
  }

  const lockedParentOneId = locked?.pickerId;
  if (pool === 'veterans') {
    // P1 must stay in the ranking pool even if the P2 search excludes it.
    const available = locked && !veterans.includes(locked) ? [locked, ...veterans] : veterans;
    return rankLocalLineagePairs({ ...input, veterans: available, lockedParentOneId }).candidates;
  }

  // With an unavailable P1, rank rentals on their own instead of silently choosing a replacement.
  const missingP1 = mode === 'slot2' && !locked;
  const localVeterans = locked ? [locked] : veterans;
  const pair = { ...input, localVeterans: missingP1 ? [] : localVeterans, lockedParentOneId };
  if (pool === 'followed') {
    const available = missingP1
      ? followedRentals.filter((rental) => !sameCharacter(rental.cardId, pins.slot1?.cardId))
      : followedRentals;
    return rankFollowedFriendPairs({ ...pair, followedRentals: available }).candidates;
  }

  const available = missingP1
    ? borrowRecords.filter((record) => !sameCharacter(record.mainParentId, pins.slot1?.cardId))
    : borrowRecords;
  return rankRemoteBorrowPairs({ ...pair, borrowRecords: available }).candidates;
}
