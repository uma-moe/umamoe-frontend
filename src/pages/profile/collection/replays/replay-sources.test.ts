import { describe, expect, it, vi } from 'vitest';
import { replayPagesBySource, replaySourceName, replaySources } from './replay-sources';

const TEAM_TRIALS_KEYS = ['team_trials', 'tt', 'team_stadium'];

function replay(race_kind: string, hour: number) {
  return { race_kind, recorded_at: new Date(Date.UTC(2026, 11, 1, hour)).toISOString() };
}

describe('replay sources', () => {
  it('names every Team Trials key the same and offers one filter for them', () => {
    const labels = TEAM_TRIALS_KEYS.map((kind) => replaySourceName(kind).label);
    const options = replaySources(
      new Set(TEAM_TRIALS_KEYS),
      TEAM_TRIALS_KEYS.map((kind) => replay(kind, 1))
    );
    const teamTrials = options.filter((option) => option.title === 'Team Trials');

    expect(new Set(labels)).toEqual(new Set(['Team Trials']));
    expect(teamTrials).toHaveLength(1);
    expect(teamTrials[0]).toMatchObject({ value: 'team_trials', label: 'Team Trials (3)' });
    expect(options.map((option) => option.value)).not.toContain('tt');
  });

  it('merges the pages of every Team Trials key without losing or repeating a replay', async () => {
    const stored = Array.from({ length: 9 }, (_, hour) =>
      replay(TEAM_TRIALS_KEYS[hour % 3]!, hour)
    ).reverse();
    const pageSize = 2;
    const load = vi.fn(async (kind: string, offset: number) =>
      stored.filter((row) => row.race_kind === kind).slice(offset, offset + pageSize + 1)
    );
    const first = Promise.resolve(stored.slice(0, pageSize + 1));
    const getPage = replayPagesBySource({ first, source: 'team_trials', pageSize, load });

    const shown = [];
    for (const offset of [0, 2, 4, 6, 8]) {
      const rows = await getPage(offset);
      shown.push(...rows.slice(0, pageSize));
    }

    expect(shown).toEqual(stored);
    expect(await getPage(10)).toEqual([]);
  });
});
