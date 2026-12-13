import { cmGet, snapshotPath } from '@/pages/competitive/champions-meeting/cm-data';
import { RequestCache } from '@/services/cache/request-cache';
import { parseSupportCardUsage, type SupportCardUsage } from './support-card-usage';
import {
  distanceSnapshots,
  poolSupportCardUsage,
  type TrackDistance
} from './support-card-usage-pooling';
import type { Snapshot } from '@/pages/competitive/hakuraku-types';

const cache = new RequestCache();
// A published snapshot never changes, so its aggregate only needs refreshing for a long-open tab.
const usageTtlMs = 60 * 60_000;

export const supportCardUsageRepository = {
  load(snapshotId: string): Promise<SupportCardUsage> {
    return cache.get(`support-card-usage:${snapshotId}`, usageTtlMs, async () => {
      const response = await cmGet<unknown>(snapshotPath(snapshotId, 'support-cards'));

      return parseSupportCardUsage(response, snapshotId);
    });
  },

  /** Every CM at this distance, added together; see poolSupportCardUsage. */
  async loadDistance(
    distance: TrackDistance,
    snapshots: Snapshot[]
  ): Promise<{ usage: SupportCardUsage; cmCount: number }> {
    const pooled = distanceSnapshots(snapshots, distance);
    const usages = await Promise.all(
      pooled.map((snapshot) => supportCardUsageRepository.load(snapshot.snapshotId))
    );

    return {
      usage: poolSupportCardUsage(`distance:${distance}`, usages),
      cmCount: pooled.length
    };
  }
};
