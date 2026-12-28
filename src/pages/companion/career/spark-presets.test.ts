import { describe, expect, it } from 'vitest';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { DEMO_FINISH_SKILL_CATALOG } from './career-end-demos';
import {
  computeSparkRerollOdds,
  SAMPLE_CAREER_FACTORS,
  SAMPLE_FACTORS_CATALOG,
  type SparkRerollTargets
} from './career-sparks';
import {
  buildPresetMidCareerChecklist,
  createDummySparkPresetProvider,
  createPresetSkillLookup,
  decodeSparkPresetCode,
  deriveWhiteTargetsFromPreset,
  DUMMY_SPARK_PRESETS,
  encodeSparkPresetCode,
  GENERAL_SPARK_PRESET,
  matchPresetSkillToCandidate
} from './spark-presets';

describe('skill list rerolls', () => {
  const skillsCatalog = new Map<number, SkillData>([
    [
      200331,
      { skill_id: 200331, name: 'Professor of Curvature', rarity: 2, icon: 'utx_ico_skill_20012' }
    ],
    [200332, { skill_id: 200332, name: 'Corner Adept ○', rarity: 1, icon: 'utx_ico_skill_20011' }],
    [
      200352,
      { skill_id: 200352, name: 'Straightaway Adept', rarity: 1, icon: 'utx_ico_skill_20011' }
    ],
    [200462, { skill_id: 200462, name: 'Homestretch Haste', rarity: 1, icon: '' }]
  ]);
  const targets: SparkRerollTargets = {
    priority: 'whites',
    wantedBlueStats: new Set<number>(),
    wantedPinkKeys: new Set()
  };

  const skillList = {
    ...GENERAL_SPARK_PRESET,
    skill_ids: [200352],
    nice_skill_ids: [200332],
    avoid_skill_ids: [200462]
  };

  function oddsForList(current: number[], candidate: number[] = [], preset = skillList) {
    const factors = {
      ...SAMPLE_CAREER_FACTORS,
      skill_ids: [200331, 200352, 200462],
      factors: current,
      candidate_factors: candidate,
      max_reroll_count: 2
    };
    const run = { factors, factorsCatalog: SAMPLE_FACTORS_CATALOG, skillsCatalog };
    const available = computeSparkRerollOdds({ ...run, targets });
    const whiteTargets = deriveWhiteTargetsFromPreset({
      preset,
      scenarioId: factors.scenario_id,
      candidates: available.whiteCandidates,
      skillsCatalog
    });

    return computeSparkRerollOdds({
      ...run,
      targets: { ...targets, ...whiteTargets },
      preferTargetCount: true
    });
  }

  it('needs only the missing 20% Core to beat a roll with a Good spark', () => {
    const odds = oddsForList([2003302, 2004602]);

    expect(odds.loopTargets.currentTargetHits).toEqual({ core: 0, good: 1 });
    expect(odds.betterTargetsOneRollPct).toBe(20);
    expect(odds.betterTargetsRemainingPct).toBe(36);
  });

  it('needs the 20% Core again plus the missing 40% Good once every Core rolled', () => {
    const odds = oddsForList([2003502, 2004602]);

    expect(odds.loopTargets.currentTargetHits).toEqual({ core: 1, good: 0 });
    expect(odds.betterTargetsOneRollPct).toBe(8);
    expect(odds.betterTargetsRemainingPct).toBe(15.4);
  });

  it('keeps one Core over several Good sparks', () => {
    const twoGoodSkills = { ...skillList, nice_skill_ids: [200332, 200462], avoid_skill_ids: [] };

    const odds = oddsForList([2003502], [2003302, 2004602], twoGoodSkills);

    expect(odds.loopTargets.candidateTargetHits).toEqual({ core: 0, good: 2 });
    expect(odds.bestRollSource).toBe('original');
    expect(odds.betterTargetsOneRollPct).toBe(10.4);
  });

  it('counts a skill on both lists as Core', () => {
    const odds = oddsForList([2003302], [], { ...skillList, skill_ids: [200332, 200352] });

    expect(odds.loopTargets.currentTargetHits).toEqual({ core: 1, good: 0 });
  });

  it('counts either target as an improvement when only a Skip spark rolled', () => {
    const odds = oddsForList([2004602]);

    expect(odds.loopTargets.currentWhiteHits).toBe(0);
    expect(odds.betterTargetsOneRollPct).toBe(52);
  });

  it('compares against the roll with better targets even if the other has more stars', () => {
    const odds = oddsForList([103, 3202, 2003302, 2004602], [401, 2003302, 2003502]);

    expect(odds.bestRollSource).toBe('candidate');
    expect(odds.betterTargetsOneRollPct).toBe(0);
  });
});

