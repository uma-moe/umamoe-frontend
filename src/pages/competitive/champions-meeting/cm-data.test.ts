import { describe, it, expect, vi, afterEach } from 'vitest';
import { gzipSync } from 'node:zlib';
import {
  CM_API,
  cmGet,
  buildRunner,
  loadCmManifest,
  loadCmSummary,
  capturedSkillPoints
} from './cm-data';
import type { SkillData } from '@/lib/game-data/skills/skills';
import * as characters from '@/lib/game-data/characters';
import { parseQuery, matchesTeam } from '../hakuraku-query';
import type { Build } from '../hakuraku-types';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Hakuraku data contracts', () => {
  it('uses published SP totals, including a valid zero, without needing learned skills', () => {
    expect(capturedSkillPoints({ skillPoints: 4430 })).toBe(4430);
    expect(capturedSkillPoints({ skillPoints: 0 })).toBe(0);
  });

  it('calculates older captured builds with prerequisite costs counted once', () => {
    const gold: SkillData = {
      skill_id: 200001,
      name: 'Gold skill',
      rarity: 2,
      icon: '',
      baseCost: 180
    };
    const prerequisite: SkillData = {
      skill_id: 200002,
      name: 'Normal skill',
      rarity: 1,
      icon: '',
      baseCost: 120
    };
    const catalog = new Map([
      [gold.skill_id, gold],
      [prerequisite.skill_id, prerequisite]
    ]);
    const learnedSkills: [number, number][] = [
      [gold.skill_id, 1],
      [prerequisite.skill_id, 1]
    ];

    const total = capturedSkillPoints({ skills: learnedSkills }, catalog);

    expect(total).toBe(300);
    expect(capturedSkillPoints({ skillPoints: -1, skills: learnedSkills }, catalog)).toBe(300);
  });

  it('recomputes effective SP from learned skills over stale published totals and falls back when unpriced', () => {
    const catalog = new Map<number, SkillData>([
      [200151, { skill_id: 200151, name: 'Firm Conditions ◎', rarity: 1, icon: '', baseCost: 110 }],
      [200152, { skill_id: 200152, name: 'Firm Conditions ○', rarity: 1, icon: '', baseCost: 90 }],
      [200153, { skill_id: 200153, name: 'Firm Conditions ×', rarity: 1, icon: '', baseCost: 50 }],
      [200154, { skill_id: 200154, name: 'Firm Course Menace', rarity: 2, icon: '', baseCost: 130 }]
    ]);

    expect(capturedSkillPoints({ skillPoints: 180, skills: [[200154, 1]] }, catalog)).toBe(330);
    expect(capturedSkillPoints({ skillPoints: 4430, skills: [[999999, 1]] }, catalog)).toBe(4430);
  });

  it('keeps missing skill data and invalid published totals distinct from an empty build', () => {
    const catalog = new Map<number, SkillData>();

    expect(capturedSkillPoints({}, catalog)).toBeNull();
    expect(capturedSkillPoints({ skills: [] })).toBeNull();
    expect(capturedSkillPoints({ skills: [] }, catalog)).toBe(0);
    expect(capturedSkillPoints({ skills: [[999999, 1]] }, catalog)).toBeNull();
    expect(capturedSkillPoints({ skillPoints: NaN })).toBeNull();
    expect(capturedSkillPoints({ skillPoints: Infinity })).toBeNull();
  });

  it('fetches CM endpoints from uma.moe without credentials', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ snapshots: [] })))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);

    expect(CM_API).toBe('https://uma.moe/api/simdata');
    await expect(cmGet('/manifest')).resolves.toEqual({ snapshots: [] });
    expect(fetchMock).toHaveBeenNthCalledWith(1, 'https://uma.moe/api/simdata/manifest', {
      signal: undefined,
      credentials: 'omit'
    });
    await expect(cmGet('/manifest')).rejects.toThrow('CM data is unavailable (HTTP 503).');
  });

  it('reads gzip responses and rejects a different snapshot', async () => {
    const bytes = gzipSync(JSON.stringify({ snapshotId: 'cm20', value: 42 }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array(bytes))));
    await expect(cmGet('/snapshot', new AbortController().signal, 'cm20')).resolves.toEqual({
      snapshotId: 'cm20',
      value: 42
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ snapshotId: 'cm19' })))
    );

    await expect(cmGet('/snapshot', new AbortController().signal, 'cm20')).rejects.toThrow(
      'do not match'
    );
  });

  it('reads the manifest once for every page that lists meetings at the same time', async () => {
    const manifest = { snapshots: [{ snapshotId: 'cm21' }] };
    const fetchManifest = vi.fn(async () => new Response(JSON.stringify(manifest)));
    vi.stubGlobal('fetch', fetchManifest);

    const [competitive, cmData] = await Promise.all([loadCmManifest(), loadCmManifest()]);

    expect(competitive).toEqual(manifest);
    expect(cmData).toBe(competitive);
    expect(fetchManifest).toHaveBeenCalledOnce();
  });

  it('keeps distinct team slots and excludes matching runners', () => {
    const cards = { 100101: { chara: 1001, name: 'Special Week', outfit: 'Special Dreamer' } };

    const members = [
      { card: 100101, chara: 1001, style: 1 as const },
      { card: 100201, chara: 1002, style: 2 as const },
      { card: 100301, chara: 1003, style: 6 as const }
    ];

    expect(matchesTeam(members, parseQuery('Special Week / Pace / Any', cards))).toBe(true);
    expect(matchesTeam(members, parseQuery('Front / Front / Any', cards))).toBe(false);
    expect(
      matchesTeam(members, parseQuery('Special Week / Any / Any / Without Debuffer', cards))
    ).toBe(false);
  });

  it('uses shared character resources without changing metrics or breaking source-name queries', async () => {
    vi.spyOn(characters, 'loadCharacters').mockResolvedValue(
      new Map([
        [100101, { id: '100101', name: 'Shared Uma', subtitle: 'Shared Outfit', image: '' }]
      ])
    );

    const data = {
      snapshotId: 'cm20',
      cards: { 100101: { chara: 1001, name: 'Source Uma', outfit: 'Source Outfit' } },
      pairs: [
        {
          card: 100101,
          name: 'Source Uma',
          outfit: 'Source Outfit',
          individual: 0.1234,
          owners: 42
        }
      ]
    };

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(data))));
    const result = await loadCmSummary('cm20');
    expect(result.pairs[0]).toMatchObject({
      name: 'Shared Uma',
      outfit: 'Shared Outfit',
      individual: 0.1234,
      owners: 42
    });

    expect(parseQuery('Source Uma Source Outfit / Any / Any', result.cards)).toEqual(
      parseQuery('Shared Uma Shared Outfit / Any / Any', result.cards)
    );
    expect(parseQuery('Source Uma / Any / Any', result.cards)).toEqual(
      parseQuery('Shared Uma / Any / Any', result.cards)
    );
  });

  it('adapts a captured build without inventing a race result', () => {
    const build = {
      id: 'b',
      card: 100101,
      chara: 1001,
      style: 1,
      racingStyle: 1,
      score: 20000,
      stats: [1200, 1000, 900, 800, 700],
      aptitudes: ['S', 'A', 'B'],
      skills: [[200132, 1]],
      trainedIds: []
    } as Build;

    const runner = buildRunner(build, {
      cards: { 100101: { name: 'Special Week', chara: 1001, outfit: 'Special Dreamer' } }
    });

    expect(runner.stats.speed).toBe(1200);
    expect(runner.aptitudes).toEqual({ distance: 8, surface: 7, style: 6 });
    expect(runner.skillIds).toEqual([200132]);
    expect(runner.result).toBeUndefined();
  });
});
