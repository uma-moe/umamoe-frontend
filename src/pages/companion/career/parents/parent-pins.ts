import { trainerDisplayName } from '@/lib/profile/trainer-name';
import type { PreCareerHighlightCommandPayload } from '../../companion-live-state';
import type {
  PreCareerPinMember,
  PreCareerPinSlot,
  PreCareerPinState
} from '../setup/setup-library';
import type {
  LineageBranchSummary,
  LineageCandidate,
  LineageMemberSummary
} from '../setup/setup-parent-lineage';
import { collectBranchWhiteFactorIds } from '../setup/setup-coverage';

export type ParentMode = 'pairs' | 'slot1' | 'slot2';
export type ParentPool = 'veterans' | 'followed' | 'database';

const FAVORITE_MARKER_LABELS: Record<number, string> = {
  1: 'Carrot',
  2: 'Star',
  3: 'Heart',
  4: 'Horseshoe',
  5: 'Ribbon',
  6: 'Crown',
  7: 'Flower',
  8: 'Clover',
  9: 'Note',
  10: 'Trophy'
};

export function shortFactorName(name: string): string {
  const map: Record<string, string> = {
    Speed: 'Spd',
    Stamina: 'Stam',
    Power: 'Pow',
    Guts: 'Guts',
    Wit: 'Wit',
    Wisdom: 'Wit',
    'Front Runner': 'Front',
    'Pace Chaser': 'Pace',
    'Late Surger': 'Late',
    'End Closer': 'End'
  };
  return map[name] ?? name;
}

export function parentIdentity(slot: PreCareerPinSlot): string {
  if (slot.isFriend) {
    const name = trainerDisplayName(slot.trainerName, slot.trainerId ?? slot.viewerId, '');
    if (!name) return '';

    return slot.isFollowed ? 'Following ' + name : name;
  }

  const marker =
    slot.favoriteIconType != null ? FAVORITE_MARKER_LABELS[slot.favoriteIconType] : null;
  return [marker, slot.memo].filter(Boolean).join(' / ');
}

function grandparentPin(
  member: LineageMemberSummary | null,
  name: (id: number | null) => string
): PreCareerPinMember | null {
  if (!member) return null;

  return {
    cardId: member.cardId,
    label: name(member.cardId),
    blueName: member.ownBlue ? shortFactorName(member.ownBlue.name) : null,
    blueStars: member.ownBlue?.stars ?? null,
    pinkName: member.ownPink ? shortFactorName(member.ownPink.name) : null,
    pinkStars: member.ownPink?.stars ?? null,
    whiteCount: member.whiteCount
  };
}

export function parentPin(
  branch: LineageBranchSummary,
  memberDisplayName: (id: number | null) => string
): PreCareerPinSlot {
  const cardId = branch.self.cardId ?? branch.parent.card_id;
  const name = memberDisplayName(cardId);
  const isFriend = Boolean(branch.borrowTrainerId || branch.isFollowedFriend);
  return {
    pickerId: branch.parent.pickerId,
    trainedCharaId: branch.trainedCharaId,
    viewerId: branch.borrowTrainerId ?? null,
    cardId,
    label: name,
    isFriend,
    isFollowed: branch.isFollowedFriend,
    trainerName: branch.borrowTrainerName,
    trainerId: branch.borrowTrainerId,
    rankScore: branch.rankScore,
    favoriteIconType: branch.favoriteIconType,
    memo: branch.memo,
    createdAt: branch.createdAt,
    ownBlueLabel: branch.self.ownBlue
      ? `${branch.self.ownBlue.stars}\u2605 ${shortFactorName(branch.self.ownBlue.name)}`
      : null,
    ownPinkLabel: branch.self.ownPink
      ? `${branch.self.ownPink.stars}\u2605 ${shortFactorName(branch.self.ownPink.name)}`
      : null,
    ownBlueName: branch.self.ownBlue ? shortFactorName(branch.self.ownBlue.name) : null,
    ownBlueStars: branch.self.ownBlue?.stars ?? null,
    ownPinkName: branch.self.ownPink ? shortFactorName(branch.self.ownPink.name) : null,
    ownPinkStars: branch.self.ownPink?.stars ?? null,
    ownWhiteCount: branch.self.whiteCount,
    gp1: grandparentPin(branch.gp1, memberDisplayName),
    gp2: grandparentPin(branch.gp2, memberDisplayName),
    totalBlueStars: branch.blueStarsTotal,
    totalPinkStars: branch.pinkStarsTotal,
    totalWhiteCount: branch.whiteCountTotal,
    winSaddleIds: [...branch.self.winSaddleIds],
    ownGreenFactorIds: [...branch.ownGreenByFactor.keys()],
    ancestorGreenFactorIds: [...branch.greenByFactor.keys()],
    ancestorWhiteFactorIds: collectBranchWhiteFactorIds(branch)
  };
}