describe('spark-presets UMAMOE1 codec and dummy provider', () => {
  it('decodes UMAMOE1 preset codes with Core, Good, Skip, scenario spark bases and flags', () => {
    const code =
      'UMAMOE1.eyJuIjoidGVzdCIsInMiOlsyMDE0MTEsMjAxNDgyLDIwMTcwMiwyMDI2NzIsMjAwNDgyLDIwMjI3Ml0sImkiOlsyMDI3MDIsMjAyMTkyLDIwMTY5MiwyMDIwNjEsMjAyMzgyLDIwMDA3MiwyMDIyNTIsMjAxNDIxXSwiYSI6WzIwMjQxMiwyMDI1MjIsMjAwMjIyLDIwMDI4MiwyMDEwNjFdLCJiIjpbMzAwMDEwLDMwMDAyMCwzMDAwMzAsMzAwMDQwLDMwMDA1MF0sInUiOlsxLDFdfQ';
    const preset = decodeSparkPresetCode(code);

    expect(preset.name).toBe('test');
    expect(preset.use_loop).toBe(true);
    expect(preset.use_sp).toBe(true);
    expect(preset.skill_ids).toEqual([201411, 201482, 201702, 202672, 200482, 202272]);
    expect(preset.nice_skill_ids).toEqual([
      202702, 202192, 201692, 202061, 202382, 200072, 202252, 201421
    ]);
    expect(preset.avoid_skill_ids).toEqual([202412, 202522, 200222, 200282, 201061]);
    expect(preset.spark_bases).toEqual([300010, 300020, 300030, 300040, 300050]);

    const reencoded = encodeSparkPresetCode(preset);
    expect(reencoded).toBe(code);
  });

  it('decodes official ladder UMAMOE1 codes preserving key and niche arrays', () => {
    const paceLadderCode =
      'UMAMOE1.eyJuIjoiW1BBQ0VdIDkvOSBHZW5lcmljcyIsInMiOlsyMDE1OTEsMjEwMTAxLDIwMDQ5MiwyMDA0NjIsMjAxNjExLDIwMTY1MSwyMDE2NjEsMjAyMDMyLDIxMDExMV0sImkiOlsyMDEzMjIsMjAxNjAxXSwiYSI6W10sInUiOlsxLDFdLCJrIjpbMjAxNTkxLDIxMDEwMSwyMDA0OTJdLCJoIjpbMjAxMzEyLDIwMjM3MiwyMDE5MDIsMjAyNDcyLDIwMjE5MiwyMDEwNzIsMjAwOTcyLDIwMTA0MiwyMDExMTIsMjAxMTgyLDIwMTE3MiwyMDExMDIsMjAxMDMyLDIwMDk2MiwyMDIxNzIsMjAwNjUyLDIwMDAyMiwyMDAwMTIsMjAxMDgyLDIwMjYwMl19';
    const preset = decodeSparkPresetCode(paceLadderCode);

    expect(preset.name).toBe('[PACE] 9/9 Generics');
    expect(preset.skill_ids).toHaveLength(9);
    expect(preset.key_skill_ids).toEqual([201591, 210101, 200492]);
    expect(preset.nice_skill_ids).toEqual([201322, 201601]);
    expect(preset.niche_skill_ids).toHaveLength(20);
  });

  it('matches dummy preset skills against sample white candidates and derives wanted keys', () => {
    const provider = createDummySparkPresetProvider();
    expect(provider.kind).toBe('dummy');
    expect(provider.getBuiltInPresets().length).toBe(DUMMY_SPARK_PRESETS.length);

    const odds = computeSparkRerollOdds({
      factors: SAMPLE_CAREER_FACTORS,
      targets: {
        priority: 'balanced',
        wantedBlueStats: new Set(),
        wantedPinkKeys: new Set()
      },
      factorsCatalog: SAMPLE_FACTORS_CATALOG
    });
    const lateLadder = DUMMY_SPARK_PRESETS.find((p) => p.id === 'ladder-late-11')!;

    const nimble = matchPresetSkillToCandidate(200492, odds.whiteCandidates);
    expect(nimble?.name).toBe('Nimble Navigator');

    const { wantedWhiteKeys: wanted } = deriveWhiteTargetsFromPreset({
      preset: lateLadder,
      scenarioId: SAMPLE_CAREER_FACTORS.scenario_id,
      candidates: odds.whiteCandidates
    });
    expect(wanted.has('skill:20104')).toBe(true);
    expect(wanted.has('skill:20065')).toBe(true);
    expect(wanted.has('skill:20111')).toBe(true);
  });

  it('classifies mid-career skills and builds checklist status for active looping preset', () => {
    const paceLadder = DUMMY_SPARK_PRESETS.find((p) => p.id === 'ladder-pace-9')!;
    const lookup = createPresetSkillLookup(paceLadder);

    expect(lookup.match(201591, 'Uma Stan')).toBe('core');
    expect(lookup.match(200491, 'No Stopping Me!')).toBe('core');
    expect(lookup.match(201322, 'Pace Chaser Corners ○')).toBe('flex');
    expect(lookup.match(201323, 'Pace Chaser Corners ×')).toBeNull();
    expect(lookup.match(200332, 'Corner Adept ○')).toBeNull();

    const checklist = buildPresetMidCareerChecklist({
      preset: paceLadder,
      learnedSkills: [{ skillId: 200491, name: 'No Stopping Me!', rarity: 'gold' }],
      skillHints: [{ skillId: 201591, name: 'Uma Stan', hintLevel: 3 }]
    });
    const nimble = checklist.find((item) => item.skillId === 200492);
    const umaStan = checklist.find((item) => item.skillId === 201591);
    const paceCorners = checklist.find((item) => item.skillId === 201322);

    expect(nimble?.status).toBe('learned');
    expect(nimble?.procPct).toBe(40);
    expect(umaStan?.status).toBe('hinted');
    expect(umaStan?.hintLevel).toBe(3);
    expect(paceCorners?.bucket).toBe('flex');
    expect(paceCorners?.status).toBe('missing');
  });

  it('counts a learned evolved skill as its gold skill in the checklist', () => {
    const skillsCatalog = new Map(DEMO_FINISH_SKILL_CATALOG);
    skillsCatalog.set(110001211, {
      skill_id: 110001211,
      name: 'Evolved Navigator',
      rarity: 6,
      icon: '',
      evolvesFrom: 200491
    });

    const checklist = buildPresetMidCareerChecklist({
      preset: DUMMY_SPARK_PRESETS.find((preset) => preset.id === 'loop-pace')!,
      learnedSkills: [{ skillId: 110001211, name: 'Evolved Navigator', rarity: 'evolved' }],
      skillHints: [],
      skillsCatalog
    });

    expect(checklist.find((item) => item.skillId === 200492)).toMatchObject({
      status: 'learned',
      procPct: 40
    });
  });
});
