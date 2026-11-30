<script lang="ts">
  import Banner from '@/components/feedback/Banner.svelte';
  import Button from '@/components/controls/Button.svelte';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { resolveEncodedSkill, skillPointTotal, skillRarity } from '@/lib/game-data/skills/skills';
  import { ReportSkillCatalog } from '../report-skill-catalog.svelte';
  import { skillDistributions } from '../skill-distributions';
  import { runnerColor } from '../../simulation-report';
  import {
    SKILL_WORTH_RACES,
    skillValue,
    type MarginUnit,
    type SkillValue
  } from '../../simulation-comparison';
  import { PRELIMINARY_RACES, type SkillImpactStore } from './skill-impact.svelte';
  import { sortRows, type SkillImpactRow, type SortDirection } from './skill-impact-gains';
  import SkillImpactTable from './SkillImpactTable.svelte';
  import type { MonteCarloResult } from '../../../simulator-repository';
  import type { SimulatorUma } from '../../../simulator-uma';

  /** What each of the followed runner's learned skills is worth at the finish, once measured. */
  let {
    result,
    umas,
    runner,
    distance,
    impacts,
    unit = 'lengths'
  }: {
    result: MonteCarloResult;
    umas: SimulatorUma[];
    runner: number;
    distance: number;
    impacts: SkillImpactStore;
    /** Leading unit for gains; the other unit follows in brackets. */
    unit?: MarginUnit;
  } = $props();

  let sample = $state('quick');
  let sortKey = $state('value'),
    sortDirection = $state<SortDirection>('descending');

  const catalog = new ReportSkillCatalog(
    'Skill names could not be loaded. Measurements remain available.'
  );

  const quickRaces = $derived(Math.min(PRELIMINARY_RACES, result.runs));
  const fullRaces = $derived(Math.min(SKILL_WORTH_RACES, result.runs));
  const races = $derived(sample === 'full' ? fullRaces : quickRaces);

  const name = (id: number) => resolveEncodedSkill(catalog.lookup, id).skill?.name ?? 'Skill ' + id;
  const learned = $derived(umas[runner]!.skills.map((skill) => skill.skillId));
  const unique = (id: number) => {
    const { skill, inherited } = resolveEncodedSkill(catalog.lookup, id);
    return skillRarity(skill, inherited) === 'unique-main';
  };

  const cost = (id: number) => (unique(id) ? null : skillPointTotal(catalog.lookup, [id]));
  const value = (id: number): SkillValue | undefined => {
    const outcome = impacts.get(runner, id);
    return outcome ? skillValue(result, runner, distance, outcome) : undefined;
  };

  // Learned skills only: effect suppression requires the skill on the build.
  const rows = $derived.by((): SkillImpactRow[] => {
    const observed = skillDistributions(result, runner, learned).rows.filter((row) =>
      learned.includes(row.id)
    );

    return observed.map((row) => {
      const measured = value(row.id),
        sp = cost(row.id);

      return {
        id: row.id,
        rate: row.rate,
        triggered: row.triggered,
        value: measured?.lengths ?? Number.NEGATIVE_INFINITY,
        measured: measured ? 1 : 0,
        per100: measured && sp ? (measured.lengths / sp) * 100 : Number.NEGATIVE_INFINITY,
        per100Seconds: measured && sp ? (measured.seconds / sp) * 100 : 0,
        sp: sp ?? 0,
        win: measured?.winChange ?? Number.NEGATIVE_INFINITY,
        level: umas[runner]!.skills.find((skill) => skill.skillId === row.id)?.level ?? 1
      };
    });
  });

  const unmeasured = $derived(
    rows.filter((row) => (impacts.get(runner, row.id)?.count ?? 0) < races).length
  );

  const listed = $derived(sortRows(rows, sortKey, sortDirection, name));
  const hasMeasurements = $derived(rows.some((row) => row.measured) || impacts.busy);

  const description = $derived(
    impacts.available
      ? 'What each of ' +
          umas[runner]!.name +
          '’s skills is worth at the finish, as a bar on one shared scale with its 95% range as a thin line. Each measurement reruns this batch’s seeds with one skill’s effects suppressed while the field, gates and conditions stay fixed, so worth is the finish margin lost without it. Quick uses the first ' +
          quickRaces +
          ' races and Full uses the first ' +
          fullRaces +
          '. Skills interact, so values do not add up to the build total. Click a column header to sort. An asterisk marks quick results.'
      : 'Skill impact needs a report-enabled simulation. Run the simulation again to measure skills.'
  );
</script>

<section aria-label="Skill impact">
  {#if catalog.error}
    <Banner
      title="Skill data unavailable"
      tone="danger"
      reportable={false}
    >
      {catalog.error}
    </Banner>
  {/if}
  {#if impacts.error}
    <Banner
      title="Skill impact could not be measured"
      tone="danger"
      reportable={false}
      dismissible
    >
      {impacts.error}
    </Banner>
  {/if}
  {#if !result.skill_procs}
    <EmptyState
      icon="info"
      title="No skill observations"
      description="This response did not collect skill activations. Run the simulation again with the report collector."
    />
  {:else}
    <ChartFrame
      id={'skill-impact-runner-' + runner}
      title="Skill worth"
      stickyContent
      state={hasMeasurements ? 'ready' : 'empty'}
      emptyTitle="Not measured yet"
      emptyDetail={'Measure reruns ' +
        races +
        ' races per skill with that skill switched off, ' +
        (rows.length * races).toLocaleString('en-US') +
        ' races for all ' +
        rows.length +
        ' skills.'}
      {description}
    >
      {#snippet actions()}
        <SegmentedControl
          compact
          label="Races per skill"
          options={[
            {
              value: 'quick',
              label: 'Quick ' + quickRaces,
              title: 'First ' + quickRaces + ' races per skill'
            },
            {
              value: 'full',
              label: 'Full ' + fullRaces,
              title: 'First ' + fullRaces + ' races per skill'
            }
          ]}
          bind:value={sample}
        />
        {#if impacts.busy}
          <span
            class="progress"
            role="status"
          >
            Measuring {impacts.finished}/{impacts.queued}…
          </span>
          <Button
            size="sm"
            variant="ghost"
            onclick={() => impacts.cancel()}
          >
            Cancel
          </Button>
        {:else}
          <Button
            size="sm"
            variant={unmeasured ? 'primary' : 'secondary'}
            icon="chart"
            disabled={!impacts.available || !unmeasured}
            onclick={() => impacts.measure([{ source: runner, ids: learned }], races)}
          >
            {unmeasured
              ? 'Measure ' +
                unmeasured +
                ' skills over ' +
                (unmeasured * races).toLocaleString('en-US') +
                ' races'
              : 'All skills measured'}
          </Button>
        {/if}
      {/snippet}
      <SkillImpactTable
        rows={listed}
        runnerName={umas[runner]!.name}
        color={runnerColor(runner)}
        {unit}
        {value}
        {unique}
        bind:sortKey
        bind:sortDirection
      />
    </ChartFrame>
  {/if}
</section>

<style>
  section {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  .progress {
    font-size: 11px;
    color: var(--text-secondary);
  }
</style>
