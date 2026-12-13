<script lang="ts">
  import './loop-planner.css';
  import Badge from '@/components/Badge.svelte';
  import Card from '@/components/cards/Card.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import type { FactorMetadata } from '@/lib/game-data/factors/factors';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { generationChancePct } from '@/lib/lineage/loop/loop-guide-data';
  import {
    isCoreSkillForStyle,
    LOOP_SKILL_INFO_NOTES,
    LOOP_SKILLS,
    matchSkillInCatalog,
    normalizeLoopSkillName
  } from '@/lib/lineage/loop/loop-skills-data';
  import type {
    LoopSkillPriority,
    LoopStyleGoal,
    MatchedLoopSkill,
    SkillCoverageEntry
  } from '@/lib/lineage/loop/loop-types';

  interface Props {
    styleGoal: LoopStyleGoal;
    coverage: readonly SkillCoverageEntry[];
    pinnedSkillIds: readonly string[];
    factorCatalog?: ReadonlyMap<number, FactorMetadata> | readonly FactorMetadata[];
    skillsCatalog?: ReadonlyMap<number, SkillData>;
    ontogglepin: (skillId: string) => void;
  }

  let { styleGoal, coverage, pinnedSkillIds, factorCatalog, skillsCatalog, ontogglepin }: Props =
    $props();

  let scopeFilter = $state<'goal' | 'all' | 'pinned'>('goal');
  let genericOnly = $state(false);
  let search = $state('');
  let sortKey = $state('priorityRank');
  let sortDirection = $state<'ascending' | 'descending'>('ascending');
  let expandedRow = $state<string | undefined>(undefined);

  const scopeOptions: Segment[] = [
    { value: 'goal', label: 'Current Goal', short: 'Goal' },
    { value: 'all', label: 'All Skills', short: 'All' },
    { value: 'pinned', label: 'Pinned', short: 'Pin' }
  ];

  const priorityRank: Record<LoopSkillPriority, number> = {
    core: 0,
    high: 1,
    situational: 2
  };

  const priorityLabels: Record<LoopSkillPriority, string> = {
    core: 'Core',
    high: 'High',
    situational: 'Situational'
  };

  const priorityTones: Record<LoopSkillPriority, 'accent' | 'success' | 'neutral'> = {
    core: 'accent',
    high: 'success',
    situational: 'neutral'
  };

  const columns: TableColumn[] = [
    { key: 'name', label: 'Skill', sortable: true },
    { key: 'priorityRank', label: 'Priority', short: 'Tier', sortable: true },
    {
      key: 'package',
      label: 'Group',
      short: 'Grp',
      priority: 'secondary',
      sortable: true
    },
    {
      key: 'lineageCount',
      label: 'Lineage',
      short: 'Tree',
      numeric: true,
      sortable: true,
      helpKey: 'Lineage'
    },
    {
      key: 'generationChancePct',
      label: 'Gen. Odds',
      short: 'Odds',
      numeric: true,
      sortable: true,
      helpKey: 'Gen. Odds'
    },
    { key: 'pinned', label: 'Pin', sortable: false }
  ];

  const columnHelp: Record<string, string> = {
    Lineage:
      'Non-plus white spark copies across P1, P2, and the 4 Grandparents (0/6 to 6/6). Scenario plus variants are tracked separately.',
    'Gen. Odds':
      'Generation chance when learned in-run: base rate (20% White, 25% Double Circle, 40% Gold) multiplied by 1.1 per non-plus lineage copy.'
  };

  const pinnedSet = $derived(new Set(pinnedSkillIds));
  const coverageById = $derived(new Map(coverage.map((entry) => [entry.skillId, entry])));

  interface EnrichedSkillItem {
    matched: MatchedLoopSkill;
    coverage: SkillCoverageEntry;
    pinned: boolean;
    packageLabel: string;
    effectivePriorityRank: number;
  }

  const enrichedMap = $derived.by(() => {
    const map = new Map<string, EnrichedSkillItem>();
    for (const skill of LOOP_SKILLS) {
      const matched = matchSkillInCatalog(skill, factorCatalog, skillsCatalog);
      const cov = coverageById.get(skill.id) ?? {
        skillId: skill.id,
        lineageCount: 0,
        plusCount: 0,
        hasPlusWarning: false,
        generationChancePct: generationChancePct(skill.rarity, 0)
      };
      const isCore = isCoreSkillForStyle(skill, styleGoal);
      const rank = isCore ? 0 : priorityRank[skill.priority] + 1;
      const packageLabel = skill.comboGroup ?? (skill.isGeneric ? 'Generic' : 'Style');
      map.set(skill.id, {
        matched,
        coverage: cov,
        pinned: pinnedSet.has(skill.id),
        packageLabel,
        effectivePriorityRank: rank
      });
    }
    return map;
  });

  const rows = $derived.by(() => {
    const needle = normalizeLoopSkillName(search);
    return LOOP_SKILLS.filter((skill) => {
      if (scopeFilter === 'goal' && !skill.styles.includes(styleGoal)) return false;
      if (scopeFilter === 'pinned' && !pinnedSet.has(skill.id)) return false;
      if (genericOnly && !skill.isGeneric) return false;
      if (!needle) return true;
      const haystack = normalizeLoopSkillName(
        [
          skill.name,
          skill.comboGroup ?? '',
          skill.goldVariantName ?? '',
          skill.baseSparkName ?? '',
          skill.sourcesSummary
        ].join(' ')
      );
      return haystack.includes(needle);
    }).map((skill) => {
      const info = enrichedMap.get(skill.id)!;
      return {
        id: skill.id,
        name: skill.name,
        priorityRank: info.effectivePriorityRank,
        priority: skill.priority,
        package: info.packageLabel,
        lineageCount: info.coverage.lineageCount,
        plusCount: info.coverage.plusCount,
        generationChancePct: info.coverage.generationChancePct,
        pinned: info.pinned ? 1 : 0
      };
    });
  });

  function toggleRow(row: Record<string, string | number>): void {
    const id = String(row.id);
    expandedRow = expandedRow === id ? undefined : id;
  }
