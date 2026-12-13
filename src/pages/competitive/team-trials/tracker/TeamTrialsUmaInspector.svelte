<script lang="ts">
  import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
  import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
  import { skillIcon, statIcon } from '@/lib/game-assets/art-links';
  import { skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
  import { scenarioName } from '@/lib/profile/profile-display';
  import { raceRunnerKey } from '@/lib/race/multi-race-analysis';
  import { formatRaceTime, ordinalPlace } from '@/lib/race/replay/race-display';
  import type { TtVeteranCandidate } from '../optimizer/tt-veterans';
  import Badge from '@/components/Badge.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import StatStrip, { type StatStripItem } from '@/components/game/StatStrip.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import { styleColors } from '../../analysis-view';
  import type { CourseData } from '../../race-analysis/replay/replay-course';
  import RunnerBuildDetails from '../../runners/RunnerBuildDetails.svelte';
  import SessionUmaDetails from '../../sessions/umas/SessionUmaDetails.svelte';
  import { umaBuildKey, type FocusedRace } from '../../sessions/team/session-team-focus';
  import type { UmaRecord } from '../../sessions/umas/session-uma-records';
  import {
    DEFEAT_TYPE_NAMES,
    DISTANCE_CATEGORIES,
    effectiveTeamTrialStats,
    strongStartAssessment,
    type TeamTrialDistanceCategory,
    type TeamTrialMatchRecord,
    type TeamTrialStartStats,
    type TeamTrialUmaEntry
  } from './team-trial-leaderboard';
  import { teamTrialWaterfallChart } from './team-trial-leaderboard-charts';

  let {
    uma,
    distanceFilter = '',
    strongStartBaseline,
    dark = false,
    compact = false,
    umaRecords = [],
    playerRaces = [],
    neutral = { win: 0, top3: 0 },
    captures = [],
    courses,
    skillNames = new Map<number, string>(),
    skillCatalog,
    skillEffects,
    veterans = [],
    survivalTolerance = $bindable(0),
    onwatchreplay
  }: {
    uma: TeamTrialUmaEntry;
    distanceFilter?: '' | TeamTrialDistanceCategory;
    strongStartBaseline: TeamTrialStartStats;
    dark?: boolean;
    compact?: boolean;
    umaRecords?: UmaRecord[];
    playerRaces?: FocusedRace[];
    neutral?: { win: number; top3: number };
    captures?: ParsedRaceCapture[];
    courses?: CourseData;
    skillNames?: Map<number, string>;
    skillCatalog?: Map<number, SkillData>;
    skillEffects?: Map<number, SkillEffectAlternative[]>;
    veterans?: readonly TtVeteranCandidate[];
    survivalTolerance?: number;
    onwatchreplay?: (raceIndex: number, runnerIndex?: number) => void;
  } = $props();

  const inspectorId = $props.id();

  const DEFEAT_DISPLAY_LABELS: Readonly<Record<number, string>> = {
    0: 'None',
    1: 'Win',
    2: 'Loss',
    3: 'Crowded style',
    4: 'Rushed',
    5: 'Low guts',
    6: 'Low stamina',
    7: 'No last spurt',
    8: 'Slowed in spurt',
    9: 'Few passive skills',
    10: 'Blocked ahead',
    11: 'Low speed',
    12: 'Distance aptitude',
    13: 'Surface aptitude',
    14: 'Low mood'
  };

  let buildDialogRunner = $state<RaceRunner>();
  let buildDialogRace = $state(0);

  const effective = $derived(effectiveTeamTrialStats(uma, distanceFilter));
  const stats = $derived(effective.stats);

  const matchedVeteran = $derived.by(() => {
    if (!veterans.length) return undefined;
    if (uma.trainedCharaId && uma.trainedCharaId > 0) {
      const byTrained = veterans.find((v) => v.trainedCharaId === uma.trainedCharaId);
      if (byTrained) return byTrained;
    }
    const rs = uma.runner.stats;
    if (
      uma.cardId &&
      rs.speed !== undefined &&
      rs.stamina !== undefined &&
      rs.power !== undefined &&
      rs.guts !== undefined &&
      rs.wit !== undefined
    ) {
      return veterans.find(
        (v) =>
          v.cardId === uma.cardId &&
          v.stats.speed === rs.speed &&
          v.stats.stamina === rs.stamina &&
          v.stats.power === rs.power &&
          v.stats.guts === rs.guts &&
          v.stats.wisdom === rs.wit
      );
    }
    return undefined;
  });

  const resolvedScenario = $derived(
    uma.scenario ??
      (matchedVeteran?.scenarioId !== null && matchedVeteran?.scenarioId !== undefined
        ? (scenarioName(matchedVeteran.scenarioId) ?? null)
        : null)
  );

  const resolvedRankScore = $derived(uma.rankScore ?? matchedVeteran?.rankScore ?? null);

  const resolvedStats = $derived.by(() => {
    const rs = uma.runner.stats;
    if (
      rs.speed !== undefined &&
      rs.stamina !== undefined &&
      rs.power !== undefined &&
      rs.guts !== undefined &&
      rs.wit !== undefined
    ) {
      return {
        speed: rs.speed,
        stamina: rs.stamina,
        power: rs.power,
        guts: rs.guts,
        wit: rs.wit
      };
    }
    if (matchedVeteran) {
      return {
        speed: matchedVeteran.stats.speed,
        stamina: matchedVeteran.stats.stamina,
        power: matchedVeteran.stats.power,
        guts: matchedVeteran.stats.guts,
        wit: matchedVeteran.stats.wisdom
      };
    }
    return null;
  });

  const statStripItems = $derived.by((): StatStripItem[] => {
    if (!resolvedStats) return [];
    return [
      {
        id: 'speed',
        label: 'Speed',
        value: resolvedStats.speed,
        tone: 'speed',
        icon: statIcon('speed')
      },
      {
        id: 'stamina',
        label: 'Stamina',
        value: resolvedStats.stamina,
        tone: 'stamina',
        icon: statIcon('stamina')
      },
      {
        id: 'power',
        label: 'Power',
        value: resolvedStats.power,
        tone: 'power',
        icon: statIcon('power')
      },
      {
        id: 'guts',
        label: 'Guts',
        value: resolvedStats.guts,
        tone: 'guts',
        icon: statIcon('guts')
      },
      { id: 'wit', label: 'Wit', value: resolvedStats.wit, tone: 'wit', icon: statIcon('wit') }
    ];
  });

  const distanceRows = $derived(
    DISTANCE_CATEGORIES.flatMap((category) => {
      const dist = uma.distanceStats[category];
      return dist ? [{ category, stats: dist }] : [];
    })
  );

  const carriedSkills = $derived.by(() => {
    const byId = new Map(uma.skills.map((s) => [s.skillId, s]));
    const items = [...uma.skills];
    const sourceIds =
      uma.runner.skillIds.length > 0
        ? uma.runner.skillIds
        : (matchedVeteran?.skills.map((s) => s.skill_id) ?? []);
    for (const skillId of sourceIds) {
      if (byId.has(skillId)) continue;
      const catalogSkill = skillCatalog?.get(skillId);
      const added = {
        skillId,
        name: skillNames.get(skillId) ?? catalogSkill?.name ?? `Skill #${skillId}`,
        racesFired: 0,
        rate: 0,
        totalActivations: 0,
        avgEffect: null,
        isGreen: false
      };
      byId.set(skillId, added);
      items.push(added);
    }
    return items.sort(
      (a, b) =>
        Number(a.isGreen) - Number(b.isGreen) ||
        b.rate - a.rate ||
        b.racesFired - a.racesFired ||
        a.name.localeCompare(b.name)
    );
  });

  const hasScoreSlices = $derived(Object.keys(uma.scoreComponents).length > 0);
  const waterfall = $derived(
    hasScoreSlices ? teamTrialWaterfallChart({ uma, dark, compact }) : undefined
  );

  const startCheck = $derived(strongStartAssessment(uma.startStats, strongStartBaseline));

  const allDefeatCodes = $derived.by(() => {
    const counts = new Map<number, number>();
    for (const item of uma.defeatBreakdown) counts.set(item.code, item.count);
    return Object.entries(DEFEAT_TYPE_NAMES).map(([rawCode, name]) => {
      const code = Number(rawCode);
      return {
        code,
        name,
        display: DEFEAT_DISPLAY_LABELS[code] ?? name,
        count: counts.get(code) ?? 0
      };
    });
  });

  const defeatSummary = $derived(
    uma.defeatBreakdown
      .filter((item) => item.code !== 1)
      .map((item) => `${DEFEAT_DISPLAY_LABELS[item.code] ?? item.name} (${item.count})`)
  );

  const matchingRecord = $derived.by(() => {
    const buildKey = umaBuildKey(uma.runner);
    return (
      umaRecords.find((record) => record.key === buildKey) ??
      umaRecords.find((record) => record.charaKey === uma.key)
    );
  });

  const raceContext = $derived.by(() => {
    const firstMatch = uma.matches[0];
    const capture = firstMatch ? captures[firstMatch.raceIndex] : undefined;
    const course = capture?.courseId ? courses?.courses[capture.courseId] : undefined;
    return {
      surface:
        course?.surface ??
        (uma.currentTeamSurface === 'Dirt' || firstMatch?.surface === 'Dirt' ? 2 : 1),
      distance:
        course?.distance ??
        uma.currentTeamDistance ??
        firstMatch?.distance ??
        capture?.raceDistance ??
        undefined
    };
  });

  const procSummaryParts = $derived.by(() => {
    if (!uma.skillProc) return [];
    const parts: string[] = [];
    if (uma.skillProc.white) {
      parts.push(`White ${formatPct(uma.skillProc.white.rate)} (${uma.skillProc.white.carried})`);
    }
    if (uma.skillProc.gold) {
      parts.push(`Gold ${formatPct(uma.skillProc.gold.rate)} (${uma.skillProc.gold.carried})`);
    }
    if (uma.skillProc.unique) {
      parts.push(
        `Unique ${formatPct(uma.skillProc.unique.rate)} (${uma.skillProc.unique.carried})`
      );
    }
    if (uma.skillProc.all) {
      parts.push(`Overall ${formatPct(uma.skillProc.all.rate)}`);
    }
    return parts;
  });

  function formatInt(value: number): string {
    return Math.round(value).toLocaleString('en-US');
  }

  function formatOne(value: number): string {
    return (Math.round(value * 10) / 10).toFixed(1);
  }

  function formatPct(value: number): string {
    return `${Math.round(value * 100)}%`;
  }

  function shortDate(date: string | null): string {
    if (!date) return '-';
    return date.length === 10 && date[4] === '-' ? date.slice(5) : date;
  }

  function shortDistance(match: TeamTrialMatchRecord): string {
    if (match.distance !== null && match.distanceCategory) {
      const cat = match.distanceCategory === 'Medium' ? 'Med' : match.distanceCategory;
      return `${cat} ${match.distance}m`;
    }
    return match.distanceCategory ?? (match.distance !== null ? `${match.distance}m` : '-');
  }

  function spurtInfo(match: TeamTrialMatchRecord): {
    text: string;
    tone: 'neutral' | 'success' | 'warning';
    title: string;
  } {
    if (match.spurted === null) {
      return {
        text: '-',
        tone: 'neutral',
        title: 'Race scenario blob did not decode'
      };
    }
    if (!match.spurted) {
      return {
        text: 'None',
        tone: 'warning',
        title: 'Never entered last-spurt phase'
      };
    }
    if (match.fullSpurt) {
      return {
        text: 'Full',
        tone: 'success',
        title: 'Held last-spurt target speed to the finish'
      };
    }
    return {
      text: 'Partial',
      tone: 'warning',
      title: 'Spurted but throttled down before the finish from low stamina'
    };
  }

  function watchMatch(match: TeamTrialMatchRecord) {
    const capture = captures[match.raceIndex];
    const targetRunner =
      capture?.runners.find((r) => r.isPlayer && raceRunnerKey(r) === uma.key) ??
      capture?.runners.find((r) => r.isPlayer);
    onwatchreplay?.(match.raceIndex, targetRunner?.index);
  }
</script>

<div
  class="tt-inspector"
  data-tt-inspector={uma.key}
>
  <section class="tt-inspector-section tt-inspector-hero">
    <div class="tt-inspector-hero-top">
      <div class="tt-inspector-facts">
        {#if resolvedScenario}
          <span class="tt-fact-strong">{resolvedScenario}</span>
        {/if}
        {#if resolvedRankScore !== null}
          <span class="tt-fact-rank">
            <RankBadge
              score={resolvedRankScore}
              size="xs"
            />
            <strong>{formatInt(resolvedRankScore)}</strong>
          </span>
        {/if}
        {#if statStripItems.length > 0}
          <div class="tt-inspector-stats-strip">
            <StatStrip
              items={statStripItems}
              presentation="values"
              compact
              label={`${uma.name} stats`}
            />
          </div>
        {:else if uma.totalStats !== null}
          <span>Stats {formatInt(uma.totalStats)}</span>
        {/if}
      </div>

      <div class="tt-inspector-hero-right">
        <span class="tt-inspector-record">
          {stats.wins}W-{stats.races - stats.wins}L · {stats.top1s} top-1, {stats.top3s} top-3
        </span>
        <Button
          variant="secondary"
          size="sm"
          icon="clipboard"
          onclick={() => {
            buildDialogRunner = uma.runner;
            buildDialogRace = uma.matches[0]?.raceIndex ?? 0;
          }}
        >
          Build
        </Button>
      </div>
    </div>

    <dl
      class="tt-stat-strip"
      aria-label="Score statistics"
    >
      <div>
        <dt>Avg</dt>
        <dd>{formatInt(stats.avgScore)}</dd>
      </div>
      <div>
        <dt>Median</dt>
        <dd>{formatInt(stats.scoreMedian)}</dd>
      </div>
      <div>
        <dt>Stdev</dt>
        <dd>{formatInt(stats.scoreStddev)}</dd>
      </div>
      <div>
        <dt>CV%</dt>
        <dd>{formatOne(stats.scoreCv * 100)}%</dd>
      </div>
      <div>
        <dt>P25-P75</dt>
        <dd>{formatInt(stats.scoreP25)}-{formatInt(stats.scoreP75)}</dd>
      </div>
      <div>
        <dt>Range</dt>
        <dd>{formatInt(stats.scoreMin)}-{formatInt(stats.scoreMax)}</dd>
      </div>
      <div>
        <dt>Avg finish</dt>
        <dd>#{formatOne(stats.avgFinishOrder)}</dd>
      </div>
      <div>
        <dt>Best finish</dt>
        <dd>#{stats.bestFinishOrder || '-'}</dd>
      </div>
    </dl>

    <div class="tt-inspector-diagnostics">
      <div class="tt-diag-item">
        <span class="tt-diag-label">Collapses</span>
        <strong class:is-warn={uma.staminaCollapses >= 2}>{uma.staminaCollapses}</strong>
        {#if uma.staminaCollapses >= 2}
          <Badge tone="warning">High</Badge>
        {/if}
      </div>

      <div class="tt-diag-item">
        <span class="tt-diag-label">Strong starts</span>
        {#if startCheck}
          <strong>
            {formatPct(startCheck.rate)} ({uma.startStats.bonus}/{uma.startStats.races}, z = {startCheck.z.toFixed(
              1
            )})
          </strong>
          {#if startCheck.tone === 'over'}
            <Badge tone="success">High</Badge>
          {:else if startCheck.tone === 'under'}
            <Badge tone="warning">Low</Badge>
          {/if}
        {:else}
          <strong>-</strong>
        {/if}
      </div>

      <div class="tt-diag-item">
        <span class="tt-diag-label">Defeat causes</span>
        <span class="tt-diag-value">
          {#if defeatSummary.length}
            {defeatSummary.join(', ')}
          {:else if uma.defeatBreakdown.length}
            None (won all)
          {:else}
            None recorded
          {/if}
        </span>
        <InspectPopover label="All 15 defeat reason codes">
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <div class="tt-defeat-popover">
            <strong>Defeat reasons (codes 0 to 14)</strong>
            <dl class="tt-defeat-grid">
              {#each allDefeatCodes as entry (entry.code)}
                <div class:is-nonzero={entry.count > 0}>
                  <dt>{entry.code}: {entry.name}</dt>
                  <dd>{entry.count}</dd>
                </div>
              {/each}
            </dl>
          </div>
        </InspectPopover>
      </div>

      {#if distanceRows.length === 1}
        {@const only = distanceRows[0]!}
        {@const isCurrent = uma.inCurrentTeam && only.category === uma.currentTeamDistanceCategory}
        <div class="tt-diag-item tt-dist-inline">
          <span class="tt-diag-label">Per-distance breakdown</span>
          <span class="tt-dist-inline-vals">
            <strong>{only.category}</strong>
            {#if isCurrent}
              <span class="tt-current-tag">Current</span>
            {/if}
            <span>·</span>
            <span>{only.stats.races} {only.stats.races === 1 ? 'race' : 'races'}</span>
            <span>·</span>
            <span>Top-1 {formatPct(only.stats.top1Rate)}</span>
            <span>·</span>
            <span>Top-3 {formatPct(only.stats.top3Rate)}</span>
            <span>·</span>
            <span>Win {formatPct(only.stats.winRate)}</span>
            <span>·</span>
            <span>
              Avg <strong>{formatInt(only.stats.avgScore)}</strong>
            </span>
          </span>
        </div>
      {/if}
    </div>

    {#if distanceRows.length > 1}
      <div class="tt-inspector-distance-foot">
        <div class="tt-block-head">
          <h4>Per-distance breakdown</h4>
          {#if uma.switchesDistance}
            <Badge tone="warning">Distance switch</Badge>
          {/if}
        </div>
        <div class="tt-table-scroll">
          <table class="tt-table">
            <thead>
              <tr>
                <th>Distance</th>
                <th class="num">Races</th>
                <th class="num">Top-1</th>
                <th class="num">Top-3</th>
                <th class="num">Win</th>
                <th class="num">Avg</th>
              </tr>
            </thead>
            <tbody>
              {#each distanceRows as row (row.category)}
                {@const isCurrent =
                  uma.inCurrentTeam && row.category === uma.currentTeamDistanceCategory}
                <tr class:is-current={isCurrent}>
                  <td>
                    <div class="tt-cell-flex">
                      <span>{row.category}</span>
                      {#if isCurrent}
                        <span class="tt-current-tag">Current</span>
                      {/if}
                    </div>
                  </td>
                  <td class="num">{row.stats.races}</td>
                  <td class="num">{formatPct(row.stats.top1Rate)}</td>
                  <td class="num">{formatPct(row.stats.top3Rate)}</td>
                  <td class="num">{formatPct(row.stats.winRate)}</td>
                  <td class="num strong">{formatInt(row.stats.avgScore)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {/if}
  </section>

  {#if carriedSkills.length > 0}
    <section class="tt-inspector-section">
      <div class="tt-block-head">
        <h4>Carried skills</h4>
        {#if procSummaryParts.length}
          <span class="tt-block-note">{procSummaryParts.join(' · ')}</span>
        {/if}
      </div>
      <div
        class="tt-skill-chips"
        aria-label="Skill activations"
      >
        {#each carriedSkills as skill (skill.skillId)}
          {@const catalogSkill = skillCatalog?.get(skill.skillId)}
          <span
            class="tt-skill-chip-wrap"
            class:is-zero={!skill.isGreen && skill.racesFired === 0}
            title={`${skill.name}: fired in ${skill.racesFired} of ${uma.overall.races} races${skill.isGreen ? ' (passive green)' : ''}`}
          >
            <SkillChip
              name={skill.name}
              icon={skillIcon(catalogSkill?.icon)}
              rarity={skillRarity(catalogSkill, false)}
              level={skill.isGreen ? 'Passive' : formatPct(skill.rate)}
              compact
            />
          </span>
        {/each}
      </div>
    </section>
  {/if}

  <div
    class="tt-inspector-split"
    class:is-single={!waterfall}
  >
    {#if waterfall}
      <section class="tt-inspector-section tt-inspector-split-col">
        <Disclosure
          id={`${inspectorId}-waterfall`}
          title="Score waterfall"
          description="Avg contribution by slice"
          compact
          open
        >
          <LazyEChartsSurface
            option={waterfall.option}
            height={164}
            label={`Score breakdown waterfall for ${uma.name}`}
          />
        </Disclosure>
      </section>
    {/if}

    <section class="tt-inspector-section tt-inspector-split-col">
      <Disclosure
        id={`${inspectorId}-history`}
        title="Match history"
        description={`${uma.matches.length} ${uma.matches.length === 1 ? 'race' : 'races'}`}
        compact
        open
      >
        <div class="tt-table-scroll">
          <table class="tt-table tt-history-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Opponent</th>
                <th class="num">Rd</th>
                <th>Track</th>
                <th class="num">Fin</th>
                <th class="num">Score</th>
                <th class="num">Team</th>
                <th>Res</th>
                <th>Spurt</th>
                {#if onwatchreplay}
                  <th class="num">Replay</th>
                {/if}
              </tr>
            </thead>
            <tbody>
              {#each uma.matches as match (`${match.matchKey}#${match.round}#${match.raceIndex}`)}
                {@const spurt = spurtInfo(match)}
                <tr>
                  <td title={match.date ?? undefined}>{shortDate(match.date)}</td>
                  <td
                    class="tt-history-opponent"
                    title={match.opponent}
                  >
                    {match.opponent}
                  </td>
                  <td class="num">{match.round}</td>
                  <td>{shortDistance(match)}</td>
                  <td
                    class="num"
                    class:finish-top1={match.finishOrder === 1}
                    class:finish-top3={match.finishOrder > 1 && match.finishOrder <= 3}
                  >
                    #{match.finishOrder || '-'}
                  </td>
                  <td class="num strong">{formatInt(match.score)}</td>
                  <td class="num">
                    {match.teamTotalScore !== null ? formatInt(match.teamTotalScore) : '-'}
                  </td>
                  <td>
                    <span class={match.win ? 'tt-outcome-win' : 'tt-outcome-loss'}>
                      {match.win ? 'W' : 'L'}
                    </span>
                  </td>
                  <td>
                    <span
                      class="tt-spurt-text"
                      class:is-warn={spurt.tone === 'warning'}
                      title={spurt.title}
                    >
                      {spurt.text}
                    </span>
                  </td>
                  {#if onwatchreplay}
                    <td class="num tt-history-replay-cell">
                      <IconButton
                        icon="race"
                        size="sm"
                        label={`Watch race ${match.round} replay`}
                        title="Watch replay"
                        onclick={() => watchMatch(match)}
                      />
                    </td>
                  {/if}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </Disclosure>
    </section>
  </div>

  {#if matchingRecord}
    <section class="tt-inspector-section tt-uma-details-embed">
      <Disclosure
        id={`${inspectorId}-telemetry`}
        title="Race telemetry & HP / skill timing"
        description={`${matchingRecord.runs.length} ${matchingRecord.runs.length === 1 ? 'run' : 'runs'} analyzed`}
        compact
        open={false}
      >
        <SessionUmaDetails
          records={[matchingRecord]}
          selectedKey={matchingRecord.key}
          {playerRaces}
          {neutral}
          {raceContext}
          bind:survivalTolerance
          {skillNames}
          {skillCatalog}
          {skillEffects}
          onbuild={(runner, raceIndex) => {
            buildDialogRunner = runner;
            buildDialogRace = raceIndex;
          }}
        />
      </Disclosure>
    </section>
  {/if}
</div>

<Dialog
  open={Boolean(buildDialogRunner)}
  title="Runner build"
  maxWidth="600px"
  maxHeight="94dvh"
  mobileMaxHeight="94dvh"
  contentPadding="16px"
  mobileContentPadding="12px"
  onclose={() => (buildDialogRunner = undefined)}
>
  {#if buildDialogRunner}
    {@const runner = buildDialogRunner}
    <RunnerBuildDetails
      {runner}
      {skillNames}
      framed
      inlineMetrics
      showOwnSparks={false}
      color={styleColors[runner.result?.runningStyle ?? 0]}
      raceContext={{
        surface: raceContext.surface,
        distance: captures[buildDialogRace]?.raceDistance ?? raceContext.distance
      }}
    >
      {#snippet metrics()}
        {#if runner.result}
          <dl class="tt-build-metrics">
            <div>
              <dt>Finish</dt>
              <dd>{ordinalPlace(runner.result.finishOrder)}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{formatRaceTime(runner.result.finishTime)}</dd>
            </div>
          </dl>
        {/if}
      {/snippet}
    </RunnerBuildDetails>
  {/if}
  {#snippet actions()}
    {#if onwatchreplay && buildDialogRunner}
      {@const targetRunnerIndex = buildDialogRunner.index}
      {@const targetRaceIndex = buildDialogRace}
      <Button
        variant="secondary"
        size="sm"
        icon="race"
        onclick={() => {
          buildDialogRunner = undefined;
          onwatchreplay(targetRaceIndex, targetRunnerIndex);
        }}
      >
        Watch replay
      </Button>
    {/if}
  {/snippet}
</Dialog>
