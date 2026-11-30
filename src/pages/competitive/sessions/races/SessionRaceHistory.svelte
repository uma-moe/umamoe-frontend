<script lang="ts">
  import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
  import { lastSpurtResult, runnerHpResult } from '@/lib/race/capture/race-diagnostics';
  import { formatRaceTime, ordinalPlace } from '@/lib/race/replay/race-display';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { portrait } from '@/pages/competitive/analysis-view';
  import { hpReport } from '@/pages/competitive/race-analysis/diagnostics/report/hp-report';
  import { defaultReplayRunner } from '@/pages/competitive/race-analysis/replay/default-replay-runner';
  import { teamColors } from '@/pages/competitive/race-analysis/replay/team-colors';
  import { raceTeams, runnerTeamId, type FocusedRace } from '../team/session-team-focus';

  interface Props {
    races: FocusedRace[];
    activeRaceIndex?: number;
    focusLabel?: string;
    skillCatalog?: Map<number, SkillData>;
    /** Smaller entries in more columns, for a long list such as a simulated batch. */
    compact?: boolean;
    onselectrace?: (raceIndex: number, runnerIndex?: number) => void;
    onbuild?: (runner: RaceRunner, raceIndex: number) => void;
  }

  let {
    races,
    activeRaceIndex,
    focusLabel = 'You',
    skillCatalog,
    compact = false,
    onselectrace,
    onbuild
  }: Props = $props();

  const PODIUM = 3;
  /** The race columns are sized for a Champions Meeting room; a larger field gets wider rows that may wrap. */
  const ROOM_FIELD = 9;
  const VIEWS = [
    { value: 'places', label: 'Places' },
    { value: 'hp', label: 'Spurt and survival', short: 'HP' }
  ];

  let view = $state('places');

  const hasHp = $derived(
    races.some(({ capture }) =>
      capture.runners.some((runner) => {
        const hp = runnerHpResult(capture, runner.index);
        const spurt = lastSpurtResult(capture, runner.index);
        return hp.finish !== undefined || spurt.delay !== undefined;
      })
    )
  );
  const showsHp = $derived(hasHp && view === 'hp');
  const largeField = $derived(races.some(({ capture }) => capture.runners.length > ROOM_FIELD));

  function orderedGroups(race: FocusedRace): RaceRunner[][] {
    const groups = raceTeams(race.capture);
    const focusedIds = new Set(race.focusedRunners.map((runner) => runner.index));
    return [...groups].sort((left, right) => {
      const leftFocused = Number(left.some((runner) => focusedIds.has(runner.index)));
      const rightFocused = Number(right.some((runner) => focusedIds.has(runner.index)));
      return rightFocused - leftFocused;
    });
  }

  /** Groups split by team id are teams that race together; any other split only sets the followed runners apart. */
  const isTeam = (group: RaceRunner[]) =>
    group[0] !== undefined && runnerTeamId(group[0]) !== undefined;

  function runnerFinishTime(runner: RaceRunner | undefined): number | undefined {
    const result = runner?.result;
    if (!result) return undefined;
    return result.finishTimeRaw && result.finishTimeRaw > 0
      ? result.finishTimeRaw
      : result.finishTime;
  }

  function winnerSummary(capture: ParsedRaceCapture): string {
    const winner = capture.runners.find((runner) => runner.result?.finishOrder === 1);
    const winTime = runnerFinishTime(winner);
    if (!winner || winTime === undefined) return capture.fileName;

    const runnerUp = capture.runners.find((runner) => runner.result?.finishOrder === 2);
    const runnerUpTime = runnerFinishTime(runnerUp);
    const margin =
      runnerUpTime !== undefined
        ? ' (+' + Math.max(0, runnerUpTime - winTime).toFixed(2) + ' s)'
        : '';

    return `${capture.fileName}, winner ${winner.name} (${formatRaceTime(winTime, 2)}${margin})`;
  }

  function spurtStatus(capture: ParsedRaceCapture, runner: RaceRunner) {
    const report = hpReport(capture, runner.index);
    if (report.balance !== undefined) {
      const rounded = Math.round(report.balance);
      return {
        text: (rounded >= 0 ? '+' : '') + rounded,
        passed: rounded >= 0,
        title: `First spurt check: ${Math.round(report.checkHp ?? 0)} HP available, ${Math.round(report.requiredHp ?? 0)} HP required.`
      };
    }

    const spurt = lastSpurtResult(capture, runner.index);
    if (spurt.noSpurt) {
      return { text: 'None', passed: false, title: 'No last spurt triggered.' };
    }

    if (spurt.delay === undefined) return undefined;
    const passed = spurt.delay < 3 && !spurt.speedPenalty;
    return {
      text: passed ? 'Full' : '+' + spurt.delay.toFixed(0) + 'm',
      passed,
      title: passed ? 'Full last spurt.' : `Delayed ${spurt.delay.toFixed(1)} m.`
    };
  }

  function survivalStatus(capture: ParsedRaceCapture, runner: RaceRunner) {
    const hp = runnerHpResult(capture, runner.index);
    if (hp.finish === undefined) return undefined;

    if (hp.finish > 0) {
      return {
        text: '+' + Math.round(hp.finish),
        passed: true,
        title: `Finished with ${Math.round(hp.finish)} HP.`
      };
    }

    const report = hpReport(capture, runner.index);
    if (report.exhaustedDistance != null && capture.raceDistance) {
      const short = Math.max(0, Math.round(capture.raceDistance - report.exhaustedDistance));
      return {
        text: '-' + short + 'm',
        passed: false,
        title: `Ran out of HP ${short} m before the finish.`
      };
    }

    return { text: '0 HP', passed: false, title: 'Ran out of HP before the finish.' };
  }

  function selectRace(race: FocusedRace) {
    const runner = defaultReplayRunner(race.capture, {
      skillCatalog,
      preferredRunners: race.focusedRunners
    });
    onselectrace?.(race.raceIndex, runner?.index);
  }
