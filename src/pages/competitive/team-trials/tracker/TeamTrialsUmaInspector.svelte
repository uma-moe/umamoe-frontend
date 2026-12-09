<script lang="ts">
  import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
  import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { raceRunnerKey } from '@/lib/race/multi-race-analysis';
  import { formatRaceTime, ordinalPlace } from '@/lib/race/replay/race-display';
  import Badge from '@/components/Badge.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import Icon from '@/components/Icon.svelte';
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
    survivalTolerance?: number;
    onwatchreplay?: (raceIndex: number, runnerIndex?: number) => void;
  } = $props();

  const inspectorId = $props.id();

  let buildDialogRunner = $state<RaceRunner>();
  let buildDialogRace = $state(0);

  const effective = $derived(effectiveTeamTrialStats(uma, distanceFilter));
  const stats = $derived(effective.stats);

  const distanceRows = $derived(
    DISTANCE_CATEGORIES.flatMap((category) => {
      const dist = uma.distanceStats[category];
      return dist ? [{ category, stats: dist }] : [];
    })
  );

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
      return { code, name, count: counts.get(code) ?? 0 };
    });
  });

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
        text: 'No spurt',
        tone: 'warning',
        title: 'Never entered last-spurt phase'
      };
    }
    if (match.fullSpurt) {
      return {
        text: 'Full spurt',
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
  <div class="tt-inspector-summary">
    <div class="tt-inspector-facts">
      <span>{uma.scenario ?? '-'}</span>
      <span>Rating {uma.rankScore !== null ? formatInt(uma.rankScore) : '-'}</span>
      <span>Stats {uma.totalStats !== null ? formatInt(uma.totalStats) : '-'}</span>
      <span>{stats.wins}W / {stats.races - stats.wins}L team round</span>
      <span>{stats.top1s} top-1, {stats.top3s} top-3</span>
    </div>

    <div class="tt-inspector-diagnostics">
      <div class="tt-diag-item">
        <span class="tt-diag-label">Stamina collapses</span>
        <strong class:is-warn={uma.staminaCollapses >= 2}>{uma.staminaCollapses}</strong>
        {#if uma.staminaCollapses >= 2}
          <Badge tone="warning">High collapse rate</Badge>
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
            <Badge tone="success">Outlier high</Badge>
          {:else if startCheck.tone === 'under'}
            <Badge tone="warning">Outlier low</Badge>
          {/if}
        {:else}
          <strong>-</strong>
        {/if}
      </div>

      <div class="tt-diag-item">
        <span class="tt-diag-label">Defeat causes</span>
        <span class="tt-diag-value">
          {#if uma.defeatBreakdown.length}
            {uma.defeatBreakdown.map((item) => `${item.name} (${item.count})`).join(', ')}
          {:else}
            None recorded
          {/if}
        </span>
        <InspectPopover label="All 15 defeat reason codes">
          {#snippet trigger()}
            <span class="tt-info-trigger">
              <Icon
                name="info"
                size={14}
              />
            </span>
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
      <dd>{formatInt(stats.scoreP25)} - {formatInt(stats.scoreP75)}</dd>
    </div>
    <div>
      <dt>Range</dt>
      <dd>{formatInt(stats.scoreMin)} - {formatInt(stats.scoreMax)}</dd>
    </div>
    <div>
      <dt>Avg finish</dt>
      <dd>{formatOne(stats.avgFinishOrder)}</dd>
    </div>
    <div>
      <dt>Best finish</dt>
      <dd>#{stats.bestFinishOrder || '-'}</dd>
    </div>
  </dl>

  {#if distanceRows.length > 0}
    <div class="tt-inspector-block">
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
              <th class="num">Team win</th>
              <th class="num">Avg score</th>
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

  {#if uma.skills.length > 0}
    <div class="tt-inspector-block">
      <div class="tt-block-head">
        <h4>Carried skills</h4>
        {#if procSummaryParts.length}
          <span class="tt-block-note">{procSummaryParts.join(', ')} (active skills)</span>
        {/if}
      </div>
      <div
        class="tt-skill-chips"
        aria-label="Skill activations"
      >
        {#each uma.skills as skill (skill.skillId)}
          <span
            class="tt-skill-chip"
            class:is-green={skill.isGreen}
            title={`${skill.name}: fired in ${skill.racesFired} of ${uma.overall.races} races${skill.isGreen ? ' (passive green)' : ''}`}
          >
            <span class="tt-skill-name">{skill.name}</span>
            <span class="tt-skill-rate">
              {skill.isGreen ? 'Passive' : formatPct(skill.rate)}
            </span>
          </span>
        {/each}
      </div>
    </div>
  {/if}

  {#if waterfall}
    <div class="tt-inspector-block">
      <Disclosure
        id={`${inspectorId}-waterfall`}
        title="Score waterfall"
        description="Average score contribution by slice"
        compact
        open
      >
        <LazyEChartsSurface
          option={waterfall.option}
          height={waterfall.height}
          label={`Score breakdown waterfall for ${uma.name}`}
        />
      </Disclosure>
    </div>
  {/if}

  <div class="tt-inspector-block">
    <Disclosure
      id={`${inspectorId}-history`}
      title="Match history"
      description={`${uma.matches.length} ${uma.matches.length === 1 ? 'race' : 'races'}`}
      compact
      open
    >
      <div class="tt-table-scroll">
        <table class="tt-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Opponent</th>
              <th class="num">Rd</th>
              <th class="num">Distance</th>
              <th class="num">Finish</th>
              <th class="num">Score</th>
              <th class="num">Team total</th>
              <th>Result</th>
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
                <td>{match.date ?? '-'}</td>
                <td>{match.opponent}</td>
                <td class="num">{match.round}</td>
                <td class="num">
                  {match.distance !== null && match.distanceCategory
                    ? `${match.distance}m (${match.distanceCategory})`
                    : (match.distanceCategory ?? '-')}
                </td>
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
                    {match.win ? 'Win' : 'Loss'}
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
                  <td class="num">
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="race"
                      ariaLabel={`Watch race ${match.round} replay`}
                      onclick={() => watchMatch(match)}
                    >
                      Watch replay
                    </Button>
                  </td>
                {/if}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </Disclosure>
  </div>

  {#if matchingRecord}
    <div class="tt-inspector-block tt-uma-details-embed">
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
    </div>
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