export function pinnedSparkMatches(
  slots: readonly (PreCareerPinSlot | null)[],
  targets: { white: readonly number[]; green?: readonly number[] }
) {
  const parents = slots.filter((slot) => slot !== null);
  if (!parents.length) return '';

  function count(ids: readonly number[], field: 'ancestorWhiteFactorIds' | 'ownGreenFactorIds') {
    if (parents.some((parent) => !parent[field])) return '-';
    const available = new Set(parents.flatMap((parent) => parent[field] ?? []));
    const requested = new Set(ids);
    const found = [...requested].filter((id) => available.has(id)).length;
    return found + '/' + requested.size;
  }

  const labels = [];
  if (targets.white.length)
    labels.push('Target whites ' + count(targets.white, 'ancestorWhiteFactorIds'));
  if (targets.green?.length)
    labels.push('Direct uniques ' + count(targets.green, 'ownGreenFactorIds'));
  return labels.join(' / ');
}

export function chooseParents({
  current,
  candidate,
  mode,
  traineeCardId,
  name
}: {
  current: PreCareerPinState;
  candidate: LineageCandidate;
  mode: ParentMode;
  traineeCardId: number;
  name: (id: number | null) => string;
}): PreCareerPinState {
  const next = { ...current, traineeCardId, updatedAt: new Date().toISOString() };
  if (mode === 'slot2') {
    const second = parentPin(candidate.parentTwo ?? candidate.parentOne, name);
    const conflict = sameCharacter(second.cardId, current.slot1?.cardId);
    return { ...next, slot1: conflict ? null : current.slot1, slot2: second };
  }

  const first = parentPin(candidate.parentOne, name);
  if (mode === 'pairs' && candidate.parentTwo) {
    return { ...next, slot1: first, slot2: parentPin(candidate.parentTwo, name) };
  }

  if (first.isFriend) return { ...next, slot2: first };

  const conflict = sameCharacter(first.cardId, current.slot2?.cardId);
  return { ...next, slot1: first, slot2: conflict ? null : current.slot2 };
}

export function sameCharacter(a: number | null | undefined, b: number | null | undefined) {
  return a != null && b != null && Math.floor(a / 100) === Math.floor(b / 100);
}

export function isPinned(candidate: LineageCandidate, mode: ParentMode, pins: PreCareerPinState) {
  const one = candidate.parentOne.parent.pickerId;
  const two = candidate.parentTwo?.parent.pickerId;
  if (two) return one === pins.slot1?.pickerId && two === pins.slot2?.pickerId;
  if (mode === 'slot2' || candidate.isFollowedFriend || candidate.borrowTrainerId) {
    return one === pins.slot2?.pickerId;
  }
  return one === pins.slot1?.pickerId;
}

export function buildHighlightCommand(
  state: PreCareerPinState,
  connected: boolean
): PreCareerHighlightCommandPayload {
  const partner = state.slot2;
  const partnerName = trainerDisplayName(
    partner?.trainerName,
    partner?.trainerId ?? partner?.viewerId,
    ''
  );
  const active = connected && state.highlightEnabled && Boolean(state.slot1 || state.slot2);
  return {
    active,
    slot1: state.slot1
      ? {
          trainedCharaId: state.slot1.trainedCharaId,
          viewerId: state.slot1.viewerId,
          cardId: state.slot1.cardId,
          label: `P1 ${state.slot1.label}`,
          isFriend: state.slot1.isFriend
        }
      : null,
    slot2: state.slot2
      ? {
          trainedCharaId: state.slot2.trainedCharaId,
          viewerId: state.slot2.viewerId,
          cardId: state.slot2.cardId,
          label: partnerName
            ? `P2 ${state.slot2.label} (${partnerName})`
            : `P2 ${state.slot2.label}`,
          isFriend: state.slot2.isFriend
        }
      : null
  };
}
