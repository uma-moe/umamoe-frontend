import { cmGet, snapshotPath } from '@/pages/competitive/champions-meeting/cm-data';
import { RequestCache } from '@/services/cache/request-cache';
import { parseSupportCardUsage, type SupportCardUsage } from './support-card-usage';

const cache = new RequestCache();
// A published snapshot never changes, so its aggregate only needs refreshing for a long-open tab.
const usageTtlMs = 60 * 60_000;

export const supportCardUsageRepository = {
  load(snapshotId: string): Promise<SupportCardUsage> {
    return cache.get(`support-card-usage:${snapshotId}`, usageTtlMs, async () => {
      const response = await cmGet<unknown>(snapshotPath(snapshotId, 'support-cards'));

      return parseSupportCardUsage(response, snapshotId);
    });
  }
};
