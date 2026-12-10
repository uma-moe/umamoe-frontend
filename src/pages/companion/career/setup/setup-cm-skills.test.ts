import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SkillData } from '@/lib/game-data/skills/skills';
import type { SkillOverview } from '@/pages/competitive/champions-meeting/cm-exploration';
import {
  aggregateCmOverviews,
  clearCmSkillCache,
  loadSetupCmSkills,
  skillMatchesFilters
} from './setup-cm-skills';

const mocks = vi.hoisted(() => ({
  loadCmManifest: vi.fn(),
  cmGet: vi.fn(),
  loadScope: vi.fn()
}));

vi.mock('@/pages/competitive/champions-meeting/cm-data', () => ({
  loadCmManifest: mocks.loadCmManifest,
  cmGet: mocks.cmGet,
  snapshotPath: (id: string, sub: string) => `/cm/${id}/${sub}`
}));

vi.mock('@/pages/tools/skill-explorer/skill-explorer-data', () => ({
  loadScope: mocks.loadScope
}));

describe('setup-cm-skills', () => {
  beforeEach(() => {
    clearCmSkillCache();
    mocks.loadCmManifest.mockReset();
    mocks.cmGet.mockReset();
    mocks.loadScope.mockReset();
  });

  it('filters skills by distance and running style conditions', () => {
    const universal: SkillData = {
      skill_id: 1,
      name: 'Professor of Curvature',
      rarity: 2,
      icon: '20012',
      conditions: 'is_finalcorner==0'
    };
    const milePace: SkillData = {
      skill_id: 2,
      name: 'Mile Pace Corner',
      rarity: 1,
      icon: '20011',
      conditions: 'distance_type==2&running_style==2'
    };
    const longEnd: SkillData = {
      skill_id: 3,
      name: 'Long End Straight',
      rarity: 1,
      icon: '20011',
      conditions: 'distance_type==4&running_style==4'
    };
    const dualBranch: SkillData = {
      skill_id: 4,
      name: 'Front or Pace',
      rarity: 1,
      icon: '20011',
      conditions: 'running_style==1@running_style==2'
    };

    expect(skillMatchesFilters(universal, ['mile'], ['pace'])).toBe(true);
    expect(skillMatchesFilters(milePace, ['mile'], ['pace'])).toBe(true);
    expect(skillMatchesFilters(milePace, ['long'], ['pace'])).toBe(false);
    expect(skillMatchesFilters(milePace, ['mile'], ['front'])).toBe(false);
    expect(skillMatchesFilters(longEnd, ['mile'], ['pace'])).toBe(false);
    expect(skillMatchesFilters(longEnd, ['long'], ['end'])).toBe(true);
    expect(skillMatchesFilters(dualBranch, [], ['front'])).toBe(true);
    expect(skillMatchesFilters(dualBranch, [], ['end'])).toBe(false);
  });

  it('aggregates CM overview pick rate and win rate across all styles and filtered styles', () => {
    const overview: SkillOverview = {
      snapshotId: 'cm-test',
      courseDistance: 1600,
      players: 1000,
      races: 5000,
      allPlayerCounts: { 200101: 600, 200102: 200 },
      populationByStyle: {
        Nige: [2000, 400],
        Senko: [1500, 250]
      },
      rows: [
        [200101, 'Nige', 320, 1400, 1200, 100, 50, 300, 0, 0, 0],
        [200101, 'Senko', 280, 1050, 1000, 80, 40, 200, 0, 0, 0],
        [200102, 'Nige', 200, 800, 600, 60, 20, 80, 0, 0, 0]
      ]
    };

    const allStyles = aggregateCmOverviews([overview], []);
    expect(allStyles.get(200101)?.pickPct).toBeCloseTo((2450 / 3500) * 100, 1);
    expect(allStyles.get(200101)?.winPct).toBeCloseTo((500 / 2200) * 100, 1);

    const paceOnly = aggregateCmOverviews([overview], ['pace']);
    expect(paceOnly.get(200101)?.pickPct).toBeCloseTo((1050 / 1500) * 100, 1);
    expect(paceOnly.get(200101)?.winPct).toBeCloseTo(20, 1);
    expect(paceOnly.has(200102)).toBe(false);
  });

  it('loads matching CM snapshots by distance and falls back to Skill Explorer when unavailable', async () => {
    const mileOverview: SkillOverview = {
      snapshotId: 'cm-mile',
      courseDistance: 1600,
      players: 500,
      races: 2500,
      allPlayerCounts: { 200101: 400 },
      populationByStyle: { Senko: [1250, 250] },
      rows: [[200101, 'Senko', 200, 1000, 800, 50, 25, 200, 0, 0, 0]]
    };

    mocks.loadCmManifest.mockResolvedValue({
      latest: 'cm-mile',
      snapshots: [
        {
          snapshotId: 'cm-long',
          skillAnalysis: true,
          meta: { courseDistance: 'Long' }
        },
        {
          snapshotId: 'cm-mile',
          skillAnalysis: true,
          meta: { courseDistance: 'Mile' }
        }
      ]
    });
    mocks.cmGet.mockResolvedValue(mileOverview);

    const dataset = await loadSetupCmSkills(['mile'], ['pace']);
    expect(dataset.source).toBe('cm');
    expect(dataset.snapshotCount).toBe(1);
    expect(dataset.metrics.get(200101)?.pickPct).toBeCloseTo(80, 1);
    expect(mocks.cmGet).toHaveBeenCalledWith('/cm/cm-mile/skills/overview', undefined, 'cm-mile');

    clearCmSkillCache();
    mocks.loadCmManifest.mockRejectedValue(new Error('offline'));
    mocks.loadScope.mockResolvedValue({
      styles: {
        '2': [{ skillId: 200102, expected: 1.4, rate: 0.45, win: 14.2 }],
        all: []
      }
    });

    const fallback = await loadSetupCmSkills(['mile'], ['pace']);
    expect(fallback.source).toBe('explorer');
    expect(fallback.metrics.get(200102)?.pickPct).toBeCloseTo(45, 1);
    expect(fallback.metrics.get(200102)?.expectedWinPts).toBeCloseTo(1.4, 2);
  });
});
