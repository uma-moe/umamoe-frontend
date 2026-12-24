import type { InheritanceRecord } from '@/lib/inheritance/search/inheritance-search';
import { accountParent, type SelectableParent } from '@/lib/veterans/parents/parent-picker';
import { isBorrowedVeteran } from '@/lib/veterans/records/borrowed-veteran';
import { normalizeVeteranRecord } from '@/lib/veterans/records/veteran-normalizer';
import { veteranProfile } from '@/lib/veterans/records/veteran-profile';
import { inheritanceRepository } from '@/pages/database/inheritance-repository';
import {
  buildBorrowSearchFilters,
  type LineageGoal,
  type LineageTargets
} from '../setup/setup-parent-lineage';

export function companionParents(data: unknown, account: string): SelectableParent[] {
  if (!data || typeof data !== 'object' || !('veterans' in data) || !Array.isArray(data.veterans)) {
    throw new Error('The Companion veteran list is unavailable.');
  }

  const parents: SelectableParent[] = [];
  const entries: unknown[] = data.veterans;
  for (const raw of entries) {
    if (!raw || typeof raw !== 'object' || !('card_id' in raw)) continue;
    if (isBorrowedVeteran(raw)) continue;

    const cardId = raw.card_id;
    if (typeof cardId !== 'number' || !Number.isSafeInteger(cardId) || cardId <= 0) continue;

    const record = normalizeVeteranRecord(raw);
    const profile = veteranProfile(record);
    const memberId = 'member_id' in raw ? raw.member_id : null;
    const parent: SelectableParent & { icon_type?: number; memo?: string } = accountParent(
      {
        ...profile,
        id: record.trainedCharaId ?? profile.id,
        member_id: typeof memberId === 'number' && Number.isSafeInteger(memberId) ? memberId : null
      },
      account || 'local'
    );

    if ('icon_type' in raw && typeof raw.icon_type === 'number') parent.icon_type = raw.icon_type;
    if ('memo' in raw && typeof raw.memo === 'string') parent.memo = raw.memo;

    parents.push(parent);
  }

  return parents;
}

export async function loadCompanionParents(origin: string, account: string, signal: AbortSignal) {
  const res = await fetch(origin + '/api/veterans', { cache: 'no-store', signal });
  if (!res.ok) throw new Error('Could not load Companion veterans.');
  return companionParents(await res.json(), account);
}

export function mergedParents(
  profileVeterans: SelectableParent[],
  localCompanionVeterans: SelectableParent[]
) {
  if (profileVeterans.length === 0) return localCompanionVeterans;
  if (localCompanionVeterans.length === 0) return profileVeterans;

  const merged = [...profileVeterans];
  const byTrainedId = new Map<number, number>();
  for (const [index, veteran] of profileVeterans.entries()) {
    const id = veteran.trained_chara_id;
    if (typeof id === 'number' && id > 0) byTrainedId.set(id, index);
  }

  for (const local of localCompanionVeterans) {
    const id = local.trained_chara_id;
    const index = typeof id === 'number' ? byTrainedId.get(id) : undefined;
    if (index === undefined) {
      merged.push(local);
      continue;
    }

    merged[index] = { ...local, ...profileVeterans[index] };
  }

  return merged;
}

export async function borrowParents(params: {
  traineeCardId: number;
  goal?: LineageGoal;
  targets: LineageTargets;
  lockedParentOne: SelectableParent | null;
  signal: AbortSignal;
}): Promise<InheritanceRecord[]> {
  const { signal, ...input } = params;
  const search = (relaxed: boolean) =>
    inheritanceRepository.search(
      {
        filters: buildBorrowSearchFilters({ ...input, relaxed }),
        page: 0,
        limit: 24
      },
      signal
    );
  const strict = await search(false);
  if (strict.records.length >= 8 || signal.aborted) return strict.records;

  const more = await search(true);
  const seen = new Set(strict.records.map((item) => item.id));
  return [...strict.records, ...more.records.filter((item) => !seen.has(item.id))];
}
