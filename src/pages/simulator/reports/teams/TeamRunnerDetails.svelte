<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { formatRaceTime } from '@/lib/race/replay/race-display';
  import SessionUmaHpCard from '@/pages/competitive/sessions/umas/SessionUmaHpCard.svelte';
  import SessionUmaPlacementsCard from '@/pages/competitive/sessions/umas/SessionUmaPlacementsCard.svelte';
  import SessionUmaSkillsCard from '@/pages/competitive/sessions/umas/SessionUmaSkillsCard.svelte';
  import type { TeamSkillRow } from '@/pages/competitive/sessions/skills/session-skill-analysis';
  import type { UmaRun } from '@/pages/competitive/sessions/umas/session-uma-records';
  import type { SimulatorUma } from '../../simulator-uma';
  import type { ComparedMember, TeamComparison } from '../../simulator-repository';
  import {
    differenceVerdict,
    lengthsAgainst,
    percent,
    signedLengthsText,
    teamColor
  } from './team-comparison';
  import {
    teamHpChart,
    teamRunnerSheet,
    teamSkillRows,
    type TeamRunnerSheet
  } from './team-runner-races';

  /** One runner of the comparison over every room, read as the multi-race analysis reads an Uma of a session. */
  let {
    comparison,
    teams,
    course,
    skills,
    skillEffects,
    baselineIndex,
    shown,
    compared,
    onshow,
    oncompare
  }: {
    comparison: TeamComparison;
    teams: Array<{ name: string; umas: SimulatorUma[] }>;
    course: RaceCourse;
    skills: Map<number, SkillData>;
    skillEffects: Map<number, SkillEffectAlternative[]>;
    baselineIndex: number;
    /** `team:place` of the runner shown. */
    shown: string;
    /** `team:place` of the runner shown beside her, if any. */
    compared?: string;
    onshow: (key: string) => void;
    oncompare: (key: string | undefined) => void;
  } = $props();

  interface Entry {
    key: string;
    team: number;
    place: number;
    name: string;
    member: ComparedMember;
    sheet: TeamRunnerSheet;
    skillRows: TeamSkillRow[];
  }

  /** A CM room seats three teams of three. */
  const ROOM_SIZE = 9;
  const EVEN_WIN_RATE = 100 / ROOM_SIZE;
  const SCENARIO_ROWS = 6;
  const NO_COMPARISON = 'none';

  const uid = $props.id();
  const headingId = uid + '-heading';
  const runnerSelectId = uid + '-runner';
  const compareSelectId = uid + '-compare';
  const toleranceId = uid + '-tolerance';

  let survivalTolerance = $state(0);

  const choices = $derived(
    comparison.teams.flatMap((team, teamIndex) =>
      team.members.map((_, place) => ({
        value: teamIndex + ':' + place,
        label: team.name + ': ' + runnerName(teamIndex, place)
      }))
    )
  );
  const shownIndex = $derived(choices.findIndex((choice) => choice.value === shown));
  const shownEntry = $derived(entryFor(shown));
  const comparedEntry = $derived(
    compared === undefined || compared === shown ? undefined : entryFor(compared)
  );
  const entries = $derived(
    [shownEntry, comparedEntry].filter((entry): entry is Entry => entry !== undefined)
  );
  const compareChoices = $derived([
    { value: NO_COMPARISON, label: 'No comparison' },
    ...choices.filter((choice) => choice.value !== shown)
  ]);

  function runnerName(team: number, place: number) {
    return teams[team]?.umas[place]?.name ?? 'Runner ' + (place + 1);
  }

  function entryFor(key: string): Entry | undefined {
    const [team = 0, place = 0] = key.split(':').map(Number);
    const member = comparison.teams[team]?.members[place];
    const uma = teams[team]?.umas[place];
    if (!member || !uma) return undefined;

    const skillName = (skillId: number) => skills.get(skillId)?.name ?? 'Skill ' + skillId;
    const sheet = teamRunnerSheet({
      key,
      uma,
      races: member.races,
      slot: place,
      course,
      curvePoints: comparison.hp_curve_points,
      skillName
    });
    const skillRows = teamSkillRows({
      member,
      runner: sheet.record.representative,
      skillName,
      skillCatalog: skills,
      skillEffects
    });

    return { key, team, place, name: uma.name, member, sheet, skillRows };
  }

  function step(offset: number) {
    const next = choices[shownIndex + offset];
    if (next) onshow(next.value);
  }

  function setTolerance(value: string) {
    const metres = Number(value);
    survivalTolerance = Number.isFinite(metres) && metres >= 0 ? Math.min(1000, metres) : 0;
  }

  function hpChartFor(entry: Entry) {
    return (runs: UmaRun[]) =>
      teamHpChart({
        sheet: entry.sheet,
        races: entry.member.races,
        runs,
        distance: course.distance
      });
  }

  function share(entry: Entry, count: number) {
    const rooms = entry.sheet.record.runs.length;

    return rooms > 0 ? Math.round((count / rooms) * 100) + '%' : '-';
  }

  function medianTime(entry: Entry) {
    const sorted = [...entry.member.races.finish_time].sort((a, b) => a - b);

    return sorted[sorted.length >> 1];
  }
