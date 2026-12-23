import { loadProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
import { readMissions } from '../awards/missions';
import { readActivity } from '../collection/pulls/trends/pull-stats';
import { readLuck, readPullComparison } from '../collection/luck';
import { readPopulation, type PopulationKind } from './collection-progress';
import { appHttp } from '@/services/http/app-http';
import { HttpError } from '@/services/http/http-client';
import { companionRepository, type GameRegion } from '@/pages/companion/companion-repository';
import {
  fields,
  type Round,
  readAwards,
  readEvents,
  readLeagues,
  readRounds,
  readRunners,
  readScouts,
  readTrainees
} from './records-data';

export const scoutPageSize = 500;

function recoverableMeetingError(error: unknown) {
  if (error instanceof HttpError) {
    return error.status === 404 || error.status >= 500;
  }

  return error instanceof TypeError;
}

export const recordsRepository = {
  async replay(accountId: string, replayId: string, signal: AbortSignal) {
    const path =
      '/api/v4/companion/replays/' +
      encodeURIComponent(accountId) +
      '/' +
      encodeURIComponent(replayId);
    const data = await appHttp.request<unknown>(path, {
      query: { include_payload: true },
      signal,
      cache: 'no-store'
    });
    if (!fields(data)) throw new Error('Invalid recording response');

    const replay = data.replay === undefined ? data : data.replay;
    if (!fields(replay) || replay.account_id !== accountId || replay.replay_id !== replayId) {
      throw new Error('Invalid recording response');
    }

    return data.payload ?? null;
  },
  async population(kind: PopulationKind, region: GameRegion | undefined, signal: AbortSignal) {
    const data = await appHttp.request<unknown>('/api/v4/companion/population', {
      query: { kind, region },
      signal
    });
    return readPopulation(data);
  },
  async scoutActivity(signal: AbortSignal) {
    const data = await appHttp.request<unknown>('/api/v4/companion/scout-activity', { signal });
    return readActivity(data);
  },
  async pullComparison(accountId: string, signal: AbortSignal) {
    const data = await appHttp.request<unknown>(
      '/api/v4/companion/luck/' + encodeURIComponent(accountId),
      { query: { kind: 'pulls' }, signal }
    );
    return readPullComparison(data);
  },
  async luck(accountId: string, kind: 'training', signal?: AbortSignal) {
    const data = await appHttp.request<unknown>(
      '/api/v4/companion/luck/' + encodeURIComponent(accountId),
      { query: { kind }, signal }
    );
    return readLuck(data);
  },
  async catalog(accountId: string) {
    const [records, catalog] = await Promise.all([
      appHttp.request<unknown>('/api/v4/companion/achievements/' + encodeURIComponent(accountId)),
      loadProfileCatalog()
    ]);

    return {
      catalog,
      awards: readAwards(records),
      missions: readMissions(records, catalog.routineDailies)
    };
  },
  async meetings(accountId: string, signal?: AbortSignal, ownerRounds?: Round[]) {
    const url = '/api/v4/companion/cm/' + encodeURIComponent(accountId);
    const [rounds, stats] = await Promise.all([
      appHttp
        .request<unknown>(url, { signal, cache: 'no-store' })
        .then(readRounds, (error: unknown) => {
          if (!recoverableMeetingError(error) || ownerRounds === undefined) throw error;

          return null;
        }),
      appHttp.request<unknown>(url + '/chara-stats', { signal, cache: 'no-store' }).then(
        (data) => ({ available: true as const, runners: readRunners(data, 'cm') }),
        (error: unknown) => {
          if (!recoverableMeetingError(error)) throw error;

          return { available: false as const, error };
        }
      )
    ]);
    signal?.throwIfAborted();

    // Only the owner has a separate recovery path through private recordings.
    if (!stats.available && !rounds?.length && ownerRounds === undefined) throw stats.error;

    let source: 'synced' | 'profile' | 'unavailable' = rounds === null ? 'unavailable' : 'synced';
    let results = rounds ?? [];
    if (!results.length && ownerRounds?.length) {
      source = 'profile';
      results = ownerRounds;
    }

    return {
      results,
      source,
      runners: stats.available ? stats.runners : [],
      runnersUnavailable: !stats.available
    };
  },
  async leagues(accountId: string) {
    const data = await companionRepository.getLohResults(accountId);
    return { results: readLeagues(data.results), runners: readRunners(data.chara_stats, 'loh') };
  },
  async events(accountId: string) {
    return readEvents(await companionRepository.getEvents(accountId));
  },
  async trainees(accountId: string, region: GameRegion) {
    const records = await appHttp.request<unknown>(
      '/api/v4/companion/trainees/' + encodeURIComponent(accountId),
      { query: { region } }
    );
    return readTrainees(records);
  },
  async scouts(accountId: string, offset: number, signal: AbortSignal) {
    const result = await appHttp.request<unknown>(
      '/api/v4/companion/gacha/' + encodeURIComponent(accountId),
      { query: { limit: scoutPageSize, offset }, signal }
    );
    return readScouts(result);
  }
};
