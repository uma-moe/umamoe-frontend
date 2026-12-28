<script lang="ts">
  import { skillTier, targetTierLabel } from '@/lib/game-data/skills/skill-priorities';
  import { onMount, untrack } from 'svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import FilterChip from '@/components/filters/FilterChip.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import SparkRollTable, {
    type SkillBucketKind,
    type SparkTargetRow
  } from './SparkRollTable.svelte';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import LoopPresetPicker from './LoopPresetPicker.svelte';
  import { CAREER_STAT_KEYS } from '@/components/game/career-types';
  import { scenarioLogo, statIcon } from '@/lib/game-assets/art-links';
  import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { normalizeLoopSkillName } from '@/lib/lineage/loop/loop-skills-data';
  import type { LiveCareerFactorsPayload } from '@/pages/companion/companion-live-state';
  import type { MasterFactorEntry } from '@/pages/companion/career/local-master';
  import {
    compareFactorRolls,
    compareTargetHits,
    computeSparkRerollOdds,
    formatSparkOneInN,
    formatSparkPct,
    formatSparkRarityOdds,
    loadStoredSparkTargets,
    PINK_APTITUDE_LABELS,
    saveStoredSparkTargets,
    SPARK_TARGETS_STORAGE_KEY,
    SPARK_TARGETS_UPDATED_EVENT,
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
    type SparkWhiteCountBucket
  } from '@/pages/companion/career/career-sparks';
  import {
    ACTIVE_SPARK_PRESET_STORAGE_KEY,
    ACTIVE_SPARK_PRESET_UPDATED_EVENT,
    createDummySparkPresetProvider,
    deriveWhiteTargetsFromPreset,
    evaluateRollAcrossPresets,
    GENERAL_SPARK_PRESET,
    iconForSparkCandidate,
    matchPresetSkillToCandidate,
    resolvePresetSkillMeta,
    SCENARIO_SPARK_BASE_BY_ID,
    SPARK_PRESETS_STORAGE_KEY,
    USER_SPARK_PRESETS_UPDATED_EVENT,
    mergeSparkPresets,
    type PresetRollFitSummary,
    type SparkPresetProvider,
    type SparkSkillPreset
  } from '@/pages/companion/career/spark-presets';

  interface Props {
    factors: LiveCareerFactorsPayload;
    characters?: ReadonlyMap<number, { name: string }>;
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

  type ChartMetric = 'targets' | 'whiteStars' | 'whiteCount';

  interface ObservedRollEntry {
    step: number;
    label: string;
    factorIds: readonly number[];
    roll: DecodedSparkRoll;
    rarity: SparkRollRarityMetrics;
    targetHits: number;
  }

  let {
    factors,
    characters,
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
  let priority = $state<SparkPriorityMode>(initialStored.priority);
  let wantedBlueStats = $state.raw<Set<number>>(new Set(initialStored.wantedBlueStats));
  let wantedPinkKeys = $state.raw<Set<PinkAptitudeKey>>(new Set(initialStored.wantedPinkKeys));
  let customNeededKeys = $state.raw<Set<string>>(new Set());
  let customNiceKeys = $state.raw<Set<string>>(new Set());
  let customAvoidKeys = $state.raw<Set<string>>(new Set());
  let customRemovedKeys = $state.raw<Set<string>>(new Set());
  let filtersPopoverOpen = $state(false);
  let chartMetric = $state<ChartMetric>('targets');
  let hoveredBarIdx = $state<number | null>(null);
  let rollHistory = $state.raw<ObservedRollEntry[]>([]);
  let selectedRollStep = $state<number | null>(null);
  let rollViewMode = $state<'current' | 'all'>('current');
  let historyRunKey = '';
  let selfUpdatingTargets = false;

  onMount(() => {
    const syncStoredTargets = (): void => {
      if (selfUpdatingTargets) return;
      const stored = loadStoredSparkTargets();
      priority = stored.priority;
      wantedBlueStats = new Set(stored.wantedBlueStats);
      wantedPinkKeys = new Set(stored.wantedPinkKeys);
    };
    const handleActiveSync = (): void => {
      const next = presetProvider.loadActivePresetId();
      if (next !== activePresetId) {
        activePresetId = next;
        customNeededKeys = new Set();
        customNiceKeys = new Set();
        customAvoidKeys = new Set();
        customRemovedKeys = new Set();
        hoveredBarIdx = null;
      }
    };
    const handleUsersSync = (): void => {
      userPresets = presetProvider.loadUserPresets();
    };
    const handleStorage = (event: StorageEvent): void => {
      if (event.key === SPARK_TARGETS_STORAGE_KEY || event.key === null) {
        syncStoredTargets();
      }
      if (event.key === ACTIVE_SPARK_PRESET_STORAGE_KEY || event.key === null) {
        handleActiveSync();
      }
      if (event.key === SPARK_PRESETS_STORAGE_KEY || event.key === null) {
        handleUsersSync();
      }
    };
    window.addEventListener(SPARK_TARGETS_UPDATED_EVENT, syncStoredTargets);
    window.addEventListener(ACTIVE_SPARK_PRESET_UPDATED_EVENT, handleActiveSync);
    window.addEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, handleUsersSync);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(SPARK_TARGETS_UPDATED_EVENT, syncStoredTargets);
      window.removeEventListener(ACTIVE_SPARK_PRESET_UPDATED_EVENT, handleActiveSync);
      window.removeEventListener(USER_SPARK_PRESETS_UPDATED_EVENT, handleUsersSync);
      window.removeEventListener('storage', handleStorage);
    };
  });

  const allPresets = $derived<SparkSkillPreset[]>(mergeSparkPresets(builtInPresets, userPresets));
  const builtInIdSet = $derived(new Set(builtInPresets.map((p) => p.id)));
  const effectiveBuiltInPresets = $derived(allPresets.filter((p) => builtInIdSet.has(p.id)));
  const customUserPresets = $derived(allPresets.filter((p) => !builtInIdSet.has(p.id)));

  const activePreset = $derived<SparkSkillPreset>(
    allPresets.find((p) => p.id === activePresetId) ??
      builtInPresets.find((p) => p.id === 'loop-pace') ??
      GENERAL_SPARK_PRESET
  );

  // Without learned skills only the scenario spark is a candidate, so every roll would look rare.
  // Empty win_saddle_ids is valid because a run can have no G1 wins.
  const hasOddsData = $derived(factors.skill_ids.length > 0);

  const isPresetMode = $derived(activePreset.group !== 'general');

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

  const hasCustomTargets = $derived(customNeededKeys.size > 0 || customNiceKeys.size > 0);
  const whiteTargets = $derived.by(() => {
    const wanted = new Set<string>();
    const good = new Set<string>();

    if (isPresetMode) {
      const fromPreset = deriveWhiteTargetsFromPreset({
        preset: activePreset,
        scenarioId: factors.scenario_id,
        candidates: preOdds.whiteCandidates,
        skillsCatalog
      });

      for (const key of fromPreset.wantedWhiteKeys) {
        if (customRemovedKeys.has(key) || customAvoidKeys.has(key)) continue;

        wanted.add(key);
        if (fromPreset.goodWhiteKeys.has(key)) good.add(key);
      }
    }

    for (const key of customNeededKeys) {
      wanted.add(key);
      good.delete(key);
    }

    for (const key of customNiceKeys) {
      wanted.add(key);
      good.add(key);
    }

    return { wanted, good };
  });
  const effectiveWantedWhiteKeys = $derived(whiteTargets.wanted);

  const effectiveTargets = $derived<SparkRerollTargets>({
    priority: isPresetMode ? 'whites' : priority,
    loopRole: 'none',
    wantedBlueStats,
    wantedPinkKeys,
    wantedWhiteKeys: effectiveWantedWhiteKeys,
    goodWhiteKeys: whiteTargets.good
  });

  const odds = $derived(
    effectiveWantedWhiteKeys.size === 0
      ? preOdds
      : computeSparkRerollOdds({
          factors,
          targets: effectiveTargets,
          preferTargetCount: true,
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

  const bestRarity = $derived(
    odds.bestRollSource === 'candidate' && odds.candidateRarity
      ? odds.candidateRarity
      : odds.currentRarity
  );

  $effect(() => {
    const runKey = `${factors.trained_chara_id}:${factors.card_id}:${isSample ? 'sample' : 'live'}`;
    const step = odds.rerollsUsed;
    const origStep = comparison ? Math.max(0, step - 1) : step;
    const origEntry: ObservedRollEntry = {
      step: origStep,
      label: origStep === 0 ? 'Original' : `Reroll ${origStep}`,
      factorIds: factors.factors,
      roll: odds.current,
      rarity: odds.currentRarity,
      targetHits: odds.loopTargets.currentWhiteHits
    };

    const nextMap = new Map<number, ObservedRollEntry>();
    const previous = untrack(() => rollHistory);
    const sameRun = historyRunKey === runKey && step > 0;
    const earlierRolls = sameRun ? [...priorFactorRolls, ...previous] : priorFactorRolls;

    for (const seed of earlierRolls) {
      if (seed.step >= origStep || !seed.factorIds.length || nextMap.has(seed.step)) continue;

      const history = computeSparkRerollOdds({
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
        roll: history.current,
        rarity: history.currentRarity,
        targetHits: history.loopTargets.currentWhiteHits
      });
    }

    if (!sameRun || previous.at(-1)?.step !== step) selectedRollStep = null;

    historyRunKey = runKey;

    nextMap.set(origEntry.step, origEntry);

    if (comparison && odds.candidateRarity && step > 0) {
      nextMap.set(step, {
        step,
        label: `Reroll ${step}`,
        factorIds: factors.candidate_factors,
        roll: comparison.reroll,
        rarity: odds.candidateRarity,
        targetHits: odds.loopTargets.candidateWhiteHits
      });
    }

    rollHistory = [...nextMap.values()].sort((a, b) => a.step - b.step);
  });

  const bestHistoryStep = $derived.by(() => {
    const currentStep = rollHistory.at(-1)?.step ?? 0;
    if (comparison && odds.bestRollSource === 'original') return Math.max(0, currentStep - 1);

    return currentStep;
  });

  // Summary hides the target sparks that the white spark table already lists.
  const summaryOnly = $derived(hasOddsData && isPresetMode && rollViewMode === 'current');
  const visibleRollHistory = $derived(rollViewMode === 'all' ? rollHistory : rollHistory.slice(-2));

  const inspectedRollEntry = $derived.by<ObservedRollEntry | null>(() => {
    if (rollHistory.length === 0) return null;
    if (selectedRollStep !== null) {
      const matched = visibleRollHistory.find((item) => item.step === selectedRollStep);
      if (matched) return matched;
    }
    return (
      rollHistory.find((item) => item.step === bestHistoryStep) ??
      rollHistory[rollHistory.length - 1] ??
      null
    );
  });

  const activeBestRoll = $derived(
    comparison && odds.bestRollSource === 'candidate' ? comparison.reroll : odds.current
  );

  const inspectedRoll = $derived(inspectedRollEntry?.roll ?? activeBestRoll);

  const presetSkillBuckets = $derived.by(() => {
    const needed: SparkTargetRow[] = [];
    const nice: SparkTargetRow[] = [];
    const avoid: SparkTargetRow[] = [];
    const other: SparkTargetRow[] = [];
    const claimedCandidateKeys = new Set<string>();
    const keySet = new Set(activePreset.key_skill_ids ?? []);

    const makePresetRow = (
      skillId: number,
      defaultBucket: 'needed' | 'nice' | 'avoid'
    ): SparkTargetRow => {
      const matched = matchPresetSkillToCandidate(skillId, odds.whiteCandidates, skillsCatalog);
      const meta = resolvePresetSkillMeta(skillId, skillsCatalog);
      const cKey = matched?.key ?? `skill:${Math.floor(skillId / 10)}`;

      let bucket: SkillBucketKind = defaultBucket;
      if (customNeededKeys.has(cKey)) bucket = 'needed';
      else if (customNiceKeys.has(cKey)) bucket = 'nice';
      else if (customAvoidKeys.has(cKey)) bucket = 'avoid';
      else if (customRemovedKeys.has(cKey)) bucket = 'other';

      return {
        id: `${defaultBucket}-${skillId}`,
        skillId,
        candidate: matched,
        name: matched?.name ?? meta.name,
        icon: matched ? iconForSparkCandidate(matched, skillsCatalog) : meta.icon,
        isKey: keySet.has(skillId),
        bucket
      };
    };

    const routeRow = (row: SparkTargetRow): void => {
      if (row.candidate) {
        if (claimedCandidateKeys.has(row.candidate.key)) return;

        claimedCandidateKeys.add(row.candidate.key);
      }

      if (row.bucket === 'needed') needed.push(row);
      else if (row.bucket === 'nice') nice.push(row);
      else if (row.bucket === 'avoid') avoid.push(row);
      else if (row.candidate) other.push(row);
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

    for (const base of activePreset.spark_bases) {
      const scenario = SCENARIO_SPARK_BASE_BY_ID.get(base);
      if (!scenario) continue;

      const candidate =
        scenario.scenarioId === factors.scenario_id
          ? odds.whiteCandidates.find((c) => c.kind === 'scenario' && !c.isPlusVariant)
          : null;

      routeRow({
        id: `scenario-${base}`,
        skillId: null,
        candidate: candidate ?? null,
        name: candidate?.name ?? scenario.name,
        icon: scenarioLogo(scenario.scenarioId),
        bucket: 'needed'
      });
    }

    for (const cand of odds.whiteCandidates) {
      if (claimedCandidateKeys.has(cand.key)) continue;

      let bucket: SkillBucketKind = 'other';
      if (customNeededKeys.has(cand.key)) bucket = 'needed';
      else if (customNiceKeys.has(cand.key)) bucket = 'nice';
      else if (customAvoidKeys.has(cand.key)) bucket = 'avoid';

      const row: SparkTargetRow = {
        id: `cand-${cand.key}`,
        skillId: cand.kind === 'skill' ? cand.id : null,
        candidate: cand,
        name: cand.name,
        icon: iconForSparkCandidate(cand, skillsCatalog),
        bucket
      };
      routeRow(row);
    }

    function sortRows(rows: SparkTargetRow[]) {
      return rows.sort(
        (a, b) =>
          Number(Boolean(b.candidate)) - Number(Boolean(a.candidate)) ||
          Number(Boolean(b.isKey)) - Number(Boolean(a.isKey)) ||
          (b.candidate?.procPct ?? 0) - (a.candidate?.procPct ?? 0) ||
          a.name.localeCompare(b.name)
      );
    }

    return {
      needed: sortRows(needed),
      nice: sortRows(nice),
      avoid: sortRows(avoid),
      other: sortRows(other)
    };
  });

  const totalPresetNeededCount = $derived(presetSkillBuckets.needed.length);
  const eligibleTargetCount = $derived(odds.loopTargets.selectedWhiteCount);
  const bestTargetHits = $derived(
    odds.bestRollSource === 'candidate'
      ? odds.loopTargets.candidateWhiteHits
      : odds.loopTargets.currentWhiteHits
  );
  const activePresetMatchesScenario = $derived(
    isPresetMode &&
      activePreset.spark_bases.some(
        (b) => SCENARIO_SPARK_BASE_BY_ID.get(b)?.scenarioId === factors.scenario_id
      )
  );

  function bestRollHit(row: SparkTargetRow) {
    return odds.bestRollSource === 'candidate'
      ? row.candidate?.candidateStars
      : row.candidate?.rolledStars;
  }

  const bestRollNeededHits = $derived(presetSkillBuckets.needed.filter(bestRollHit).length);
  const bestRollNiceHits = $derived(presetSkillBuckets.nice.filter(bestRollHit).length);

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
    if (isPresetMode || hasCustomTargets) {
      if (factor.whiteKind === 'scenario' && activePresetMatchesScenario) {
        return 'needed';
      }
      const norm = normalizeLoopSkillName(stripPlusSuffix(factor.name));
      const bucket = whiteBucketByNormName.get(norm);
      if (bucket) return bucket;

      const key = whiteCandidateKeyForFactor(factor);
      if (presetSkillBuckets.nice.some((row) => row.candidate?.key === key)) return 'nice';
      return whiteCandidateMatchesTargetKey(factor, effectiveWantedWhiteKeys, odds.whiteKeyAliases)
        ? 'needed'
        : 'other';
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
    { value: 'current', label: 'Summary' },
    { value: 'all', label: rollHistory.length > 1 ? `All (${rollHistory.length})` : 'All sparks' }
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

  function rollWhites(whites: readonly DecodedSparkFactor[]): DecodedSparkFactor[] {
    const visible = whites.filter((white) => {
      if (!summaryOnly) return true;
      const bucket = bucketForRolledWhite(white);
      return bucket !== 'needed' && bucket !== 'nice';
    });

    const bucketRank: Record<SkillBucketKind, number> = {
      needed: 0,
      nice: 1,
      other: 2,
      avoid: 3
    };
    const kindRank = (kind: DecodedSparkFactor['whiteKind']): number =>
      kind === 'scenario' ? 0 : kind === 'skill' ? 1 : 2;
    return visible.sort(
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

  const hasActiveTargets = $derived(eligibleTargetCount > 0);
  const betterTargetsLabel = `a better ${targetTierLabel} roll`;

  const headlineBeatOneRollPct = $derived(
    hasActiveTargets
      ? odds.betterTargetsOneRollPct
      : comparison
        ? odds.bestBetterOneRollPct
        : odds.betterOverallPct
  );

  const headlineBeatRemainingPct = $derived(
    hasActiveTargets
      ? odds.betterTargetsRemainingPct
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
    if (hasActiveTargets) {
      return headlineBeatRemainingPct >= 30;
    }
    return odds.shouldContinueRerolling;
  });

  const singleVerdict = $derived<'reroll' | 'borderline' | 'keep'>(
    hasActiveTargets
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

  const comparisonWinner = $derived.by(() => {
    if (!comparison) return null;
    if (!hasActiveTargets) return comparison.winner;

    const { candidateTargetHits, currentTargetHits } = odds.loopTargets;
    const hitDifference = compareTargetHits(candidateTargetHits, currentTargetHits);
    if (hitDifference === 0) return comparison.winner;

    return hitDifference > 0 ? 'reroll' : 'original';
  });

  const comparePickLabel = $derived.by(() => {
    if (!comparison) return '';
    if (comparisonWinner === 'reroll') {
      return 'Use new roll';
    }
    if (comparisonWinner === 'original') {
      return 'Keep previous';
    }
    return 'Even rolls';
  });

  const comparePickTone = $derived<'success' | 'warning' | 'neutral'>(
    comparisonWinner === 'reroll'
      ? 'success'
      : comparisonWinner === 'original'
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

  const chartMetricOptions = $derived.by(() => {
    const opts: Array<{ value: ChartMetric; label: string }> = [];
    if (hasActiveTargets) {
      opts.push({ value: 'targets', label: targetTierLabel });
    }
    if (isPresetMode) {
      opts.push({ value: 'whiteCount', label: 'Whites' });
      opts.push({ value: 'whiteStars', label: 'Stars' });
    } else {
      opts.push({ value: 'whiteStars', label: 'Stars' });
      opts.push({ value: 'whiteCount', label: 'Whites' });
    }
    return opts;
  });

  const effectiveChartMetric = $derived<ChartMetric>(
    chartMetric === 'targets' && !hasActiveTargets
      ? isPresetMode
        ? 'whiteCount'
        : 'whiteStars'
      : chartMetric
  );

  const activeBuckets = $derived<SparkWhiteCountBucket[]>(
    effectiveChartMetric === 'targets'
      ? odds.neededTargetBuckets
      : effectiveChartMetric === 'whiteCount'
        ? odds.whiteCountBuckets
        : odds.whiteStarBuckets
  );

  const maxBucketPct = $derived(Math.max(1, ...activeBuckets.map((b) => b.pct)));

  const activeChartBestVal = $derived.by(() => {
    if (effectiveChartMetric === 'targets') return bestTargetHits;
    if (effectiveChartMetric === 'whiteCount') return activeBestRoll.whiteCount;
    return activeBestRoll.whiteStarTotal;
  });

  const chartAvgLabel = $derived.by(() => {
    if (effectiveChartMetric === 'targets') {
      return `${eligibleTargetCount} learned, ${odds.expectedNeededHits.toFixed(1)} avg`;
    }
    if (effectiveChartMetric === 'whiteCount') {
      return `avg ${odds.expectedWhites.toFixed(1)} of ${odds.whiteCandidateCount}`;
    }
    return `avg ${odds.expectedWhiteStars.toFixed(1)}★`;
  });

  const chartBeatInfo = $derived.by(() => {
    if (effectiveChartMetric === 'targets') {
      return {
        thresholdLabel: betterTargetsLabel,
        beatOnePct: odds.betterTargetsOneRollPct,
        beatRemPct: odds.betterTargetsRemainingPct
      };
    }

    const nextBucket = activeBuckets.find((b) => b.count === activeChartBestVal + 1);
    const beatOnePct = nextBucket?.cumAtLeastPct ?? 0;
    const p = Math.max(0, Math.min(1, beatOnePct / 100));
    const beatRemPct =
      odds.rerollsRemaining > 1
        ? Math.round((1 - Math.pow(1 - p, odds.rerollsRemaining)) * 1000) / 10
        : beatOnePct;
    const unit = effectiveChartMetric === 'whiteCount' ? 'whites' : '★';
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
        effectiveChartMetric === 'targets'
          ? targetTierLabel
          : effectiveChartMetric === 'whiteCount'
            ? 'whites'
            : 'white ★';
      const oneIn = b.cumAtLeastPct < 50 ? formatSparkOneInN(b.cumAtLeastPct) : '';
      return `${b.label} ${noun}: ${formatSparkPct(b.pct)} exact, ${formatSparkPct(b.cumAtLeastPct)} for ${b.count}${effectiveChartMetric === 'whiteStars' ? '★' : ''}+${oneIn ? ` (${oneIn})` : ''}`;
    }
    if (!odds.rerollsRemaining) return 'No rerolls left';
    if (activeChartBestVal >= odds.whiteCandidateCount && effectiveChartMetric === 'whiteCount')
      return 'All eligible white sparks rolled';
    if (activeChartBestVal >= eligibleTargetCount && effectiveChartMetric === 'targets')
      return `All eligible ${targetTierLabel} sparks rolled`;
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
    const existing = loadStoredSparkTargets();
    selfUpdatingTargets = true;
    try {
      saveStoredSparkTargets({
        ...existing,
        priority,
        wantedBlueStats: [...wantedBlueStats],
        wantedPinkKeys: [...wantedPinkKeys],
        ...(hasCustomTargets
          ? {
              wantedWhiteKeys: [...customNeededKeys, ...customNiceKeys],
              hasExplicitWhiteSelection: true
            }
          : {})
      });
    } finally {
      selfUpdatingTargets = false;
    }
    ontargetschange?.(effectiveTargets);
  }

  function selectPreset(presetId: string): void {
    activePresetId = presetId;
    presetProvider.saveActivePresetId(presetId);
    customNeededKeys = new Set();
    customNiceKeys = new Set();
    customAvoidKeys = new Set();
    customRemovedKeys = new Set();
    hoveredBarIdx = null;
    const next = allPresets.find((p) => p.id === presetId);
    chartMetric = next && next.group !== 'general' ? 'targets' : 'whiteStars';
    ontargetschange?.(effectiveTargets);
  }

  function handleImportPreset(decoded: SparkSkillPreset): void {
    const nextUsers = [...userPresets.filter((p) => p.name !== decoded.name), decoded];
    userPresets = nextUsers;
    presetProvider.saveUserPresets(nextUsers);
    if (comparedPresetIds !== null && !comparedPresetIds.includes(decoded.id)) {
      const nextCompared = [...comparedPresetIds, decoded.id];
      comparedPresetIds = nextCompared;
      presetProvider.saveComparedPresetIds?.(nextCompared);
    }
    selectPreset(decoded.id);
  }

  function deleteUserPreset(presetId: string): void {
    const nextUsers = userPresets.filter((p) => p.id !== presetId);
    userPresets = nextUsers;
    presetProvider.saveUserPresets(nextUsers);
    if (activePresetId === presetId) {
      selectPreset('loop-pace');
    }
  }

  function buildExportPreset(): SparkSkillPreset {
    const neededIds = presetSkillBuckets.needed
      .map((r) => r.skillId)
      .filter((id): id is number => id !== null && id > 0);
    const niceIds = presetSkillBuckets.nice
      .map((r) => r.skillId)
      .filter((id): id is number => id !== null && id > 0);
    const avoidIds = presetSkillBuckets.avoid
      .map((r) => r.skillId)
      .filter((id): id is number => id !== null && id > 0);

    return {
      ...activePreset,
      skill_ids: neededIds,
      nice_skill_ids: niceIds,
      avoid_skill_ids: avoidIds
    };
  }

  function cycleRowBucket(row: SparkTargetRow): void {
    if (!row.candidate) return;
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
    } else if (row.bucket === 'nice' || row.bucket === 'other') {
      nextNeeded.add(key);
    } else {
      nextRemoved.add(key);
    }

    customNeededKeys = nextNeeded;
    customNiceKeys = nextNice;
    customAvoidKeys = nextAvoid;
    customRemovedKeys = nextRemoved;
    if (hasCustomTargets) chartMetric = 'targets';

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
    !isPresetMode && !hasCustomTargets && (crossPresetFits[0]?.usefulHits ?? 0) > 0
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
</script>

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
      {#if scenarioLabel(factors.scenario_id)}
        <span class="spark-scenario">{scenarioLabel(factors.scenario_id)}</span>
      {/if}
      <span class="spark-budget">{rerollBudgetLabel}</span>
    </div>

    <div class="spark-topbar-controls">
      <LoopPresetPicker
        builtInPresets={effectiveBuiltInPresets}
        userPresets={customUserPresets}
        {activePreset}
        label="Switch spark skill list"
        showGeneral
        onselect={selectPreset}
        onimport={handleImportPreset}
        ondelete={deleteUserPreset}
        onexportpreset={buildExportPreset}
      />

      {#if hasOddsData}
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
      {/if}
    </div>
  </header>

  {#if hasOddsData}
    <div
      class="verdict-strip"
      class:has-controls={!isPresetMode}
    >
      <div
        class="verdict-main"
        aria-live="polite"
      >
        {#if comparison}
          <Badge tone={comparePickTone}>{comparePickLabel}</Badge>
          {#if effectiveShouldContinue}
            <Badge tone="warning">Reroll again</Badge>
          {/if}
        {:else if odds.rerollsRemaining}
          <Badge tone={singleVerdictTone}>{singleVerdictLabel}</Badge>
        {/if}
        {#if odds.rerollsRemaining === 0}
          <span class="verdict-text">No rerolls left</span>
        {:else if hasActiveTargets && bestTargetHits === eligibleTargetCount}
          <span class="verdict-text">All eligible {targetTierLabel} sparks rolled</span>
        {:else}
          <span class="verdict-text">
            <strong class="verdict-pct">{formatSparkPct(headlineBeatOneRollPct)}</strong>
            for {hasActiveTargets ? betterTargetsLabel : 'a better roll'} next try
            {#if odds.rerollsRemaining > 1}
              <span class="remaining">
                ({formatSparkPct(headlineBeatRemainingPct)} in {odds.rerollsRemaining} tries)
              </span>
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
            <strong class={`rarity-pct tier-${bestRarity.rarityTier}`}>
              {formatRollRarityPct(bestRarity.topPct, bestRarity.bottomPct)}
            </strong>
            <strong class:is-good={bestRollNeededHits > 0}>
              {bestRollNeededHits}/{totalPresetNeededCount}
              {skillTier.needed}
            </strong>
            <span class="verdict-sub">
              {bestRollNiceHits}/{presetSkillBuckets.nice.length}
              {skillTier.nice}
            </span>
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
  {:else}
    <div class="verdict-strip">
      <div
        class="verdict-main"
        aria-live="polite"
      >
        <Badge>Not enough data</Badge>
        <span class="verdict-text">Learned skills are missing</span>
      </div>
    </div>
  {/if}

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

  {#if hasOddsData}
    {#key activePreset.id}
      <SparkRollTable
        buckets={presetSkillBuckets}
        {odds}
        {characters}
        preset={isPresetMode}
        onpriority={cycleRowBucket}
      />
    {/key}
  {/if}

  {#if rollHistory.length > 1 || isPresetMode}
    <div class="rolls-bar">
      <div class="rolls-bar-left">
        <h3>Roll details</h3>
        {#if inspectedRollEntry && rollHistory.length > 1}
          <span class="rolls-bar-meta">
            Viewing <strong>{inspectedRollEntry.label}</strong>
          </span>
        {/if}
      </div>
      <div class="rolls-bar-right">
        {#if rollHistory.length > 2 || (hasOddsData && isPresetMode)}
          <SegmentedControl
            label="Visible rolls"
            compact
            options={rollViewModeOptions}
            value={rollViewMode}
            onchange={(next) => {
              rollViewMode = next as 'current' | 'all';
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
      {@const isBest = hasOddsData && rollHistory.length > 1 && entry.step === bestHistoryStep}
      {@const isInspected = rollHistory.length > 1 && entry.step === inspectedRollEntry?.step}
      {@const visibleWhites = rollWhites(entry.roll.whites)}
      {@const rarityTitle = hasOddsData ? formatRollRarityTitle(entry.rarity) : undefined}
      <button
        type="button"
        class={['roll-col', hasOddsData && `tier-${entry.rarity.rarityTier}`]}
        class:is-best={isBest}
        class:is-inspected={isInspected}
        class:is-clickable={rollHistory.length > 1}
        aria-pressed={rollHistory.length > 1 ? isInspected : undefined}
        disabled={rollHistory.length <= 1}
        onclick={() => {
          if (rollHistory.length > 1) selectInspectedRoll(entry.step);
        }}
        title={rollHistory.length > 1
          ? `Click to inspect ${entry.label} below${rarityTitle ? ` (${rarityTitle})` : ''}`
          : rarityTitle}
      >
        <div class="roll-col-head">
          <div class="roll-col-title">
            <strong>{rollHistory.length === 1 ? 'Current roll' : entry.label}</strong>
            {#if isBest}
              <Badge tone="success">Best</Badge>
            {/if}
            {#if hasOddsData}
              <span class={`rarity-pill tier-${entry.rarity.rarityTier}`}>
                {rollTierShortLabel(entry.rarity.rarityTier)}
              </span>
            {/if}
          </div>
          <span
            class="roll-col-metric"
            title={rarityTitle}
          >
            {#if hasOddsData && hasActiveTargets}
              <span
                class="roll-need-count"
                class:is-good={entry.targetHits > 0}
                title={targetTierLabel}
              >
                {entry.targetHits}/{eligibleTargetCount}
              </span>
            {/if}
            {#if hasOddsData}
              <span class={`rarity-pct tier-${entry.rarity.rarityTier}`}>
                {formatRollRarityPct(entry.rarity.topPct, entry.rarity.bottomPct)}
              </span>
            {/if}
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

        {#if hasOddsData}
          <div
            class="roll-quality-track"
            title={rarityTitle}
            aria-hidden="true"
          >
            <span
              class={`roll-quality-fill tier-${entry.rarity.rarityTier}`}
              style:width={`${rollQualityBarPct(entry.rarity.topPct)}%`}
            ></span>
          </div>
        {/if}

        <div class="roll-col-body">
          <div class="roll-core-row">
            {#if entry.roll.blue}
              <SparkItem
                tone="blue"
                name={entry.roll.blue.name}
                level={entry.roll.blue.stars}
                compact
                matched={isBlueMatched(entry.roll.blue)}
                chance={hasOddsData && entry.roll.blue.stars === 3
                  ? formatSparkPct(entry.rarity.blueTopPct)
                  : undefined}
                title={hasOddsData
                  ? `${chipTitle(entry.roll.blue)} (${formatSparkPct(entry.rarity.blueTopPct)}, ${formatSparkRarityOdds(entry.rarity.blueTopPct, entry.rarity.blueBottomPct)})`
                  : chipTitle(entry.roll.blue)}
              />
            {/if}
            {#if entry.roll.pink}
              <SparkItem
                tone="pink"
                name={entry.roll.pink.name}
                level={entry.roll.pink.stars}
                compact
                matched={isPinkMatched(entry.roll.pink)}
                chance={hasOddsData && entry.roll.pink.stars === 3
                  ? formatSparkPct(entry.rarity.pinkTopPct)
                  : undefined}
                title={hasOddsData
                  ? `${chipTitle(entry.roll.pink)} (${formatSparkPct(entry.rarity.pinkTopPct)}, ${formatSparkRarityOdds(entry.rarity.pinkTopPct, entry.rarity.pinkBottomPct)})`
                  : chipTitle(entry.roll.pink)}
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
                {summaryOnly ? 'Other whites' : 'Whites'}{#if !isPresetMode && bestTrackedFitPreset}
                  <span class="roll-whites-ref">({bestTrackedFitPreset.name})</span>
                {/if}
              </span>
              <strong>{entry.roll.whiteCount} whites / {entry.roll.whiteStarTotal}★ total</strong>
            </div>
            {#if visibleWhites.length > 0}
              <ul class="roll-whites-list">
                {#each visibleWhites as w (`${entry.step}-${w.id}`)}
                  {@const wBucket = bucketForRolledWhite(w)}
                  {@const wIcon = iconForRolledWhite(w)}
                  {@const wGold = w.whiteKind === 'skill' && isRolledWhiteGold(w)}
                  <li
                    class="roll-white-row"
                    class:is-needed={wBucket === 'needed'}
                    class:is-nice={wBucket === 'nice'}
                    class:is-avoid={wBucket === 'avoid'}
                    title={`${chipTitle(w)}${wBucket !== 'other' ? ` (${skillTier[wBucket]}${!isPresetMode && bestTrackedFitPreset ? ` in ${bestTrackedFitPreset.name}` : ''})` : ''}`}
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
                      <span class="rw-tier is-needed">{skillTier.needed}</span>
                    {:else if wBucket === 'nice'}
                      <span class="rw-tier is-nice">{skillTier.nice}</span>
                    {:else if wBucket === 'avoid'}
                      <span class="rw-tier is-avoid">{skillTier.avoid}</span>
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
            {:else if entry.roll.whiteCount === 0}
              <div class="roll-whites-empty">No whites rolled</div>
            {/if}
          </div>
        </div>
      </button>
    {/each}
  </div>

  {#if hasOddsData}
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
              aria-label={`${bucket.label}, ${formatSparkPct(bucket.pct)}`}
              title={`${bucket.label}, ${formatSparkPct(bucket.pct)} exact, ${formatSparkPct(bucket.cumAtLeastPct)} for ${bucket.count}+`}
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
                {activeBuckets.length > 9 ? bucket.label.replace('★', '') : bucket.label}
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
  {/if}

  <div class="usefulness-pane">
    <div class="pane-head">
      <h3>
        Skill lists{#if inspectedRollEntry && rollHistory.length > 1}
          / {inspectedRollEntry.label}{/if}
      </h3>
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
              {fit.niceHits}
              {skillTier.nice}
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
                    {fit.niceHits}
                    {skillTier.nice}
                  </span>
                  {#if fit.avoidHits > 0}
                    <span class="fit-avoid-count">{fit.avoidHits} {skillTier.avoid}</span>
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
