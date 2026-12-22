import profileFixture from '../../../../tests/fixtures/resources/profile_catalog.json';
import missionFixture from '../../../../tests/fixtures/resources/missions.json';
import { readMissionCatalog, readProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
import { it, expect } from 'vitest';
import {
  catalogProgress,
  completionRate,
  completionistWins,
  completionist,
  entriesFor,
  filterCatalog,
  type Progress,
  recordsByKind
} from './catalog';

const missions = readMissionCatalog(missionFixture);
const catalog = readProfileCatalog(profileFixture);

it('keeps unsynced trophies separate from missions and deduplicates out-of-catalog awards', () => {
  const entry = { kind: 'title' as const, id: 99999999, step: null, winners: [], date: '' };
  const records = { awards: [entry, entry], missions: new Map() };
  const titles = entriesFor({ kind: 'title', catalog }, recordsByKind(records, 'title'));

  expect(titles.entries.filter((row) => row.id === entry.id)).toHaveLength(1);
  expect(titles.progress.size).toBe(1);
  expect(recordsByKind(records, 'trophy').size).toBe(0);
});

it('orders unfinished missions by their recorded fraction and keeps zero progress', () => {
  const progress = new Map([
    [1, { complete: false, progress: 0, date: '' }],
    [2, { complete: false, progress: 3, date: '' }],
    [3, { complete: false, progress: 2, date: '' }],
    [4, { complete: true, progress: 4, date: '' }]
  ]);
  const entries = [5, 10, 3, 4].map((goal, i) => ({
    name: 'Mission',
    detail: '',
    group: 'Main',
    id: i + 1,
    goal
  }));

  const result = filterCatalog(
    { entries, progress },
    {
      query: '',
      group: '',
      sort: 'closest',
      status: 'started',
      population: { status: 'loading' },
      winnerName: () => ''
    }
  );

  expect(result.map((item) => item.id)).toEqual([3, 2, 1]);
});

it('puts unfinished missions first and keeps event dailies separate from routine dailies', () => {
  const entries = entriesFor(
    { kind: 'mission', missions },
    new Map([
      [301000, { complete: true, progress: null, date: '' }],
      [301001, { complete: false, progress: 0, date: '' }]
    ])
  );

  const shown = filterCatalog(entries, {
    query: '',
    group: '',
    sort: 'id',
    status: 'all',
    population: { status: 'loading' },
    winnerName: () => ''
  });

  expect(shown.slice(0, 2).map((row) => row.id)).toEqual([301001, 301000]);
  expect(shown.some((row) => [100000, 100010, 3000001].includes(row.id))).toBe(false);
  expect(shown.find((row) => row.id === 2000001)?.group).toBe('Event dailies');
  expect(shown.some((row) => row.name === 'Win 100 Daily Races')).toBe(true);
});

it('counts active completions and progress against the same set of mission windows', () => {
  const complete = { complete: true, progress: null, date: '' };
  const partial = { complete: false, progress: 0, date: '' };
  const records = new Map<number, Progress>([
    [301000, complete],
    [301001, partial],
    [2000001, complete],
    [2100010, partial],
    [99999999, complete]
  ]);
  const data = entriesFor({ kind: 'mission', missions }, records);
  const now = Date.parse('2026-12-13T00:00:00Z');

  const all = catalogProgress(data, 'all', now);
  const active = catalogProgress(data, 'available', now);

  expect(all.completed).toBe(3);
  expect(all.pending).toBe(2);
  expect(active.completed).toBe(1);
  expect(active.pending).toBe(1);
  expect(active.entries.length).toBeLessThan(all.entries.length);
  expect(active.entries.some((row) => row.id === 99999999)).toBe(false);
});

it('opens and closes event dailies at Global server time including the last second', () => {
  const data = entriesFor({ kind: 'mission', missions }, new Map());
  const includesDaily = (timestamp: string) => {
    const view = catalogProgress(data, 'available', Date.parse(timestamp));
    return view.entries.some((row) => row.id === 2000001);
  };

  expect(includesDaily('2025-07-06T21:59:59Z')).toBe(false);
  expect(includesDaily('2025-07-06T22:00:00Z')).toBe(true);
  expect(includesDaily('2025-07-07T14:59:59.999Z')).toBe(true);
  expect(includesDaily('2025-07-07T15:00:00Z')).toBe(false);
});

it('reserves 100% for fully completed collections even with thousands of missions', () => {
  expect(completionRate(0, 0)).toBe('-');
  expect(completionRate(0, 3702)).toBe('0%');
  expect(completionRate(1, 3702)).toBe('<0.1%');
  expect(completionRate(3701, 3702)).toBe('>99.9%');
  expect(completionRate(3702, 3702)).toBe('100%');
});

it('rejects invalid time windows, duplicate IDs and foreign mission artwork', () => {
  const item = missions[0];
  if (!item) throw new Error('Empty fixture');

  expect(() => readMissionCatalog([{ ...item, end: item.start }])).toThrow('schedule');
  expect(() => readMissionCatalog([item, item])).toThrow('mission ID');
  const reward = { ...item.reward, art: 'https://other.invalid/reward.webp' };
  expect(() => readMissionCatalog([{ ...item, reward }])).toThrow('artwork');
});

it('recounts each category when the availability window changes', () => {
  const data = entriesFor(
    { kind: 'mission', missions },
    new Map([[2000001, { complete: true, progress: null, date: '' }]])
  );
  const before = catalogProgress(data, 'available', Date.parse('2025-07-07T10:00:00Z'));
  const after = catalogProgress(data, 'available', Date.parse('2025-07-07T16:00:00Z'));

  expect(before.options.find((o) => o.value === 'Event dailies')?.description).toMatch(/^1 \/ /);
  expect(after.options.some((o) => o.description.startsWith('1 /'))).toBe(false);
});

it('maps game artwork to awards and keeps old catalog entries usable', () => {
  const titles = entriesFor({ kind: 'title', catalog }, new Map());
  const trophies = entriesFor({ kind: 'trophy', catalog }, new Map());

  expect(titles.entries.find((item) => item.id === 100101)?.art).toBe('/art/ui/titles/100101.webp');
  expect(trophies.entries.find((item) => item.id === 1019)?.art).toBe(
    '/art/races/trophies/1019.webp'
  );
  expect(trophies.entries.find((item) => item.id === 1001)?.art).toBeUndefined();
  expect(missions.find((item) => item.id === 600101)?.reward.icon).toBe(
    '/art/ui/titles/100102.webp'
  );
});

it('accepts character title layers, venue trophies and outfit rewards', () => {
  const title = {
    id: 701001,
    name: 'Heroic Legend Special Week',
    art: '/art/ui/titles/heroes/1001.webp'
  };
  const trophy = {
    id: 2005,
    name: 'Nakayama Kinen',
    grade: 2,
    banner: 2005,
    art: '/art/races/trophies/tracks/10005.webp'
  };
  const reward = { ...missionFixture[0]?.reward, icon: '/art/umas/1001-901001/dress.webp' };

  const profile = readProfileCatalog({ ...profileFixture, titles: [title], trophies: [trophy] });
  const [mission] = readMissionCatalog([{ ...missionFixture[0], reward }]);

  expect(profile.titles.get(title.id)?.art).toBe(title.art);
  expect(profile.trophies.get(trophy.id)?.art).toBe(trophy.art);
  expect(mission?.reward.icon).toBe(reward.icon);
});

it('rejects unexpected award and reward artwork locations', () => {
  const title = { ...profileFixture.titles[0], art: 'https://other.invalid/title.webp' };
  const trophy = { ...profileFixture.trophies[0], art: '/art/ui/titles/100101.webp' };
  const reward = { ...missionFixture[0]?.reward, icon: '/art/items/pieces/../1.webp' };

  expect(() => readProfileCatalog({ ...profileFixture, titles: [title] })).toThrow('artwork');
  expect(() => readProfileCatalog({ ...profileFixture, trophies: [trophy] })).toThrow('artwork');
  expect(() => readMissionCatalog([{ ...missionFixture[0], reward }])).toThrow('artwork');
});

it('puts unfinished open missions first by deadline even with old and earned missions', () => {
  const entries = [
    { id: 1, window: { start: 0, end: 10 } },
    { id: 2, window: { start: 0, end: 12 } },
    { id: 3, window: { start: 0, end: 21 } },
    { id: 4, window: { start: 11, end: 13 } },
    { id: 5, window: { start: 0, end: 19 } }
  ].map((item) => ({ ...item, name: 'Win', group: 'Events', detail: '' }));
  const progress = new Map([
    [1, { complete: false, progress: 1, date: '' }],
    [2, { complete: true, progress: null, date: '' }],
    [3, { complete: false, progress: 1, date: '' }]
  ]);
  const selection = {
    query: '',
    group: '',
    status: 'all',
    population: { status: 'loading' } as const,
    now: 10,
    winnerName: () => ''
  };

  const defaultOrder = filterCatalog({ entries, progress }, { ...selection, sort: 'id' });
  const byDeadline = filterCatalog({ entries, progress }, { ...selection, sort: 'deadline' });

  expect(defaultOrder.slice(0, 2).map((row) => row.id)).toEqual([3, 1]);
  expect(byDeadline.map((row) => row.id)).toEqual([5, 3, 1, 2, 4]);
});

it('counts recorded winners against the same races as Completionist tracking', () => {
  const withHardVariant = readProfileCatalog({
    ...profileFixture,
    trophies: [...profileFixture.trophies, { ...profileFixture.trophies[0], id: 5001 }]
  });
  const shared = { kind: 'trophy' as const, id: 1019, date: '', winners: [1011, 1067], step: null };
  const hard = { ...shared, id: 5001 };
  const unknown = { ...shared, id: 1001, winners: [] };
  const records = recordsByKind({ awards: [shared, hard, unknown], missions: new Map() }, 'trophy');

  const counts = completionistWins(withHardVariant, records);
  const all = entriesFor({ kind: 'trophy', catalog: withHardVariant }, records);
  const tracked = completionist(all, 1011);

  expect(counts.unknown).toBe(1);
  expect(counts.total).toBe(2);
  expect(counts.byTrainee).toEqual(
    new Map([
      [1011, 1],
      [1067, 1]
    ])
  );
  expect(tracked.entries).toHaveLength(counts.total);
  expect(tracked.progress.size).toBe(counts.byTrainee.get(1011));
});
