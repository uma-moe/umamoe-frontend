import { describe, expect, it } from 'vitest';
import type { Snapshot, SnapshotMeta } from '@/pages/competitive/hakuraku-types';
import type { SupportCardUsage, SupportCardUsageRecord } from './support-card-usage';
import { distanceSnapshots, poolSupportCardUsage } from './support-card-usage-pooling';

function snapshot(
  snapshotId: string,
  cmId: string,
  courseDistance: SnapshotMeta['courseDistance']
): Snapshot {
  // Only the fields distance grouping reads matter here.
  const meta = { courseDistance } as SnapshotMeta;

  return {
    schemaVersion: 1,
    snapshotId,
    cmId,
    label: snapshotId,
    sourceSha256: '',
    engineSha256: '',
    meta
  };
}

function card(id: number, owners: number, teamWins: number): SupportCardUsageRecord {
  return {
    id,
    owners,
    teams: owners,
    runners: owners,
    limitBreaks: [0, 0, 0, 0, owners],
    topOwners: 1,
    teamExposures: 100,
    teamWins,
    teamCI: [0.1, 0.2],
    runnerExposures: 100,
    individualWins: teamWins,
    topThree: undefined,
    rankScores: { topScorers: 1, scoredRunners: owners, scoreSum: owners * 20_000 }
  };
}

function usage(snapshotId: string, cards: SupportCardUsageRecord[]): SupportCardUsage {
  const totals = {
    owners: 100,
    teams: 100,
    runners: 300,
    runnersWithDeck: 300,
    topTeams: 10,
    topOwners: 10,
    rankScores: { topScorers: 30, scoredRunners: 300 }
  };

  return { snapshotId, totals, cards, styles: { 2: { totals, cards } } };
}

describe('distanceSnapshots', () => {
  it('keeps one snapshot per CM and reads Short as Sprint', () => {
    const snapshots = [
      snapshot('cm23-public', 'cm23', 'Sprint'),
      snapshot('cm23-sim', 'cm23', 'Sprint'),
      snapshot('cm21', 'cm21', 'Short'),
      snapshot('cm22', 'cm22', 'Mile')
    ];

    const sprint = distanceSnapshots(snapshots, 'Sprint').map((item) => item.snapshotId);

    expect(sprint).toEqual(['cm23-public', 'cm21']);
  });
});

describe('poolSupportCardUsage', () => {
  it('adds counts across CMs and drops intervals that cannot be added', () => {
    const mile = poolSupportCardUsage('distance:Mile', [
      usage('cm22', [card(30001, 40, 30)]),
      usage('cm19', [card(30001, 20, 10), card(30002, 5, 2)])
    ]);

    const [kitasan, other] = mile.cards;

    expect(mile.totals).toMatchObject({ owners: 200, rankScores: { topScorers: 60 } });
    expect(kitasan).toMatchObject({ id: 30001, owners: 60, teamWins: 40, teamCI: undefined });
    expect(kitasan?.limitBreaks).toEqual([0, 0, 0, 0, 60]);
    expect(kitasan?.rankScores).toEqual({ topScorers: 2, scoredRunners: 60, scoreSum: 1_200_000 });
    expect(other?.owners).toBe(5);
    expect(mile.styles[2]?.totals.owners).toBe(200);
  });
});
