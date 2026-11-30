<script lang="ts">
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import RaceSkill from '../../runners/RaceSkill.svelte';
  import { formatRate } from '../session-insights';
  import type { TeamSkillRow } from '../skills/session-skill-analysis';

  interface Props {
    umaName: string;
    skills: TeamSkillRow[];
    /**
     * Whether skills without measured Wit checks show their activation rate with the expected Wit failures taken out.
     * A batch that ran every race itself has no need for that estimate.
     */
    witNormalized?: boolean;
  }

  let { umaName, skills, witNormalized = true }: Props = $props();

  /** The card width from which the skills split into two columns, by how many figures each row carries. */
  const TWO_COLUMN_WIDTH = { measured: 960, normalized: 840, plain: 700 };

  let skillsWidth = $state(0);
  let sortKey = $state('activationRate');
  let sortDirection = $state<'ascending' | 'descending'>('descending');

  const hasMeasuredDecisions = $derived(skills.some((skill) => skill.decisions.measured > 0));

  const columnHelp: Record<string, string> = {
    'Wit fail':
      'Actual Wit checks failed in resimulated races. A dash means no Wit check is required for this skill.',
    'Cond fail':
      'Resimulated runs where the Wit check passed (or was not needed) but the trigger condition or precondition was never met.',
    'Wit norm':
      'Estimated activation rate divided by expected Wit pass probability when resimulated check results are unavailable.'
  };

  const meanDistanceColumn: TableColumn = {
    key: 'meanDistance',
    label: 'Mean dist',
    short: 'Dist',
    numeric: true
  };

  const columns = $derived<TableColumn[]>(
    hasMeasuredDecisions
      ? [
          { key: 'name', label: 'Skill' },
          { key: 'activationRate', label: 'Act. %', numeric: true },
          { key: 'witFailed', label: 'Wit fail', numeric: true },
          { key: 'condFailed', label: 'Cond fail', numeric: true, priority: 'secondary' },
          meanDistanceColumn
        ]
      : [
          { key: 'name', label: 'Skill' },
          { key: 'activationRate', label: 'Act. %', numeric: true },
          ...(witNormalized
            ? [{ key: 'witNormalizedRate', label: 'Wit norm', numeric: true }]
            : []),
          meanDistanceColumn
        ]
  );

  // A phone has no room for an info icon in each heading, so the card's heading explains the columns there.
  const explainedColumns = $derived(columns.filter((column) => column.label in columnHelp));

  const skillById = $derived(new Map(skills.map((skill) => [skill.skillId, skill])));

  const rows = $derived(
    skills.map((skill) => {
      const condFailed =
        skill.decisions.conditionFailed +
        skill.decisions.preconditionFailed +
        skill.decisions.impossible;

      return {
        id: skill.skillId,
        name: skill.name,
        activationRate: skill.activationRate,
        activatedRuns: skill.activatedRuns,
        learnedRuns: skill.learnedRuns,
        witFailed: skill.decisions.witChecked > 0 ? skill.decisions.witFailed : '-',
        condFailed: skill.decisions.measured > 0 ? condFailed : '-',
        witNormalizedRate: skill.witNormalizedRate ?? '-',
        meanDistance: skill.meanDistance ?? '-'
      };
    })
  );

  const activatedCount = $derived(skills.filter((skill) => skill.activatedRuns > 0).length);

  function compareRows(
    left: Record<string, string | number>,
    right: Record<string, string | number>
  ): number {
    const key = sortKey;
    const a = left[key];
    const b = right[key];

    if (key === 'name') {
      const comparison = String(a).localeCompare(String(b));
      return sortDirection === 'ascending' ? comparison : -comparison;
    }

    if (typeof a !== 'number') return typeof b === 'number' ? 1 : 0;
    if (typeof b !== 'number') return -1;

    const comparison = a - b;
    return sortDirection === 'ascending' ? comparison : -comparison;
  }

  const minTwoColumnWidth = $derived.by(() => {
    if (hasMeasuredDecisions) return TWO_COLUMN_WIDTH.measured;
    return witNormalized ? TWO_COLUMN_WIDTH.normalized : TWO_COLUMN_WIDTH.plain;
  });

  const skillColumns = $derived.by(() => {
    const ordered = sortKey ? [...rows].sort(compareRows) : rows;
    if (skillsWidth < minTwoColumnWidth || ordered.length < 2) return [ordered];

    const midpoint = Math.ceil(ordered.length / 2);
    return [ordered.slice(0, midpoint), ordered.slice(midpoint)];
  });

  function activationTone(value: number): string {
    if (value >= 80) return 'good';
    if (value < 50) return 'warn';
    return '';
  }

  function witTooltip(skill: TeamSkillRow): string {
    const { measured, witChecked, witFailed } = skill.decisions;
    if (measured === 0) return 'Resimulation data not recorded.';
    if (witChecked === 0) return 'No Wit check required.';
    return `${witFailed} of ${witChecked} Wit ${witChecked === 1 ? 'check' : 'checks'} failed`;
  }

  function condTooltip(skill: TeamSkillRow): string {
    const { conditionFailed, preconditionFailed, impossible } = skill.decisions;
    const parts: string[] = [];
    if (conditionFailed > 0) parts.push(`${conditionFailed} condition failed`);
    if (preconditionFailed > 0) parts.push(`${preconditionFailed} precondition failed`);
    if (impossible > 0) parts.push(`${impossible} impossible`);
    return parts.length > 0 ? parts.join(', ') : 'No condition misses recorded';
  }
