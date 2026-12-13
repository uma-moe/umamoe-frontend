<script lang="ts">
  import './training.css';
  import { ownerRunPath, sharedRunPath } from './run-links';
  import { onMount, onDestroy } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import MoodBadge from '@/components/game/MoodBadge.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import { copyText } from '@/lib/clipboard';
  import {
    characterIcon,
    statIcon,
    supportCardHalf,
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
  import type { ScenarioBenchmarks } from './training-types';

  interface Props {
    run: TrainingRunDetail;
    benchmark?: ScenarioBenchmarks | null;
    characters?: ReadonlyMap<number, CharacterData>;
    supportCards?: ReadonlyMap<number, SupportCardData>;
    skills?: ReadonlyMap<number, SkillData>;
    syncHash?: boolean;
    sharedView?: boolean;
    onClose?: () => void;
  }

  let {
    run,
    benchmark = null,
    characters = new Map(),
    supportCards = new Map(),
    skills = new Map(),
    syncHash = true,
    sharedView = false,
    onClose
  }: Props = $props();

  type RunSectionTab = 'timeline' | 'deck' | 'build' | 'audit';
  type TurnFilterKey =
    | 'all'
    | 'speed'
    | 'stamina'
    | 'power'
    | 'guts'
    | 'wit'
    | 'race'
    | 'rest'
    | 'recreation'
    | 'infirmary'
    | 'rainbow'
    | 'failed';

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

  let activeSection = $state<RunSectionTab>('timeline');
  let userPickedSection = $state(false);
  let metric = $state<TrajectoryMetric>('stat_sum');
  let turnActionFilter = $state<TurnFilterKey>('all');
  let selectedTurnNum = $state<number | null>(null);
  let turnHeading = $state<HTMLElement>();
  let phaseFilter = $state<'all' | 'Junior' | 'Classic' | 'Senior' | 'Finals'>('all');
  let onlyHighlights = $state(false);
  let hintSearch = $state('');
  let copyStatus = $state('');
  let resetCopy: ReturnType<typeof setTimeout> | undefined;
  const hasShare = $derived(run.visibility !== 'private' && Boolean(run.share_id));
  const copyLabel = $derived(hasShare ? 'Copy shared link' : 'Copy private link');

  const cardTypeMap = $derived.by(() => {
    const map = new Map<number, number>();
    for (const [id, card] of supportCards) {
      const idx = supportCardTypeToIndex(card.type);
      if (idx >= 0) map.set(id, idx);
    }
    return map;
  });

  const report = $derived(analyzeTrainingRun(run, benchmark, cardTypeMap));
  const hasTurnLog = $derived(report.turns.length > 0);
  const resolvedSection = $derived<RunSectionTab>(
    !hasTurnLog && !userPickedSection ? 'deck' : activeSection
  );

  const sectionTabs = $derived.by<Array<{ id: RunSectionTab; label: string; count?: number }>>(
    () => {
      const tabs: Array<{ id: RunSectionTab; label: string; count?: number }> = [];
      if (hasTurnLog) {
        tabs.push({ id: 'timeline', label: 'Timeline', count: report.turns.length });
      }
      tabs.push({ id: 'deck', label: 'Deck', count: report.cards.length || undefined });
      tabs.push({
        id: 'build',
        label: 'Build',
        count: report.races.length || report.racesRun || undefined
      });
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

  const phaseOptions = [
    { value: 'all', label: 'All Phases' },
    { value: 'Junior', label: 'Junior' },
    { value: 'Classic', label: 'Classic' },
    { value: 'Senior', label: 'Senior' },
    { value: 'Finals', label: 'Finals' }
  ];

  const metricOptions = $derived(
    hasTurnLog
      ? [
          { value: 'stat_sum', label: benchmark ? 'Stats vs average' : 'Stat total' },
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

  const trajectoryOption = $derived(
    buildTurnTrajectoryChart($theme, report.turns, benchmark, activeMetric, {
      statSum: report.statSum,
      score: report.rankScore,
      sp: report.unspentSp,
      fans: report.fans
    })
  );
  const phaseOption = $derived(buildPhaseMixChart($theme, report.phases));

  const turnByNumber = $derived(new Map(report.turns.map((row) => [row.turn, row])));

  const defaultSelectedTurn = $derived.by(() => {
    if (report.turns.length === 0) return null;
    const peak = report.turns.reduce(
      (best, row) => (row.totalStatGain > best.totalStatGain ? row : best),
      report.turns[0]!
    );
    return peak.turn;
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

  const nextAfterSelectedTurn = $derived<AnalyzedTurnRow | null>(
    selectedTurnIndex >= 0 && selectedTurnIndex + 1 < report.turns.length
      ? (report.turns[selectedTurnIndex + 1] ?? null)
      : null
  );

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

  const maxCardStatAttr = $derived(
    Math.max(1, ...report.cards.map((card) => card.attributedStatSum))
  );

  const filteredTurns = $derived(
    report.turns.filter((t) => {
      if (phaseFilter !== 'all' && t.phase !== phaseFilter) return false;
      if (
        onlyHighlights &&
        !t.isRainbow &&
        !t.failed &&
        t.action !== 'race' &&
        t.hintsGained.length === 0
      ) {
        return false;
      }
      return true;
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

  onMount(() => {
    if (!syncHash || typeof window === 'undefined') return;
    const match = window.location.hash.match(/^#t=(\d+)$/);
    if (match) {
      const target = Number(match[1]);
      if (turnByNumber.has(target)) {
        selectedTurnNum = target;
      }
    }
  });

  $effect(() => {
    if (selectedTurnNum === null || !turnHeading) return;
    turnHeading.scrollIntoView({ block: 'nearest' });
  });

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

  function matchesTurnFilter(row: AnalyzedTurnRow): boolean {
    if (turnActionFilter === 'all') return true;
    if (turnActionFilter === 'rainbow') return row.isRainbow;
    if (turnActionFilter === 'failed') return row.failed;
    if (turnActionFilter === 'speed') return row.action === 'training' && row.facility === 0;
    if (turnActionFilter === 'stamina') return row.action === 'training' && row.facility === 1;
    if (turnActionFilter === 'power') return row.action === 'training' && row.facility === 2;
    if (turnActionFilter === 'guts') return row.action === 'training' && row.facility === 3;
    if (turnActionFilter === 'wit') return row.action === 'training' && row.facility === 4;
    return row.action === turnActionFilter;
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
    const includeTurn = !hasShare || run.share_scope === 'full_replay';
    const hash = includeTurn && effectiveSelectedTurnNum ? `#t=${effectiveSelectedTurnNum}` : '';
    const path =
      hasShare && run.share_id
        ? sharedRunPath(run.share_id)
        : ownerRunPath(run.account_id, run.run_id);
    const ok = await copyText(window.location.origin + path + hash);
    copyStatus = ok ? 'Link copied' : 'Copy failed';
    clearTimeout(resetCopy);
    resetCopy = setTimeout(() => {
      copyStatus = '';
    }, 2000);
  }
</script>

<div class="training-stack run-breakdown">
  <section
    class="run-hero-card"
    aria-label="Run performance scorecard"
  >
    <div class="run-hero-top">
      <div class="run-identity">
        <Artwork
          src={report.cardId ? umaPortrait(report.cardId) : undefined}
          alt={traineeName(report.cardId)}
          kind="character"
          size="md"
        />
        <div class="run-identity-body">
          <div class="run-title-row">
            <h2>{traineeName(report.cardId)}</h2>
            {#if traineeSubtitle(report.cardId)}
              <span class="run-subtitle">{traineeSubtitle(report.cardId)}</span>
            {/if}
          </div>
          <div class="run-meta-badges">
            <Badge tone="neutral">
              {scenarioLabel(report.scenarioId) ?? `Scenario ${report.scenarioId}`}
            </Badge>
            <Badge tone={report.runMode === 'manual' ? 'success' : 'neutral'}>
              {report.runMode === 'manual' ? 'Manual Career' : 'Independent'}
            </Badge>
            {#if report.turnCount > 0}
              <Badge tone="neutral">{report.turnCount} turns</Badge>
            {/if}
            {#if report.playerLabel && !(sharedView && run.redact_trainer)}
              <span class="run-meta-note">by {report.playerLabel}</span>
            {/if}
            {#if formatDate(report.completedAt)}
              <span class="run-meta-note">{formatDate(report.completedAt)}</span>
            {/if}
          </div>
        </div>
      </div>

      <div class="run-hero-actions">
        <Button
          variant="secondary"
          size="sm"
          icon="copy"
          onclick={() => void handleCopyShareLink()}
        >
          {copyStatus || copyLabel}
        </Button>
        {#if onClose}
          <Button
            variant="ghost"
            size="sm"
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
    <div class="run-score-band">
      {#if benchmark}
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
                <span>{report.totalRainbows} rainbows ({report.luck.rainbowRatePct}%)</span>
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
      {:else if hasTurnLog}
        <div class="run-signals">
          <strong>Training outcomes</strong>
          <span>{report.totalRainbows} rainbows / {report.luck.trainingTurns} training turns</span>
          <span>{report.totalFailures} failed trainings</span>
        </div>
      {/if}

      <div class="run-kpi-strip">
        <div class="run-kpi-box">
          <small>Rating</small>
          <div class="run-kpi-rating">
            {#if report.rankScore > 0}
              <RankBadge
                score={report.rankScore}
                size="sm"
              />
              <strong>{report.rankScore.toLocaleString('en-US')}</strong>
            {:else}
              <strong>-</strong>
            {/if}
          </div>
        </div>
        <div class="run-kpi-box">
          <small>5-Stat Sum</small>
          <strong>{report.statSum.toLocaleString('en-US')}</strong>
        </div>
        <div class="run-kpi-box">
          <small>Skill Pts</small>
          <strong>{report.unspentSp.toLocaleString('en-US')}</strong>
        </div>
        <div class="run-kpi-box">
          <small>Races</small>
          <strong>{report.racesRun}</strong>
        </div>
        <div class="run-kpi-box">
          <small>Fans</small>
          <strong>{report.fans.toLocaleString('en-US')}</strong>
        </div>
        {#if report.learnedSkills.length > 0}
          <div class="run-kpi-box">
            <small>Skills</small>
            <strong>{report.learnedSkills.length}</strong>
          </div>
        {/if}
      </div>
    </div>

    <div
      class="run-stat-grid"
      aria-label="Final five stats"
    >
      {#each STAT_META as stat, idx (stat.key)}
        {@const val = report.finalStats[idx] ?? 0}
        {@const cap = Math.max(1200, report.statCaps[idx] ?? 1200)}
        {@const fillPct = Math.min(100, Math.round((val / cap) * 100))}
        {@const rank = getStatRankInfo(val)}
        <div
          class="run-stat-card"
          style:--stat-accent={stat.colorVar}
        >
          <div class="run-stat-head">
            <span class="run-stat-name">
              <img
                src={statIcon(stat.key)}
                alt=""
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

    {#if report.deck.length > 0}
      <div
        class="run-deck-bar"
        aria-label="Support card deck"
      >
        <span class="run-deck-label">Support Deck</span>
        <div class="run-deck-cards">
          {#each report.deck as slot, slotIdx (`${slot.card_id}-${slot.limit_break}-${slotIdx}`)}
            <div
              class="run-deck-card"
              title={`${cardName(slot.card_id)} (${slot.limit_break >= 4 ? 'MLB' : `${slot.limit_break}LB`})`}
            >
              <img
                src={supportCardHalf(slot.card_id)}
                alt={cardName(slot.card_id)}
                loading="lazy"
              />
              <div class="run-deck-card-meta">
                <span class="run-deck-card-name">{cardName(slot.card_id)}</span>
                <span
                  class="run-deck-lb"
                  class:is-mlb={slot.limit_break >= 4}
                >
                  {slot.limit_break >= 4 ? 'MLB' : `${slot.limit_break}LB`}
                </span>
              </div>
            </div>
          {/each}
        </div>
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
        class:is-active={resolvedSection === tab.id}
        aria-current={resolvedSection === tab.id ? 'page' : undefined}
        onclick={() => {
          userPickedSection = true;
          activeSection = tab.id;
        }}
      >
        <span>{tab.label}</span>
        {#if tab.count !== undefined}
          <span class="run-section-count">{tab.count}</span>
        {/if}
      </button>
    {/each}
  </nav>

  {#if resolvedSection === 'timeline' && hasTurnLog}
    <section
      class="training-card"
      aria-label="Interactive turn timeline and turn inspector"
    >
      <div class="training-card-head">
        <div>
          <h3>Turn history</h3>
          <p class="training-muted">
            Select a turn to see available training, bonds and stat changes.
          </p>
        </div>
      </div>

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
                {@const isMatch = matchesTurnFilter(row)}
                {@const isSelected = effectiveSelectedTurnNum === row.turn}
                <button
                  type="button"
                  class={`turn-cell tone-${turnCellTone(row)}`}
                  class:is-summer={row.isSummerCamp}
                  class:is-rainbow={row.isRainbow}
                  class:is-failed={row.failed}
                  class:is-dimmed={turnActionFilter !== 'all' && !isMatch}
                  class:is-selected={isSelected}
                  title={`T${row.turn} (${row.calendarLabel}): ${row.action === 'training' && row.facility !== null ? FACILITY_LABELS[row.facility] : formatAction(row.action)}${row.isRainbow ? ', Rainbow' : ''}${row.failed ? ', Failed' : ''}, +${row.totalStatGain} stats`}
                  onclick={() => selectTurn(row.turn)}
                >
                  <span class="turn-cell-num">{row.turn}</span>
                  <span class="turn-cell-code">{turnCellCode(row)}</span>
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

      {#if selectedTurn}
        {@const finalDeltas = [
          (report.finalStats[0] ?? 0) - (selectedTurn.stats[0] ?? 0),
          (report.finalStats[1] ?? 0) - (selectedTurn.stats[1] ?? 0),
          (report.finalStats[2] ?? 0) - (selectedTurn.stats[2] ?? 0),
          (report.finalStats[3] ?? 0) - (selectedTurn.stats[3] ?? 0),
          (report.finalStats[4] ?? 0) - (selectedTurn.stats[4] ?? 0)
        ] as [number, number, number, number, number]}
        {@const finalFanDelta = Math.max(0, report.fans - selectedTurn.fans)}
        {@const useFinalSnapshot =
          !nextAfterSelectedTurn && (finalDeltas.some((d) => d > 0) || finalFanDelta > 0)}
        {@const resultStats = nextAfterSelectedTurn
          ? nextAfterSelectedTurn.stats
          : useFinalSnapshot
            ? report.finalStats
            : selectedTurn.stats}
        {@const turnResultDeltas = nextAfterSelectedTurn
          ? nextAfterSelectedTurn.deltas
          : useFinalSnapshot
            ? finalDeltas
            : selectedTurn.deltas}
        {@const resultEnergy = nextAfterSelectedTurn
          ? nextAfterSelectedTurn.energy
          : selectedTurn.energy}
        {@const resultMaxEnergy = nextAfterSelectedTurn
          ? nextAfterSelectedTurn.maxEnergy
          : selectedTurn.maxEnergy}
        {@const resultMood = nextAfterSelectedTurn ? nextAfterSelectedTurn.mood : selectedTurn.mood}
        {@const resultEnergyDelta = nextAfterSelectedTurn
          ? nextAfterSelectedTurn.energy - selectedTurn.energy
          : useFinalSnapshot
            ? 0
            : selectedTurn.energyDelta}
        {@const resultSp = nextAfterSelectedTurn
          ? nextAfterSelectedTurn.skillPoints
          : useFinalSnapshot && report.unspentSp > 0
            ? report.unspentSp
            : selectedTurn.skillPoints}
        {@const resultSpDelta = nextAfterSelectedTurn
          ? nextAfterSelectedTurn.skillPoints - selectedTurn.skillPoints
          : useFinalSnapshot && report.unspentSp > 0
            ? report.unspentSp - selectedTurn.skillPoints
            : useFinalSnapshot
              ? 0
              : selectedTurn.spDelta}
        {@const resultFans = nextAfterSelectedTurn
          ? nextAfterSelectedTurn.fans
          : useFinalSnapshot
            ? report.fans
            : selectedTurn.fans}
        {@const resultFanDelta = nextAfterSelectedTurn
          ? nextAfterSelectedTurn.fans - selectedTurn.fans
          : useFinalSnapshot
            ? finalFanDelta
            : selectedTurn.fanDelta}
        <div
          class="turn-inspector"
          aria-label={`Turn ${selectedTurn.turn} inspector`}
        >
          <header
            class="turn-inspector-head"
            bind:this={turnHeading}
          >
            <div class="turn-inspector-title">
              <strong>Turn {selectedTurn.turn} / {report.maxTurns}</strong>
              <span class="turn-inspector-cal">{selectedTurn.calendarLabel}</span>
              <Badge
                tone={selectedTurn.failed
                  ? 'danger'
                  : selectedTurn.isRainbow
                    ? 'warning'
                    : 'neutral'}
              >
                {#if selectedTurn.failed}
                  Failed {selectedTurn.facility !== null
                    ? FACILITY_LABELS[selectedTurn.facility]
                    : ''}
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
            <div class="turn-inspector-nav">
              <Button
                variant="ghost"
                size="sm"
                disabled={selectedTurnIndex <= 0}
                onclick={() => stepTurn(-1)}
              >
                Prev Turn
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={selectedTurnIndex < 0 || selectedTurnIndex >= report.turns.length - 1}
                onclick={() => stepTurn(1)}
              >
                Next Turn
              </Button>
            </div>
          </header>

          <div class="turn-inspector-grid">
            <div class="turn-offer-pane">
              <h4>Facilities On Offer</h4>
              {#if selectedTurn.offeredFacilities.length > 0}
                <div class="offer-fac-grid">
                  {#each selectedTurn.offeredFacilities as fac (fac.facility)}
                    {@const statMeta = STAT_META[fac.facility]}
                    <article
                      class="offer-fac-card"
                      class:is-chosen={fac.isChosen}
                      class:is-rainbow={fac.isRainbow}
                      style:--fac-accent={statMeta?.colorVar ?? 'var(--stat-speed)'}
                    >
                      <div class="offer-fac-head">
                        <span class="offer-fac-title">
                          {#if statMeta}
                            <img
                              src={statIcon(statMeta.key)}
                              alt=""
                              decoding="async"
                            />
                            <span>{statMeta.full}</span>
                          {/if}
                        </span>
                        <span class="offer-fac-badges">
                          {#if fac.isChosen}
                            <span class="offer-chosen-pill">Chosen</span>
                          {/if}
                          {#if fac.failRate !== null && fac.failRate > 0}
                            <span
                              class="offer-fail-pill"
                              class:is-high={fac.failRate >= 15}
                            >
                              {fac.failRate}%
                            </span>
                          {/if}
                        </span>
                      </div>

                      <div class="offer-gains">
                        {#each STAT_META as gainMeta, gIdx (gainMeta.key)}
                          {@const gVal = fac.gains[gIdx] ?? 0}
                          {#if gVal > 0}
                            <span class="offer-gain-row">
                              <span>{gainMeta.short}</span>
                              <strong>+{gVal}</strong>
                            </span>
                          {/if}
                        {/each}
                        {#if fac.spGain > 0}
                          <span class="offer-gain-row">
                            <span>SP</span>
                            <strong>+{fac.spGain}</strong>
                          </span>
                        {/if}
                        {#if fac.energyDelta !== null && fac.energyDelta !== 0}
                          <span class="offer-gain-row">
                            <span>Energy</span>
                            <strong class={fac.energyDelta > 0 ? 'lift-pos' : 'lift-neg'}>
                              {fac.energyDelta > 0 ? `+${fac.energyDelta}` : fac.energyDelta}
                            </strong>
                          </span>
                        {/if}
                      </div>

                      <div class="offer-partners">
                        {#if fac.partners.length > 0}
                          {#each fac.partners as p, pIdx (`${fac.facility}-${p.targetId}-${pIdx}`)}
                            <div
                              class="offer-partner-row"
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
                          <span class="offer-empty">No partners</span>
                        {/if}
                      </div>
                    </article>
                  {/each}
                </div>
              {:else}
                <p class="training-muted">No facility offer snapshot recorded for this turn.</p>
              {/if}
            </div>

            <div class="turn-result-pane">
              <h4>
                {nextAfterSelectedTurn
                  ? 'After This Turn'
                  : useFinalSnapshot
                    ? 'After This Turn (Final)'
                    : 'Turn Snapshot'}
              </h4>
              <div class="result-stats-list">
                {#each STAT_META as stat, sIdx (stat.key)}
                  {@const value = resultStats[sIdx] ?? 0}
                  {@const delta = turnResultDeltas[sIdx] ?? 0}
                  <div class="result-stat-row">
                    <span class="result-stat-name">
                      <img
                        src={statIcon(stat.key)}
                        alt=""
                        decoding="async"
                      />
                      <span>{stat.full}</span>
                    </span>
                    <span class="result-stat-val">
                      <strong>{value.toLocaleString('en-US')}</strong>
                      {#if delta !== 0}
                        <span class={delta > 0 ? 'lift-pos' : 'lift-neg'}>
                          {delta > 0 ? `+${delta}` : delta}
                        </span>
                      {/if}
                    </span>
                  </div>
                {/each}
              </div>

              <div class="result-vitals">
                <div class="result-vital-item">
                  <span>Energy</span>
                  <strong>
                    {resultEnergy}/{resultMaxEnergy}
                    {#if resultEnergyDelta !== 0}
                      <small class={resultEnergyDelta > 0 ? 'lift-pos' : 'lift-neg'}>
                        ({resultEnergyDelta > 0 ? `+${resultEnergyDelta}` : resultEnergyDelta})
                      </small>
                    {/if}
                  </strong>
                </div>
                <div class="result-vital-item">
                  <span>Mood</span>
                  <MoodBadge
                    mood={resultMood}
                    compact
                  />
                </div>
                <div class="result-vital-item">
                  <span>Skill Points</span>
                  <strong>
                    {resultSp.toLocaleString('en-US')}
                    {#if resultSpDelta !== 0}
                      <small class={resultSpDelta > 0 ? 'lift-pos' : 'lift-neg'}>
                        ({resultSpDelta > 0 ? `+${resultSpDelta}` : resultSpDelta})
                      </small>
                    {/if}
                  </strong>
                </div>
                <div class="result-vital-item">
                  <span>Fans</span>
                  <strong>
                    {resultFans.toLocaleString('en-US')}
                    {#if resultFanDelta > 0}
                      <small class="lift-pos">+{resultFanDelta.toLocaleString('en-US')}</small>
                    {/if}
                  </strong>
                </div>
              </div>

              {#if selectedTurn.hintsGained.length > 0}
                <div class="result-hints">
                  <span class="result-hints-label">Hints Gained</span>
                  <div class="chip-row">
                    {#each selectedTurn.hintsGained as sid, hIdx (`${sid}-${hIdx}`)}
                      <Badge tone="success">{skillName(sid)}</Badge>
                    {/each}
                  </div>
                </div>
              {/if}
            </div>
          </div>
        </div>
      {/if}
    </section>
    <div class="two-col-grid">
      <section class="training-card">
        <div class="training-card-head">
          <h3>Stat progression</h3>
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
          label="Turn by turn career stat trajectory"
          height={290}
        />
      </section>

      <section class="training-card">
        <div class="training-card-head">
          <h3>Actions by year</h3>
          <span class="training-muted">Junior / Classic / Senior / Finals</span>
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

    {#if hasTurnLog && report.insights.length > 0}
      <section
        class="training-card"
        aria-label="Run luck and coaching diagnostics"
      >
        <div class="training-card-head">
          <h3>Run Luck &amp; Coaching Diagnostics</h3>
          <Badge tone="neutral">{report.insights.length} findings</Badge>
        </div>
        <div class="insight-grid">
          {#each report.insights as item (item.title)}
            <div class={`insight-card tone-${item.tone}`}>
              <span class="insight-kicker">{item.category}</span>
              <strong>{item.title}</strong>
              <p>{item.detail}</p>
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#if report.cards.length > 0 && hasTurnLog}
      <section class="training-card">
        <div class="training-card-head">
          <h3>Support Card Contribution Breakdown</h3>
          <span class="training-muted">
            Appearances, rainbows, bond tempo, and attributed stat gains
          </span>
        </div>
        <div class="training-table-wrap">
          <table class="training-table">
            <thead>
              <tr>
                <th>Support Card</th>
                <th class="num-cell">LB</th>
                <th class="num-cell">Appearances</th>
                <th class="num-cell">Rainbows</th>
                <th class="num-cell">Bond @ T24</th>
                <th class="num-cell">Orange Turn</th>
                <th class="num-cell">Attributed Stats</th>
              </tr>
            </thead>
            <tbody>
              {#each report.cards as card, cardIdx (`${card.cardId}-${cardIdx}`)}
                {@const barPct = Math.round((card.attributedStatSum / maxCardStatAttr) * 100)}
                <tr>
                  <td>
                    <span class="entity-cell">
                      <img
                        src={supportCardHalf(card.cardId)}
                        alt={cardName(card.cardId)}
                        loading="lazy"
                      />
                      <span>{cardName(card.cardId)}</span>
                    </span>
                  </td>
                  <td class="num-cell">
                    {card.limitBreak >= 4 ? 'MLB' : `${card.limitBreak}LB`}
                  </td>
                  <td class="num-cell">{card.appearances}</td>
                  <td class="num-cell">
                    <strong class={card.rainbows > 0 ? 'lift-pos' : ''}>{card.rainbows}</strong>
                  </td>
                  <td class="num-cell">{card.bondAtTurn24 ?? '-'}</td>
                  <td class="num-cell">
                    {card.turnToOrange ? `T${card.turnToOrange}` : '-'}
                  </td>
                  <td class="num-cell">
                    <div class="attr-stat-cell">
                      <span class="attr-stat-bar">
                        <span style:width={`${barPct}%`}></span>
                      </span>
                      <strong>+{card.attributedStatSum.toLocaleString('en-US')}</strong>
                    </div>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>
    {/if}

    {#if benchmarkTiers.length > 0}
      <section class="training-card">
        <div class="training-card-head">
          <h3>Scenario Benchmark Cutoffs vs This Run</h3>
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
      </section>
    {/if}
  {:else if resolvedSection === 'build'}
    <div class="two-col-grid">
      <section class="training-card">
        <div class="training-card-head">
          <h3>Races Run ({report.races.length || report.racesRun})</h3>
          {#if report.races.length > 0}
            <span class="training-muted">Click any race to inspect that turn</span>
          {/if}
        </div>

        {#if report.races.length > 0}
          <div class="training-table-wrap">
            <table class="training-table">
              <thead>
                <tr>
                  <th>Turn</th>
                  <th>Calendar</th>
                  <th>Race</th>
                  <th class="num-cell">Fan Gain</th>
                  <th class="num-cell">Total Fans</th>
                </tr>
              </thead>
              <tbody>
                {#each report.races as race (race.turn)}
                  <tr
                    class="is-clickable"
                    onclick={() => selectTurn(race.turn, true)}
                  >
                    <td><strong>T{race.turn}</strong></td>
                    <td>{race.calendarLabel}</td>
                    <td>{race.raceName}</td>
                    <td class="num-cell">
                      {#if race.fanGain > 0}
                        <span class="lift-pos">+{race.fanGain.toLocaleString('en-US')}</span>
                      {:else}
                        <span class="training-muted">-</span>
                      {/if}
                    </td>
                    <td class="num-cell">{race.totalFans.toLocaleString('en-US')}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <p class="training-muted">
            {report.racesRun > 0
              ? `${report.racesRun} races completed (${report.fans.toLocaleString('en-US')} total fans). Per-turn race entries require a recorded turn log.`
              : 'No races recorded in this run log.'}
          </p>
        {/if}
      </section>

      <section class="training-card">
        <div class="training-card-head">
          <h3>Sparks, Legacy &amp; Skills</h3>
        </div>

        {#if report.sparks}
          <div class="run-spark-strip">
            <div class="run-spark-box">
              <small>3-Star Sparks</small>
              <strong>{report.sparks.total3Star}</strong>
            </div>
            <div class="run-spark-box">
              <small>Blue Spark</small>
              <strong>
                {#if report.sparks.blueStat && report.sparks.blueStars > 0}
                  {report.sparks.blueStat} {report.sparks.blueStars}★
                {:else if report.sparks.blueStars > 0}
                  {report.sparks.blueStars}★
                {:else if report.sparks.blueStat}
                  {report.sparks.blueStat}
                {:else}
                  -
                {/if}
              </strong>
            </div>
            <div class="run-spark-box">
              <small>Pink Spark</small>
              <strong>
                {#if report.sparks.pinkType && report.sparks.pinkStars > 0}
                  {report.sparks.pinkType} {report.sparks.pinkStars}★
                {:else if report.sparks.pinkStars > 0}
                  {report.sparks.pinkStars}★
                {:else if report.sparks.pinkType}
                  {report.sparks.pinkType}
                {:else}
                  -
                {/if}
              </strong>
            </div>
            <div class="run-spark-box">
              <small>White Sparks</small>
              <strong>{report.sparks.whiteCount}</strong>
            </div>
          </div>
        {/if}

        {#if report.parents.length > 0}
          <div class="run-parents-list">
            <h4>Legacy Parents</h4>
            <div class="run-parents-grid">
              {#each report.parents as parent, pIdx (`${parent.cardId}-${pIdx}`)}
                <div class="run-parent-card">
                  <Artwork
                    src={umaPortrait(parent.cardId)}
                    alt={traineeName(parent.cardId)}
                    kind="character"
                    size="xs"
                  />
                  <div class="run-parent-copy">
                    <strong>{traineeName(parent.cardId)}</strong>
                    <span>
                      Blue {parent.blueStars}★, Pink {parent.pinkStars}★, White {parent.whiteCount}
                    </span>
                  </div>
                  {#if parent.isBorrowed}
                    <Badge tone="neutral">Borrowed</Badge>
                  {/if}
                </div>
              {/each}
            </div>
          </div>
        {/if}

        {#if report.learnedSkills.length > 0}
          <div class="run-learned-box">
            <h4>Learned Skills ({report.learnedSkills.length})</h4>
            <div class="chip-row">
              {#each report.learnedSkills as sk, skIdx (`${sk.skillId}-${skIdx}`)}
                <Badge tone="neutral">
                  {skillName(sk.skillId)}{sk.level > 1 ? ` Lv.${sk.level}` : ''}
                </Badge>
              {/each}
            </div>
          </div>
        {/if}

        <div class="run-hints-box">
          <div class="run-hints-head">
            <h4>Hints Gained ({filteredHints.length})</h4>
            {#if report.allHints.length > 4}
              <input
                type="search"
                class="inline-input"
                placeholder="Filter hints or turn..."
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
                  onclick={() => selectTurn(entry.turn, true)}
                >
                  <strong>T{entry.turn}</strong>
                  <span>{skillName(entry.skillId)}</span>
                  <small>{entry.calendarLabel}</small>
                </button>
              {/each}
            </div>
          {:else}
            <p class="training-muted">
              {report.allHints.length > 0
                ? 'No hints match that filter.'
                : 'No skill hints logged in this turn snapshot.'}
            </p>
          {/if}
        </div>
      </section>
    </div>
  {:else if resolvedSection === 'audit' && hasTurnLog}
    <section class="training-card">
      <div class="training-card-head">
        <h3>Turn-by-Turn Audit Log ({filteredTurns.length} / {report.turns.length})</h3>
        <div class="chip-row">
          <SegmentedControl
            label="Filter turns by phase"
            compact
            options={phaseOptions}
            value={phaseFilter}
            onchange={(v) => (phaseFilter = v as typeof phaseFilter)}
          />
          <button
            type="button"
            class="filter-pill"
            class:is-active={onlyHighlights}
            onclick={() => (onlyHighlights = !onlyHighlights)}
          >
            Key Turns Only
          </button>
        </div>
      </div>

      <div class="training-table-wrap audit-table-scroll">
        <table class="training-table">
          <thead>
            <tr>
              <th>Turn</th>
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
                <td><strong>T{row.turn}</strong></td>
                <td>{row.calendarLabel}</td>
                <td>
                  {#if row.failed}
                    <Badge tone="danger">
                      Failed {row.facility !== null ? FACILITY_LABELS[row.facility] : ''}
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
                <td class="num-cell"><strong>{row.statSum.toLocaleString('en-US')}</strong></td>
                {#each [0, 1, 2, 3, 4] as i (i)}
                  {@const delta = row.deltas[i] ?? 0}
                  <td class="num-cell">
                    {row.stats[i] ?? 0}
                    {#if delta !== 0}
                      <small class={delta > 0 ? 'lift-pos' : 'lift-neg'}>
                        {delta > 0 ? `+${delta}` : delta}
                      </small>
                    {/if}
                  </td>
                {/each}
                <td class="num-cell">{row.energy}/{row.maxEnergy}</td>
                <td class="num-cell">{row.skillPoints}</td>
                <td class="num-cell">{row.orangeBonds}</td>
                <td>
                  {#if row.hintsGained.length > 0}
                    <div class="chip-row">
                      {#each row.hintsGained.slice(0, 3) as sid, hIdx (`${sid}-${hIdx}`)}
                        <Badge tone="success">{skillName(sid)}</Badge>
                      {/each}
                    </div>
                  {:else}
                    <span class="training-muted">-</span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>
  {/if}
</div>

<style>
  @import './run-responsive.css';
</style>