</script>

{#snippet outcomes(entry: Entry)}
  {@const runs = entry.sheet.record.runs}
  {@const lengths =
    entry.team === baselineIndex
      ? undefined
      : lengthsAgainst(comparison, entry.team, baselineIndex, entry.place)}
  <section
    class="report-block report-card runner-outcomes"
    aria-label={entry.name + ' outcomes'}
  >
    <header class="section-heading">
      <h3>
        Outcomes
        <small>{comparison.rooms.toLocaleString('en-US')} rooms</small>
      </h3>
    </header>
    <dl class="outcome-metrics">
      <div>
        <dt>Win rate</dt>
        <dd>
          <strong>{percent(entry.member.win_rate.mean)}</strong>
          <small>top 3 in {share(entry, runs.filter((run) => run.finishOrder <= 3).length)}</small>
        </dd>
      </div>
      <div>
        <dt>Average place</dt>
        <dd>
          <strong>{entry.member.place.mean.toFixed(1)}</strong>
          <small>of {ROOM_SIZE}</small>
        </dd>
      </div>
      <div>
        <dt>Avg. time</dt>
        <dd>
          <strong>{formatRaceTime(entry.member.finish_time.mean, 2)}</strong>
          <small>med {formatRaceTime(medianTime(entry), 2)}</small>
        </dd>
      </div>
      <div>
        <dt>Behind the winner</dt>
        <dd>
          <strong>{entry.member.lengths_behind.mean.toFixed(1)} L</strong>
          <small>{entry.member.seconds_behind.mean.toFixed(2)} s</small>
        </dd>
      </div>
      {#if lengths}
        <div>
          <dt>Against {comparison.teams[baselineIndex]?.name}</dt>
          <dd>
            <strong class="lengths-against {differenceVerdict(lengths)}">
              {signedLengthsText(lengths.mean)}
            </strong>
            <small>
              likely {signedLengthsText(lengths.ci[0])} to {signedLengthsText(lengths.ci[1])}
            </small>
          </dd>
        </div>
      {/if}
      <div>
        <dt>Late start / Rushed</dt>
        <dd>
          <strong>{share(entry, entry.member.races.late_start.filter(Boolean).length)}</strong>
          <small>late, {share(entry, runs.filter((run) => run.rushed).length)} rushed</small>
        </dd>
      </div>
    </dl>
  </section>
{/snippet}

{#snippet hpCard(entry: Entry)}
  <SessionUmaHpCard
    umaName={entry.name}
    runs={entry.sheet.record.runs}
    neutralWin={EVEN_WIN_RATE}
    courseDistance={course.distance}
    {survivalTolerance}
    chartFor={hpChartFor(entry)}
    scenariosCountDebuffs={false}
    scenarioRows={SCENARIO_ROWS}
  />
{/snippet}

{#snippet placements(entry: Entry)}
  <SessionUmaPlacementsCard
    runs={entry.sheet.record.runs}
    neutralWin={EVEN_WIN_RATE}
    fieldSize={ROOM_SIZE}
  />
{/snippet}

{#snippet skillActivations(entry: Entry)}
  <SessionUmaSkillsCard
    umaName={entry.name}
    skills={entry.skillRows}
  />
{/snippet}

<!-- Beside another runner, each card says whose it is. -->
{#snippet owned(entry: Entry, card: Snippet<[Entry]>, wide = false)}
  <div
    class="compare-cell"
    class:wide
  >
    <span
      class="owner"
      style:--team={teamColor(entry.team)}
    >
      <span
        class="team-dot"
        aria-hidden="true"
      ></span>
      {entry.name}
      <small>{comparison.teams[entry.team]?.name}</small>
    </span>
    {@render card(entry)}
  </div>
{/snippet}

<div
  class="uma-details-panel"
  role="region"
  aria-labelledby={headingId}
>
  <header class="report-heading">
    <h3 id={headingId}>Runner details</h3>
    <div class="runner-switcher">
      <Button
        variant="secondary"
        size="sm"
        icon="arrow-left"
        ariaLabel="Previous runner"
        disabled={shownIndex <= 0}
        onclick={() => step(-1)}
      />
      <div class="runner-select">
        <SelectField
          id={runnerSelectId}
          label="Runner"
          hideLabel
          options={choices}
          value={shown}
          onchange={onshow}
        />
      </div>
      <Button
        variant="secondary"
        size="sm"
        icon="arrow-right"
        ariaLabel="Next runner"
        disabled={shownIndex < 0 || shownIndex >= choices.length - 1}
        onclick={() => step(1)}
      />
    </div>
    {#if choices.length > 1}
      <div class="compare-with">
        <span>vs</span>
        <div class="runner-select">
          <SelectField
            id={compareSelectId}
            label="Compare with"
            hideLabel
            options={compareChoices}
            value={comparedEntry?.key ?? NO_COMPARISON}
            onchange={(next) => oncompare(next === NO_COMPARISON ? undefined : next)}
          />
        </div>
      </div>
    {/if}
    <div class="heading-tools">
      <div
        class="tolerance-field"
        title="Count rooms in which she ran out of HP within this many metres of the finish as survived"
      >
        <span>Full survival within</span>
        <span class="tolerance-input">
          <TextField
            id={toleranceId}
            label="Full survival within (m)"
            hideLabel
            type="number"
            inputmode="numeric"
            min={0}
            max={1000}
            step={10}
            bind:value={() => String(survivalTolerance), setTolerance}
          />
        </span>
        <span aria-hidden="true">m</span>
      </div>
    </div>
  </header>

  <div class="uma-report">
    {#if comparedEntry}
      <!-- HP charts stack at full width so both runners' courses line up metre for metre. -->
      <div class="compare-grid">
        {#each entries as entry (entry.key)}
          {@render owned(entry, outcomes)}
        {/each}
        {#each entries as entry (entry.key)}
          {@render owned(entry, hpCard, true)}
        {/each}
        {#each [placements, skillActivations] as card}
          {#each entries as entry (entry.key)}
            {@render owned(entry, card)}
          {/each}
        {/each}
      </div>
    {:else if shownEntry}
      <div class="report-grid">
        {@render hpCard(shownEntry)}
        <div class="secondary-column">
          {@render outcomes(shownEntry)}
          {@render placements(shownEntry)}
        </div>
      </div>
      {@render skillActivations(shownEntry)}
    {/if}
  </div>
</div>

<!-- svelte-ignore css_unused_selector (The session stylesheet also styles its own panel heading, a level above ours.) -->
<style>
  @import '../../../competitive/sessions/umas/session-uma-details.css';
  @import '../../../competitive/race-analysis/diagnostics/diagnostics-section.css';
  @import '../../../competitive/race-analysis/diagnostics/report-card.css';
  @import '../../../competitive/race-analysis/diagnostics/report/report-section.css';
  @import './team-runner-details.css';
</style>