</script>

{#if races.length > 0}
  <section
    class="race-history-card"
    class:compact
    aria-label="Session races"
  >
    <header class="history-head">
      <div class="history-title">
        <h2>Races</h2>
        <span class="history-count">
          {races.length}
          {races.length === 1 ? 'race' : 'races'}
        </span>
        <span
          class="own-legend"
          title="The outlined first team in each race"
        >
          <span class="own-team">{focusLabel}</span>
          <span>first team</span>
        </span>
      </div>
      {#if hasHp}
        <SegmentedControl
          label="Race history view"
          options={VIEWS}
          compact
          bind:value={view}
        />
      {/if}
    </header>

    <ol
      class="race-history"
      class:detailed={showsHp}
      class:large-field={largeField}
    >
      {#each races as race (race.raceIndex)}
        {@const groups = orderedGroups(race)}
        {@const focusedIds = new Set(race.focusedRunners.map((runner) => runner.index))}
        {@const teamColor = teamColors(race.capture.runners)}
        {@const isActive = activeRaceIndex === race.raceIndex}
        {@const largestGroup = Math.max(...groups.map((group) => group.length))}
        <li
          class="race-row"
          class:watching={isActive}
          style:--group-count={groups.length}
          style:--group-size={largestGroup}
        >
          <span
            class="race-number"
            title={winnerSummary(race.capture)}
          >
            #{race.raceIndex + 1}
          </span>
          <span
            class="race-groups"
            class:teams={groups.every(isTeam)}
          >
            {#each groups as group, groupIndex (groupIndex)}
              {@const isFocused = group.some((runner) => focusedIds.has(runner.index))}
              {@const won = group.some((runner) => runner.result?.finishOrder === 1)}
              {@const color = group[0] ? teamColor(group[0]) : undefined}
              <span
                class="race-group"
                class:won
                class:own={isFocused}
                style:--team={color}
                title={isFocused ? focusLabel : (group[0]?.trainerName ?? 'Opponent team')}
              >
                {#if isFocused}
                  <span
                    class="own-tag"
                    aria-hidden="true"
                  >
                    {focusLabel}
                  </span>
                {/if}
                {#each group as runner (runner.index)}
                  {@const place = runner.result?.finishOrder}
                  {@const podium = place !== undefined && place <= PODIUM}
                  {@const spurt = showsHp ? spurtStatus(race.capture, runner) : undefined}
                  {@const survival = showsHp ? survivalStatus(race.capture, runner) : undefined}
                  <span class="race-entry">
                    <button
                      type="button"
                      class="race-runner"
                      class:podium
                      aria-label={'Inspect ' + runner.name + ' build'}
                      title={runner.name + (place === undefined ? '' : ', ' + ordinalPlace(place))}
                      onclick={() => onbuild?.(runner, race.raceIndex)}
                    >
                      <Artwork
                        src={portrait(runner.cardId)}
                        alt=""
                        size="xs"
                      />
                      {#if podium}
                        <b class="race-place race-place-{place}">{ordinalPlace(place)}</b>
                      {/if}
                    </button>
                    {#if showsHp && (spurt || survival)}
                      <span class="hp-margins">
                        {#if spurt}
                          <span
                            class="hp-margin"
                            class:passed={spurt.passed}
                            title={spurt.title}
                          >
                            <span class="hp-label">Spurt</span>
                            <b>{spurt.text}</b>
                          </span>
                        {/if}
                        {#if survival}
                          <span
                            class="hp-margin"
                            class:passed={survival.passed}
                            title={survival.title}
                          >
                            <span class="hp-label">Survival</span>
                            <b>{survival.text}</b>
                          </span>
                        {/if}
                      </span>
                    {/if}
                  </span>
                {/each}
              </span>
            {/each}
          </span>
          <Button
            variant={isActive ? 'primary' : 'secondary'}
            size="sm"
            icon="play"
            ariaLabel={'Watch race ' + (race.raceIndex + 1)}
            ariaPressed={isActive}
            title={isActive
              ? 'Currently loaded in the replay below'
              : 'Load this race in the replay below'}
            onclick={() => selectRace(race)}
          />
        </li>
      {/each}
    </ol>
  </section>
{/if}

<style>
  @import './session-race-history.css';
</style>
