<script lang="ts">
  import { untrack } from 'svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import FilterChip from '@/components/filters/FilterChip.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import { CAREER_STAT_KEYS } from '@/components/game/career-types';
  import { copyText } from '@/lib/clipboard';
  import { scenarioLogo, statIcon } from '@/lib/game-assets/art-links';
  import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { normalizeLoopSkillName } from '@/lib/lineage/loop/loop-skills-data';
  import type { LiveCareerFactorsPayload } from '@/pages/companion/companion-live-state';
  import type { MasterFactorEntry } from '@/pages/companion/career/local-master';
  import {
    compareFactorRolls,
    computeSparkRerollOdds,
    formatSparkOneInN,
    formatSparkPct,
    formatSparkRarityOdds,
    loadStoredSparkTargets,
    PINK_APTITUDE_LABELS,
    saveStoredSparkTargets,
    stripPlusSuffix,
    whiteCandidateKeyForFactor,
    whiteCandidateMatchesTargetKey,
    type DecodedSparkFactor,
    type DecodedSparkRoll,
    type PinkAptitudeKey,
    type SparkPriorityMode,
    type SparkRarityTier,
    type SparkRerollTargets,
    type SparkRollRarityMetrics,
    type SparkWhiteCandidate,
    type SparkWhiteCountBucket
  } from '@/pages/companion/career/career-sparks';
  import {
    createDummySparkPresetProvider,
    decodeSparkPresetCode,
    deriveWantedWhiteKeysFromPreset,
    encodeSparkPresetCode,
    evaluateRollAcrossPresets,
    GENERAL_SPARK_PRESET,
    iconForSparkCandidate,
    matchPresetSkillToCandidate,
    resolvePresetSkillMeta,
    SCENARIO_SPARK_BASE_BY_ID,
    type PresetRollFitSummary,
    type SparkPresetProvider,
    type SparkSkillPreset
  } from '@/pages/companion/career/spark-presets';

  interface Props {
    factors: LiveCareerFactorsPayload;
    traineeName?: string;
    traineeImage?: string;
    factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>;
    skillsCatalog?: ReadonlyMap<number, SkillData>;
    g1SaddleGroups?: ReadonlyMap<number, number>;
    racePrograms?: ReadonlyMap<number, RaceProgramEntry>;
    presetProvider?: SparkPresetProvider;
    priorFactorRolls?: ReadonlyArray<{ step: number; label: string; factorIds: readonly number[] }>;
    isSample?: boolean;
    ontargetschange?: (targets: SparkRerollTargets) => void;
  }

  type ChartMetric = 'needed' | 'whiteStars' | 'whiteCount';
  type SkillBucketKind = 'needed' | 'nice' | 'avoid' | 'other';
  type WhiteListTab = 'hits' | 'missed' | 'other';

  interface ObservedRollEntry {
    step: number;
    label: string;
    factorIds: readonly number[];
    roll: DecodedSparkRoll;
    rarity: SparkRollRarityMetrics;
    neededHits: number;
    score: number;
  }

  interface PresetSkillRow {
    id: string;
    skillId: number | null;
    candidate: SparkWhiteCandidate | null;
    name: string;
    icon?: string;
    tierTag?: string;
    isKey?: boolean;
    isGoldSource?: boolean;
    isPlusVariant?: boolean;
    learned: boolean;
    procPct: number;
    rolledStars: 0 | 1 | 2 | 3;
    bucket: SkillBucketKind;
  }

  interface PresetScenarioRow {
    sparkBase: number;
    name: string;
    icon?: string;
    isCurrentScenario: boolean;
    rolledStars: 0 | 1 | 2 | 3;
    procPct: number;
  }

  let {
    factors,
    traineeName,
    traineeImage,
    factorsCatalog,
    skillsCatalog,
    g1SaddleGroups,
    racePrograms,
    presetProvider = createDummySparkPresetProvider(),
    priorFactorRolls = [],
    isSample = false,
    ontargetschange
  }: Props = $props();

  const NORMAL_FOCUS_OPTIONS = [
    { value: 'balanced', label: 'Balanced' },
    { value: 'blue', label: 'Blue' },
    { value: 'pink', label: 'Pink' },
    { value: 'whites', label: 'Whites' }
  ];

  const STAT_SHORT_LABELS = ['SPD', 'STA', 'PWR', 'GUT', 'WIT'] as const;

  const builtInPresets = $derived(presetProvider.getBuiltInPresets());
  const initialStored = loadStoredSparkTargets();

  let userPresets = $state.raw<SparkSkillPreset[]>(untrack(() => presetProvider.loadUserPresets()));
  let activePresetId = $state<string>(untrack(() => presetProvider.loadActivePresetId()));
  let comparedPresetIds = $state.raw<string[] | null>(
    untrack(() => presetProvider.loadComparedPresetIds?.() ?? null)
  );
  let comparePopoverOpen = $state(false);
  let listsDialogOpen = $state(false);
  let listsDialogQuery = $state('');
  let whiteListTab = $state<WhiteListTab>('hits');
  let priority = $state<SparkPriorityMode>(initialStored.priority);
  let wantedBlueStats = $state.raw<Set<number>>(new Set(initialStored.wantedBlueStats));
  let wantedPinkKeys = $state.raw<Set<PinkAptitudeKey>>(new Set(initialStored.wantedPinkKeys));
  let customNeededKeys = $state.raw<Set<string>>(new Set());
  let customNiceKeys = $state.raw<Set<string>>(new Set());
  let customAvoidKeys = $state.raw<Set<string>>(new Set());
  let customRemovedKeys = $state.raw<Set<string>>(new Set());
  let presetPopoverOpen = $state(false);
  let presetFilterQuery = $state('');
  let presetGroupFilter = $state<'all' | 'loop' | 'ladder' | 'user'>('all');
  let filtersPopoverOpen = $state(false);
  let importCodeInput = $state('');
  let importError = $state('');
  let copyFeedback = $state('');
  let chartMetric = $state<ChartMetric>('needed');
  let hoveredBarIdx = $state<number | null>(null);
  let rollHistory = $state.raw<ObservedRollEntry[]>([]);
  let selectedRollStep = $state<number | null>(null);
  let rollViewMode = $state<'top2' | 'all'>('top2');
  let historyRunKey = '';

  const allPresets = $derived<SparkSkillPreset[]>([...builtInPresets, ...userPresets]);

  const activePreset = $derived<SparkSkillPreset>(
    allPresets.find((p) => p.id === activePresetId) ??
      builtInPresets.find((p) => p.id === 'loop-pace') ??
      GENERAL_SPARK_PRESET
  );

  const isPresetMode = $derived(activePreset.group !== 'general');

  const loopBuiltIns = $derived(builtInPresets.filter((p) => p.group === 'loop'));
  const ladderBuiltIns = $derived(builtInPresets.filter((p) => p.group === 'ladder'));

  const presetGroupOptions = $derived([
    { value: 'all', label: 'All' },
    { value: 'loop', label: 'Loop' },
    { value: 'ladder', label: 'Generics' },
    ...(userPresets.length > 0 ? [{ value: 'user', label: 'Custom' }] : [])
  ]);

  const normalizedPresetQuery = $derived(presetFilterQuery.trim().toLowerCase());

  function matchesPresetSearch(preset: SparkSkillPreset): boolean {
    if (!normalizedPresetQuery) return true;
    return `${preset.name} ${preset.group}`.toLowerCase().includes(normalizedPresetQuery);
  }

  const showGeneralPreset = $derived(
    presetGroupFilter === 'all' && matchesPresetSearch(GENERAL_SPARK_PRESET)
  );
  const filteredLoopPresets = $derived(
    presetGroupFilter === 'all' || presetGroupFilter === 'loop'
      ? loopBuiltIns.filter(matchesPresetSearch)
      : []
  );
  const filteredLadderPresets = $derived(
    presetGroupFilter === 'all' || presetGroupFilter === 'ladder'
      ? ladderBuiltIns.filter(matchesPresetSearch)
      : []
  );
  const filteredUserPresets = $derived(
    presetGroupFilter === 'all' || presetGroupFilter === 'user'
      ? userPresets.filter(matchesPresetSearch)
      : []
  );
  const totalFilteredPresets = $derived(
    (showGeneralPreset ? 1 : 0) +
      filteredLoopPresets.length +
      filteredLadderPresets.length +
      filteredUserPresets.length
  );

  const baseTargets = $derived<SparkRerollTargets>({
    priority: isPresetMode ? 'whites' : priority,
    loopRole: 'none',
    wantedBlueStats,
    wantedPinkKeys,
    wantedWhiteKeys: new Set()
  });

  const preOdds = $derived(
    computeSparkRerollOdds({
      factors,
      targets: baseTargets,
      factorsCatalog,
      skillsCatalog,
      g1SaddleGroups,
      racePrograms
    })
  );

  const effectiveWantedWhiteKeys = $derived.by(() => {
    const keys = new Set<string>();
    if (isPresetMode) {
      const fromPreset = deriveWantedWhiteKeysFromPreset({
        preset: activePreset,
        scenarioId: factors.scenario_id,
        candidates: preOdds.whiteCandidates,
        skillsCatalog
      });
      for (const k of fromPreset) {
        if (!customRemovedKeys.has(k) && !customNiceKeys.has(k) && !customAvoidKeys.has(k)) {
          keys.add(k);
        }
      }
    }
    for (const k of customNeededKeys) {
      keys.add(k);
    }
    return keys;
  });

  const effectiveTargets = $derived<SparkRerollTargets>({
    priority: isPresetMode ? 'whites' : priority,
    loopRole: 'none',
    wantedBlueStats,
    wantedPinkKeys,
    wantedWhiteKeys: effectiveWantedWhiteKeys
  });

  const odds = $derived(
    effectiveWantedWhiteKeys.size === 0
      ? preOdds
      : computeSparkRerollOdds({
          factors,
          targets: effectiveTargets,
          factorsCatalog,
          skillsCatalog,
          g1SaddleGroups,
          racePrograms
        })
  );

  const comparison = $derived(
    factors.candidate_factors.length > 0
      ? compareFactorRolls({
          originalIds: factors.factors,
          rerollIds: factors.candidate_factors,
          targets: effectiveTargets,
          factorsCatalog,
          skillsCatalog,
          g1SaddleGroups,
          racePrograms
        })
      : null
  );

  const activeRarity = $derived(odds.candidateRarity ?? odds.currentRarity);
  const bestRarity = $derived(
    comparison && odds.candidateRarity
      ? odds.bestRollSource === 'original'
        ? odds.currentRarity
        : odds.candidateRarity
      : odds.currentRarity
  );

  function countNeededHitsForRoll(roll: DecodedSparkRoll): number {
    if (effectiveWantedWhiteKeys.size === 0) return 0;
    let hits = 0;
    const seen = new Set<string>();
    for (const w of roll.whites) {
      const key = whiteCandidateKeyForFactor(w);
      if (
        whiteCandidateMatchesTargetKey(w, effectiveWantedWhiteKeys, odds.whiteKeyAliases) &&
        !seen.has(key)
      ) {
        seen.add(key);
        hits += 1;
      }
    }
    return hits;
  }

  $effect(() => {
    const runKey = `${factors.trained_chara_id}:${factors.card_id}:${isSample ? 'sample' : 'live'}`;
    const step = odds.rerollsUsed;
    const origStep = Math.max(0, step > 1 ? step - 1 : 0);
    const origEntry: ObservedRollEntry = {
      step: origStep,
      label: origStep === 0 ? 'Original' : `Reroll ${origStep}`,
      factorIds: factors.factors,
      roll: odds.current,
      rarity: odds.currentRarity,
      neededHits: countNeededHitsForRoll(odds.current),
      score: odds.currentRarity.score
    };

    const nextMap = new Map<number, ObservedRollEntry>();
    for (const seed of priorFactorRolls) {
      if (seed.step < origEntry.step && seed.factorIds.length > 0) {
        const seedOdds = computeSparkRerollOdds({
          factors: { ...factors, factors: [...seed.factorIds], candidate_factors: [] },
          targets: effectiveTargets,
          factorsCatalog,
          skillsCatalog,
          g1SaddleGroups,
          racePrograms
        });
        nextMap.set(seed.step, {
          step: seed.step,
          label: seed.label,
          factorIds: seed.factorIds,
          roll: seedOdds.current,
          rarity: seedOdds.currentRarity,
          neededHits: countNeededHitsForRoll(seedOdds.current),
          score: seedOdds.currentRarity.score
        });
      }
    }
    if (runKey === historyRunKey && step > 0) {
      for (const item of rollHistory) {
        if (item.step < origEntry.step && !nextMap.has(item.step)) {
          const histOdds = computeSparkRerollOdds({
            factors: { ...factors, factors: [...item.factorIds], candidate_factors: [] },
            targets: effectiveTargets,
            factorsCatalog,
            skillsCatalog,
            g1SaddleGroups,
            racePrograms
          });
          nextMap.set(item.step, {
            ...item,
            roll: histOdds.current,
            rarity: histOdds.currentRarity,
            neededHits: countNeededHitsForRoll(histOdds.current),
            score: histOdds.currentRarity.score
          });
        }
      }
    }
    historyRunKey = runKey;

    nextMap.set(origEntry.step, origEntry);

    if (comparison && odds.candidateRarity && step > 0) {
      nextMap.set(step, {
        step,
        label: `Reroll ${step}`,
        factorIds: factors.candidate_factors,
        roll: comparison.reroll,
        rarity: odds.candidateRarity,
        neededHits: countNeededHitsForRoll(comparison.reroll),
        score: odds.candidateRarity.score
      });
    }

    const sorted = [...nextMap.values()].sort((a, b) => a.step - b.step);
    const same =
      sorted.length === rollHistory.length &&
      sorted.every(
        (item, idx) =>
          item.step === rollHistory[idx]?.step &&
          item.score === rollHistory[idx]?.score &&
          item.neededHits === rollHistory[idx]?.neededHits &&
          item.rarity.topPct === rollHistory[idx]?.rarity.topPct &&
          item.rarity.bottomPct === rollHistory[idx]?.rarity.bottomPct &&
          item.roll.whiteCount === rollHistory[idx]?.roll.whiteCount &&
          item.roll.blue?.id === rollHistory[idx]?.roll.blue?.id
      );
    if (!same) {
      rollHistory = sorted;
    }
  });

  const bestHistoryStep = $derived.by(() => {
    if (rollHistory.length <= 1) return rollHistory[0]?.step ?? 0;
    let best = rollHistory[0]!;
    for (const item of rollHistory) {
      if (isPresetMode && activePreset.skill_ids.length > 0) {
        if (
          item.neededHits > best.neededHits ||
          (item.neededHits === best.neededHits && item.score > best.score)
        ) {
          best = item;
        }
      } else if (item.score > best.score) {
        best = item;
      }
    }
    return best.step;
  });

  const rankedRollHistory = $derived.by(() => {
    return [...rollHistory].sort((a, b) => {
      if (isPresetMode && activePreset.skill_ids.length > 0) {
        return b.neededHits - a.neededHits || b.score - a.score || b.step - a.step;
      }
      return b.score - a.score || b.step - a.step;
    });
  });

  const visibleRollHistory = $derived.by(() => {
    if (rollHistory.length <= 2 || rollViewMode === 'all') {
      return rollHistory;
    }
    const topTwo = rankedRollHistory.slice(0, 2);
    const topSteps = new Set(topTwo.map((r) => r.step));
    if (selectedRollStep !== null && !topSteps.has(selectedRollStep)) {
      const selected = rollHistory.find((r) => r.step === selectedRollStep);
      if (selected) {
        return [...topTwo, selected].sort((a, b) => a.step - b.step);
      }
    }
    return [...topTwo].sort((a, b) => a.step - b.step);
  });

  const hiddenRollCount = $derived(Math.max(0, rollHistory.length - visibleRollHistory.length));

  const inspectedRollEntry = $derived.by<ObservedRollEntry | null>(() => {
    if (rollHistory.length === 0) return null;
    if (selectedRollStep !== null) {
      const matched = rollHistory.find((item) => item.step === selectedRollStep);
      if (matched) return matched;
    }
    return (
      rollHistory.find((item) => item.step === bestHistoryStep) ??
      rollHistory[rollHistory.length - 1] ??
      null
    );
  });

  const activeBestRoll = $derived(
    comparison
      ? odds.bestRollSource === 'original'
        ? comparison.original
        : comparison.reroll
      : odds.current
  );

  const inspectedRoll = $derived(inspectedRollEntry?.roll ?? activeBestRoll);

  const inspectedWhiteStarsByKey = $derived.by(() => {
    const map = new Map<string, 1 | 2 | 3>();
    for (const w of inspectedRoll.whites) {
      const key = whiteCandidateKeyForFactor(w);
      const prevKey = map.get(key) ?? 0;
      if (w.stars > prevKey) map.set(key, w.stars);
      const norm = normalizeLoopSkillName(stripPlusSuffix(w.name));
      const prevNorm = map.get(norm) ?? 0;
      if (w.stars > prevNorm) map.set(norm, w.stars);
    }
    return map;
  });

  function candidateHitStars(cand: SparkWhiteCandidate): 0 | 1 | 2 | 3 {
    const byKey = inspectedWhiteStarsByKey.get(cand.key);
    if (byKey) return byKey;
    const byNorm = inspectedWhiteStarsByKey.get(normalizeLoopSkillName(stripPlusSuffix(cand.name)));
    if (byNorm) return byNorm;
    return 0;
  }

  const presetSkillBuckets = $derived.by(() => {
    const needed: PresetSkillRow[] = [];
    const nice: PresetSkillRow[] = [];
    const avoid: PresetSkillRow[] = [];
    const other: PresetSkillRow[] = [];
    const claimedCandidateKeys = new Set<string>();
    const keySet = new Set(activePreset.key_skill_ids ?? []);

    const makePresetRow = (
      skillId: number,
      defaultBucket: 'needed' | 'nice' | 'avoid'
    ): PresetSkillRow => {
      const matched = matchPresetSkillToCandidate(skillId, odds.whiteCandidates, skillsCatalog);
      const meta = resolvePresetSkillMeta(skillId, skillsCatalog);
      const cKey = matched?.key ?? `skill:${Math.floor(skillId / 10)}`;
      if (matched) claimedCandidateKeys.add(matched.key);

      let bucket: SkillBucketKind = defaultBucket;
      if (customNeededKeys.has(cKey)) bucket = 'needed';
      else if (customNiceKeys.has(cKey)) bucket = 'nice';
      else if (customAvoidKeys.has(cKey)) bucket = 'avoid';
      else if (customRemovedKeys.has(cKey)) bucket = 'other';

      const tierFromPreset = activePreset.tiers?.[skillId];
      return {
        id: `${defaultBucket}-${skillId}`,
        skillId,
        candidate: matched,
        name: matched?.name ?? meta.name,
        icon: matched ? iconForSparkCandidate(matched, skillsCatalog) : meta.icon,
        tierTag: tierFromPreset,
        isKey: keySet.has(skillId),
        isGoldSource: matched?.isGoldSource,
        isPlusVariant: matched?.isPlusVariant,
        learned: Boolean(matched),
        procPct: matched?.procPct ?? 0,
        rolledStars: matched ? candidateHitStars(matched) : 0,
        bucket
      };
    };

    const routeRow = (row: PresetSkillRow): void => {
      if (row.bucket === 'needed') needed.push(row);
      else if (row.bucket === 'nice') nice.push(row);
      else if (row.bucket === 'avoid') avoid.push(row);
      else if (row.learned) other.push(row);
    };

    if (isPresetMode) {
      for (const sid of activePreset.skill_ids) {
        routeRow(makePresetRow(sid, 'needed'));
      }
      for (const sid of activePreset.nice_skill_ids) {
        routeRow(makePresetRow(sid, 'nice'));
      }
      for (const sid of activePreset.avoid_skill_ids) {
        routeRow(makePresetRow(sid, 'avoid'));
      }
    }

    for (const cand of odds.whiteCandidates) {
      if (cand.kind === 'scenario') continue;
      if (claimedCandidateKeys.has(cand.key)) continue;

      let bucket: SkillBucketKind = 'other';
      if (customNeededKeys.has(cand.key)) bucket = 'needed';
      else if (customNiceKeys.has(cand.key)) bucket = 'nice';
      else if (customAvoidKeys.has(cand.key)) bucket = 'avoid';

      const row: PresetSkillRow = {
        id: `cand-${cand.key}`,
        skillId: cand.kind === 'skill' ? cand.id : null,
        candidate: cand,
        name: cand.name,
        icon: iconForSparkCandidate(cand, skillsCatalog),
        isGoldSource: cand.isGoldSource,
        isPlusVariant: cand.isPlusVariant,
        learned: true,
        procPct: cand.procPct,
        rolledStars: candidateHitStars(cand),
        bucket
      };
      routeRow(row);
    }

    const sortRows = (rows: PresetSkillRow[]): PresetSkillRow[] =>
      rows.sort(
        (a, b) =>
          Number(b.rolledStars > 0) - Number(a.rolledStars > 0) ||
          b.rolledStars - a.rolledStars ||
          Number(b.learned) - Number(a.learned) ||
          Number(Boolean(b.isKey)) - Number(Boolean(a.isKey)) ||
          b.procPct - a.procPct ||
          a.name.localeCompare(b.name)
      );

    return {
      needed: sortRows(needed),
      nice: sortRows(nice),
      avoid: sortRows(avoid),
      other: sortRows(other)
    };
  });

  const scenarioRows = $derived.by<PresetScenarioRow[]>(() => {
    const scenCand = odds.whiteCandidates.find((c) => c.kind === 'scenario') ?? null;
    const rows: PresetScenarioRow[] = [];
    const seenScenIds = new Set<number>();

    if (isPresetMode && activePreset.spark_bases.length > 0) {
      for (const base of activePreset.spark_bases) {
        const meta = SCENARIO_SPARK_BASE_BY_ID.get(base);
        if (!meta) continue;
        seenScenIds.add(meta.scenarioId);
        const isCurrent = meta.scenarioId === factors.scenario_id;
        rows.push({
          sparkBase: base,
          name: isCurrent && scenCand ? scenCand.name : meta.name,
          icon: scenarioLogo(meta.scenarioId),
          isCurrentScenario: isCurrent,
          rolledStars: isCurrent && scenCand ? candidateHitStars(scenCand) : 0,
          procPct: isCurrent ? 20 : 0
        });
      }
    }

    if (scenCand && !seenScenIds.has(factors.scenario_id)) {
      rows.push({
        sparkBase: 300000 + factors.scenario_id * 10,
        name: scenCand.name,
        icon: iconForSparkCandidate(scenCand, skillsCatalog),
        isCurrentScenario: true,
        rolledStars: candidateHitStars(scenCand),
        procPct: scenCand.procPct
      });
    }

    return rows;
  });

  const presetScenarioTargetMatches = $derived.by(() => {
    if (!isPresetMode || activePreset.spark_bases.length === 0) {
      return { total: 0, learned: 0, hits: 0 };
    }
    const matching = scenarioRows.filter((row) => activePreset.spark_bases.includes(row.sparkBase));
    const current = matching.filter((row) => row.isCurrentScenario);
    const hits = current.filter((row) => row.rolledStars > 0).length;
    return { total: matching.length, learned: current.length, hits };
  });

  const learnedNeededRows = $derived(presetSkillBuckets.needed.filter((r) => r.learned));
  const totalPresetNeededCount = $derived(
    presetSkillBuckets.needed.length + presetScenarioTargetMatches.total
  );
  const learnedNeededCount = $derived(
    learnedNeededRows.length + presetScenarioTargetMatches.learned
  );
  const activePresetMatchesScenario = $derived(
    isPresetMode &&
      activePreset.spark_bases.some(
        (b) => SCENARIO_SPARK_BASE_BY_ID.get(b)?.scenarioId === factors.scenario_id
      )
  );

  const bestRollWhiteStarsByKey = $derived.by(() => {
    const map = new Map<string, 1 | 2 | 3>();
    for (const w of activeBestRoll.whites) {
      const key = whiteCandidateKeyForFactor(w);
      const prevKey = map.get(key) ?? 0;
      if (w.stars > prevKey) map.set(key, w.stars);
      const norm = normalizeLoopSkillName(stripPlusSuffix(w.name));
      const prevNorm = map.get(norm) ?? 0;
      if (w.stars > prevNorm) map.set(norm, w.stars);
    }
    return map;
  });

  function bestRollHitsCandidate(cand: SparkWhiteCandidate | null): boolean {
    if (!cand) return false;
    return (
      (bestRollWhiteStarsByKey.get(cand.key) ?? 0) > 0 ||
      (bestRollWhiteStarsByKey.get(normalizeLoopSkillName(stripPlusSuffix(cand.name))) ?? 0) > 0
    );
  }

  const bestRollScenarioHits = $derived.by(() => {
    if (!activePresetMatchesScenario) return 0;
    return activeBestRoll.whites.some((w) => w.whiteKind === 'scenario') ? 1 : 0;
  });

  const bestRollNeededHits = $derived(
    presetSkillBuckets.needed.filter((r) => bestRollHitsCandidate(r.candidate)).length +
      bestRollScenarioHits
  );
  const bestRollNiceHits = $derived(
    presetSkillBuckets.nice.filter((r) => bestRollHitsCandidate(r.candidate)).length
  );

  const whiteBucketByNormName = $derived.by(() => {
    const map = new Map<string, SkillBucketKind>();
    for (const row of presetSkillBuckets.needed) {
      map.set(normalizeLoopSkillName(stripPlusSuffix(row.name)), 'needed');
    }
    for (const row of presetSkillBuckets.nice) {
      const k = normalizeLoopSkillName(stripPlusSuffix(row.name));
      if (!map.has(k)) map.set(k, 'nice');
    }
    for (const row of presetSkillBuckets.avoid) {
      const k = normalizeLoopSkillName(stripPlusSuffix(row.name));
      if (!map.has(k)) map.set(k, 'avoid');
    }
    return map;
  });

  function bucketForRolledWhite(factor: DecodedSparkFactor): SkillBucketKind {
    if (isPresetMode || customNeededKeys.size > 0) {
      if (factor.whiteKind === 'scenario' && activePresetMatchesScenario) {
        return 'needed';
      }
      if (whiteCandidateMatchesTargetKey(factor, effectiveWantedWhiteKeys, odds.whiteKeyAliases)) {
        return 'needed';
      }
      const norm = normalizeLoopSkillName(stripPlusSuffix(factor.name));
      return whiteBucketByNormName.get(norm) ?? 'other';
    }
    if (bestTrackedFitPreset) {
      if (
        factor.whiteKind === 'scenario' &&
        bestTrackedFitPreset.spark_bases.some(
          (b) => SCENARIO_SPARK_BASE_BY_ID.get(b)?.scenarioId === factors.scenario_id
        )
      ) {
        return 'needed';
      }
      const norm = normalizeLoopSkillName(stripPlusSuffix(factor.name));
      return bestTrackedBucketByNormName.get(norm) ?? 'other';
    }
    return 'other';
  }

  function bucketForGeneralCandidate(cand: SparkWhiteCandidate): SkillBucketKind {
    if (!bestTrackedFitPreset) return 'other';
    if (
      cand.kind === 'scenario' &&
      bestTrackedFitPreset.spark_bases.some(
        (b) => SCENARIO_SPARK_BASE_BY_ID.get(b)?.scenarioId === factors.scenario_id
      )
    ) {
      return 'needed';
    }
    const norm = normalizeLoopSkillName(stripPlusSuffix(cand.name));
    return bestTrackedBucketByNormName.get(norm) ?? 'other';
  }

  function isRolledWhiteGold(factor: DecodedSparkFactor): boolean {
    const key = whiteCandidateKeyForFactor(factor);
    const matched = odds.whiteCandidates.find(
      (c) => c.key === key || normalizeLoopSkillName(c.name) === normalizeLoopSkillName(factor.name)
    );
    return Boolean(matched?.isGoldSource);
  }

  function selectInspectedRoll(step: number): void {
    selectedRollStep = step;
  }

  const rollViewModeOptions = $derived([
    { value: 'top2', label: 'Top 2' },
    { value: 'all', label: `All (${rollHistory.length})` }
  ]);

  function iconForRolledWhite(factor: DecodedSparkFactor): string | undefined {
    if (factor.icon) return factor.icon;
    const key = whiteCandidateKeyForFactor(factor);
    const matched = odds.whiteCandidates.find(
      (c) => c.key === key || normalizeLoopSkillName(c.name) === normalizeLoopSkillName(factor.name)
    );
    if (matched) return iconForSparkCandidate(matched, skillsCatalog);
    return iconForSparkCandidate(
      {
        kind: factor.whiteKind ?? 'skill',
        id: factor.id,
        name: factor.name,
        icon: factor.icon
      },
      skillsCatalog
    );
  }

  function sortedRollWhites(whites: readonly DecodedSparkFactor[]): DecodedSparkFactor[] {
    const bucketRank: Record<SkillBucketKind, number> = {
      needed: 0,
      nice: 1,
      other: 2,
      avoid: 3
    };
    const kindRank = (kind: DecodedSparkFactor['whiteKind']): number =>
      kind === 'scenario' ? 0 : kind === 'skill' ? 1 : 2;
    return [...whites].sort(
      (a, b) =>
        bucketRank[bucketForRolledWhite(a)] - bucketRank[bucketForRolledWhite(b)] ||
        kindRank(a.whiteKind) - kindRank(b.whiteKind) ||
        b.stars - a.stars ||
        a.name.localeCompare(b.name)
    );
  }

  const rerollBudgetLabel = $derived.by(() => {
    if (odds.rerollsUsed > 0) {
      return odds.rerollsRemaining > 0
        ? `Reroll ${odds.rerollsUsed}/${odds.maxRerolls}, ${odds.rerollsRemaining} left`
        : `Final reroll ${odds.rerollsUsed}/${odds.maxRerolls}`;
    }
    return `${odds.rerollsRemaining} ${odds.rerollsRemaining === 1 ? 'reroll' : 'rerolls'} left`;
  });

  const hasActiveNeededTargets = $derived(
    (isPresetMode || customNeededKeys.size > 0) && learnedNeededCount > 0
  );

  const headlineBeatOneRollPct = $derived(
    hasActiveNeededTargets
      ? odds.moreNeededOneRollPct
      : comparison
        ? odds.bestBetterOneRollPct
        : odds.betterOverallPct
  );

  const headlineBeatRemainingPct = $derived(
    hasActiveNeededTargets
      ? odds.moreNeededRemainingPct
      : comparison
        ? odds.bestBetterRemainingPct
        : odds.rerollsRemaining > 1
          ? Math.round(
              (1 -
                Math.pow(
                  1 - Math.max(0, Math.min(1, odds.betterOverallPct / 100)),
                  odds.rerollsRemaining
                )) *
                1000
            ) / 10
          : odds.betterOverallPct
  );

  const effectiveShouldContinue = $derived.by(() => {
    if (odds.rerollsRemaining <= 0) return false;
    if (hasActiveNeededTargets) {
      return headlineBeatRemainingPct >= 30;
    }
    return odds.shouldContinueRerolling;
  });

  const singleVerdict = $derived<'reroll' | 'borderline' | 'keep'>(
    hasActiveNeededTargets
      ? headlineBeatOneRollPct >= 40
        ? 'reroll'
        : headlineBeatOneRollPct >= 18
          ? 'borderline'
          : 'keep'
      : odds.verdict
  );

  const singleVerdictLabel = $derived(
    singleVerdict === 'reroll' ? 'Reroll' : singleVerdict === 'borderline' ? 'Close call' : 'Keep'
  );

  const singleVerdictTone = $derived<'success' | 'warning' | 'accent'>(
    singleVerdict === 'reroll' ? 'success' : singleVerdict === 'borderline' ? 'warning' : 'accent'
  );

  const comparePickLabel = $derived.by(() => {
    if (!comparison) return '';
    if (comparison.winner === 'reroll') {
      return odds.rerollsUsed > 1 ? `Pick Reroll ${odds.rerollsUsed}` : 'Pick Reroll';
    }
    if (comparison.winner === 'original') {
      return odds.rerollsUsed > 1 ? 'Keep Previous' : 'Keep Original';
    }
    return 'Tie Roll';
  });

  const comparePickTone = $derived<'success' | 'warning' | 'neutral'>(
    comparison?.winner === 'reroll'
      ? 'success'
      : comparison?.winner === 'original'
        ? 'warning'
        : 'neutral'
  );

  const starDeltaVsAvg = $derived(
    Math.round((bestRarity.totalStars - odds.expectedTotalStars) * 10) / 10
  );

  const effective3StarBluePct = $derived(
    wantedBlueStats.size > 0 ? odds.wanted3StarBluePct : odds.any3StarBluePct
  );

  const remaining3StarBluePct = $derived.by(() => {
    if (odds.rerollsRemaining <= 1) return effective3StarBluePct;
    const p = Math.max(0, Math.min(1, effective3StarBluePct / 100));
    return Math.round((1 - Math.pow(1 - p, odds.rerollsRemaining)) * 1000) / 10;
  });

  const blue3PlusPink2PlusPct = $derived.by(() => {
    const pink2Plus = (odds.rankStarPoolPct[1] + odds.rankStarPoolPct[2]) / 100;
    const pinkHit = wantedPinkKeys.size > 0 ? odds.targetPinkHitPct / 100 : 1;
    return Math.round(effective3StarBluePct * pink2Plus * pinkHit * 10) / 10;
  });

  const remainingComboPct = $derived.by(() => {
    if (odds.rerollsRemaining <= 1) return blue3PlusPink2PlusPct;
    const p = Math.max(0, Math.min(1, blue3PlusPink2PlusPct / 100));
    return Math.round((1 - Math.pow(1 - p, odds.rerollsRemaining)) * 1000) / 10;
  });

  const dirtEligible = $derived(odds.eligiblePinkKeys.includes('dirt'));
  const dirtPinkHit = $derived(activeBestRoll.pink?.aptitudeKey === 'dirt');

  const generalWhiteCandidates = $derived.by(() =>
    [...odds.whiteCandidates].sort(
      (a, b) =>
        Number(candidateHitStars(b) > 0) - Number(candidateHitStars(a) > 0) ||
        candidateHitStars(b) - candidateHitStars(a) ||
        b.procPct - a.procPct ||
        a.name.localeCompare(b.name)
    )
  );

  const chartMetricOptions = $derived.by(() => {
    const opts: Array<{ value: ChartMetric; label: string }> = [];
    if (hasActiveNeededTargets) {
      opts.push({ value: 'needed', label: 'Needed' });
    }
    if (isPresetMode) {
      opts.push({ value: 'whiteCount', label: 'Whites #' });
      opts.push({ value: 'whiteStars', label: 'White ★' });
    } else {
      opts.push({ value: 'whiteStars', label: 'White ★' });
      opts.push({ value: 'whiteCount', label: 'Whites #' });
    }
    return opts;
  });

  const effectiveChartMetric = $derived<ChartMetric>(
    chartMetric === 'needed' && !hasActiveNeededTargets
      ? isPresetMode
        ? 'whiteCount'
        : 'whiteStars'
      : chartMetric
  );

  const activeBuckets = $derived<SparkWhiteCountBucket[]>(
    effectiveChartMetric === 'needed'
      ? odds.neededTargetBuckets
      : effectiveChartMetric === 'whiteCount'
        ? odds.whiteCountBuckets
        : odds.whiteStarBuckets
  );

  const maxBucketPct = $derived(Math.max(1, ...activeBuckets.map((b) => b.pct)));

  const activeChartBestVal = $derived.by(() => {
    if (effectiveChartMetric === 'needed') return bestRollNeededHits;
    if (effectiveChartMetric === 'whiteCount') return activeBestRoll.whiteCount;
    return activeBestRoll.whiteStarTotal;
  });

  const chartAvgLabel = $derived.by(() => {
    if (effectiveChartMetric === 'needed') {
      return `${learnedNeededCount} learned, ${odds.expectedNeededHits.toFixed(1)} avg`;
    }
    if (effectiveChartMetric === 'whiteCount') {
      return `avg ${odds.expectedWhites.toFixed(1)} of ${odds.whiteCandidateCount}`;
    }
    return `avg ${odds.expectedWhiteStars.toFixed(1)}★`;
  });

  const chartBeatInfo = $derived.by(() => {
    const nextBucket = activeBuckets.find((b) => b.count === activeChartBestVal + 1);
    const beatOnePct = nextBucket ? nextBucket.cumAtLeastPct : 0;
    const p = Math.max(0, Math.min(1, beatOnePct / 100));
    const beatRemPct =
      odds.rerollsRemaining > 1
        ? Math.round((1 - Math.pow(1 - p, odds.rerollsRemaining)) * 1000) / 10
        : beatOnePct;
    const unit =
      effectiveChartMetric === 'needed'
        ? 'needed'
        : effectiveChartMetric === 'whiteCount'
          ? 'whites'
          : '★';
    return {
      thresholdLabel: `${activeChartBestVal + 1}${unit === '★' ? '★+' : `+ ${unit}`}`,
      beatOnePct,
      beatRemPct
    };
  });

  const chartFooterReadout = $derived.by(() => {
    if (hoveredBarIdx !== null && hoveredBarIdx >= 0 && hoveredBarIdx < activeBuckets.length) {
      const b = activeBuckets[hoveredBarIdx]!;
      const noun =
        effectiveChartMetric === 'needed'
          ? 'needed'
          : effectiveChartMetric === 'whiteCount'
            ? 'whites'
            : 'white ★';
      const oneIn = b.cumAtLeastPct < 50 ? formatSparkOneInN(b.cumAtLeastPct) : '';
      return `${b.label} ${noun}: ${formatSparkPct(b.pct)} exact, ${formatSparkPct(b.cumAtLeastPct)} for ${b.count}${effectiveChartMetric === 'whiteStars' ? '★' : ''}+${oneIn ? ` (${oneIn})` : ''}`;
    }
    if (chartBeatInfo.beatOnePct <= 0) {
      return `At top of learned pool (${chartAvgLabel})`;
    }
    if (odds.rerollsRemaining > 1) {
      return `${formatSparkPct(chartBeatInfo.beatOnePct)} for ${chartBeatInfo.thresholdLabel} next (${formatSparkPct(chartBeatInfo.beatRemPct)} in ${odds.rerollsRemaining} left)`;
    }
    return `${formatSparkPct(chartBeatInfo.beatOnePct)} for ${chartBeatInfo.thresholdLabel} on reroll`;
  });

  const explicitFilterCount = $derived(wantedBlueStats.size + wantedPinkKeys.size);

  const quietNote = $derived.by(() => {
    if (odds.plusWarnings.length > 0) return { tone: 'warn' as const, text: odds.plusWarnings[0]! };
    if (odds.tachyonNote) return { tone: 'info' as const, text: odds.tachyonNote };
    return null;
  });

  function persistBasicTargets(): void {
    saveStoredSparkTargets({
      loopRole: 'none',
      priority,
      wantedBlueStats: [...wantedBlueStats],
      wantedPinkKeys: [...wantedPinkKeys],
      wantedWhiteKeys: [...customNeededKeys],
      hasExplicitWhiteSelection: customNeededKeys.size > 0
    });
    ontargetschange?.(effectiveTargets);
  }

  function selectPreset(presetId: string, sourceEl?: EventTarget | null): void {
    activePresetId = presetId;
    presetProvider.saveActivePresetId(presetId);
    customNeededKeys = new Set();
    customNiceKeys = new Set();
    customAvoidKeys = new Set();
    customRemovedKeys = new Set();
    hoveredBarIdx = null;
    importError = '';
    copyFeedback = '';
    const next = allPresets.find((p) => p.id === presetId);
    chartMetric = next && next.group !== 'general' ? 'needed' : 'whiteStars';
    const popover =
      sourceEl instanceof HTMLElement
        ? (sourceEl.closest('[popover]') as HTMLElement | null)
        : null;
    popover?.hidePopover?.();
    ontargetschange?.(effectiveTargets);
  }

  function handleImportPreset(sourceEl?: EventTarget | null): void {
    importError = '';
    copyFeedback = '';
    if (!importCodeInput.trim()) {
      importError = 'Paste a UMAMOE1. preset code first.';
      return;
    }
    try {
      const decoded = decodeSparkPresetCode(importCodeInput);
      const nextUsers = [...userPresets.filter((p) => p.name !== decoded.name), decoded];
      userPresets = nextUsers;
      presetProvider.saveUserPresets(nextUsers);
      if (comparedPresetIds !== null && !comparedPresetIds.includes(decoded.id)) {
        const nextCompared = [...comparedPresetIds, decoded.id];
        comparedPresetIds = nextCompared;
        presetProvider.saveComparedPresetIds?.(nextCompared);
      }
      importCodeInput = '';
      selectPreset(decoded.id, sourceEl);
    } catch (reason: unknown) {
      importError = reason instanceof Error ? reason.message : 'Invalid preset code.';
    }
  }

  function deleteUserPreset(presetId: string): void {
    const nextUsers = userPresets.filter((p) => p.id !== presetId);
    userPresets = nextUsers;
    presetProvider.saveUserPresets(nextUsers);
    if (activePresetId === presetId) {
      selectPreset('loop-pace');
    }
  }

  async function handleCopyActivePresetCode(): Promise<void> {
    copyFeedback = '';
    const neededIds = presetSkillBuckets.needed
      .map((r) => r.skillId)
      .filter((id): id is number => id !== null && id > 0);
    const niceIds = presetSkillBuckets.nice
      .map((r) => r.skillId)
      .filter((id): id is number => id !== null && id > 0);
    const avoidIds = presetSkillBuckets.avoid
      .map((r) => r.skillId)
      .filter((id): id is number => id !== null && id > 0);

    const exportPreset: SparkSkillPreset = {
      ...activePreset,
      skill_ids: neededIds,
      nice_skill_ids: niceIds,
      avoid_skill_ids: avoidIds
    };
    const code = encodeSparkPresetCode(exportPreset);
    const ok = await copyText(code);
    copyFeedback = ok ? 'Copied UMAMOE1.' : 'Clipboard unavailable';
  }

  function cycleRowBucket(row: PresetSkillRow): void {
    if (!row.learned || !row.candidate) return;
    const key = row.candidate.key;
    const nextNeeded = new Set(customNeededKeys);
    const nextNice = new Set(customNiceKeys);
    const nextAvoid = new Set(customAvoidKeys);
    const nextRemoved = new Set(customRemovedKeys);

    nextNeeded.delete(key);
    nextNice.delete(key);
    nextAvoid.delete(key);
    nextRemoved.delete(key);

    if (row.bucket === 'needed') {
      nextNice.add(key);
      nextRemoved.add(key);
    } else if (row.bucket === 'nice' || row.bucket === 'other') {
      nextNeeded.add(key);
    } else {
      nextRemoved.add(key);
    }

    customNeededKeys = nextNeeded;
    customNiceKeys = nextNice;
    customAvoidKeys = nextAvoid;
    customRemovedKeys = nextRemoved;
    if (nextNeeded.size > 0 && chartMetric !== 'needed' && isPresetMode) {
      chartMetric = 'needed';
    }
    ontargetschange?.(effectiveTargets);
  }

  function selectNormalFocus(next: SparkPriorityMode): void {
    priority = next;
    persistBasicTargets();
  }

  function toggleBlueTarget(idx: number): void {
    const next = new Set(wantedBlueStats);
    if (next.has(idx)) next.delete(idx);
    else next.add(idx);
    wantedBlueStats = next;
    persistBasicTargets();
  }

  function togglePinkTarget(key: PinkAptitudeKey): void {
    const next = new Set(wantedPinkKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    wantedPinkKeys = next;
    persistBasicTargets();
  }

  function clearBluePinkFilters(): void {
    wantedBlueStats = new Set();
    wantedPinkKeys = new Set();
    persistBasicTargets();
  }

  function isBlueMatched(factor: DecodedSparkFactor | null): boolean {
    return Boolean(
      factor &&
      wantedBlueStats.size > 0 &&
      factor.statIndex !== undefined &&
      wantedBlueStats.has(factor.statIndex)
    );
  }

  function isPinkMatched(factor: DecodedSparkFactor | null): boolean {
    if (!factor || !factor.aptitudeKey) return false;
    if (wantedPinkKeys.size > 0) return wantedPinkKeys.has(factor.aptitudeKey);
    return isPresetMode && factor.aptitudeKey === 'dirt';
  }

  function formatSignedOneDec(val: number): string {
    if (Math.abs(val) < 0.05) return 'avg';
    return `${val > 0 ? '+' : ''}${val.toFixed(1)}★`;
  }

  function formatRollRarityPct(topPct: number, bottomPct: number): string {
    if (topPct <= 0) return 'Top <0.1%';
    if (topPct < 50) return `Top ${formatSparkPct(topPct)}`;
    if (bottomPct < 50) return `Bottom ${Math.max(1, Math.round(bottomPct))}%`;
    return `Top ${Math.round(topPct)}%`;
  }

  function formatRollRarityTitle(rarity: SparkRollRarityMetrics): string {
    const pct = formatRollRarityPct(rarity.topPct, rarity.bottomPct);
    const oddsText = rarity.topPct < 50 ? ` (${formatSparkOneInN(rarity.topPct)})` : '';
    return `${rarity.rarityLabel}: ${pct}${oddsText}`;
  }

  function rollTierShortLabel(tier: SparkRarityTier): string {
    if (tier === 'mythic') return 'God Roll';
    if (tier === 'rare') return 'Rare';
    if (tier === 'strong') return 'Strong';
    if (tier === 'average') return 'Avg';
    return 'Low';
  }

  function rollQualityBarPct(topPct: number): number {
    return Math.max(4, Math.min(100, Math.round(100 - topPct)));
  }

  function selectAllComparedPresets(): void {
    const allIds = allComparablePresets.map((p) => p.id);
    comparedPresetIds = null;
    presetProvider.saveComparedPresetIds?.(allIds);
  }

  function selectOnlyBestComparedPresets(): void {
    const topIds = crossPresetFits
      .filter((f) => f.usefulHits > 0)
      .slice(0, 4)
      .map((f) => f.preset.id);
    if (topIds.length === 0) return;
    comparedPresetIds = topIds;
    presetProvider.saveComparedPresetIds?.(topIds);
  }

  function chipTitle(f: DecodedSparkFactor): string {
    return `${f.name} (${f.stars}★ ${f.color})`;
  }

  const allComparablePresets = $derived<SparkSkillPreset[]>(
    allPresets.filter((p) => p.group !== 'general')
  );

  const selectedComparedIdSet = $derived.by<Set<string>>(() => {
    if (comparedPresetIds === null) {
      return new Set(allComparablePresets.map((p) => p.id));
    }
    return new Set(comparedPresetIds);
  });

  const comparedPresetsList = $derived<SparkSkillPreset[]>(
    allComparablePresets.filter((p) => selectedComparedIdSet.has(p.id))
  );

  const crossPresetFits = $derived<PresetRollFitSummary[]>(
    evaluateRollAcrossPresets({
      roll: inspectedRoll,
      scenarioId: factors.scenario_id,
      presets: comparedPresetsList,
      skillsCatalog
    })
  );

  const bestTrackedFitPreset = $derived<SparkSkillPreset | null>(
    !isPresetMode && customNeededKeys.size === 0 && (crossPresetFits[0]?.usefulHits ?? 0) > 0
      ? crossPresetFits[0]!.preset
      : null
  );

  const bestTrackedBucketByNormName = $derived.by(() => {
    const map = new Map<string, SkillBucketKind>();
    if (!bestTrackedFitPreset) return map;
    for (const sid of bestTrackedFitPreset.skill_ids) {
      const meta = resolvePresetSkillMeta(sid, skillsCatalog);
      map.set(normalizeLoopSkillName(stripPlusSuffix(meta.name)), 'needed');
    }
    for (const sid of bestTrackedFitPreset.nice_skill_ids) {
      const meta = resolvePresetSkillMeta(sid, skillsCatalog);
      const k = normalizeLoopSkillName(stripPlusSuffix(meta.name));
      if (!map.has(k)) map.set(k, 'nice');
    }
    for (const sid of bestTrackedFitPreset.avoid_skill_ids) {
      const meta = resolvePresetSkillMeta(sid, skillsCatalog);
      const k = normalizeLoopSkillName(stripPlusSuffix(meta.name));
      if (!map.has(k)) map.set(k, 'avoid');
    }
    return map;
  });

  const maxCrossUsefulHits = $derived(
    Math.max(1, ...crossPresetFits.map((entry) => entry.usefulHits))
  );

  const hitPresetRows = $derived<PresetSkillRow[]>([
    ...presetSkillBuckets.needed.filter((r) => r.rolledStars > 0),
    ...presetSkillBuckets.nice.filter((r) => r.rolledStars > 0)
  ]);

  const missedLearnedPresetRows = $derived<PresetSkillRow[]>([
    ...presetSkillBuckets.needed.filter((r) => r.learned && r.rolledStars === 0),
    ...presetSkillBuckets.nice.filter((r) => r.learned && r.rolledStars === 0)
  ]);

  const unlearnedPresetRows = $derived<PresetSkillRow[]>([
    ...presetSkillBuckets.needed.filter((r) => !r.learned),
    ...presetSkillBuckets.nice.filter((r) => !r.learned)
  ]);

  const hitScenarioRows = $derived(scenarioRows.filter((s) => s.rolledStars > 0));
  const hitAvoidRows = $derived<PresetSkillRow[]>(
    presetSkillBuckets.avoid.filter((r) => r.rolledStars > 0)
  );

  const generalHitCandidates = $derived(
    generalWhiteCandidates.filter((cand) => candidateHitStars(cand) > 0)
  );

  const generalMissedCandidates = $derived(
    generalWhiteCandidates.filter((cand) => candidateHitStars(cand) === 0)
  );

  const whiteTabOptions = $derived.by(() => {
    if (isPresetMode) {
      return [
        {
          value: 'hits',
          label: `Hits (${hitPresetRows.length + hitScenarioRows.length + hitAvoidRows.length})`
        },
        {
          value: 'missed',
          label: `Missed (${missedLearnedPresetRows.length + unlearnedPresetRows.length})`
        },
        {
          value: 'other',
          label: `Other (${presetSkillBuckets.other.length})`
        }
      ];
    }
    return [
      { value: 'hits', label: `Hits (${generalHitCandidates.length})` },
      { value: 'missed', label: `Missed (${generalMissedCandidates.length})` }
    ];
  });

  const effectiveWhiteTab = $derived<WhiteListTab>(
    !isPresetMode && whiteListTab === 'other' ? 'hits' : whiteListTab
  );

  const INLINE_LIST_LIMIT = 5;
  const visibleCrossPresetFits = $derived(crossPresetFits.slice(0, INLINE_LIST_LIMIT));

  const filteredDialogCrossPresetFits = $derived.by(() => {
    const q = listsDialogQuery.trim().toLowerCase();
    if (!q) return crossPresetFits;
    return crossPresetFits.filter(
      (fit) =>
        fit.preset.name.toLowerCase().includes(q) ||
        fit.hitNeededNames.some((n) => n.toLowerCase().includes(q)) ||
        fit.hitNiceNames.some((n) => n.toLowerCase().includes(q))
    );
  });

  function toggleComparedPreset(presetId: string): void {
    const next = new Set(selectedComparedIdSet);
    if (next.has(presetId)) {
      if (next.size <= 1) return;
      next.delete(presetId);
    } else {
      next.add(presetId);
    }
    const list = [...next];
    comparedPresetIds = list;
    presetProvider.saveComparedPresetIds?.(list);
  }

  function formatCompactBarPct(pct: number): string {
    if (pct >= 1) return `${Math.round(pct)}%`;
    if (pct > 0) return '<1%';
    return '0%';
  }

  function signedStars(delta: number): string {
    if (delta === 0) return '0★';
    return `${delta > 0 ? '+' : ''}${delta}★`;
  }

  function signedCount(delta: number): string {
    if (delta === 0) return '0';
    return `${delta > 0 ? '+' : ''}${delta}`;
  }
</script>

{#snippet skillRowItem(row: PresetSkillRow, actionHint: string)}
  <button
    type="button"
    class="skill-row"
    class:is-hit={row.rolledStars > 0}
    class:is-unlearned={!row.learned}
    class:is-muted={row.bucket === 'nice' || row.bucket === 'other'}
    disabled={!row.learned}
    title={row.learned ? actionHint : `${row.name} was not learned in this run`}
    onclick={() => cycleRowBucket(row)}
  >
    {#if row.icon && row.candidate?.kind !== 'race'}
      <span class="skill-chip-wrap">
        <SkillChip
          name={row.name}
          icon={row.icon}
          rarity={row.isGoldSource ? 'gold' : 'normal'}
          variant="row"
        />
      </span>
    {:else}
      <span class="skill-ico">
        {#if row.icon}
          <img
            src={row.icon}
            alt=""
            width="16"
            height="16"
            decoding="async"
          />
        {:else if row.candidate?.kind === 'race'}
          <Icon
            name="trophy"
            size={11}
          />
        {:else}
          <Icon
            name="star"
            size={11}
          />
        {/if}
      </span>
      <span class="skill-name">{row.name}</span>
    {/if}
    {#if row.bucket === 'needed'}
      <span class="rw-tier is-needed">Need</span>
    {:else if row.bucket === 'nice'}
      <span class="rw-tier is-nice">Nice</span>
    {/if}
    {#if row.isKey}
      <span class="skill-tag is-key">Key</span>
    {:else if row.tierTag && row.bucket !== 'needed' && row.bucket !== 'nice'}
      <span class="skill-tag">{row.tierTag}</span>
    {/if}
    {#if row.isPlusVariant}
      <span class="skill-tag is-warn">+ half</span>
    {:else if row.isGoldSource}
      <span class="skill-tag is-gold">Gold</span>
    {:else if row.candidate?.kind === 'race'}
      <span class="skill-tag">G1</span>
    {/if}
    <span class="skill-end">
      {#if !row.learned}
        <span class="skill-unlearned">Unlearned</span>
      {:else}
        {#if row.rolledStars > 0}
          <span class="skill-hit">
            <Icon
              name="check"
              size={10}
            />
            <span>{row.rolledStars}★</span>
          </span>
        {/if}
        <span
          class="skill-pct"
          class:is-high={row.procPct >= 40}
        >
          {row.procPct}%
        </span>
      {/if}
    </span>
  </button>
{/snippet}

<section
  class="spark-screen"
  aria-label="Post-career spark reroll analysis"
>
  <header class="spark-topbar">
    <div class="spark-identity">
      {#if traineeImage}
        <Artwork
          src={traineeImage}
          alt={traineeName ?? 'Trainee'}
          kind="character"
          size="xs"
        />
      {/if}
      <h2 title={traineeName ?? 'Spark Reroll'}>{traineeName || 'Spark Reroll'}</h2>
      <span class="spark-budget">{rerollBudgetLabel}</span>
    </div>

    <div class="spark-topbar-controls">
      <div class="popover-anchor popover-anchor--preset">
        <InspectPopover
          label="Switch spark skill list"
          align="end"
          onopenchange={(open) => {
            presetPopoverOpen = open;
          }}
        >
          {#snippet trigger()}
            <span
              class="topbar-trigger"
              class:is-open={presetPopoverOpen}
            >
              <Icon
                name="cards"
                size={12}
              />
              <strong class="trigger-val">{activePreset.name}</strong>
              <Icon
                name="chevron"
                size={11}
              />
            </span>
          {/snippet}

          <div class="preset-popover">
            <div class="pop-head">
              <strong>Skill Lists</strong>
            </div>

            <div class="preset-filter-bar">
              <div class="preset-search-wrap">
                <Icon
                  name="search"
                  size={11}
                />
                <input
                  type="text"
                  class="preset-search-input"
                  placeholder="Filter lists..."
                  aria-label="Filter skill lists"
                  bind:value={presetFilterQuery}
                />
                {#if presetFilterQuery}
                  <button
                    type="button"
                    class="preset-search-clear"
                    aria-label="Clear filter"
                    onclick={() => (presetFilterQuery = '')}
                  >
                    <Icon
                      name="close"
                      size={10}
                    />
                  </button>
                {/if}
              </div>
              <SegmentedControl
                label="Filter preset group"
                compact
                options={presetGroupOptions}
                value={presetGroupFilter}
                onchange={(next) =>
                  (presetGroupFilter = next as 'all' | 'loop' | 'ladder' | 'user')}
              />
            </div>

            <div class="preset-pop-list">
              {#if totalFilteredPresets === 0}
                <div class="preset-empty">No matching lists</div>
              {/if}

              {#if showGeneralPreset}
                <div class="preset-group-label">General</div>
                <button
                  type="button"
                  class="preset-option"
                  class:is-active={activePreset.id === GENERAL_SPARK_PRESET.id}
                  onclick={(e) => selectPreset(GENERAL_SPARK_PRESET.id, e.currentTarget)}
                >
                  <span class="preset-opt-name">{GENERAL_SPARK_PRESET.name}</span>
                  <span class="preset-opt-end">
                    <span class="preset-opt-count">Stars</span>
                    {#if activePreset.id === GENERAL_SPARK_PRESET.id}
                      <Icon
                        name="check"
                        size={12}
                      />
                    {/if}
                  </span>
                </button>
              {/if}

              {#if filteredLoopPresets.length > 0}
                <div class="preset-group-label">Loop</div>
                {#each filteredLoopPresets as preset (preset.id)}
                  <button
                    type="button"
                    class="preset-option"
                    class:is-active={activePreset.id === preset.id}
                    onclick={(e) => selectPreset(preset.id, e.currentTarget)}
                    title={`${preset.name}: ${preset.skill_ids.length} needed, ${preset.nice_skill_ids.length} nice`}
                  >
                    <span class="preset-opt-name">{preset.name}</span>
                    <span class="preset-opt-end">
                      <span class="preset-opt-count">
                        {preset.skill_ids.length}n / {preset.nice_skill_ids.length}
                      </span>
                      {#if activePreset.id === preset.id}
                        <Icon
                          name="check"
                          size={12}
                        />
                      {/if}
                    </span>
                  </button>
                {/each}
              {/if}

              {#if filteredLadderPresets.length > 0}
                <div class="preset-group-label">Generics</div>
                {#each filteredLadderPresets as preset (preset.id)}
                  <button
                    type="button"
                    class="preset-option"
                    class:is-active={activePreset.id === preset.id}
                    onclick={(e) => selectPreset(preset.id, e.currentTarget)}
                    title={`${preset.name}: ${preset.skill_ids.length} needed, ${preset.nice_skill_ids.length} nice`}
                  >
                    <span class="preset-opt-name">{preset.name}</span>
                    <span class="preset-opt-end">
                      <span class="preset-opt-count">
                        {preset.skill_ids.length}n / {preset.nice_skill_ids.length}
                      </span>
                      {#if activePreset.id === preset.id}
                        <Icon
                          name="check"
                          size={12}
                        />
                      {/if}
                    </span>
                  </button>
                {/each}
              {/if}

              {#if filteredUserPresets.length > 0}
                <div class="preset-group-label">Imported</div>
                {#each filteredUserPresets as preset (preset.id)}
                  <div class="preset-user-row">
                    <button
                      type="button"
                      class="preset-option"
                      class:is-active={activePreset.id === preset.id}
                      onclick={(e) => selectPreset(preset.id, e.currentTarget)}
                      title={`${preset.name}: ${preset.skill_ids.length} needed, ${preset.nice_skill_ids.length} nice`}
                    >
                      <span class="preset-opt-name">{preset.name}</span>
                      <span class="preset-opt-end">
                        <span class="preset-opt-count">
                          {preset.skill_ids.length}n / {preset.nice_skill_ids.length}
                        </span>
                        {#if activePreset.id === preset.id}
                          <Icon
                            name="check"
                            size={12}
                          />
                        {/if}
                      </span>
                    </button>
                    <IconButton
                      icon="trash"
                      size="sm"
                      label={`Delete ${preset.name}`}
                      onclick={() => deleteUserPreset(preset.id)}
                    />
                  </div>
                {/each}
              {/if}
            </div>

            <div class="preset-import-box">
              <div class="preset-import-row">
                <input
                  type="text"
                  class="preset-import-input"
                  placeholder="Paste UMAMOE1. code..."
                  aria-label="Paste UMAMOE1 preset code"
                  bind:value={importCodeInput}
                  onkeydown={(e) => {
                    if (e.key === 'Enter') handleImportPreset(e.currentTarget);
                  }}
                />
                <Button
                  variant="primary"
                  size="sm"
                  onclick={(e) => handleImportPreset(e.currentTarget)}
                >
                  Import
                </Button>
                {#if isPresetMode}
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="copy"
                    onclick={handleCopyActivePresetCode}
                  >
                    {copyFeedback ? 'Copied' : 'Copy'}
                  </Button>
                {/if}
              </div>
              {#if importError}
                <div class="preset-import-error">{importError}</div>
              {/if}
            </div>
          </div>
        </InspectPopover>
      </div>

      <div class="popover-anchor popover-anchor--filters">
        <InspectPopover
          label="Filter Blue and Pink sparks"
          align="end"
          onopenchange={(open) => {
            filtersPopoverOpen = open;
          }}
        >
          {#snippet trigger()}
            <span
              class="topbar-trigger"
              class:is-open={filtersPopoverOpen}
              class:is-active={explicitFilterCount > 0}
            >
              <Icon
                name="tune"
                size={12}
              />
              <span>
                {explicitFilterCount > 0 ? `Blue / Pink (${explicitFilterCount})` : 'Blue / Pink'}
              </span>
            </span>
          {/snippet}

          <div class="filters-popover">
            <div class="pop-head">
              <strong>Blue & Pink Targets</strong>
            </div>

            <div class="filters-section">
              <div class="filters-sec-head">
                <span>Blue Stat</span>
                <span>20% each</span>
              </div>
              <div class="filters-check-list">
                {#each odds.blueStatTiers as stat (stat.shortLabel)}
                  {@const statKey = CAREER_STAT_KEYS[stat.statIndex]}
                  <div class="filters-check-row">
                    <div class="filters-check-main">
                      {#if statKey}
                        <img
                          class="filters-stat-icon"
                          src={statIcon(statKey)}
                          alt=""
                          width="12"
                          height="12"
                          decoding="async"
                        />
                      {/if}
                      <Checkbox
                        id={`spark-filter-blue-${stat.statIndex}`}
                        checked={wantedBlueStats.has(stat.statIndex)}
                        label={`${stat.shortLabel} ${stat.value}`}
                        onchange={() => toggleBlueTarget(stat.statIndex)}
                      />
                    </div>
                    <span
                      class="filters-meta"
                      class:is-high={stat.threeStarPct >= 10}
                      class:is-low={stat.threeStarPct === 0}
                    >
                      {stat.threeStarPct}% 3★
                    </span>
                  </div>
                {/each}
              </div>
            </div>

            <div class="filters-section">
              <div class="filters-sec-head">
                <span>Pink Aptitude</span>
                <span>{formatSparkPct(odds.pinkPerAptPct)} each</span>
              </div>
              <div class="filters-pink-grid">
                {#each odds.eligiblePinkKeys as key (key)}
                  <Checkbox
                    id={`spark-filter-pink-${key}`}
                    checked={wantedPinkKeys.has(key)}
                    label={PINK_APTITUDE_LABELS[key]}
                    onchange={() => togglePinkTarget(key)}
                  />
                {/each}
              </div>
            </div>

            <div class="filters-foot">
              <span>Any 3★ Blue: {formatSparkPct(odds.any3StarBluePct)}</span>
              <Button
                variant="secondary"
                size="sm"
                disabled={explicitFilterCount === 0}
                onclick={clearBluePinkFilters}
              >
                Clear
              </Button>
            </div>
          </div>
        </InspectPopover>
      </div>
    </div>
  </header>

  <div
    class="verdict-strip"
    class:has-controls={!isPresetMode}
  >
    <div class="verdict-main">
      {#if comparison && odds.candidateRarity}
        <Badge tone={comparePickTone}>{comparePickLabel}</Badge>
        {#if odds.rerollsRemaining > 0}
          <Badge tone={effectiveShouldContinue ? 'warning' : 'accent'}>
            {effectiveShouldContinue ? 'Reroll again' : 'Keep here'}
          </Badge>
        {/if}
        <strong
          class="verdict-pct"
          class:is-reroll={effectiveShouldContinue}
          class:is-keep={!effectiveShouldContinue}
        >
          {#if odds.rerollsRemaining > 0}
            {formatSparkPct(headlineBeatOneRollPct)}
          {:else}
            {formatRollRarityPct(bestRarity.topPct, bestRarity.bottomPct)}
          {/if}
        </strong>
        <span class="verdict-text">
          {#if odds.rerollsRemaining > 1}
            {hasActiveNeededTargets ? 'more needed next roll' : 'better parent next roll'}
            ({formatSparkPct(headlineBeatRemainingPct)} in {odds.rerollsRemaining} left)
          {:else if odds.rerollsRemaining === 1}
            {hasActiveNeededTargets ? 'more needed in 1 left' : 'better parent in 1 left'}
          {:else}
            final ({signedStars(comparison.blueDeltaStars)} Blue, {signedStars(
              comparison.pinkDeltaStars
            )} Pink, {signedCount(comparison.whiteDeltaCount)} Whites)
          {/if}
        </span>
      {:else}
        <Badge tone={singleVerdictTone}>{singleVerdictLabel}</Badge>
        <strong class={`verdict-pct is-${singleVerdict}`}>
          {formatSparkPct(headlineBeatOneRollPct)}
        </strong>
        <span class="verdict-text">
          {#if odds.rerollsRemaining > 1}
            {hasActiveNeededTargets ? 'more needed next roll' : 'better parent next roll'}
            ({formatSparkPct(headlineBeatRemainingPct)} in {odds.rerollsRemaining} left)
          {:else}
            {hasActiveNeededTargets ? 'more needed on reroll' : 'better parent on reroll'}
          {/if}
        </span>
      {/if}
    </div>

    <div class="verdict-side">
      {#if isPresetMode}
        <span
          class="verdict-summary-pair"
          title={formatRollRarityTitle(bestRarity)}
        >
          <span class={`rarity-pill tier-${bestRarity.rarityTier}`}>
            {rollTierShortLabel(bestRarity.rarityTier)}
          </span>
          <strong class={`rarity-pct tier-${bestRarity.rarityTier}`}>
            {formatRollRarityPct(bestRarity.topPct, bestRarity.bottomPct)}
          </strong>
          <strong class:is-good={bestRollNeededHits > 0}>
            {bestRollNeededHits}/{totalPresetNeededCount} need
          </strong>
          <span class="verdict-sub">{bestRollNiceHits} nice</span>
        </span>
      {:else}
        <span
          class="verdict-summary-pair"
          title={formatRollRarityTitle(bestRarity)}
        >
          <span class={`rarity-pill tier-${bestRarity.rarityTier}`}>
            {rollTierShortLabel(bestRarity.rarityTier)}
          </span>
          <strong class={`rarity-pct tier-${bestRarity.rarityTier}`}>
            {formatRollRarityPct(bestRarity.topPct, bestRarity.bottomPct)}
          </strong>
          {#if bestRarity.topPct < 50}
            <span class="verdict-sub">{formatSparkOneInN(bestRarity.topPct)}</span>
          {/if}
          <span class="verdict-sub">
            {bestRarity.totalStars}★
            <span
              class:is-pos={starDeltaVsAvg > 0}
              class:is-neg={starDeltaVsAvg < 0}
            >
              ({formatSignedOneDec(starDeltaVsAvg)})
            </span>
          </span>
        </span>
        <SegmentedControl
          label="Spark scoring focus"
          compact
          options={NORMAL_FOCUS_OPTIONS}
          value={priority}
          onchange={(next) => selectNormalFocus(next as SparkPriorityMode)}
        />
      {/if}
    </div>
  </div>

  {#if explicitFilterCount > 0}
    <div class="active-filter-bar">
      <div class="active-filter-chips">
        {#each [...wantedBlueStats] as idx (`fb-${idx}`)}
          <span class="filter-chip-slot is-blue">
            <FilterChip
              label={`Blue: ${STAT_SHORT_LABELS[idx]}`}
              selected
              removable
              onclick={() => toggleBlueTarget(idx)}
              onremove={() => toggleBlueTarget(idx)}
            />
          </span>
        {/each}
        {#each [...wantedPinkKeys] as key (`fp-${key}`)}
          <span class="filter-chip-slot is-pink">
            <FilterChip
              label={`Pink: ${PINK_APTITUDE_LABELS[key]}`}
              selected
              removable
              onclick={() => togglePinkTarget(key)}
              onremove={() => togglePinkTarget(key)}
            />
          </span>
        {/each}
      </div>
      <Button
        variant="secondary"
        size="sm"
        onclick={clearBluePinkFilters}
      >
        Clear
      </Button>
    </div>
  {/if}

  {#if rollHistory.length > 1}
    <div class="rolls-bar">
      <div class="rolls-bar-left">
        <h3>
          {rollHistory.length > 2 && rollViewMode === 'top2'
            ? `Top 2 of ${rollHistory.length} Rolls`
            : `Rolls (${rollHistory.length})`}
        </h3>
        {#if inspectedRollEntry}
          <span class="rolls-bar-meta">
            Inspecting <strong>{inspectedRollEntry.label}</strong>
            {#if hiddenRollCount > 0}
              ({hiddenRollCount} lower hidden)
            {/if}
          </span>
        {/if}
      </div>
      <div class="rolls-bar-right">
        <span class="rolls-bar-hint">Click roll to inspect</span>
        {#if rollHistory.length > 2}
          <SegmentedControl
            label="Visible rolls"
            compact
            options={rollViewModeOptions}
            value={rollViewMode}
            onchange={(next) => {
              rollViewMode = next as 'top2' | 'all';
            }}
          />
        {/if}
      </div>
    </div>
  {/if}

  <div
    class="rolls-band"
    class:is-single={visibleRollHistory.length === 1}
    class:is-two={visibleRollHistory.length === 2}
    class:is-three={visibleRollHistory.length >= 3}
  >
    {#each visibleRollHistory as entry (entry.step)}
      {@const isBest = rollHistory.length > 1 && entry.step === bestHistoryStep}
      {@const isInspected = rollHistory.length > 1 && entry.step === inspectedRollEntry?.step}
      {@const sortedWhites = sortedRollWhites(entry.roll.whites)}
      <button
        type="button"
        class={`roll-col tier-${entry.rarity.rarityTier}`}
        class:is-best={isBest}
        class:is-inspected={isInspected}
        class:is-clickable={rollHistory.length > 1}
        aria-pressed={rollHistory.length > 1 ? isInspected : undefined}
        disabled={rollHistory.length <= 1}
        onclick={() => {
          if (rollHistory.length > 1) selectInspectedRoll(entry.step);
        }}
        title={rollHistory.length > 1
          ? `Click to inspect ${entry.label} below (${formatRollRarityTitle(entry.rarity)})`
          : formatRollRarityTitle(entry.rarity)}
      >
        <div class="roll-col-head">
          <div class="roll-col-title">
            <strong>{rollHistory.length === 1 ? 'Current Roll' : entry.label}</strong>
            {#if isBest}
              <Badge tone="success">Best</Badge>
            {/if}
            <span class={`rarity-pill tier-${entry.rarity.rarityTier}`}>
              {rollTierShortLabel(entry.rarity.rarityTier)}
            </span>
          </div>
          <span
            class="roll-col-metric"
            title={formatRollRarityTitle(entry.rarity)}
          >
            {#if isPresetMode && totalPresetNeededCount > 0}
              <span
                class="roll-need-count"
                class:is-good={entry.neededHits > 0}
              >
                {entry.neededHits}/{totalPresetNeededCount}
              </span>
            {/if}
            <span class={`rarity-pct tier-${entry.rarity.rarityTier}`}>
              {formatRollRarityPct(entry.rarity.topPct, entry.rarity.bottomPct)}
            </span>
            {#if rollHistory.length > 1}
              <span
                class="roll-inspect-pill"
                class:is-active={isInspected}
              >
                {isInspected ? 'Viewing' : 'View'}
              </span>
            {/if}
          </span>
        </div>

        <div
          class="roll-quality-track"
          title={formatRollRarityTitle(entry.rarity)}
          aria-hidden="true"
        >
          <span
            class={`roll-quality-fill tier-${entry.rarity.rarityTier}`}
            style:width={`${rollQualityBarPct(entry.rarity.topPct)}%`}
          ></span>
        </div>

        <div class="roll-col-body">
          <div class="roll-core-row">
            {#if entry.roll.blue}
              <SparkItem
                tone="blue"
                name={entry.roll.blue.name}
                level={entry.roll.blue.stars}
                compact
                matched={isBlueMatched(entry.roll.blue)}
                chance={entry.roll.blue.stars === 3
                  ? formatSparkPct(entry.rarity.blueTopPct)
                  : undefined}
                title={`${chipTitle(entry.roll.blue)} (${formatSparkPct(entry.rarity.blueTopPct)}, ${formatSparkRarityOdds(entry.rarity.blueTopPct, entry.rarity.blueBottomPct)})`}
              />
            {/if}
            {#if entry.roll.pink}
              <SparkItem
                tone="pink"
                name={entry.roll.pink.name}
                level={entry.roll.pink.stars}
                compact
                matched={isPinkMatched(entry.roll.pink)}
                chance={entry.roll.pink.stars === 3
                  ? formatSparkPct(entry.rarity.pinkTopPct)
                  : undefined}
                title={`${chipTitle(entry.roll.pink)} (${formatSparkPct(entry.rarity.pinkTopPct)}, ${formatSparkRarityOdds(entry.rarity.pinkTopPct, entry.rarity.pinkBottomPct)})`}
              />
            {/if}
            {#if entry.roll.green}
              <SparkItem
                tone="green"
                name={entry.roll.green.name}
                level={entry.roll.green.stars}
                compact
                title={chipTitle(entry.roll.green)}
              />
            {/if}
          </div>

          <div class="roll-whites-box">
            <div class="roll-whites-head">
              <span>
                Whites{#if !isPresetMode && bestTrackedFitPreset}
                  <span class="roll-whites-ref">({bestTrackedFitPreset.name})</span>
                {/if}
              </span>
              <strong>{entry.roll.whiteCount}W ({entry.roll.whiteStarTotal}★)</strong>
            </div>
            {#if sortedWhites.length > 0}
              <ul class="roll-whites-list">
                {#each sortedWhites as w (`${entry.step}-${w.id}`)}
                  {@const wBucket = bucketForRolledWhite(w)}
                  {@const wIcon = iconForRolledWhite(w)}
                  {@const wGold = w.whiteKind === 'skill' && isRolledWhiteGold(w)}
                  <li
                    class="roll-white-row"
                    class:is-needed={wBucket === 'needed'}
                    class:is-nice={wBucket === 'nice'}
                    class:is-avoid={wBucket === 'avoid'}
                    title={`${chipTitle(w)}${wBucket !== 'other' ? ` (${wBucket === 'needed' ? 'Needed' : wBucket === 'nice' ? 'Nice' : 'Avoid'}${!isPresetMode && bestTrackedFitPreset ? ` in ${bestTrackedFitPreset.name}` : ''})` : ''}`}
                  >
                    {#if w.whiteKind === 'skill' && wIcon}
                      <span class="rw-chip-wrap">
                        <SkillChip
                          name={w.name}
                          icon={wIcon}
                          rarity={wGold ? 'gold' : 'normal'}
                          variant="row"
                        />
                      </span>
                    {:else}
                      <span class="rw-ico">
                        {#if wIcon}
                          <img
                            src={wIcon}
                            alt=""
                            width="15"
                            height="15"
                            decoding="async"
                          />
                        {:else if w.whiteKind === 'race'}
                          <Icon
                            name="trophy"
                            size={11}
                          />
                        {:else}
                          <Icon
                            name="star"
                            size={10}
                          />
                        {/if}
                      </span>
                      <span class="rw-name">{w.name}</span>
                    {/if}
                    {#if wBucket === 'needed'}
                      <span class="rw-tier is-needed">Need</span>
                    {:else if wBucket === 'nice'}
                      <span class="rw-tier is-nice">Nice</span>
                    {:else if wBucket === 'avoid'}
                      <span class="rw-tier is-avoid">Avoid</span>
                    {/if}
                    <span
                      class="rw-stars"
                      class:is-three={w.stars === 3}
                      class:is-two={w.stars === 2}
                    >
                      {w.stars}★
                    </span>
                  </li>
                {/each}
              </ul>
            {:else}
              <div class="roll-whites-empty">No whites rolled</div>
            {/if}
          </div>
        </div>
      </button>
    {/each}
  </div>

  <div class="analytics-band">
    <div class="chart-pane">
      <div class="pane-head">
        <SegmentedControl
          label="Distribution chart metric"
          compact
          options={chartMetricOptions}
          value={effectiveChartMetric}
          onchange={(next) => {
            chartMetric = next as ChartMetric;
            hoveredBarIdx = null;
          }}
        />
        <span class="pane-head-meta">{chartAvgLabel}</span>
      </div>

      <div
        class="vbar-grid"
        class:is-sparse={activeBuckets.length <= 4}
        class:is-dense={activeBuckets.length > 9}
        role="group"
        aria-label="Spark reroll probability distribution"
        onmouseleave={() => (hoveredBarIdx = null)}
      >
        {#each activeBuckets as bucket, idx (bucket.label)}
          {@const barHeightPct = Math.max(5, Math.round((bucket.pct / maxBucketPct) * 100))}
          {@const isOrig = bucket.isOriginal}
          {@const isCand = Boolean(bucket.isCandidate)}
          {@const isBetter = bucket.count > activeChartBestVal}
          <button
            type="button"
            class="vbar-col"
            class:is-orig={isOrig && !isCand}
            class:is-cand={isCand}
            class:is-better={isBetter && !isOrig && !isCand}
            class:is-hovered={hoveredBarIdx === idx}
            onmouseenter={() => (hoveredBarIdx = idx)}
            onfocus={() => (hoveredBarIdx = idx)}
            title={`${bucket.label}: ${formatSparkPct(bucket.pct)} exact, ${formatSparkPct(bucket.cumAtLeastPct)} for ${bucket.count}+`}
          >
            <span class="vbar-pct vbar-pct--full">{formatSparkPct(bucket.pct)}</span>
            {#if activeBuckets.length > 9}
              <span class="vbar-pct vbar-pct--compact">{formatCompactBarPct(bucket.pct)}</span>
            {/if}
            <span class="vbar-track">
              <span
                class="vbar-fill"
                style:height={`${barHeightPct}%`}
              ></span>
            </span>
            <span
              class="vbar-num"
              class:is-orig-mark={isOrig && !isCand}
              class:is-cand-mark={isCand}
            >
              {bucket.label}
            </span>
            <span class="vbar-tag">
              {#if isOrig && isCand}
                both
              {:else if isCand}
                new
              {:else if isOrig}
                {comparison ? (odds.rerollsUsed > 1 ? 'kept' : 'orig') : 'now'}
              {/if}
            </span>
          </button>
        {/each}
      </div>

      <div class="pane-foot">
        <span class="pane-foot-text">{chartFooterReadout}</span>
        <div class="vbar-legend">
          <span class="legend-item">
            <span
              class="legend-dot legend-dot--better"
              aria-hidden="true"
            ></span>
            <span>Better</span>
          </span>
          <span class="legend-item">
            <span
              class="legend-dot legend-dot--orig"
              aria-hidden="true"
            ></span>
            <span>{comparison ? (odds.rerollsUsed > 1 ? 'Kept' : 'Orig') : 'Now'}</span>
          </span>
          {#if comparison}
            <span class="legend-item">
              <span
                class="legend-dot legend-dot--cand"
                aria-hidden="true"
              ></span>
              <span>New</span>
            </span>
          {/if}
        </div>
      </div>
    </div>

    <div class="pools-pane">
      <div class="pane-head">
        <h3>Spark Pools</h3>
        <div
          class="pool-star-key"
          aria-hidden="true"
        >
          <span class="spk-item">
            <span class="spk-dot spk-dot--1"></span>
            1★
          </span>
          <span class="spk-item">
            <span class="spk-dot spk-dot--2"></span>
            2★
          </span>
          <span class="spk-item">
            <span class="spk-dot spk-dot--3"></span>
            3★
          </span>
        </div>
      </div>

      <div class="pool-row">
        <div class="pool-top">
          <div class="pool-top-main">
            <span class="pool-cat is-blue">Blue</span>
            {#if inspectedRoll.blue}
              <SparkItem
                tone="blue"
                name={inspectedRoll.blue.name}
                level={inspectedRoll.blue.stars}
                compact
                matched={isBlueMatched(inspectedRoll.blue)}
                title={chipTitle(inspectedRoll.blue)}
              />
            {:else}
              <span class="pool-none">-</span>
            {/if}
          </div>
          <span class="pool-odd">
            {wantedBlueStats.size > 0 ? 'Target 3★' : '3★'}
            <strong>{formatSparkPct(effective3StarBluePct)}</strong>
            {#if odds.rerollsRemaining > 1}
              ({formatSparkPct(remaining3StarBluePct)} in {odds.rerollsRemaining})
            {:else if effective3StarBluePct > 0 && effective3StarBluePct < 50}
              ({formatSparkOneInN(effective3StarBluePct)})
            {/if}
          </span>
        </div>

        <div class="pool-bar-stack">
          <div
            class="star-bar"
            role="img"
            aria-label={`Blue star odds: 1 star ${formatSparkPct(odds.blueStarPoolPct[0])}, 2 star ${formatSparkPct(odds.blueStarPoolPct[1])}, 3 star ${formatSparkPct(odds.blueStarPoolPct[2])}`}
          >
            <span
              class="star-seg star-seg--1"
              style:width={`${odds.blueStarPoolPct[0]}%`}
            ></span>
            <span
              class="star-seg star-seg--2"
              style:width={`${odds.blueStarPoolPct[1]}%`}
            ></span>
            <span
              class="star-seg star-seg--3"
              style:width={`${odds.blueStarPoolPct[2]}%`}
            ></span>
          </div>
          <div class="pool-star-nums">
            <span>
              1★ <strong>{formatSparkPct(odds.blueStarPoolPct[0])}</strong>
            </span>
            <span class="pn-2">
              2★ <strong>{formatSparkPct(odds.blueStarPoolPct[1])}</strong>
            </span>
            <span class="pn-3">
              3★ <strong>{formatSparkPct(odds.blueStarPoolPct[2])}</strong>
            </span>
          </div>
        </div>

        <div class="blue-stat-grid">
          {#each odds.blueStatTiers as stat (stat.shortLabel)}
            {@const statKey = CAREER_STAT_KEYS[stat.statIndex]}
            {@const isRolledStat = inspectedRoll.blue?.statIndex === stat.statIndex}
            <button
              type="button"
              class="stat-cell-btn"
              class:is-active={wantedBlueStats.has(stat.statIndex)}
              class:is-rolled={isRolledStat}
              onclick={() => toggleBlueTarget(stat.statIndex)}
              title={`Click to target ${stat.shortLabel} (${stat.value}, ${stat.threeStarPct}% for 3★)${isRolledStat ? ', currently rolled' : ''}`}
            >
              <span class="stat-cell-top">
                {#if statKey}
                  <img
                    src={statIcon(statKey)}
                    alt=""
                    width="11"
                    height="11"
                    decoding="async"
                  />
                {/if}
                <span>{stat.shortLabel}</span>
              </span>
              <strong
                class:is-high={stat.threeStarPct >= 10}
                class:is-zero={stat.threeStarPct === 0}
              >
                {stat.threeStarPct}%
              </strong>
            </button>
          {/each}
        </div>
      </div>

      <div class="pool-row">
        <div class="pool-top">
          <div class="pool-top-main">
            <span class="pool-cat is-pink">Pink</span>
            {#if inspectedRoll.pink}
              <SparkItem
                tone="pink"
                name={inspectedRoll.pink.name}
                level={inspectedRoll.pink.stars}
                compact
                matched={isPinkMatched(inspectedRoll.pink)}
                title={chipTitle(inspectedRoll.pink)}
              />
            {:else}
              <span class="pool-none">-</span>
            {/if}
          </div>
          <span class="pool-odd">
            {#if wantedPinkKeys.size > 0}
              Target <strong>{formatSparkPct(odds.targetPinkHitPct)}</strong>
            {:else}
              {odds.eligiblePinkKeys.length} A/S ({formatSparkPct(odds.pinkPerAptPct)} ea)
            {/if}
          </span>
        </div>

        <div class="pool-bar-stack">
          <div
            class="star-bar"
            role="img"
            aria-label={`Pink star odds: 1 star ${formatSparkPct(odds.rankStarPoolPct[0])}, 2 star ${formatSparkPct(odds.rankStarPoolPct[1])}, 3 star ${formatSparkPct(odds.rankStarPoolPct[2])}`}
          >
            <span
              class="star-seg star-seg--1"
              style:width={`${odds.rankStarPoolPct[0]}%`}
            ></span>
            <span
              class="star-seg star-seg--2"
              style:width={`${odds.rankStarPoolPct[1]}%`}
            ></span>
            <span
              class="star-seg star-seg--3"
              style:width={`${odds.rankStarPoolPct[2]}%`}
            ></span>
          </div>
          <div class="pool-star-nums">
            <span>
              1★ <strong>{formatSparkPct(odds.rankStarPoolPct[0])}</strong>
            </span>
            <span class="pn-2">
              2★ <strong>{formatSparkPct(odds.rankStarPoolPct[1])}</strong>
            </span>
            <span class="pn-3">
              3★ <strong>{formatSparkPct(odds.rankStarPoolPct[2])}</strong>
            </span>
          </div>
        </div>

        <div class="pink-apt-grid">
          {#each odds.eligiblePinkKeys as key (key)}
            {@const isRolledApt = inspectedRoll.pink?.aptitudeKey === key}
            <button
              type="button"
              class="apt-cell-btn"
              class:is-active={wantedPinkKeys.has(key)}
              class:is-rolled={isRolledApt}
              onclick={() => togglePinkTarget(key)}
              title={`Click to target ${PINK_APTITUDE_LABELS[key]} (${formatSparkPct(odds.pinkPerAptPct)})${isRolledApt ? ', currently rolled' : ''}`}
            >
              <span>{PINK_APTITUDE_LABELS[key]}</span>
            </button>
          {/each}
        </div>
      </div>

      <div class="pane-foot">
        <span class="pane-foot-text">
          {wantedPinkKeys.size > 0 ? '3★ Blue + Target Pink' : '3★ Blue + 2★+ Pink'}:
          <strong>{formatSparkPct(blue3PlusPink2PlusPct)}</strong>
          {#if odds.rerollsRemaining > 1}
            ({formatSparkPct(remainingComboPct)} in {odds.rerollsRemaining})
          {:else if blue3PlusPink2PlusPct > 0 && blue3PlusPink2PlusPct < 50}
            ({formatSparkOneInN(blue3PlusPink2PlusPct)})
          {/if}
        </span>
        {#if dirtPinkHit}
          <span class="foot-tag is-good">Dirt Pink hit</span>
        {:else if dirtEligible && isPresetMode}
          <span class="foot-tag">Dirt {formatSparkPct(odds.pinkPerAptPct)}</span>
        {:else if quietNote}
          <span
            class="foot-note-pill"
            class:is-warn={quietNote.tone === 'warn'}
            title={quietNote.text}
          >
            <Icon
              name={quietNote.tone === 'warn' ? 'warning' : 'star'}
              size={11}
            />
            <span>{quietNote.tone === 'warn' ? '+ half rate' : 'Tachyon upgrade'}</span>
          </span>
        {/if}
      </div>
    </div>
  </div>

  <div class="usefulness-band">
    <div class="usefulness-pane usefulness-pane--hits">
      <div class="pane-head">
        <SegmentedControl
          label="White sparks breakdown"
          compact
          options={whiteTabOptions}
          value={effectiveWhiteTab}
          onchange={(next) => (whiteListTab = next as WhiteListTab)}
        />
        <span class="pane-head-meta hits-head-meta">
          {#if isPresetMode}
            {effectiveWhiteTab === 'hits' ? 'Roll %' : 'Click to swap'}
          {:else}
            {inspectedRoll.whiteCount}W ({inspectedRoll.whiteStarTotal}★)
          {/if}
        </span>
      </div>

      {#if isPresetMode}
        <div class="hits-list-body">
          {#if effectiveWhiteTab === 'hits'}
            {#if hitPresetRows.length > 0 || hitScenarioRows.length > 0 || hitAvoidRows.length > 0}
              {#each hitPresetRows as row (row.id)}
                <button
                  type="button"
                  class="skill-row"
                  class:is-hit={row.bucket === 'needed'}
                  class:is-hit-nice={row.bucket === 'nice'}
                  title={row.bucket === 'needed'
                    ? `Move ${row.name} to Nice`
                    : `Promote ${row.name} to Needed`}
                  onclick={() => cycleRowBucket(row)}
                >
                  {#if row.icon}
                    <span class="skill-chip-wrap">
                      <SkillChip
                        name={row.name}
                        icon={row.icon}
                        rarity={row.isGoldSource ? 'gold' : 'normal'}
                        variant="row"
                      />
                    </span>
                  {:else}
                    <span class="skill-ico">
                      <Icon
                        name="star"
                        size={11}
                      />
                    </span>
                    <span class="skill-name">{row.name}</span>
                  {/if}
                  <span
                    class="rw-tier"
                    class:is-needed={row.bucket === 'needed'}
                    class:is-nice={row.bucket === 'nice'}
                  >
                    {row.bucket === 'needed' ? 'Need' : 'Nice'}
                  </span>
                  {#if row.isGoldSource}
                    <span class="skill-tag is-gold">Gold</span>
                  {/if}
                  <span class="skill-end">
                    <span class="skill-hit">
                      <Icon
                        name="check"
                        size={10}
                      />
                      <span>{row.rolledStars}★</span>
                    </span>
                    <span
                      class="skill-pct"
                      class:is-high={row.procPct >= 40}
                    >
                      {row.procPct}%
                    </span>
                  </span>
                </button>
              {/each}
              {#each hitScenarioRows as sRow (sRow.sparkBase)}
                <div class="skill-row is-static is-hit">
                  <span class="skill-ico">
                    {#if sRow.icon}
                      <img
                        src={sRow.icon}
                        alt=""
                        width="16"
                        height="16"
                        decoding="async"
                      />
                    {:else}
                      <Icon
                        name="star"
                        size={11}
                      />
                    {/if}
                  </span>
                  <span class="skill-name">{sRow.name}</span>
                  <span class="skill-tag">Scen</span>
                  <span class="skill-end">
                    <span class="skill-hit">
                      <Icon
                        name="check"
                        size={10}
                      />
                      <span>{sRow.rolledStars}★</span>
                    </span>
                    <span class="skill-pct">{sRow.procPct}%</span>
                  </span>
                </div>
              {/each}
              {#each hitAvoidRows as row (row.id)}
                <div class="skill-row is-static is-hit-avoid">
                  <span class="skill-ico">
                    {#if row.icon}
                      <img
                        src={row.icon}
                        alt=""
                        width="16"
                        height="16"
                        decoding="async"
                      />
                    {:else}
                      <Icon
                        name="minus"
                        size={11}
                      />
                    {/if}
                  </span>
                  <span class="skill-name">{row.name}</span>
                  <span class="rw-tier is-avoid">Avoid</span>
                  <span class="skill-end">
                    <span class="skill-avoid-hit">{row.rolledStars}★ rolled</span>
                  </span>
                </div>
              {/each}
            {:else}
              <div class="sub-empty">No list skills hit on this roll</div>
            {/if}
          {:else if effectiveWhiteTab === 'missed'}
            {#if missedLearnedPresetRows.length > 0}
              <div class="sub-bar">
                <span>Learned, Missed ({missedLearnedPresetRows.length})</span>
                <span>Roll %</span>
              </div>
              {#each missedLearnedPresetRows as row (row.id)}
                {@render skillRowItem(
                  row,
                  row.bucket === 'needed'
                    ? `Move ${row.name} to Nice`
                    : `Promote ${row.name} to Needed`
                )}
              {/each}
            {/if}
            {#if unlearnedPresetRows.length > 0}
              <div class="sub-bar">
                <span>Not Learned in Run ({unlearnedPresetRows.length})</span>
                <span>List</span>
              </div>
              {#each unlearnedPresetRows as row (row.id)}
                {@render skillRowItem(row, `${row.name} was not learned`)}
              {/each}
            {/if}
            {#if missedLearnedPresetRows.length === 0 && unlearnedPresetRows.length === 0}
              <div class="sub-empty">Every skill on this list hit on this roll</div>
            {/if}
          {:else if presetSkillBuckets.other.length > 0}
            <div class="sub-bar">
              <span>Outside {activePreset.name} ({presetSkillBuckets.other.length})</span>
              <span>Click to mark Needed</span>
            </div>
            {#each presetSkillBuckets.other as row (row.id)}
              {@render skillRowItem(row, `Promote ${row.name} to Needed`)}
            {/each}
          {:else}
            <div class="sub-empty">No other learned skills or G1 races</div>
          {/if}
        </div>
      {:else}
        {@const generalList =
          effectiveWhiteTab === 'hits' ? generalHitCandidates : generalMissedCandidates}
        <div class="hits-list-body">
          {#if generalList.length > 0}
            {#each generalList as cand (`gen-${cand.key}`)}
              {@const hitStars = candidateHitStars(cand)}
              {@const candIcon = iconForSparkCandidate(cand, skillsCatalog)}
              {@const gBucket = bucketForGeneralCandidate(cand)}
              <div
                class="skill-row is-static"
                class:is-hit={hitStars > 0 && gBucket !== 'nice' && gBucket !== 'avoid'}
                class:is-hit-nice={hitStars > 0 && gBucket === 'nice'}
                class:is-hit-avoid={hitStars > 0 && gBucket === 'avoid'}
              >
                {#if cand.kind === 'skill' && candIcon}
                  <span class="skill-chip-wrap">
                    <SkillChip
                      name={cand.name}
                      icon={candIcon}
                      rarity={cand.isGoldSource ? 'gold' : 'normal'}
                      variant="row"
                    />
                  </span>
                {:else}
                  <span class="skill-ico">
                    {#if candIcon}
                      <img
                        src={candIcon}
                        alt=""
                        width="16"
                        height="16"
                        decoding="async"
                      />
                    {:else if cand.kind === 'race'}
                      <Icon
                        name="trophy"
                        size={11}
                      />
                    {:else}
                      <Icon
                        name="star"
                        size={11}
                      />
                    {/if}
                  </span>
                  <span class="skill-name">{cand.name}</span>
                {/if}
                {#if gBucket === 'needed'}
                  <span class="rw-tier is-needed">Need</span>
                {:else if gBucket === 'nice'}
                  <span class="rw-tier is-nice">Nice</span>
                {:else if gBucket === 'avoid'}
                  <span class="rw-tier is-avoid">Avoid</span>
                {/if}
                {#if cand.isGoldSource}
                  <span class="skill-tag is-gold">Gold</span>
                {:else if cand.kind === 'scenario'}
                  <span class="skill-tag">Scen</span>
                {:else if cand.kind === 'race'}
                  <span class="skill-tag">G1</span>
                {/if}
                <span class="skill-end">
                  {#if hitStars > 0}
                    <span class="skill-hit">
                      <Icon
                        name="check"
                        size={10}
                      />
                      <span>{hitStars}★</span>
                    </span>
                  {/if}
                  <span
                    class="skill-pct"
                    class:is-high={cand.procPct >= 40}
                  >
                    {cand.procPct}%
                  </span>
                </span>
              </div>
            {/each}
          {:else}
            <div class="sub-empty">
              {effectiveWhiteTab === 'hits' ? 'No white sparks rolled' : 'All eligible whites hit'}
            </div>
          {/if}
        </div>
      {/if}
    </div>

    <div class="usefulness-pane usefulness-pane--fit">
      <div class="pane-head">
        <h3>Your Skill Lists</h3>
        <div class="fit-head-actions">
          <div class="popover-anchor popover-anchor--compare">
            <InspectPopover
              label="Choose skill lists to compare"
              align="end"
              onopenchange={(open) => {
                comparePopoverOpen = open;
              }}
            >
              {#snippet trigger()}
                <span
                  class="mini-trigger mini-trigger--icon"
                  class:is-open={comparePopoverOpen}
                  title="Choose tracked skill lists"
                >
                  <Icon
                    name="tune"
                    size={12}
                  />
                </span>
              {/snippet}

              <div class="compare-popover">
                <div class="pop-head">
                  <strong>Compare Lists</strong>
                  <span>Check which lists to evaluate on every roll</span>
                </div>
                <div class="compare-check-list">
                  {#each allComparablePresets as preset (preset.id)}
                    <Checkbox
                      id={`spark-compare-${preset.id}`}
                      checked={selectedComparedIdSet.has(preset.id)}
                      label={preset.name}
                      onchange={() => toggleComparedPreset(preset.id)}
                    />
                  {/each}
                </div>
              </div>
            </InspectPopover>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon="expand"
            onclick={() => (listsDialogOpen = true)}
          >
            All ({crossPresetFits.length})
          </Button>
        </div>
      </div>

      <div class="fit-list-body">
        {#each visibleCrossPresetFits as fit, idx (fit.preset.id)}
          {@const isActiveList = fit.preset.id === activePreset.id}
          {@const isBestFit = idx === 0 && fit.usefulHits > 0}
          {@const barPct = Math.round((fit.usefulHits / maxCrossUsefulHits) * 100)}
          {@const hitSummary = [...fit.hitNeededNames, ...fit.hitNiceNames].join(', ')}
          <button
            type="button"
            class="fit-row-compact"
            class:is-active={isActiveList}
            class:is-useful={fit.usefulHits > 0}
            onclick={() => selectPreset(fit.preset.id)}
            title={hitSummary
              ? `${fit.preset.name} hits: ${hitSummary}`
              : `No hits for ${fit.preset.name}`}
          >
            <span class="fit-name-wrap">
              <strong class="fit-name">{fit.preset.name}</strong>
              {#if isActiveList}
                <span class="fit-tag is-active">Active</span>
              {:else if isBestFit}
                <span class="fit-tag is-best">Best</span>
              {/if}
            </span>
            <span class="fit-compact-end">
              <strong
                class="fit-need-count"
                class:is-hit={fit.neededHits > 0}
              >
                {fit.neededHits}/{fit.neededTotal}
              </strong>
              <span
                class="fit-nice-count"
                class:is-hit={fit.niceHits > 0}
              >
                {fit.niceHits} nice
              </span>
              <span
                class="fit-bar-track"
                aria-hidden="true"
              >
                <span
                  class="fit-bar-fill"
                  class:is-strong={fit.neededHits >= 2 || fit.usefulHits >= 4}
                  style:width={`${fit.usefulHits > 0 ? Math.max(14, barPct) : 0}%`}
                ></span>
              </span>
            </span>
          </button>
        {/each}

        {#if crossPresetFits.length > INLINE_LIST_LIMIT}
          <button
            type="button"
            class="fit-more-btn"
            onclick={() => (listsDialogOpen = true)}
          >
            <Icon
              name="expand"
              size={11}
            />
            <span>Show all {crossPresetFits.length} lists and hit skills</span>
          </button>
        {/if}
      </div>
    </div>
  </div>

  <Dialog
    bind:open={listsDialogOpen}
    title="Fit Across Skill Lists"
    icon="cards"
    maxWidth="500px"
    maxHeight="76dvh"
    contentPadding="10px 12px"
    mobileContentPadding="8px 10px"
    compact
  >
    <div class="lists-dialog-body">
      <div class="lists-dialog-filter">
        <div class="lists-dialog-filter-head">
          <span class="lists-dialog-filter-label">
            Tracked ({comparedPresetsList.length}/{allComparablePresets.length})
          </span>
          <div class="lists-dialog-filter-tools">
            <div class="preset-search-wrap preset-search-wrap--dialog">
              <Icon
                name="search"
                size={11}
              />
              <input
                type="text"
                class="preset-search-input"
                placeholder="Filter lists or skills..."
                aria-label="Filter lists or hit skills"
                bind:value={listsDialogQuery}
              />
              {#if listsDialogQuery}
                <button
                  type="button"
                  class="preset-search-clear"
                  aria-label="Clear filter"
                  onclick={() => (listsDialogQuery = '')}
                >
                  <Icon
                    name="close"
                    size={10}
                  />
                </button>
              {/if}
            </div>
            <Button
              variant="secondary"
              size="sm"
              onclick={selectAllComparedPresets}
            >
              All
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onclick={selectOnlyBestComparedPresets}
            >
              Top hits
            </Button>
          </div>
        </div>
        <div class="lists-dialog-chips">
          {#each allComparablePresets as preset (preset.id)}
            <FilterChip
              label={preset.name}
              selected={selectedComparedIdSet.has(preset.id)}
              onclick={() => toggleComparedPreset(preset.id)}
            />
          {/each}
        </div>
      </div>

      <div class="lists-dialog-rows">
        {#if filteredDialogCrossPresetFits.length === 0}
          <div class="sub-empty">No matching lists or hit skills.</div>
        {/if}
        {#each filteredDialogCrossPresetFits as fit, idx (fit.preset.id)}
          {@const isActiveList = fit.preset.id === activePreset.id}
          {@const isBestFit = idx === 0 && !listsDialogQuery && fit.usefulHits > 0}
          {@const barPct = Math.round((fit.usefulHits / maxCrossUsefulHits) * 100)}
          <div
            class="dialog-fit-row"
            class:is-active={isActiveList}
            class:is-useful={fit.usefulHits > 0}
          >
            <div class="dialog-fit-top">
              <div class="fit-name-wrap">
                <strong class="fit-name">{fit.preset.name}</strong>
                {#if isActiveList}
                  <span class="fit-tag is-active">Active</span>
                {:else if isBestFit}
                  <span class="fit-tag is-best">Best</span>
                {/if}
              </div>
              <div class="dialog-fit-end">
                <span class="fit-counts">
                  <strong
                    class="fit-need-count"
                    class:is-hit={fit.neededHits > 0}
                  >
                    {fit.neededHits}/{fit.neededTotal}
                  </strong>
                  <span
                    class="fit-nice-count"
                    class:is-hit={fit.niceHits > 0}
                  >
                    {fit.niceHits} nice
                  </span>
                  {#if fit.avoidHits > 0}
                    <span class="fit-avoid-count">{fit.avoidHits} avoid</span>
                  {/if}
                </span>
                <span
                  class="fit-bar-track"
                  aria-hidden="true"
                >
                  <span
                    class="fit-bar-fill"
                    class:is-strong={fit.neededHits >= 2 || fit.usefulHits >= 4}
                    style:width={`${fit.usefulHits > 0 ? Math.max(12, barPct) : 0}%`}
                  ></span>
                </span>
                <Button
                  variant={isActiveList ? 'primary' : 'secondary'}
                  size="sm"
                  onclick={() => {
                    selectPreset(fit.preset.id);
                    listsDialogOpen = false;
                  }}
                >
                  {isActiveList ? 'Active' : 'Use'}
                </Button>
              </div>
            </div>

            {#if fit.hitNeededNames.length > 0 || fit.hitNiceNames.length > 0}
              <div class="dialog-fit-hits">
                {#each fit.hitNeededNames as skillName (`need-${fit.preset.id}-${skillName}`)}
                  <span class="dialog-hit-chip is-needed">{skillName}</span>
                {/each}
                {#each fit.hitNiceNames as skillName (`nice-${fit.preset.id}-${skillName}`)}
                  <span class="dialog-hit-chip is-nice">{skillName}</span>
                {/each}
              </div>
            {:else}
              <div class="dialog-fit-hits">
                <span class="dialog-hit-empty">No hits on this roll</span>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    </div>

    {#snippet actions()}
      <Button
        variant="primary"
        size="sm"
        onclick={() => (listsDialogOpen = false)}
      >
        Done
      </Button>
    {/snippet}
  </Dialog>
</section>

<style>
  @import './career-spark-reroll-card.css';
</style>