</script>

<section
  class="report-block report-card skills-report"
  class:measured={hasMeasuredDecisions}
  class:normalized={!hasMeasuredDecisions && witNormalized}
  aria-label="Skill activations"
>
  <header class="section-heading">
    <h3>
      Skill activations
      <small>{activatedCount}/{skills.length} activated</small>
    </h3>
    {#if explainedColumns.length > 0}
      <span class="columns-help">
        <InspectPopover
          label="About the columns"
          align="end"
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <dl>
            {#each explainedColumns as column (column.key)}
              <div class:secondary={column.priority === 'secondary'}>
                <dt>{column.label}</dt>
                <dd>{columnHelp[column.label]}</dd>
              </div>
            {/each}
          </dl>
        </InspectPopover>
      </span>
    {/if}
  </header>
  <div
    class="skill-columns"
    style:--skill-columns={skillColumns.length}
    bind:clientWidth={skillsWidth}
  >
    {#each skillColumns as columnRows, columnIndex (columnIndex)}
      <DataTable
        plain
        compact
        {columnHelp}
        caption={skillColumns.length === 1
          ? umaName + ' skill activations'
          : `${umaName} skill activations, column ${columnIndex + 1}`}
        rows={columnRows}
        rowKey="id"
        bind:sortKey
        bind:sortDirection
        emptyMessage="No skill activation data recorded for this Uma."
        {columns}
      >
        {#snippet cell(row, column)}
          {@const skill = skillById.get(Number(row.id))}
          {#if column.key === 'name'}
            <span class="skill-chip-cell">
              <RaceSkill
                id={Number(row.id)}
                name={String(row.name)}
                fill
              />
            </span>
          {:else if column.key === 'activationRate'}
            {@const pct = Number(row.activationRate)}
            <b
              class="skill-rate"
              class:inactive={Number(row.activatedRuns) === 0}
              class:good={activationTone(pct) === 'good'}
              class:warn={activationTone(pct) === 'warn'}
            >
              {formatRate(pct)}
            </b>
            <small>{row.activatedRuns}/{row.learnedRuns}</small>
          {:else if column.key === 'witFailed'}
            {#if skill && skill.decisions.witChecked > 0}
              {@const fails = skill.decisions.witFailed}
              <span
                class="decision-count"
                class:fail={fails > 0}
                class:muted={fails === 0}
                title={witTooltip(skill)}
              >
                {fails}
              </span>
              {#if fails > 0}
                <small>/{skill.decisions.witChecked}</small>
              {/if}
            {:else}
              <span
                class="muted"
                title={skill ? witTooltip(skill) : undefined}
              >
                -
              </span>
            {/if}
          {:else if column.key === 'condFailed'}
            {#if skill && skill.decisions.measured > 0}
              {@const condFails =
                skill.decisions.conditionFailed +
                skill.decisions.preconditionFailed +
                skill.decisions.impossible}
              {#if condFails > 0}
                <span
                  class="decision-count cond"
                  title={condTooltip(skill)}
                >
                  {condFails}
                </span>
                <small>/{skill.decisions.measured}</small>
              {:else}
                <span
                  class="muted"
                  title={condTooltip(skill)}
                >
                  0
                </span>
              {/if}
            {:else}
              <span class="muted">-</span>
            {/if}
          {:else if column.key === 'witNormalizedRate'}
            {typeof row.witNormalizedRate === 'number'
              ? Math.round(row.witNormalizedRate) + '%'
              : '-'}
          {:else if column.key === 'meanDistance'}
            {typeof row.meanDistance === 'number'
              ? Math.round(row.meanDistance).toLocaleString() + ' m'
              : '-'}
          {:else}
            {row[column.key]}
          {/if}
        {/snippet}
      </DataTable>
    {/each}
  </div>
</section>

<style>
  @import '../../race-analysis/diagnostics/diagnostics-section.css';
  @import '../../race-analysis/diagnostics/report-card.css';
  @import '../../race-analysis/diagnostics/report/report-section.css';
  @import '../../runners/skill-chip-cell.css';

  .skills-report {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .skill-columns {
    display: grid;
    grid-template-columns: repeat(var(--skill-columns, 1), minmax(0, 1fr));
    gap: 0 24px;
    min-width: 0;
  }
  .skill-chip-cell {
    --skill-chip-width: 100%;
    display: inline-flex;
    width: 100%;
    max-width: 252px;
    min-width: 0;
    vertical-align: middle;
  }
  .skill-chip-cell :global(.skill-chip.fill) {
    flex: 1 1 auto;
    min-width: 0;
    max-width: 100%;
  }
  @media (min-width: 768px) {
    .skills-report :global(table) {
      table-layout: fixed;
    }
    .skills-report :global(th:nth-child(2)) {
      width: 92px;
    }
    .skills-report.measured :global(th:nth-child(3)) {
      width: 82px;
    }
    .skills-report.measured :global(th:nth-child(4)) {
      width: 88px;
    }
    /* The mean distance is the last column, and its sortable header needs 88px to stay inside the table. */
    .skills-report.measured :global(th:nth-child(5)) {
      width: 88px;
    }
    .skills-report:not(.measured) :global(th:nth-child(3)) {
      width: 82px;
    }
    .skills-report.normalized :global(th:nth-child(4)) {
      width: 84px;
    }
    .skills-report:not(.measured):not(.normalized) :global(th:nth-child(3)) {
      width: 88px;
    }
  }
  .skill-rate {
    font-weight: 650;
  }
  .skill-rate.good {
    color: var(--accent-success);
  }
  .skill-rate.warn {
    color: var(--accent-warning);
  }
  .skill-rate.inactive {
    color: var(--text-muted);
    font-weight: 400;
  }
  .decision-count {
    font-weight: 600;
  }
  .decision-count.fail {
    color: var(--accent-error);
  }
  .decision-count.cond {
    color: var(--accent-warning);
  }
  .muted {
    color: var(--text-muted);
    font-weight: 400;
  }
  .skills-report :global(td small) {
    margin-left: 3px;
    color: var(--text-secondary);
    font-size: 10px;
  }
  .columns-help {
    display: none;
  }
  .columns-help dl {
    display: grid;
    gap: 8px;
    margin: 0;
    font-size: 11px;
    line-height: 1.6;
  }
  .columns-help dt {
    font-weight: 650;
  }
  .columns-help dd {
    margin: 0;
    color: var(--text-secondary);
  }
  /*
   * On a phone the figures keep fixed widths with their counts underneath and the skill takes the rest, cut with an
   * ellipsis where it is too long, so the table never scrolls sideways.
   */
  @media (max-width: 767px) {
    .skills-report :global(table) {
      table-layout: fixed;
    }
    .skills-report :global(th),
    .skills-report :global(td) {
      padding-inline: 4px;
    }
    .skills-report :global(th:first-child),
    .skills-report :global(td:first-child) {
      padding-left: 0;
    }
    .skills-report :global(th:last-child),
    .skills-report :global(td:last-child) {
      padding-right: 0;
    }
    .skills-report :global(th:nth-child(2)) {
      width: 60px;
    }
    .skills-report.measured :global(th:nth-child(3)) {
      width: 48px;
    }
    .skills-report.measured :global(th:nth-child(4)) {
      width: 58px;
    }
    .skills-report.normalized :global(th:nth-child(3)) {
      width: 56px;
    }
    .skills-report :global(th:last-child) {
      width: 50px;
    }
    .skills-report :global(.sort) {
      gap: 3px;
    }
    .skills-report :global(td small) {
      display: block;
      margin-left: 0;
    }
    .skills-report :global(.skill-chip-cell) {
      --skill-chip-width: min(100%, 240px);
    }
    .skills-report :global(.skill-chip-cell .skill-chip.fill) {
      font-size: 11px;
    }
    .skills-report :global(.column-help) {
      display: none;
    }
    .columns-help {
      display: inline-flex;
    }
  }
  @media (max-width: 520px) {
    .columns-help .secondary {
      display: none;
    }
  }
</style>
