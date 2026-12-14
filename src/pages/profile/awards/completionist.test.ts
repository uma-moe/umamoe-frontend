import { expect, it } from 'vitest';
import { completionist, recordsByKind, catalogProgress } from './catalog';
import { readAwards } from '../records/records-data';

it('counts wins once per trainee across grades while excluding hard copies and scenario finals', () => {
  const entries = [1001, 2021, 4050, 5920, 9002, 1200001].map((id, i) => ({
    name: 'Race',
    id,
    group: ['G1', 'G2', 'G3'][i] ?? 'G1',
    detail: ''
  }));
  const awards = readAwards(
    entries.map((entry) => ({
      kind: 'trophy',
      item_id: entry.id,
      meta_json: { chara_ids: entry.id === 2021 ? [1011] : [1068, 1068] }
    }))
  );
  const progress = recordsByKind({ awards, missions: new Map() }, 'trophy');
  const result = catalogProgress(completionist({ entries, progress }, 1068), 'all', 0);
  expect(result.completed).toBe(2);
  expect(result.entries).toHaveLength(3);
  expect(result.options.find((o) => o.value === 'G2')?.description).toBe('0 / 1');
  expect(completionist({ entries, progress }, 1001).progress.size).toBe(0);
});
