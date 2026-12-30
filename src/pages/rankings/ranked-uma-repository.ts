import type { ProfileVeteran, SuccessionChara } from '@/pages/profile/profile-repository';
import type { TrainerRanking } from '@/pages/clubs/community-types';
import { RequestCache } from '@/services/cache/request-cache';
import { appHttp } from '@/services/http/app-http';

const cache = new RequestCache();
const fiveMinutes = 5 * 60 * 1000;

type RawParent = Omit<SuccessionChara, 'factor_id_array'>;

export interface RawRankedUma extends Omit<
  ProfileVeteran,
  'id' | 'member_id' | 'distance_type' | 'succession_chara_array'
> {
  trained_chara_id: number;
  succession_chara_array: RawParent[];
}

/** An archived uma as the profile's Veteran views take it. */
export function rankedUmaVeteran(raw: RawRankedUma): ProfileVeteran {
  return {
    ...raw,
    // Neither id refers to an uploaded Veteran, so links that need one stay hidden.
    id: raw.trained_chara_id,
    member_id: null,
    distance_type: null,
    succession_chara_array: raw.succession_chara_array.map((parent) => ({
      ...parent,
      factor_id_array: (parent.factor_info_array ?? []).map((factor) => factor.factor_id)
    }))
  };
}

export const rankedUmaRepository = {
  load({ key, viewerId, cardId, anonymousId }: TrainerRanking): Promise<ProfileVeteran> {
    const path = anonymousId ? `anonymous/${anonymousId}` : `${viewerId}/${cardId}`;

    return cache.get(`ranked-uma:${key}`, fiveMinutes, async () =>
      rankedUmaVeteran(await appHttp.request<RawRankedUma>(`/api/v4/rankings/umas/${path}`))
    );
  }
};
