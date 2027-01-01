<script lang="ts">
  import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
  import Card from '@/components/cards/Card.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import FinalSparks from './report/FinalSparks.svelte';
  import RewardLog from './report/rewards/RewardLog.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import type { TrainingCatalog } from '@/lib/game-data/training-catalog';
  import ScenarioReport from './report/scenario/ScenarioReport.svelte';
  import Shards from './report/scenario/Shards.svelte';
  import { insightTurn, scenarioNotes, shardName } from './report/scenario/grandmasters';
  import { sharedRunPath } from './run-links';
  import { onMount, onDestroy, type Snippet } from 'svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import { skillRarity } from '@/lib/game-data/skills/skills';
  import Badge from '@/components/Badge.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import TurnGraph from './report/TurnGraph.svelte';
  import TurnLedger from './report/TurnLedger.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import EventLog from './report/EventLog.svelte';
  import SupportLog from './report/SupportLog.svelte';
  import RunLineage from './report/inheritance/RunLineage.svelte';
  import { inheritanceReport } from './report/inheritance/inheritance-report.svelte';
  import { hintResults } from './report/hints/hint-results';
  import { trainingLuck } from './report/run-luck';
  import { defaultPreference } from './report/placement-luck';
  import RunLuckOverview from './report/RunLuckOverview.svelte';
  import InheritanceResults from './report/inheritance/InheritanceResults.svelte';
  import { recordedInheritance } from './report/inheritance/activations';
  import HintResults from './report/hints/HintResults.svelte';
  import RiskReport from './report/RiskReport.svelte';
  import TurnChanges from './report/TurnChanges.svelte';
  import CareerGains from './report/gains/CareerGains.svelte';
  import { careerGains } from './report/gains/career-gains';
  import TurnGainSources from './report/gains/TurnGainSources.svelte';
  import {
    careerSteps,
    analyzeRisk,
    matchesTurnFilter,
    isKeyTurn,
    type TurnFilterKey,
    type TurnLogFilters
  } from './report/turns';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import { copyText } from '@/lib/clipboard';
  import {
    characterIcon,
    skillIcon,
    statIcon,
    supportCardHalf,
    umaOutfitIcon,
    umaPortrait
  } from '@/lib/game-assets/art-links';
  import { jpArtLink } from '@/lib/game-assets/art-trees';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
  import { getStatRankInfo } from '@/lib/rank';
  import type { TrainingRunDetail } from '@/pages/companion/companion-repository';
  import { theme } from '@/stores/theme';
  import {
    hintLabel,
    getParseTier,
    analyzeTrainingRun,
    resolveHintSkill,
    supportCardTypeToIndex,
    type AnalyzedTurnRow
  } from './training-analysis';
  import {
    buildPhaseMixChart,
    buildTurnTrajectoryChart,
    type TrajectoryMetric
  } from './training-charts';
  import { ratingBound } from './turn-pace';
  import { formatLockDate, resolveLogScore, storedLogScoreFromRow } from './logs/log-score-state';
  import { careerSkills, effectiveSp, finalSkillIds, spExplanation } from './report/effective-sp';
  import { loadPace } from './report/pace-resource.svelte';
  import { nextRatingTarget, paceReport } from './report/pace';
  import { luckMoments } from './report/moments';
  import { chanceLabel } from './report/rolls';
  import { signed } from './logs/compare';
  import type { ScenarioBenchmarks } from './training-types';

  interface Props {
    run: TrainingRunDetail;
    training?: TrainingCatalog;
    benchmark?: ScenarioBenchmarks | null;
    characters?: ReadonlyMap<number, CharacterData>;
    supportCards?: ReadonlyMap<number, SupportCardData>;
    skills?: ReadonlyMap<number, SkillData>;
    example?: boolean;
    fullReport?: boolean;
    syncHash?: boolean;
    sharedView?: boolean;
    careerRaces?: Snippet<[readonly { turn: number; raceName: string; calendarLabel: string }[]]>;
    careerRaceCount?: number;
    onClose?: () => void;
  }

  let {
    run,
    training,
    benchmark = null,
    characters = new Map(),
    supportCards = new Map(),
    skills = new Map(),
    example = false,
    fullReport = false,
    syncHash = true,
    sharedView = false,
    careerRaces,
    careerRaceCount,
    onClose
  }: Props = $props();

  type RunSectionTab =
    'scenario' | 'events' | 'rng' | 'timeline' | 'deck' | 'build' | 'races' | 'audit';
  const STAT_META = [
    { key: 'speed', short: 'SPD', full: 'Speed', colorVar: 'var(--stat-speed)' },
    { key: 'stamina', short: 'STA', full: 'Stamina', colorVar: 'var(--stat-stamina)' },
    { key: 'power', short: 'POW', full: 'Power', colorVar: 'var(--stat-power)' },
    { key: 'guts', short: 'GUT', full: 'Guts', colorVar: 'var(--stat-guts)' },
    { key: 'wit', short: 'WIT', full: 'Wit', colorVar: 'var(--stat-wit)' }
  ] as const;

  const FACILITY_SHORT = ['SPD', 'STA', 'POW', 'GUT', 'WIT'] as const;
  const FACILITY_LABELS = ['Speed', 'Stamina', 'Power', 'Guts', 'Wit'] as const;
  const PHASES = ['Junior', 'Classic', 'Senior', 'Finals'] as const;
  const TURN_RESOURCES = ['Stats', 'SP', 'Energy'] as const;

  let preferredStat = $state<number>();
  let activeSection = $state<RunSectionTab>('timeline');
  let userPickedSection = $state(false);
  let expandedSummary = $state<boolean>();
  let metric = $state<TrajectoryMetric>('stat_sum');
  let turnActionFilter = $state<TurnFilterKey>('all');
  let selectedTurnNum = $state<number | null>(null);
  let turnHeading = $state<HTMLElement>();
  let phaseFilter = $state('all');
  let eventFilters = $state({ query: '', type: '', year: '' });
  let ledgerFilters = $state<TurnLogFilters>({
    phase: 'all',
    action: 'all',
    values: 'changes',
    keyTurns: false,
    columns: 'pace'
  });
  let onlyHighlights = $state(false);
  let historyView = $state('graph');
  let turnMetric = $state('pace');
  const paceRequest = loadPace(() => ({ id: run.scenario_id, example, fullReport }));
  let hintSearch = $state('');
  let copyStatus = $state('');
  let resetCopy: ReturnType<typeof setTimeout> | undefined;
  const sharedLink = $derived(run.visibility !== 'private' ? sharedRunPath(run.run_id) : null);
  const copyLabel = $derived(example ? 'Copy example link' : 'Copy shared link');

  const cardTypeMap = $derived.by(() => {
    const map = new Map<number, number>();
    for (const [id, card] of supportCards) {
      const idx = supportCardTypeToIndex(card.type);
      if (idx >= 0) map.set(id, idx);
    }
    return map;
  });

  const report = $derived(analyzeTrainingRun(run, benchmark, cardTypeMap, training));
  const inheritance = $derived(fullReport ? recordedInheritance(run.turn_log) : []);
  const finalIds = $derived(
    fullReport ? finalSkillIds(run.summary_metrics?.final_skill_ids) : null
  );
  const learned = $derived(careerSkills(finalIds, report.learnedSkills));
  const skillCost = $derived(
    fullReport
      ? effectiveSp(
          skills,
          learned.map((skill) => skill.skillId)
        )
      : null
  );
  const spDetail = $derived.by(() => {
    if (skillCost == null) return 'A recorded skill list with known costs is required.';
    if (!finalIds)
      return spExplanation + ' Based on the last recorded skills. Later purchases may be missing.';

    return spExplanation;
  });

  function conditionName(id: number) {
    return training?.conditions.get(id) ?? 'Condition #' + id;
  }

  const hasTurnLog = $derived(report.turns.length > 0);
  const resolvedSection = $derived.by<RunSectionTab>(() => {
    if (activeSection === 'races' && !careerRaces) {
      return hasTurnLog ? 'timeline' : 'deck';
    }
    return !hasTurnLog && !userPickedSection ? 'deck' : activeSection;
  });

  const showSummary = $derived(!hasTurnLog || (expandedSummary ?? resolvedSection === 'timeline'));
  const sectionTabs = $derived.by<Array<{ id: RunSectionTab; label: string; count?: number }>>(
    () => {
      const tabs: Array<{ id: RunSectionTab; label: string; count?: number }> = [];
      if (hasTurnLog) {
        tabs.push(
          { id: 'timeline', label: 'Timeline', count: report.turns.length },
          { id: 'rng', label: 'RNG' },
          { id: 'events', label: 'Events' }
        );
      }
      if (hasTurnLog && (report.scenarioId === 5 || report.turns.some((t) => t.scenario))) {
        tabs.push({ id: 'scenario', label: report.scenarioId === 5 ? 'Wisdoms' : 'Scenario' });
      }
      tabs.push({ id: 'deck', label: 'Deck', count: report.cards.length || undefined });
      tabs.push({
        id: 'build',
        label: 'Build',
        count: learned.length || undefined
      });
      if (careerRaces) {
        tabs.push({
          id: 'races',
          label: 'Races',
          count: careerRaceCount || undefined
        });
      }
      if (hasTurnLog) {
        tabs.push({ id: 'audit', label: 'Turn log', count: report.turns.length });
      }
      return tabs;
    }
  );

  const benchmarkTiers = $derived.by(() => {
    if (!benchmark) return [];
    const sc = benchmark.score_percentiles;
    const st = benchmark.stat_sum_percentiles;
    return [
      { label: 'P99 (Mythic)', score: sc.p99, statSum: st.p99, color: 'var(--parse-pink)' },
      { label: 'P95 (Legendary)', score: sc.p95, statSum: st.p95, color: 'var(--parse-orange)' },
      { label: 'P90 (High)', score: sc.p90, statSum: st.p90, color: 'var(--parse-purple)' },
      { label: 'P75 (Epic)', score: sc.p75, statSum: st.p75, color: 'var(--parse-purple)' },
      { label: 'P50 (Rare)', score: sc.p50, statSum: st.p50, color: 'var(--parse-blue)' },
      { label: 'P25 (Uncommon)', score: sc.p25, statSum: st.p25, color: 'var(--parse-green)' }
    ];
  });

  const metricOptions = $derived(
    hasTurnLog
      ? [
          { value: 'stat_sum', label: 'Stat total' },
          { value: 'five_stats', label: 'Five Stats' },
          { value: 'turn_gain', label: 'Turn Gain' },
          { value: 'energy', label: 'Energy' },
          { value: 'score', label: 'Rating' },
          { value: 'sp', label: 'SP' },
          { value: 'fans', label: 'Fans' }
        ]
      : [
          { value: 'stat_sum', label: '5-Stat Sum' },
          { value: 'score', label: 'Est. Rating' },
          { value: 'sp', label: 'Skill Points' },
          { value: 'fans', label: 'Fans' }
        ]
  );

  const activeMetric = $derived<TrajectoryMetric>(
    !hasTurnLog && (metric === 'five_stats' || metric === 'turn_gain' || metric === 'energy')
      ? 'stat_sum'
      : metric
  );

  const paceScenario = $derived(paceRequest.scenario);
  const trajectoryOption = $derived(
    buildTurnTrajectoryChart(
      $theme,
      report.turns,
      benchmark,
      activeMetric,
      {
        statSum: report.statSum,
        score: report.rankScore,
        sp: report.unspentSp,
        fans: report.fans
      },
      paceScenario
    )
  );
  const phaseOption = $derived(buildPhaseMixChart($theme, report.phases));

  const turnByNumber = $derived(new Map(report.turns.map((row) => [row.turn, row])));

  const steps = $derived(careerSteps(report.turns));
  const defaultSelectedTurn = $derived.by(() => {
    let peak = -Infinity;
    let turn = steps[0]?.row.turn ?? null;
    for (const step of steps) {
      const gain = step.gain('Stats');
      if (gain === null || gain <= peak) continue;

      peak = gain;
      turn = step.row.turn;
    }
    return turn;
  });

  const effectiveSelectedTurnNum = $derived(
    selectedTurnNum !== null && turnByNumber.has(selectedTurnNum)
      ? selectedTurnNum
      : defaultSelectedTurn
  );

  const selectedTurnIndex = $derived(
    effectiveSelectedTurnNum !== null
      ? report.turns.findIndex((row) => row.turn === effectiveSelectedTurnNum)
      : -1
  );

  const selectedTurn = $derived<AnalyzedTurnRow | null>(
    selectedTurnIndex >= 0 ? (report.turns[selectedTurnIndex] ?? null) : null
  );

  const pace = $derived(paceReport(report.turns, paceScenario));
  const standing = $derived(
    resolveLogScore({
      score: run.rank_score,
      scenario: paceScenario,
      stored: storedLogScoreFromRow(run),
      example
    })
  );
  const lockedDate = $derived(formatLockDate(standing?.lockedAt ?? null));
  const bound = $derived(
    fullReport && !standing ? ratingBound(run.rank_score, paceScenario) : null
  );
  const target = $derived(
    fullReport && standing && paceScenario && run.rank_score != null
      ? nextRatingTarget(paceScenario, run.rank_score, standing.rank)
      : null
  );
  const id = $props.id();
  const turnOptions = $derived(
    steps.map(({ row, action }) => ({
      value: String(row.turn),
      label: 'Turn ' + row.turn + ' / ' + report.maxTurns,
      description: row.calendarLabel + ' / ' + action
    }))
  );
  const preferred = $derived(preferredStat ?? defaultPreference(report.placementCards));
  const luck = $derived(luckMoments(steps, report.placementCards, preferred));
  const selectedPace = $derived(selectedTurn && pace.turns.get(selectedTurn.turn));
  const selectedBoard = $derived(selectedTurn && luck.boards.get(selectedTurn.turn));
  const historyOptions = $derived([
    ...(pace.turns.size ? [{ value: 'pace', label: 'Stat pace' }] : []),
    { value: 'gain', label: 'Gains' },
    { value: 'energy', label: 'Energy' },
    ...(luck.boards.size ? [{ value: 'luck', label: 'Friendship luck' }] : [])
  ]);
  const historyMode = $derived(
    historyOptions.some((option) => option.value === turnMetric) ? turnMetric : 'gain'
  );
  const selectedStep = $derived(steps[selectedTurnIndex]);
  const risk = $derived(analyzeRisk(steps, false));
  const hints = $derived(hintResults(report));
  const activations = inheritanceReport(
    () => inheritance,
    () =>
      fullReport && resolvedSection === 'rng'
        ? { parents: run.parents, trainee: report.cardId }
        : null
  );
  const readings = $derived(
    trainingLuck({
      placements: luck.placements.rows,
      preferred,
      risk,
      hints,
      inheritance: activations.rows
    })
  );
  const stepsByTurn = $derived(new Map(steps.map((step) => [step.row.turn, step])));
  const turnsByPhase = $derived(
    PHASES.map((phase) => ({
      phase,
      rows: report.turns.filter((row) => row.phase === phase)
    })).filter((group) => group.rows.length > 0)
  );

  const actionFilterPills = $derived.by(() => {
    const c = report.actionCounts;
    const pills: Array<{ key: TurnFilterKey; label: string; count: number; tone?: string }> = [
      { key: 'all', label: 'All Turns', count: report.turns.length },
      { key: 'speed', label: 'Speed', count: c.speed, tone: 'speed' },
      { key: 'stamina', label: 'Stamina', count: c.stamina, tone: 'stamina' },
      { key: 'power', label: 'Power', count: c.power, tone: 'power' },
      { key: 'guts', label: 'Guts', count: c.guts, tone: 'guts' },
      { key: 'wit', label: 'Wit', count: c.wit, tone: 'wit' },
      { key: 'race', label: 'Race', count: c.race, tone: 'race' },
      { key: 'rest', label: 'Rest', count: c.rest, tone: 'rest' },
      { key: 'recreation', label: 'Date', count: c.recreation, tone: 'recreation' },
      { key: 'infirmary', label: 'Infirmary', count: c.infirmary, tone: 'infirmary' },
      { key: 'rainbow', label: 'Rainbow', count: c.rainbow, tone: 'rainbow' },
      { key: 'failed', label: 'Failed', count: c.failed, tone: 'failed' }
    ];
    return pills.filter((p) => p.key === 'all' || p.count > 0);
  });

  const filteredTurns = $derived(
    report.turns.filter((row) => {
      if (phaseFilter !== 'all' && row.phase !== phaseFilter) return false;

      return !onlyHighlights || isKeyTurn(row);
    })
  );

  const filteredHints = $derived.by(() => {
    const q = hintSearch.trim().toLowerCase();
    if (!q) return report.allHints;
    return report.allHints.filter((entry) => {
      const name = skillName(entry.skillId).toLowerCase();
      return name.includes(q) || `t${entry.turn}`.includes(q);
    });
  });

  onDestroy(() => clearTimeout(resetCopy));

  function readReportLink() {
    if (!location.hash) {
      selectedTurnNum = null;
      activeSection = 'timeline';
      userPickedSection = false;
      return;
    }

    const section = sectionTabs.find((tab) => tab.id === location.hash.slice(1));
    if (section) {
      activeSection = section.id;
      userPickedSection = true;
      return;
    }

    const match = location.hash.match(/^#t=(\d+)$/);
    if (!match) return;

    const turn = Number(match[1]);
    if (!turnByNumber.has(turn)) return;

    selectedTurnNum = turn;
    activeSection = 'timeline';
    userPickedSection = true;
  }

  $effect(() => {
    if (!syncHash || userPickedSection || !careerRaces) return;
    if (location.hash === '#races') {
      activeSection = 'races';
      userPickedSection = true;
    }
  });

  onMount(() => {
    if (!syncHash) return;

    readReportLink();
    window.addEventListener('hashchange', readReportLink);
    return () => window.removeEventListener('hashchange', readReportLink);
  });

  $effect(() => {
    if (selectedTurnNum === null || !turnHeading) return;
    turnHeading.scrollIntoView({ block: 'nearest' });
  });

  function inspectTurn(n: number) {
    selectTurn(n, true);
  }
  function showSection(id: RunSectionTab) {
    activeSection = id;
    userPickedSection = true;
    if (!syncHash) return;
    const fragment = id === 'timeline' ? 't=' + effectiveSelectedTurnNum : id;
    window.history.replaceState(
      window.history.state,
      '',
      location.pathname + location.search + '#' + fragment
    );
  }
  function selectTurn(turnNum: number, jumpToTimeline = false): void {
    selectedTurnNum = turnNum;
    if (jumpToTimeline) {
      userPickedSection = true;
      activeSection = 'timeline';
    }
    if (syncHash && typeof window !== 'undefined') {
      const base = `${window.location.pathname}${window.location.search}`;
      window.history.replaceState(window.history.state, '', `${base}#t=${turnNum}`);
    }
  }

  function stepTurn(delta: -1 | 1): void {
    if (selectedTurnIndex < 0) return;
    const target = report.turns[selectedTurnIndex + delta];
    if (target) selectTurn(target.turn);
  }

  function turnCellCode(row: AnalyzedTurnRow): string {
    if (row.action === 'training' && row.facility !== null) {
      return FACILITY_SHORT[row.facility] ?? 'TRN';
    }
    if (row.action === 'race') return 'RACE';
    if (row.action === 'rest') return 'REST';
    if (row.action === 'recreation') return 'DATE';
    if (row.action === 'infirmary') return 'HEAL';
    return '-';
  }

  function turnMetricValue(row: AnalyzedTurnRow) {
    if (historyMode === 'gain') return signed(stepsByTurn.get(row.turn)?.gain('Stats') ?? null);
    if (historyMode === 'energy') return row.recorded.energy ? String(row.energy) : '-';

    const rank =
      historyMode === 'pace'
        ? pace.turns.get(row.turn)?.rank
        : luck.boards.get(row.turn)?.percentile;
    return rank == null ? '-' : 'P' + rank;
  }

  function turnCellTone(row: AnalyzedTurnRow): string {
    if (row.failed) return 'failed';
    if (row.action === 'training' && row.facility !== null) {
      return STAT_META[row.facility]?.key ?? 'unknown';
    }
    return row.action;
  }

  function traineeName(cardId: number): string {
    return characters.get(cardId)?.name ?? (cardId ? `Trainee #${cardId}` : 'Unknown Trainee');
  }

  function traineeSubtitle(cardId: number): string | undefined {
    return characters.get(cardId)?.subtitle;
  }

  const KNOWN_TURN_NPCS: Record<number, { name: string; charaId: number; jpArtOnly?: boolean }> = {
    101: { name: 'Tazuna Hayakawa', charaId: 9001 },
    9001: { name: 'Tazuna Hayakawa', charaId: 9001 },
    102: { name: 'Director Akikawa', charaId: 9002 },
    9002: { name: 'Director Akikawa', charaId: 9002 },
    103: { name: 'Etsuko Otonashi', charaId: 9003 },
    9003: { name: 'Etsuko Otonashi', charaId: 9003 },
    104: { name: 'Trainer Kiryuin', charaId: 9004 },
    9004: { name: 'Trainer Kiryuin', charaId: 9004 },
    9005: { name: 'Sasami Anshinzawa', charaId: 9005 },
    106: { name: 'Riko Kashimoto', charaId: 9006 },
    9006: { name: 'Riko Kashimoto', charaId: 9006 },
    108: { name: 'Light Hello', charaId: 9008 },
    9008: { name: 'Light Hello', charaId: 9008 },
    109: { name: 'Darley Arabian', charaId: 9040 },
    9040: { name: 'Darley Arabian', charaId: 9040 },
    9041: { name: 'Godolphin Barb', charaId: 9041 },
    9042: { name: 'Byerley Turk', charaId: 9042 },
    110: { name: 'Satake Mei', charaId: 9043, jpArtOnly: true },
    9043: { name: 'Satake Mei', charaId: 9043, jpArtOnly: true },
    111: { name: 'Ryoka Tsurugi', charaId: 9044, jpArtOnly: true },
    9044: { name: 'Ryoka Tsurugi', charaId: 9044, jpArtOnly: true },
    9045: { name: 'Sugar Lights', charaId: 9045, jpArtOnly: true },
    9046: { name: 'St Lite', charaId: 9046, jpArtOnly: true },
    9047: { name: 'Speed Symboli', charaId: 9047, jpArtOnly: true },
    2001: { name: 'Happy Meek', charaId: 2001 },
    2002: { name: 'Bitter Glasse', charaId: 2002 },
    2003: { name: 'Little Cocon', charaId: 2003 },
    2004: { name: 'Montjeu', charaId: 2004 }
  };

  function resolveTurnNpc(targetId: number): { name: string; image: string } | null {
    const npc = KNOWN_TURN_NPCS[targetId];
    if (!npc) return null;
    const base = characterIcon(npc.charaId);
    return {
      name: npc.name,
      image: npc.jpArtOnly ? (jpArtLink(base) ?? base) : base
    };
  }

  function cardName(cardId: number): string {
    return supportCards.get(cardId)?.name ?? `Card #${cardId}`;
  }

  function skillName(skillId: number): string {
    return resolveHintSkill(skills, skillId)?.name ?? `Skill #${skillId}`;
  }

  function formatAction(action: string): string {
    if (!action || action === 'unknown') return 'Turn';
    if (action === 'recreation') return 'Date / Recreation';
    return action.charAt(0).toUpperCase() + action.slice(1);
  }

  function formatSigned(val: number | null): string {
    if (val === null) return '-';
    return `${val >= 0 ? '+' : ''}${val.toLocaleString('en-US')}`;
  }

  function formatDate(iso: string | null): string {
    if (!iso) return '';
    const parsed = Date.parse(iso);
    if (!Number.isFinite(parsed)) return '';
    return new Date(parsed).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  async function handleCopyShareLink(): Promise<void> {
    if (typeof window === 'undefined') return;
    const path = example ? location.pathname + location.search : sharedLink;
    if (!path) return;

    const includeTurn = example || run.share_scope === 'full_replay';
    const hash = includeTurn && effectiveSelectedTurnNum ? `#t=${effectiveSelectedTurnNum}` : '';
    const section = includeTurn && resolvedSection !== 'timeline' ? '#' + resolvedSection : hash;
    const ok = await copyText(window.location.origin + path + section);
    copyStatus = ok ? 'Link copied' : 'Copy failed';
    clearTimeout(resetCopy);
    resetCopy = setTimeout(() => {
      copyStatus = '';
    }, 2000);
  }
</script>

{#snippet finalStats()}
  <div
    class="run-stat-grid"
    aria-label="Final five stats"
  >
    {#each STAT_META as stat, idx (stat.key)}
      {@const val = report.finalStats[idx] ?? 0}
      {@const cap = report.statCaps[idx] ?? 1200}
      {@const fillPct = Math.min(100, Math.round((val / cap) * 100))}
      {@const rank = getStatRankInfo(val)}
      <div
        class="run-stat-card"
        title={stat.full + ' ' + val + ' / ' + cap}
        style:--stat-accent={stat.colorVar}
      >
        <div class="run-stat-head">
          <span class="run-stat-name">
            <img
              src={statIcon(stat.key)}
              alt={stat.full}
              decoding="async"
            />
            <span>{stat.full}</span>
          </span>
          <span
            class="run-stat-rank"
            style:color={rank.colorToken}
          >
            {rank.label}
          </span>
        </div>
        <div class="run-stat-nums">
          <strong>{val.toLocaleString('en-US')}</strong>
          <small>/ {cap.toLocaleString('en-US')}</small>
        </div>
        <div class="run-stat-bar">
          <span style:width={`${fillPct}%`}></span>
        </div>
      </div>
    {/each}
  </div>
{/snippet}
{#snippet skillChip(id: number, level?: string)}
  {@const skill = resolveHintSkill(skills, id)}
  <SkillChip
    compact
    name={skillName(id)}
    {level}
    icon={skillIcon(skill?.icon)}
    rarity={skillRarity(skill, false)}
  />
{/snippet}

<div
  class="training-stack run-breakdown parse-colors"
  class:full-report={fullReport}
>
  <section
    class="run-hero-card"
    aria-label="Run performance scorecard"
  >
    <div class="run-hero-top">
      <div class="run-identity">
        <Artwork
          src={report.cardId
            ? umaOutfitIcon(report.cardId, outfitFrame(report.potentialLevel))
            : undefined}
          unframed
          fallbackSrc={report.cardId ? umaPortrait(report.cardId) : undefined}
          alt={traineeName(report.cardId)}
          kind="character"
          size="md"
        />
        <div class="run-identity-body">
          <div class="run-title-row">
            <h2 title={traineeName(report.cardId)}>{traineeName(report.cardId)}</h2>
            {#if traineeSubtitle(report.cardId)}
              <span
                class="run-subtitle"
                title={traineeSubtitle(report.cardId)}
              >
                {traineeSubtitle(report.cardId)}
              </span>
            {/if}
          </div>
          <div class="run-meta-badges">
            <Badge tone="neutral">
              {scenarioLabel(report.scenarioId) ?? `Scenario ${report.scenarioId}`}
            </Badge>
            <span class:career-mode={report.runMode === 'manual'}>
              <Badge tone={report.runMode === 'manual' ? 'success' : 'neutral'}>
                {report.runMode === 'manual' ? 'Manual' : 'Independent'}
              </Badge>
            </span>
            {#if report.turnCount > 0}
              <Badge tone="neutral">{report.turnCount} turns</Badge>
            {/if}
            {#if report.playerLabel && !(sharedView && run.redact_trainer)}
              <span
                class="run-meta-note"
                title={report.playerLabel}
              >
                by {report.playerLabel}
              </span>
            {/if}
            {#if formatDate(report.completedAt)}
              <span class="run-meta-note">{formatDate(report.completedAt)}</span>
            {/if}
          </div>
        </div>
      </div>

      <div
        class="finish"
        aria-label="Career result"
        role="group"
      >
        <div
          class="run-kpi-rating"
          style:--parse-color={standing ? getParseTier(standing.rank).color : undefined}
          title={fullReport
            ? undefined
            : 'The log score is the percentile of the final rating among completed careers in the same scenario.'}
        >
          {#if standing || fullReport}
            <div class="log-score">
              {#if fullReport}
                <span class="score-title">
                  Log score
                  <InspectPopover label="How the log score is calculated">
                    {#snippet trigger()}
                      <InfoIcon />
                    {/snippet}
                    <p>
                      The log score ranks the final rating against completed careers in the same
                      scenario across all regions and training modes. A score of 90 is in the top
                      10%. Stat pace ranks each turn separately.
                    </p>
                    {#if example}
                      <p>This example uses illustrative ratings.</p>
                    {:else if run.rank_score == null || run.rank_score <= 0}
                      <p>Only recorded final ratings can be ranked. Stat estimates are excluded.</p>
                    {:else if standing?.locked}
                      <p>
                        Current log score P{standing.rank} updates once daily at 08:00 UTC as new completed
                        runs are submitted.
                      </p>
                      {#if standing.historicalRank !== null}
                        <p>
                          Historical log score P{standing.historicalRank}
                          {#if lockedDate || standing.historicalRuns != null}
                            locked on {[
                              lockedDate,
                              standing.historicalRuns != null
                                ? 'across ' +
                                  standing.historicalRuns.toLocaleString('en-US') +
                                  ' runs'
                                : null
                            ]
                              .filter(Boolean)
                              .join(' ')}.
                          {:else}
                            does not change after locking.
                          {/if}
                        </p>
                      {/if}
                    {:else if standing?.preliminary}
                      <p>
                        Preliminary score estimated from the latest daily cutoffs. Final current and
                        historical log scores lock at the next 08:00 UTC daily calculation.
                      </p>
                    {/if}
                    {#if target}
                      <p>
                        The P{target.rank} benchmark is {target.rating.toLocaleString('en-US')} rating,
                        {target.gap.toLocaleString('en-US')} above this finish.
                      </p>
                    {/if}
                  </InspectPopover>
                </span>
              {:else}
                <span>
                  Log score{#if standing?.preliminary}
                    (prelim){/if}
                </span>
              {/if}
              <div>
                {#if standing}
                  <strong class="rating-parse">{standing.rank}</strong>
                {:else}
                  <strong class="rating-empty">{bound?.label ?? '-'}</strong>
                {/if}
                {#if !bound}<span>/ 100</span>{/if}
              </div>
            </div>
          {/if}
          {#if standing}
            <div class="comparison">
              <div class="standing-line">
                <strong>
                  {standing.rank >= 50
                    ? 'Top ' + Math.max(1, 100 - standing.rank)
                    : 'Bottom ' + Math.max(1, standing.rank)}%
                </strong>
                <span>
                  {#if standing.preliminary}
                    <span class="score-state-note">Prelim</span>
                  {:else if standing.locked && standing.historicalRank !== null && standing.historicalRank !== standing.rank}
                    <span class="score-state-note">Was P{standing.historicalRank}</span>
                  {/if}
                  {#if standing.runs != null}
                    {standing.runs.toLocaleString('en-US')}
                    {#if example}<span class="sample-label">example</span>{/if}
                    runs
                  {/if}
                </span>
              </div>
              <div
                class="percentile"
                aria-hidden="true"
              >
                <span style:width={standing.rank + '%'}></span>
                {#if target}
                  <i style:left={target.rank + '%'}></i>
                {/if}
              </div>
              <div class="standing-line">
                {#if target}
                  <span class="comparison-name">
                    {target.gap.toLocaleString('en-US')} rating to P{target.rank}
                  </span>
                {:else}
                  <span class="comparison-name">
                    {scenarioLabel(report.scenarioId) ?? 'Scenario'}
                  </span>
                {/if}
                {#if standing.difference !== null}
                  <span>{signed(standing.difference)} vs median</span>
                {/if}
              </div>
            </div>
          {:else}
            <div
              class="score-status"
              role={fullReport ? 'status' : undefined}
            >
              {#if !fullReport}
                <strong>Log score</strong>
              {/if}
              {#if run.rank_score == null || run.rank_score <= 0}
                <span>No final rating</span>
              {:else if paceRequest.status === 'loading'}
                <span>Comparing runs...</span>
              {:else if paceRequest.status === 'error'}
                <span>Comparison unavailable</span>
                {#if fullReport}
                  <Button
                    size="sm"
                    variant="secondary"
                    ariaLabel="Retry log score"
                    onclick={paceRequest.retry}
                  >
                    Retry
                  </Button>
                {/if}
              {:else if fullReport && !paceScenario}
                <span>No benchmark for this scenario</span>
              {:else if fullReport && paceScenario && paceScenario.runs < 10}
                <span>{paceScenario.runs} of 10 required runs recorded</span>
              {:else}
                <span>{bound?.description ?? 'No comparable rating'}</span>
              {/if}
            </div>
          {/if}
        </div>
        <div class="final-rating">
          {#if report.rankScore > 0}
            <RankBadge
              score={report.rankScore}
              size="lg"
            />
          {/if}
          <div>
            <span>
              {run.rank_score == null && report.rankScore > 0 ? 'Stat estimate' : 'Final rating'}
            </span>
            <strong>{report.rankScore > 0 ? report.rankScore.toLocaleString('en-US') : '-'}</strong>
          </div>
        </div>
      </div>

      <div class="run-hero-actions">
        {#if hasTurnLog}
          <Button
            icon="chevron"
            ariaExpanded={showSummary}
            size="sm"
            variant="ghost"
            title={showSummary ? 'Hide summary' : 'Show summary'}
            ariaLabel={showSummary ? 'Hide summary' : 'Show summary'}
            onclick={() => (expandedSummary = !showSummary)}
          >
            Summary
          </Button>
        {/if}
        {#if example || (sharedView && sharedLink)}
          <Button
            variant="secondary"
            size="sm"
            icon="copy"
            ariaLabel={copyStatus || copyLabel}
            title={copyStatus || copyLabel}
            onclick={() => void handleCopyShareLink()}
          >
            {copyStatus || 'Copy link'}
          </Button>
        {/if}
        {#if onClose}
          <Button
            variant="ghost"
            size="sm"
            icon="arrow-left"
            ariaLabel="Back to Runs"
            title="Back to Runs"
            onclick={onClose}
          >
            Back to Runs
          </Button>
        {/if}
      </div>
    </div>

    {#if !hasTurnLog}
      <p class="training-muted">
        {sharedView && run.share_scope === 'summary_only'
          ? 'The trainer shared the summary only.'
          : 'No turn log is available for this run.'}
      </p>
    {:else if report.turns.length < run.turn_count}
      <p class="training-muted">
        Showing {report.turns.length} of {run.turn_count} recorded turns.
      </p>
    {/if}
    {#if showSummary}
      {#if benchmark && !standing}
        <div
          class="run-parse-callout"
          style:--parse-accent={report.parseTier.color}
          style:--parse-surface={report.parseTier.bg}
          title="Percentile finish within this scenario benchmark"
        >
          <div class="run-parse-ring">
            <strong>P{Math.round(report.parsePct)}</strong>
            <small>{report.parseTier.label}</small>
          </div>
          <div class="run-parse-copy">
            <div class="run-parse-headline-row">
              <strong>{report.luck.parseHeadline}</strong>
              <span class="run-luck-verdict">{report.luck.verdict}</span>
            </div>
            <div class="run-parse-signals">
              {#if report.deltaVsP50Score !== null}
                <span class={report.deltaVsP50Score >= 0 ? 'lift-pos' : 'lift-neg'}>
                  {formatSigned(report.deltaVsP50Score)} vs P50
                </span>
              {/if}
              {#if report.deltaVsP90Score !== null}
                <span class={report.deltaVsP90Score >= 0 ? 'lift-pos' : 'lift-neg'}>
                  {formatSigned(report.deltaVsP90Score)} vs P90
                </span>
              {/if}
              {#if hasTurnLog}
                <span>
                  {report.totalRainbows}
                  {report.totalRainbows === 1 ? 'rainbow' : 'rainbows'} ({report.luck
                    .rainbowRatePct}%)
                </span>
                <span>{report.totalFailures} fails</span>
                {#if report.luck.medianOrangeTurn !== null}
                  <span>Orange @ T{report.luck.medianOrangeTurn}</span>
                {/if}
              {:else if report.luck.luckScore !== null}
                <span>Spark Luck {report.luck.luckScore.toFixed(1)}</span>
              {/if}
            </div>
          </div>
        </div>
      {/if}
      <div
        class="run-kpi-strip"
        class:with-training={hasTurnLog}
      >
        <div>
          <span>Total stats</span>
          <strong>{report.statSum.toLocaleString('en-US')}</strong>
        </div>
        <div>
          <span>
            <span class="sp-prefix">Unspent</span>
            SP
          </span>
          <strong>{report.unspentSp.toLocaleString('en-US')}</strong>
        </div>
        {#if fullReport}
          <div class="effective-sp">
            <InspectPopover
              label="How Effective SP is calculated"
              openOnHover
            >
              {#snippet trigger()}
                <span>
                  <span class="full-label">Effective SP</span>
                  <span class="short-label">Eff. SP</span>
                  <InfoIcon />
                </span>
              {/snippet}
              <p>{spDetail}</p>
            </InspectPopover>
            <strong>{skillCost?.toLocaleString('en-US') ?? '-'}</strong>
          </div>
        {:else}
          <div>
            <span>Skills</span>
            <strong>{learned.length > 0 ? learned.length : '-'}</strong>
          </div>
        {/if}
        <div>
          <span>Fans</span>
          <strong>{report.fans.toLocaleString('en-US')}</strong>
        </div>
        <div>
          <span>Races</span>
          <strong>{report.racesRun}</strong>
        </div>
        {#if hasTurnLog}
          <div>
            <span>Training</span>
            <strong>{report.luck.trainingTurns}</strong>
          </div>
          <div>
            <span>Friendship</span>
            <strong>{report.totalRainbows}</strong>
          </div>
          <div>
            <span>{risk.estimated ? 'Est. failures' : 'Failures'}</span>
            {#if risk.eligible.length}
              <strong
                title={risk.failures +
                  ' failures in ' +
                  risk.eligible.length +
                  ' measured turns, ' +
                  risk.expected.toFixed(2) +
                  ' expected'}
              >
                {risk.failures}
                <small>/ {risk.expected.toFixed(2)} exp.</small>
              </strong>
            {:else}
              <strong
                title={risk.uncertain
                  ? risk.uncertain + ' inferred training choices'
                  : 'No measured training rolls'}
              >
                -
              </strong>
            {/if}
          </div>
        {/if}
      </div>
      <div class="final-build">
        {@render finalStats()}
        {#if report.deck.length > 0 && resolvedSection !== 'deck'}
          <div
            class="run-deck-bar"
            aria-label="Support card deck"
          >
            <div class="run-deck-cards">
              {#each report.deck as slot, slotIdx (`${slot.card_id}-${slot.limit_break}-${slotIdx}`)}
                {@const name = cardName(slot.card_id)}
                {@const limitBreak = slot.assumedLimitBreak ? null : slot.limit_break}
                <div
                  class="run-deck-card"
                  title={name}
                >
                  <Artwork
                    kind="card"
                    size="sm"
                    src={supportCardHalf(slot.card_id)}
                    alt={name}
                  />
                  <div class="run-deck-card-meta">
                    <span class="run-deck-card-name">{name}</span>
                    <LimitBreak value={limitBreak} />
                  </div>
                </div>
              {/each}
            </div>
          </div>
        {/if}
      </div>
    {/if}
  </section>

  <nav
    class="run-section-nav"
    aria-label="Run breakdown sections"
  >
    {#each sectionTabs as tab (tab.id)}
      <button
        type="button"
        class="run-section-tab"
        aria-label={tab.label}
        class:is-active={resolvedSection === tab.id}
        aria-current={resolvedSection === tab.id ? 'page' : undefined}
        onclick={() => {
          showSection(tab.id);
        }}
      >
        <span class="full-label">{tab.label}</span>
        <span
          aria-hidden="true"
          class="short-label"
        >
          {{
            timeline: 'Turns',
            rng: 'RNG',
            events: 'Events',
            scenario: report.scenarioId === 5 ? 'Tree' : 'Mode',
            deck: 'Deck',
            build: 'Build',
            races: 'Races',
            audit: 'Log'
          }[tab.id]}
        </span>
        {#if tab.count !== undefined}
          <span class="run-section-count">{tab.count}</span>
        {/if}
      </button>
    {/each}
  </nav>

  {#if resolvedSection === 'events' && hasTurnLog}
    <section class="training-card event-report">
      <EventLog
        bind:filters={eventFilters}
        {inheritance}
        {conditionName}
        {steps}
        {skillName}
        {cardName}
        inspect={inspectTurn}
      />
    </section>
  {:else if resolvedSection === 'scenario' && hasTurnLog}
    <section>
      <ScenarioReport
        {steps}
        scenarioId={report.scenarioId}
        inspect={inspectTurn}
      />
    </section>
  {:else if resolvedSection === 'rng' && hasTurnLog}<section class:rolls={fullReport}>
      {#if fullReport}
        <RunLuckOverview
          {readings}
          {steps}
          openScenario={() => showSection('scenario')}
        />
        <div
          class="roll-details"
          class:paired={inheritance.length > 0}
        >
          <InheritanceResults
            report={activations}
            {traineeName}
            {inspectTurn}
          />
          <HintResults
            summary={hints}
            {skills}
            {inspectTurn}
            {cardName}
          />
        </div>
      {/if}
      <RiskReport
        framed={fullReport}
        careerLuck={luck}
        bind:preference={preferredStat}
        cards={report.placementCards}
        supports={supportCards}
        openDeck={() => showSection('deck')}
        openScenario={() => showSection('scenario')}
        turns={report.turns}
        inspect={inspectTurn}
      />
    </section>
  {:else if resolvedSection === 'timeline' && hasTurnLog}
    <section
      class="timeline-report"
      class:training-card={!fullReport}
      aria-label="Interactive turn timeline and turn inspector"
    >
      <div
        class="timeline-chart"
        class:training-card={fullReport}
      >
        {#snippet switchView()}
          <SegmentedControl
            compact
            label="Timeline view"
            options={[
              { value: 'graph', label: 'Graph' },
              { value: 'grid', label: 'Grid' }
            ]}
            value={historyView}
            onchange={(value) => (historyView = value)}
          />
        {/snippet}
        {#if historyView === 'graph'}
          <TurnGraph
            {fullReport}
            {steps}
            active={selectedTurnIndex}
            {example}
            scenario={scenarioLabel(report.scenarioId) ?? 'this scenario'}
            pace={pace.turns}
            {luck}
            {switchView}
            select={selectTurn}
          />
        {:else}
          <div class="training-card-head grid-controls">
            <h3>Turn history</h3>
            {@render switchView()}
            <SegmentedControl
              compact
              label="Turn display"
              value={historyMode}
              options={historyOptions}
              onchange={(value) => (turnMetric = value)}
            />
          </div>
        {/if}
        {#if (pace.turns.size && (historyView === 'graph' || historyMode === 'pace')) || luck.lucky || luck.unlucky}
          <div class="history-overview">
            {#if pace.turns.size && (historyView === 'graph' || historyMode === 'pace')}
              {@const { peak, rise, drop } = pace}
              <div class="pace-jumps">
                {#if peak}
                  <Button
                    size="sm"
                    variant="secondary"
                    onclick={() => inspectTurn(peak.turn)}
                  >
                    Peak <strong style:color={getParseTier(peak.rank).color}>
                      P{peak.rank}
                    </strong>
                    T{peak.turn}
                  </Button>
                {/if}
                {#if rise}
                  <Button
                    size="sm"
                    variant="secondary"
                    onclick={() => inspectTurn(rise.turn)}
                  >
                    Rise <strong class="up">{signed(rise.change)}</strong>
                    T{rise.turn}
                  </Button>
                {/if}
                {#if drop}
                  <Button
                    size="sm"
                    variant="secondary"
                    onclick={() => inspectTurn(drop.turn)}
                  >
                    Drop <strong class="down">{signed(drop.change)}</strong>
                    T{drop.turn}
                  </Button>
                {/if}
              </div>
            {/if}
            {#if luck.lucky || luck.unlucky}
              <div class="luck-jumps">
                {#each [luck.lucky, luck.unlucky] as moment}
                  {#if moment}
                    <Button
                      size="sm"
                      variant="secondary"
                      onclick={() => inspectTurn(moment.turn)}
                    >
                      <strong
                        class:up={moment.lucky}
                        class:down={!moment.lucky}
                      >
                        {moment.lucky ? 'Luckiest' : 'Unluckiest'} T{moment.turn}
                      </strong>
                      <span>{moment.label}</span>
                      <b>{chanceLabel(moment.chance)}</b>
                    </Button>
                  {/if}
                {/each}
              </div>
            {/if}
          </div>
        {/if}
        {#if historyView === 'grid' || paceRequest.status === 'error' || paceRequest.status === 'loading' || !pace.turns.size}
          <div class="history-key">
            {#if historyView === 'grid' && historyMode === 'pace'}
              <Disclosure
                size="sm"
                title={(example ? 'Example percentiles' : 'Stat percentiles') +
                  ' / ' +
                  scenarioLabel(report.scenarioId)}
              >
                P90 means your five starting stats combined are in the top 10% at this turn. Rise
                and drop compare the next turn with this one. Your finish ranks by rating.
                {#if example}The comparison uses illustrative scores.{:else}Each turn needs at least
                  10 runs in this scenario.{/if}
              </Disclosure>
            {:else if historyView === 'grid' && historyMode === 'luck'}
              <Disclosure
                size="sm"
                title="How friendship luck works"
                icon="info"
              >
                Your rank reflects how often fewer bonded cards would land on their own stat,
                counting half of ties. It includes all offers. Forced and incomplete boards are
                excluded.
              </Disclosure>
            {:else if historyView === 'grid' && historyMode === 'gain'}
              Net stat change by the next turn, including events.
            {:else if historyView === 'grid'}
              Energy before choosing an action.
            {/if}
            {#if paceRequest.status === 'error'}
              <span>Stat pace unavailable.</span>
              <Button
                size="sm"
                variant="ghost"
                onclick={paceRequest.retry}
              >
                Retry
              </Button>
            {:else if paceRequest.status === 'loading'}
              <span>Loading stat pace...</span>
            {:else if !pace.turns.size}
              <span>No comparable turns recorded.</span>
            {/if}
          </div>
        {/if}
        {#if historyView === 'grid'}
          <div
            class="turn-filter-bar"
            role="toolbar"
            aria-label="Highlight turn actions"
          >
            {#each actionFilterPills as pill (pill.key)}
              <button
                type="button"
                class={`turn-filter-pill ${pill.tone ? `tone-${pill.tone}` : ''}`}
                class:is-active={turnActionFilter === pill.key}
                onclick={() => (turnActionFilter = pill.key)}
              >
                <span>{pill.label}</span>
                <strong>{pill.count}</strong>
              </button>
            {/each}
          </div>

          <div class="turn-phase-groups">
            {#each turnsByPhase as group (group.phase)}
              <div class="turn-phase-group">
                <span class="turn-phase-label">{group.phase}</span>
                <div class="turn-cell-grid">
                  {#each group.rows as row (row.turn)}
                    {@const isMatch = matchesTurnFilter(row, turnActionFilter)}
                    {@const rank =
                      historyMode === 'luck'
                        ? luck.boards.get(row.turn)?.percentile
                        : pace.turns.get(row.turn)?.rank}
                    {@const parsed = historyMode === 'pace' || historyMode === 'luck'}
                    {@const measure = turnMetricValue(row)}
                    {@const isSelected = effectiveSelectedTurnNum === row.turn}
                    <button
                      type="button"
                      class={`turn-cell tone-${turnCellTone(row)}`}
                      class:is-summer={row.isSummerCamp}
                      aria-pressed={isSelected}
                      aria-label={'Turn ' +
                        row.turn +
                        ', ' +
                        (stepsByTurn.get(row.turn)?.action ?? 'Unknown') +
                        ', ' +
                        historyOptions.find((o) => o.value === historyMode)?.label +
                        ' ' +
                        measure}
                      class:is-rainbow={row.isRainbow}
                      class:is-failed={row.failed}
                      class:is-dimmed={turnActionFilter !== 'all' && !isMatch}
                      class:is-selected={isSelected}
                      title={'T' +
                        row.turn +
                        ' / ' +
                        row.calendarLabel +
                        ' / ' +
                        (stepsByTurn.get(row.turn)?.action ?? 'Unknown') +
                        ', ' +
                        signed(stepsByTurn.get(row.turn)?.gain('Stats') ?? null) +
                        ' stats'}
                      onclick={() => selectTurn(row.turn)}
                    >
                      <span class="turn-cell-meta">
                        <span class="turn-cell-num">{row.turn}</span>
                        <span class="turn-cell-code">{turnCellCode(row)}</span>
                      </span>
                      <strong
                        class="turn-measure"
                        style:color={parsed && rank != null ? getParseTier(rank).color : undefined}
                      >
                        {measure}
                      </strong>
                      {#if row.isRainbow}
                        <span
                          class="turn-cell-star"
                          aria-hidden="true"
                        >
                          ★
                        </span>
                      {/if}
                    </button>
                  {/each}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>
      {#if selectedTurn}
        {@const insight = selectedStep ? insightTurn(selectedStep) : null}
        <div
          class="turn-inspector"
          class:training-card={fullReport}
          aria-label={`Turn ${selectedTurn.turn} inspector`}
        >
          <header
            class="turn-inspector-head"
            bind:this={turnHeading}
          >
            <div class="turn-inspector-title">
              {#if fullReport}
                <SelectField
                  id={id + '-jump'}
                  label="Jump to turn"
                  hideLabel
                  value={String(selectedTurn.turn)}
                  options={turnOptions}
                  disabled={turnOptions.length < 2}
                  onchange={(value) => selectTurn(Number(value))}
                />
              {:else}
                <strong>Turn {selectedTurn.turn} / {report.maxTurns}</strong>
              {/if}
              <span class="turn-inspector-cal">{selectedTurn.calendarLabel}</span>
              <Badge
                tone={selectedTurn.failed
                  ? 'danger'
                  : selectedTurn.isRainbow
                    ? 'warning'
                    : 'neutral'}
              >
                {#if selectedTurn.failed}
                  {selectedTurn.outcome === null ? 'Likely failed' : 'Failed'}
                  {selectedTurn.facility !== null ? FACILITY_LABELS[selectedTurn.facility] : ''}
                {:else if selectedTurn.action === 'training' && selectedTurn.facility !== null}
                  {FACILITY_LABELS[selectedTurn.facility]} Training
                  {#if selectedTurn.isRainbow}(Rainbow){/if}
                {:else}
                  {formatAction(selectedTurn.action)}
                {/if}
              </Badge>
              {#if selectedTurn.isSummerCamp}
                <Badge tone="warning">Summer Camp</Badge>
              {/if}
            </div>
            {#if fullReport && selectedStep?.next}
              <div class="turn-deltas">
                {#each TURN_RESOURCES as stat}
                  {@const change = selectedStep.gain(stat)}
                  {#if change != null}
                    <span>
                      {stat}
                      <strong
                        class:lift-pos={change > 0}
                        class:lift-neg={change < 0}
                      >
                        {signed(change)}
                      </strong>
                    </span>
                  {/if}
                {/each}
              </div>
            {/if}
            <div class="turn-inspector-nav">
              <Button
                variant="ghost"
                size="sm"
                ariaLabel="Prev Turn"
                title="Previous turn"
                icon="arrow-left"
                disabled={selectedTurnIndex <= 0}
                onclick={() => stepTurn(-1)}
              >
                Prev
              </Button>
              <Button
                variant="ghost"
                size="sm"
                ariaLabel="Next Turn"
                title="Next turn"
                icon="arrow-right"
                disabled={selectedTurnIndex < 0 || selectedTurnIndex >= report.turns.length - 1}
                onclick={() => stepTurn(1)}
              >
                Next
              </Button>
            </div>
          </header>

          {#if selectedPace || selectedBoard}
            <div class="turn-bench">
              {#if selectedPace}
                <div>
                  <strong style:color={selectedPace.color}>Stat pace P{selectedPace.rank}</strong>
                  <span>
                    {signed(selectedPace.gap)} vs median ({Math.round(
                      selectedPace.point.median
                    ).toLocaleString('en-US')})
                  </span>
                  <span>
                    Top 10% at {Math.round(selectedPace.point.topTen).toLocaleString('en-US')}
                  </span>
                  <span>
                    {selectedPace.point.runs.toLocaleString('en-US')}
                    {example ? 'example runs' : 'runs'}
                  </span>
                  {#if selectedStep?.next}
                    {@const following = pace.turns.get(selectedStep.next.turn)}
                    {#if following}<span>
                        Next turn <strong style:color={following.color}>P{following.rank}</strong>
                        ({signed(following.rank - selectedPace.rank)})
                      </span>{/if}
                  {/if}
                </div>
              {/if}
              {#if selectedBoard}
                <div>
                  <strong style:color={getParseTier(selectedBoard.percentile).color}>
                    Friendship luck P{selectedBoard.percentile}
                  </strong>
                  <span>
                    {selectedBoard.hits} of {selectedBoard.ready} on stat / {selectedBoard.expected.toFixed(
                      2
                    )} expected
                  </span>
                  <span>
                    {chanceLabel(selectedBoard.tail)} chance of {selectedBoard.hits} or {selectedBoard.high
                      ? 'more'
                      : 'fewer'}
                  </span>
                </div>
              {/if}
            </div>
          {/if}
          <div
            class="turn-inspector-grid"
            class:standalone={fullReport && !selectedTurn.offeredFacilities.length}
          >
            <div class="turn-offer-pane">
              {#if !fullReport || selectedTurn.offeredFacilities.length}
                <h4>Training choices</h4>
              {/if}
              {#if selectedTurn.offeredFacilities.length > 0}
                <div class="offer-fac-grid">
                  <div class="offer-columns table-heading">
                    <span>Facility</span>
                    <span>Gains</span>
                    <span>SP</span>
                    <span>Energy</span>
                    <span>Fail</span>
                    <span>Partners</span>
                  </div>
                  {#each selectedTurn.offeredFacilities as fac (fac.facility)}
                    {@const statMeta = STAT_META[fac.facility]}
                    {@const shard = insight?.offers.get(fac.facility)}
                    {@const scenarioOffer = selectedTurn.scenario?.facilities.get(fac.facility)}
                    <article
                      class="offer-fac-card"
                      class:is-chosen={fac.isChosen}
                      class:is-rainbow={fac.isRainbow}
                    >
                      <div class="offer-fac-head">
                        <span class="offer-fac-title">
                          {#if statMeta}
                            <img
                              src={statIcon(statMeta.key)}
                              alt=""
                              decoding="async"
                            />
                            <span>
                              {statMeta.full}{#if fac.level != null}
                                Lv{fac.level}{/if}
                            </span>
                          {/if}
                        </span>
                        <span class="offer-fac-badges">
                          {#if fac.isChosen}
                            <span class="offer-chosen-pill">
                              {selectedTurn.inferred ? 'Estimated' : 'Chosen'}
                            </span>
                          {/if}
                        </span>
                      </div>
                      <div class="offer-gains">
                        {#each STAT_META as gainMeta, gIdx (gainMeta.key)}
                          {@const gain = fac.gains[gIdx]}
                          {#if gain}
                            <span class="offer-gain-row">
                              <img
                                src={statIcon(gainMeta.key)}
                                alt={gainMeta.full}
                                width="14"
                                height="14"
                              />
                              <strong>{signed(gain)}</strong>
                            </span>
                          {/if}
                        {/each}
                      </div>
                      <span class="offer-number">{signed(fac.spGain)}</span>
                      <span class="offer-number">{signed(fac.energyDelta)}</span>
                      <span
                        class="offer-number"
                        class:danger={(fac.failRate ?? 0) >= 15}
                      >
                        {fac.failRate != null && fac.failRate >= 0 ? fac.failRate + '%' : '-'}
                      </span>
                      {#if shard}<div class="scenario-line">
                          <Shards slots={[shard]} />{shardName(shard)}{shard.doubled &&
                          insight?.filled !== 7
                            ? ' ×2'
                            : ''}
                        </div>
                      {:else if scenarioOffer}<div class="scenario-line">{scenarioOffer}</div>{/if}
                      <div class="offer-partners">
                        {#if fac.partners.length > 0}
                          {#each fac.partners as p, pIdx (`${fac.facility}-${p.targetId}-${pIdx}`)}
                            <div
                              class="offer-partner-row"
                              title={p.cardId
                                ? cardName(p.cardId)
                                : resolveTurnNpc(p.targetId)?.name}
                              class:is-rainbow={p.isRainbow}
                            >
                              {#if p.cardId}
                                <img
                                  src={supportCardHalf(p.cardId)}
                                  alt={cardName(p.cardId)}
                                  loading="lazy"
                                />
                                <span class="offer-partner-name">{cardName(p.cardId)}</span>
                              {:else}
                                {@const npc = resolveTurnNpc(p.targetId)}
                                {#if npc}
                                  <img
                                    class="is-npc"
                                    src={npc.image}
                                    alt={npc.name}
                                    loading="lazy"
                                  />
                                  <span class="offer-partner-name">{npc.name}</span>
                                {:else}
                                  <span class="offer-partner-name">Partner #{p.targetId}</span>
                                {/if}
                              {/if}
                              <span class="offer-partner-bond">{p.bond}</span>
                              {#if p.hasHint}
                                <span class="offer-hint-tag">!</span>
                              {/if}
                            </div>
                          {/each}
                        {:else}
                          <span class="offer-empty">
                            {fac.partnersRecorded ? 'No partners' : '-'}
                          </span>
                        {/if}
                      </div>
                    </article>
                  {/each}
                </div>
              {:else if !fullReport || selectedTurn.action === 'training'}
                <p class="training-muted">No facility offer snapshot recorded for this turn.</p>
              {/if}
              {#if selectedStep && selectedTurn.scenario}
                <div class="scenario-line">
                  <Button
                    variant="ghost"
                    size="sm"
                    onclick={() => showSection('scenario')}
                  >
                    {scenarioLabel(report.scenarioId)}
                  </Button>
                  {#if insight?.tree.slots && (!fullReport || insight.filled)}
                    <Shards slots={insight.tree.slots} />
                  {/if}
                  {#each scenarioNotes(selectedStep) as note}
                    <span>{note}</span>
                  {/each}
                </div>
              {/if}
              {#if selectedStep?.next}
                <TurnGainSources
                  row={selectedTurn}
                  next={selectedStep.next}
                />
              {/if}
            </div>

            <div class="turn-result-pane">
              {#if selectedStep}
                <TurnChanges
                  split={fullReport}
                  {conditionName}
                  step={selectedStep}
                  pace={selectedPace}
                  board={selectedBoard}
                  {skillName}
                  {cardName}
                  deck={report.deck}
                />
              {/if}
            </div>
          </div>
        </div>
      {/if}
    </section>
    {#if fullReport}
      <CareerGains a={careerGains(report.turns, run)} />
    {/if}
    <div class="two-col-grid">
      <section class="training-card">
        <div class="training-card-head">
          <h3>Stat progression</h3>
          <SelectField
            id="trajectory"
            hideLabel
            label="Trajectory metric"
            options={metricOptions}
            value={activeMetric}
            onchange={(v) => (metric = v as TrajectoryMetric)}
          />
        </div>
        <LazyEChartsSurface
          option={trajectoryOption}
          label="Turn by turn career stat trajectory"
          height={290}
        />
      </section>

      <section class="training-card">
        <div class="training-card-head">
          <h3>Actions by year</h3>
        </div>
        <LazyEChartsSurface
          option={phaseOption}
          label="Phase action breakdown chart"
          height={290}
        />
      </section>
    </div>
  {:else if resolvedSection === 'deck'}
    {#if !hasTurnLog && benchmark?.turn_curves.length}
      <section class="training-card">
        <div class="training-card-head">
          <h3>Final Result vs Scenario Curve</h3>
          <SegmentedControl
            label="Trajectory metric"
            compact
            options={metricOptions}
            value={activeMetric}
            onchange={(v) => (metric = v as TrajectoryMetric)}
          />
        </div>
        <LazyEChartsSurface
          option={trajectoryOption}
          label="Scenario benchmark trajectory comparison"
          height={260}
        />
      </section>
    {/if}

    {#if report.cards.length > 0}
      <SupportLog
        {steps}
        cards={report.cards}
        {cardName}
        inspect={inspectTurn}
      />
    {:else}
      <p class="training-muted">No support cards were recorded for this run.</p>
    {/if}
    {#if hasTurnLog && report.insights.length > 0}
      <div class="benchmarks">
        <Disclosure
          size="sm"
          title={'Training insights (' + report.insights.length + ')'}
        >
          {#each report.insights as item (item.title)}
            <p>
              <strong>{item.title}</strong>
              {item.detail}
            </p>
          {/each}
        </Disclosure>
      </div>
    {/if}
  {:else if resolvedSection === 'build'}
    <div class="career-build">
      {#if !showSummary || learned.length}
        <Card padding="sm">
          <div class="veteran-stats">
            {#if !showSummary}
              <div class="build-heading">
                <h4>Final stats</h4>
                <span>
                  <strong>{report.statSum.toLocaleString('en-US')}</strong>
                  total /
                  <strong>{report.unspentSp.toLocaleString('en-US')}</strong>
                  SP left
                </span>
              </div>
              {@render finalStats()}
            {/if}
            {#if learned.length > 0}
              <div class="run-learned-box">
                <div class="build-heading">
                  <h4>Learned skills ({learned.length})</h4>
                  {#if fullReport}
                    <span title={spDetail}>
                      Effective SP <strong>{skillCost?.toLocaleString('en-US') ?? '-'}</strong>
                    </span>
                  {/if}
                </div>
                {#if fullReport && !finalIds && !example}
                  <small>
                    Last recorded skills. Purchases after the final turn may be missing.
                  </small>
                {/if}
                <div class="chip-row">
                  {#each learned as sk, skIdx (`${sk.skillId}-${skIdx}`)}
                    {@render skillChip(sk.skillId, sk.level > 1 ? 'Lv' + sk.level : undefined)}
                  {/each}
                </div>
              </div>
            {/if}
          </div>
        </Card>
      {/if}
      {#if report.sparks || report.parents.length}
        <div class="build-lists">
          {#if report.sparks}<FinalSparks
              {run}
              summary={report.sparks}
              personal={!example && !sharedView && Boolean(run.account_id)}
            />{/if}
          {#if fullReport && report.parents.length}
            <RunLineage
              parents={report.parents}
              {traineeName}
            />
          {:else if report.parents.length}
            <Card padding="sm">
              <h4>Parents</h4>
              <div class="legacy">
                {#each report.parents as parent, i}
                  {@const role = 'Parent ' + (i + 1)}
                  <div class="legacy-parent">
                    <Artwork
                      src={umaOutfitIcon(parent.cardId, outfitFrame(parent.potentialLevel))}
                      unframed
                      fallbackSrc={umaPortrait(parent.cardId)}
                      alt=""
                      kind="character"
                      size="md"
                    />
                    <div>
                      <small>{role}{parent.isBorrowed ? ' / Borrowed' : ''}</small>
                      <strong>{traineeName(parent.cardId)}</strong>
                      {#if parent.blueStars || parent.pinkStars || parent.greenStars || parent.whiteCount}
                        <div class="factors">
                          {#if parent.blueStars}<span class="blue-spark">
                              {parent.blueStars}★
                            </span>{/if}
                          {#if parent.pinkStars}<span class="pink-spark">
                              {parent.pinkStars}★
                            </span>{/if}
                          {#if parent.greenStars}<span class="green-spark">
                              {parent.greenStars}★
                            </span>{/if}
                          {#if parent.whiteCount !== null}<span>
                              {parent.whiteCount} white
                            </span>{/if}
                        </div>
                      {/if}
                    </div>
                  </div>
                {/each}
              </div>
            </Card>
          {/if}
        </div>
      {/if}
      {#if (fullReport && hasTurnLog) || report.allHints.length}
        <Disclosure
          title="Skill hints"
          size="sm"
          icon="book"
        >
          {#if fullReport && hasTurnLog}
            <HintResults
              summary={hints}
              {skills}
              {inspectTurn}
              {cardName}
            />
          {:else if report.allHints.length}
            <Card padding="sm">
              <div class="run-hints-box">
                <div class="run-hints-head">
                  <h4>Hints gained ({filteredHints.length})</h4>
                  {#if report.allHints.length > 4}
                    <input
                      type="search"
                      class="inline-input"
                      aria-label="Filter hints by skill or turn"
                      placeholder="Skill or turn"
                      bind:value={hintSearch}
                    />
                  {/if}
                </div>
                {#if filteredHints.length > 0}
                  <div class="run-hints-list">
                    {#each filteredHints as entry, hIdx (`${entry.turn}-${entry.skillId}-${hIdx}`)}
                      <button
                        type="button"
                        class="run-hint-item"
                        onclick={() => inspectTurn(entry.turn)}
                      >
                        <strong>T{entry.turn}</strong>
                        {@render skillChip(entry.skillId, hintLabel(entry) || undefined)}
                        <small>{entry.calendarLabel}</small>
                      </button>
                    {/each}
                  </div>
                {:else}
                  <p class="training-muted">
                    {report.allHints.length > 0
                      ? 'No hints match that filter.'
                      : 'No skill hints recorded.'}
                  </p>
                {/if}
              </div>
            </Card>
          {/if}
        </Disclosure>
      {/if}
      <Disclosure
        title={'Race history (' + (report.races.length || report.racesRun) + ')'}
        size="sm"
        icon="flag"
      >
        <Card padding="sm">
          {#if report.races.length}
            <div class="race-result labels table-heading">
              <span>Turn</span>
              <span class="race-name">
                Race
                <span>Calendar</span>
              </span>
              <span>Fan gain</span>
              <span>Total fans</span>
            </div>
            {#each report.races as race (race.turn)}
              <button
                type="button"
                class="race-result"
                onclick={() => inspectTurn(race.turn)}
              >
                <strong>T{race.turn}</strong>
                <span class="race-name">
                  {race.raceName}
                  <small>{race.calendarLabel}</small>
                </span>
                <span class="lift-pos">
                  {race.fanGain > 0 ? '+' + race.fanGain.toLocaleString('en-US') : '-'}
                </span>
                <span>{race.totalFans.toLocaleString('en-US')}</span>
              </button>
            {/each}
          {:else}
            <p class="training-muted">
              {report.racesRun ? 'Race turns were not recorded.' : 'No races recorded.'}
            </p>
          {/if}
        </Card>
      </Disclosure>
      <Disclosure
        title="Rewards and drop rates"
        size="sm"
        icon="gift"
      >
        <div class="build-lists">
          <RewardLog
            {run}
            personal={!example && !sharedView && Boolean(run.account_id)}
            starts={report.races}
          />
        </div>
      </Disclosure>
    </div>
    {#if benchmarkTiers.length > 0}
      <div class="benchmarks">
        <Disclosure
          size="sm"
          title="Scenario benchmarks"
        >
          <div class="training-card-head">
            <span class="training-muted">
              {benchmark?.sample_runs.toLocaleString('en-US')} runs sampled
            </span>
          </div>
          <div class="training-table-wrap">
            <table class="training-table">
              <thead>
                <tr>
                  <th>Tier</th>
                  <th class="num-cell">Rating Cutoff</th>
                  <th class="num-cell">Delta</th>
                  <th class="num-cell">5-Stat Cutoff</th>
                  <th class="num-cell">Delta</th>
                </tr>
              </thead>
              <tbody>
                {#each benchmarkTiers as row (row.label)}
                  {@const scoreDelta = Math.round(report.rankScore - row.score)}
                  {@const statDelta = Math.round(report.statSum - row.statSum)}
                  <tr>
                    <td
                      style:color={row.color}
                      class="tier-label-cell"
                    >
                      {row.label}
                    </td>
                    <td class="num-cell">{Math.round(row.score).toLocaleString('en-US')}</td>
                    <td class="num-cell">
                      <span class={scoreDelta >= 0 ? 'lift-pos' : 'lift-neg'}>
                        {formatSigned(scoreDelta)}
                      </span>
                    </td>
                    <td class="num-cell">{Math.round(row.statSum).toLocaleString('en-US')}</td>
                    <td class="num-cell">
                      <span class={statDelta >= 0 ? 'lift-pos' : 'lift-neg'}>
                        {formatSigned(statDelta)}
                      </span>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </Disclosure>
      </div>
    {/if}
  {:else if resolvedSection === 'races' && careerRaces}
    <Card padding="sm">
      {@render careerRaces(report.races)}
    </Card>
  {:else if resolvedSection === 'audit' && hasTurnLog && fullReport}
    <Card padding="sm">
      <TurnLedger
        {inheritance}
        {steps}
        bind:filters={ledgerFilters}
        phases={turnsByPhase}
        actions={actionFilterPills}
        selected={effectiveSelectedTurnNum}
        pace={pace.turns}
        boards={luck.boards}
        {skillChip}
        inspect={inspectTurn}
      />
    </Card>
  {:else if resolvedSection === 'audit' && hasTurnLog}
    <Card padding="sm">
      <section class="log-section">
        <div class="training-card-head">
          <h3>Turn log ({filteredTurns.length} / {report.turns.length})</h3>
          <div class="chip-row">
            <SegmentedControl
              label="Filter turns by phase"
              compact
              options={[
                { value: 'all', label: 'All Phases' },
                ...PHASES.map((phase) => ({ value: phase, label: phase }))
              ]}
              value={phaseFilter}
              onchange={(v) => (phaseFilter = v)}
            />
            <button
              type="button"
              class="filter-pill"
              aria-pressed={onlyHighlights}
              class:is-active={onlyHighlights}
              onclick={() => (onlyHighlights = !onlyHighlights)}
            >
              Key turns
            </button>
          </div>
        </div>

        <div class="audit-table-scroll">
          <table class="turn-ledger">
            <caption>
              Values at the start of each turn, with net gains to the next turn. * Inferred action
            </caption>
            <thead>
              <tr>
                <th>Turn</th>
                {#if pace.turns.size}<th class="num-cell">Pace</th>{/if}
                {#if luck.boards.size}<th class="num-cell">Friendship</th>{/if}
                <th>Calendar</th>
                <th>Action</th>
                <th class="num-cell">5-Stat</th>
                <th class="num-cell">SPD</th>
                <th class="num-cell">STA</th>
                <th class="num-cell">POW</th>
                <th class="num-cell">GUT</th>
                <th class="num-cell">WIT</th>
                <th class="num-cell">Energy</th>
                <th class="num-cell">SP</th>
                <th class="num-cell">Bonds 80+</th>
                <th>Hints</th>
              </tr>
            </thead>
            <tbody>
              {#each filteredTurns as row (row.turn)}
                <tr
                  class="is-clickable"
                  onclick={() => selectTurn(row.turn, true)}
                >
                  <td>
                    <button
                      class="luck-link"
                      onclick={(e) => {
                        e.stopPropagation();
                        inspectTurn(row.turn);
                      }}
                    >
                      T{row.turn}
                    </button>
                  </td>
                  {#if pace.turns.size}
                    {@const current = pace.turns.get(row.turn)}
                    <td
                      class="num-cell"
                      data-label="Pace"
                    >
                      {#if current}<strong style:color={current.color}>
                          P{current.rank}
                        </strong>{:else}-{/if}
                    </td>
                  {/if}
                  {#if luck.boards.size}
                    {@const board = luck.boards.get(row.turn)}
                    <td
                      class="num-cell"
                      data-label="Friendship"
                    >
                      {#if board}<strong style:color={getParseTier(board.percentile).color}>
                          P{board.percentile}
                        </strong>{:else}-{/if}
                    </td>
                  {/if}
                  <td class="calendar">{row.calendarLabel}</td>
                  <td class="decision">
                    {#if row.inferred}*{/if}{#if row.failed}
                      <Badge tone="danger">
                        {row.outcome === null ? 'Likely failed' : 'Failed'}
                        {row.facility !== null ? FACILITY_LABELS[row.facility] : ''}
                      </Badge>
                    {:else if row.isRainbow}
                      <Badge tone="warning">
                        ★ Rainbow {row.facility !== null ? FACILITY_LABELS[row.facility] : ''}
                      </Badge>
                    {:else if row.action === 'training' && row.facility !== null}
                      {FACILITY_LABELS[row.facility]}
                      {#if row.failRate !== null && row.failRate > 0}
                        <small class="training-muted">({row.failRate}%)</small>
                      {/if}
                    {:else}
                      {formatAction(row.action)}
                    {/if}
                  </td>
                  <td
                    class="num-cell total"
                    data-label="Stats"
                  >
                    <strong>
                      {row.recorded.stats ? row.statSum.toLocaleString('en-US') : '-'}
                    </strong>
                  </td>
                  {#each [0, 1, 2, 3, 4] as i (i)}
                    {@const delta =
                      stepsByTurn.get(row.turn)?.gain(STAT_META[i]?.full ?? 'Stats') ?? 0}
                    <td
                      class="num-cell single-stat"
                      data-label={STAT_META[i]?.full}
                    >
                      {row.recorded.stats ? row.stats[i] : '-'}
                      {#if delta !== 0}
                        <small class={delta > 0 ? 'lift-pos' : 'lift-neg'}>
                          {delta > 0 ? `+${delta}` : delta}
                        </small>
                      {/if}
                    </td>
                  {/each}
                  <td
                    class="num-cell"
                    data-label="Energy"
                  >
                    {#if row.recorded.energy}{row.energy}/{row.maxEnergy}{:else}-{/if}
                  </td>
                  <td
                    class="num-cell"
                    data-label="SP"
                  >
                    {row.recorded.sp ? row.skillPoints : '-'}
                  </td>
                  <td
                    class="num-cell"
                    data-label="Bonds 80+"
                  >
                    {row.orangeBonds}
                  </td>
                  <td
                    class="log-hints"
                    class:empty={!row.hintsGained.length}
                  >
                    {#if row.hintsGained.length > 0}
                      <div class="chip-row">
                        {#each row.hintsGained as hint (hint.skillId)}
                          {@render skillChip(hint.skillId, hintLabel(hint) || undefined)}
                        {/each}
                      </div>
                    {:else}
                      <span class="training-muted">-</span>
                    {/if}
                  </td>
                </tr>
              {:else}<tr>
                  <td
                    colspan={13 +
                      Number(Boolean(pace.turns.size)) +
                      Number(Boolean(luck.boards.size))}
                  >
                    No turns match these filters.
                  </td>
                </tr>{/each}
            </tbody>
          </table>
        </div>
      </section>
    </Card>
  {/if}
</div>

<style>
  @import './training.css';
  @import './report/parse-colors.css';
  @import './run-responsive.css';
  @import './report/finish.css';
  @import './report/sections.css';
  @import '@/components/data/table-heading.css';
</style>
