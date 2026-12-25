import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { computeCardPassiveBonuses } from '../career-race';
import { createEmptyDeckSlots } from './career-setup-state';
import {
  loadSetupCatalog,
  loadSupportCardSkills,
  parseSupportCatalog,
  supportEventSkills
} from './setup-catalog';
import { computeSetupTargetCoverage } from './setup-coverage';

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each(['global', 'jp'])(
  'uses %s hints and training bonuses without a Companion connection',
  (region) => {
    const file = readFileSync(`public/game-data/career-supports-${region}.json.gz`);
    const catalog = parseSupportCatalog(JSON.parse(gunzipSync(file).toString()));
    const kitasan = catalog.supportCardEffects.get(30028);
    if (!kitasan) throw new Error('Missing Kitasan Black.');

    const bonuses = computeCardPassiveBonuses({
      supportCardId: 30028,
      effectsData: kitasan,
      limitBreak: 4,
      exp: null,
      levelsMap: catalog.supportCardLevels
    });

    expect(catalog.supportCardHintSkills.get(30028)).toEqual(
      expect.arrayContaining([201242, 201262])
    );
    expect(catalog.supportCardLevels.get(3)).toHaveLength(50);
    expect(bonuses.trainingEffectPct).toBe(15);
  }
);

it('finds gold skills that deck cards only give through their events', async () => {
  const supportsFile = readFileSync('public/game-data/career-supports-global.json.gz');
  const { supportCardHintSkills } = parseSupportCatalog(
    JSON.parse(gunzipSync(supportsFile).toString())
  );
  const providersFile = readFileSync('public/skill-explorer/providers.json.gz');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(gunzipSync(providersFile).toString()))
  );
  const deckCardIds = [30028, 30118, 30123, 30137];
  const professorOfCurvature = 200331;
  const clawForward = 202421;
  const hotPursuit = 202471;
  const divineSpeed = 202551;
  const inBodyAndMind = 200511;
  const lateSurgerStraightaways = 201382;

  const coverage = computeSetupTargetCoverage({
    coreSkillIds: [
      professorOfCurvature,
      clawForward,
      hotPursuit,
      divineSpeed,
      inBodyAndMind,
      lateSurgerStraightaways
    ],
    bonusSkillIds: [],
    whiteFactorIds: [],
    slot1: null,
    slot2: null,
    deckSlots: createEmptyDeckSlots().map((slot, index) => ({
      ...slot,
      supportCardId: deckCardIds[index] ?? null
    })),
    supportCardHintSkills,
    supportCardEventSkills: supportEventSkills(
      await loadSupportCardSkills(),
      supportCardHintSkills
    ),
    skillCatalog: null
  });

  const eventCards = coverage.items.map((item) => item.eventCardIds);
  expect(eventCards).toEqual([[30028], [30118], [30123], [30137], [], []]);
  expect(coverage.uncoveredItems.map((item) => item.skillId)).toEqual([
    inBodyAndMind,
    lateSurgerStraightaways
  ]);
});

it('preserves local hints when a partial Companion catalog needs web training data', async () => {
  const file = readFileSync('public/game-data/career-supports-global.json.gz');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        support_cards: [{ id: 30028, title: '', hint_skills: [200352] }]
      })
    )
    .mockResolvedValueOnce(new Response(gunzipSync(file).toString()));
  vi.stubGlobal('fetch', fetch);

  const { supports } = await loadSetupCatalog('http://companion.test', 'global');

  expect(supports?.supportCardHintSkills.get(30028)).toEqual([200352]);
  expect(supports?.supportCardEffects.get(30028)?.uniqueEffect?.value0).toBe(5);
  expect(fetch).toHaveBeenLastCalledWith('/game-data/career-supports-global.json.gz', {
    credentials: 'omit'
  });
});

it('keeps coverage unknown when the bundled catalog has invalid hints', async () => {
  const incomplete = { cards: [{ id: 30028, rarity: 3, hints: [-1] }], levels: [[0], [0], [0]] };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(incomplete)));

  const { supports } = await loadSetupCatalog('', 'jp');

  expect(supports).toBeNull();
});