</script>

<div class="loop-section">
  <Card padding="md">
    <div class="loop-card-header">
      <div class="loop-card-title-row">
        <h2 class="loop-card-title">Target Loop Skills</h2>
        <InspectPopover
          label="About Target Loop Skills"
          openOnHover
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <p class="loop-popover-copy">
            Click any skill row to inspect hint sources, Gold upgrade rates, Bourbon Wit transition
            notes, and anniversary context. Pin priority sparks to highlight them across your plan.
          </p>
        </InspectPopover>
      </div>
      <div class="loop-header-actions">
        <SegmentedControl
          label="Skill view scope"
          options={scopeOptions}
          value={scopeFilter}
          compact
          onchange={(next) => (scopeFilter = next as 'goal' | 'all' | 'pinned')}
        />
      </div>
    </div>

    <div class="loop-filter-bar">
      <div class="loop-filter-search">
        <TextField
          id="loop-skill-search"
          label="Search target skills"
          hideLabel
          type="search"
          prefixIcon="search"
          placeholder="Search skills, combos, or sources"
          bind:value={search}
        />
      </div>
      <Checkbox
        id="loop-skill-generic-only"
        label="Generic only"
        variant="field"
        bind:checked={genericOnly}
      />
    </div>

    <div class="loop-table-region">
      <DataTable
        caption="Target loop skills and lineage coverage"
        plain
        pinnedColumns={1}
        {columns}
        {rows}
        {columnHelp}
        bind:sortKey
        bind:sortDirection
        {expandedRow}
        onrowclick={toggleRow}
        emptyMessage="No target skills match the current filter"
      >
        {#snippet cell(row, column)}
          {@const item = enrichedMap.get(String(row.id))}
          {#if item}
            {@const skill = item.matched.skill}
            {#if column.key === 'name'}
              <div class="loop-pinned-cell">
                <SkillChip
                  name={skill.name}
                  icon={item.matched.icon}
                  rarity={skill.rarity === 'gold' ? 'gold' : 'normal'}
                  compact
                />
              </div>
            {:else if column.key === 'priorityRank'}
              <Badge tone={priorityTones[skill.priority]}>
                {priorityLabels[skill.priority]}
              </Badge>
            {:else if column.key === 'package'}
              <span class="loop-muted-copy">{item.packageLabel}</span>
            {:else if column.key === 'lineageCount'}
              <span class="loop-tabular">
                {item.coverage.lineageCount}/6{#if item.coverage.plusCount > 0}
                  <span class="loop-muted-copy">(+{item.coverage.plusCount})</span>
                {/if}
              </span>
            {:else if column.key === 'generationChancePct'}
              <span class="loop-tabular">{item.coverage.generationChancePct.toFixed(1)}%</span>
            {:else if column.key === 'pinned'}
              <IconButton
                icon="pin"
                size="sm"
                selected={item.pinned}
                label={item.pinned ? `Unpin ${skill.name}` : `Pin ${skill.name}`}
                title={item.pinned ? 'Unpin skill' : 'Pin skill'}
                onclick={() => ontogglepin(skill.id)}
              />
            {/if}
          {/if}
        {/snippet}

        {#snippet rowDetail(row)}
          {@const item = enrichedMap.get(String(row.id))}
          {#if item}
            {@const skill = item.matched.skill}
            <div class="loop-detail-panel">
              <div class="loop-inline-meta">
                <strong class="loop-step-title">{skill.name}</strong>
                <Badge tone={priorityTones[skill.priority]}>
                  {priorityLabels[skill.priority]}
                </Badge>
                <Badge tone="neutral">{skill.isGeneric ? 'Generic' : 'Style-Specific'}</Badge>
                {#if skill.comboGroup}
                  <Badge tone="accent">{skill.comboGroup}</Badge>
                {/if}
                {#if !item.matched.releasedInCatalog}
                  <Badge tone="warning">Check Global Release</Badge>
                {/if}
              </div>

              <p class="loop-body-copy">Sources: {skill.sourcesSummary}</p>
              <p class="loop-body-copy">{skill.details}</p>

              {#if skill.goldVariantName}
                <p class="loop-muted-copy">
                  Gold upgrade: Buying {skill.goldVariantName} in-run rolls {skill.name} at 40% base rate
                  (70.9% at 6/6 copies).
                </p>
              {/if}

              {#if skill.baseSparkName}
                <p class="loop-muted-copy">
                  White spark output: Generates {skill.baseSparkName} white spark at 40% base rate.
                </p>
              {/if}

              {#if item.coverage.plusCount > 0}
                <p class="loop-muted-copy">
                  Plus variant notice: {item.coverage.plusCount} slot(s) hold the + scenario variant,
                  which does not count toward the {item.coverage.lineageCount}/6 non-plus total.
                </p>
              {/if}
            </div>
          {/if}
        {/snippet}
      </DataTable>
    </div>
  </Card>

  <Card padding="md">
    <div class="loop-card-header">
      <div class="loop-card-title-row">
        <h2 class="loop-card-title">Skill Priority and Anniversary Notes</h2>
      </div>
    </div>

    <div class="loop-disclosure-list">
      {#each LOOP_SKILL_INFO_NOTES as note (note.id)}
        <div class="loop-disclosure-item">
          <Disclosure
            id="loop-skill-info-{note.id}"
            title={note.title}
            description={note.tag}
            compact
          >
            <p class="loop-body-copy">{note.summary}</p>
          </Disclosure>
        </div>
      {/each}
    </div>
  </Card>
</div>
