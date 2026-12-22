import { beforeEach, expect, it, vi } from 'vitest';
import { buildValue, linkedBuild, loadRecentRuns, loadRunSp } from './recent-runs';

const getRunDetail = vi.hoisted(() => vi.fn());
const listRuns = vi.hoisted(() => vi.fn<(account: string) => Promise<unknown>>());

vi.mock('@/pages/companion/companion-repository', () => ({
  companionRepository: { listRuns, getRunDetail }
}));

const run = {
  run_id: 'career',
  account_id: '101',
  status: 'completed',
  region: 'global',
  run_mode: 'manual',
  scenario_id: 5,
  card_id: 101101,
  rank_score: 18760,
  completed_at: '2026-12-17',
  final_stats: { speed: 1100, stamina: 600, power: 1250, guts: 850, wiz: 1200 }
};

beforeEach(() => {
  listRuns.mockReset();
  getRunDetail.mockReset();
});

it('orders completed careers across distinct verified accounts by completion time', async () => {
  listRuns.mockResolvedValueOnce([run, { ...run, run_id: 'undated', completed_at: null }]);
  listRuns.mockResolvedValueOnce([
    {
      ...run,
      account_id: '102',
      completed_at: '2026-12-18',
      region: 'jp',
      run_mode: 'independent',
      final_stats: [1000, 670, 1000, 1000, 1060]
    }
  ]);

  const result = await loadRecentRuns(['101', '101', '102']);

  expect(listRuns).toHaveBeenCalledTimes(2);
  expect(listRuns).toHaveBeenCalledWith('101', { status: 'completed', limit: 25 });
  expect(result.failed).toBe(false);
  expect(result.runs.map((row) => row.key)).toEqual([
    'mine.102.career',
    'mine.101.career',
    'mine.101.undated'
  ]);
  expect(result.runs[0]).toMatchObject({
    href: '/profile/102/run/career',
    day: '18 Dec 2026',
    region: 'jp',
    mode: 'independent',
    stats: 4730
  });
  expect(result.runs[1]?.stats).toBe(5000);
  expect(result.runs[2]?.day).toBeNull();
});

it('excludes mismatched owners, unfinished runs and records without an eligible group', async () => {
  listRuns.mockResolvedValue([
    null,
    { ...run, account_id: '999' },
    { ...run, run_id: '../other' },
    { ...run, status: 'in_progress' },
    { ...run, region: 'unknown' },
    { ...run, run_mode: 'other' },
    { ...run, card_id: null },
    { ...run, scenario_id: 0 },
    { ...run, rank_score: null }
  ]);

  const result = await loadRecentRuns(['101']);

  expect(result).toEqual({ runs: [], failed: false });
});

it('retains the available history when one account fails and keeps missing stats distinct', async () => {
  listRuns.mockRejectedValueOnce(new Error('Unavailable'));
  listRuns.mockResolvedValueOnce([{ ...run, final_stats: [1200, 750] }]);

  const result = await loadRecentRuns(['102', '101']);

  expect(result.failed).toBe(true);
  expect(result.runs).toHaveLength(1);
  expect(result.runs[0]?.stats).toBeNull();
});

it('compares the five final values and only uses verified owner detail for SP', async () => {
  listRuns.mockResolvedValue([{ ...run, summary_metrics: { final_skill_ids: [999] } }]);
  getRunDetail.mockResolvedValue({ ...run, summary_metrics: { final_skill_ids: [200012] } });
  const skills = new Map([
    [200012, { skill_id: 200012, rarity: 1, baseCost: 180, name: 'Normal', icon: '' }]
  ]);
  const {
    runs: [recent]
  } = await loadRecentRuns(['101']);
  if (!recent) throw new Error('Missing owner run');

  const sp = await loadRunSp(recent, skills);

  expect(getRunDetail).toHaveBeenCalledWith('101', 'career');
  expect(buildValue(recent, 'Wit', sp)).toBe(1200);
  expect(buildValue(recent, 'Total stats', sp)).toBe(5000);
  expect(buildValue(recent, 'Effective SP', sp)).toBe(180);
  expect(buildValue(recent, 'Effective SP', 0)).toBe(0);
});

it('reads an anonymous final build from navigation and rejects malformed data', () => {
  const values = [1200, 900, 1100, 850, 1020];
  const build = linkedBuild({ finalStats: values, effectiveSp: 0 });

  expect(build).toEqual({ finalStats: values, stats: 5070, sp: 0 });
  expect(linkedBuild({ finalStats: [1, -1, 2, 3, 4] })).toBeNull();
  expect(linkedBuild({ finalStats: values, effectiveSp: '10' })).toBeNull();
  expect(linkedBuild({})).toBeNull();
});
