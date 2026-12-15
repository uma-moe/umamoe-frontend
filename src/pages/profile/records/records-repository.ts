import { loadProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
import { readMissions } from '../awards/missions';
import { readActivity } from '../collection/pulls/trends/pull-stats';
import { readLuck, readPullComparison } from '../collection/luck';
import { readPopulation, type PopulationKind } from './collection-progress';
import { appHttp } from '@/services/http/app-http';
import { companionRepository, type GameRegion } from '@/pages/companion/companion-repository';
import {
  readAwards,
  readEvents,
  readLeagues,
  readRounds,
  readRunners,
  readScouts,
  readTrainees
} from './records-data';

export const scoutPageSize = 500;

export const recordsRepository = {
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
  async meetings(accountId: string) {
    const url = '/api/v4/companion/cm/' + encodeURIComponent(accountId);
    const [results, runners] = await Promise.all([
      appHttp.request<unknown>(url),
      appHttp.request<unknown>(url + '/chara-stats')
    ]);
    return { results: readRounds(results), runners: readRunners(runners, 'cm') };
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
