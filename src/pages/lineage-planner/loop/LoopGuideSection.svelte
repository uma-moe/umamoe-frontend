<script lang="ts">
  import './loop-planner.css';
  import Badge from '@/components/Badge.svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import type { PlannerPosition } from '@/lib/lineage/planner';
  import {
    generationChancePct,
    LINEAGE_RAMP_STEPS,
    RACE_AND_SPARK_RULES,
    recommendedRampStep,
    recommendedScenarioForState,
    SCENARIO_PATH_GUIDES,
    SIDE_GRADE_AND_RENTAL_NOTES,
    TACHYON_UPGRADE_PRIORITIES
  } from '@/lib/lineage/loop/loop-guide-data';
  import { LOOP_SKILLS_BY_ID } from '@/lib/lineage/loop/loop-skills-data';
  import type {
    InbreedingResult,
    LoopRunMode,
    LoopScenarioId,
    LoopStageDepth,
    LoopStageSummary,
    LoopStyleGoal
  } from '@/lib/lineage/loop/loop-types';

  interface Props {
    styleGoal: LoopStyleGoal;
    runMode: LoopRunMode;
    selectedScenario: LoopScenarioId | 'auto';
    stageSummary: LoopStageSummary;
    inbreeding: InbreedingResult;
    dirtPinks: { hasAny: boolean; positions: PlannerPosition[]; totalStars: number };
    completedStepIds: readonly string[];
    ontogglestep: (stepId: string) => void;
    onselectstage?: (stage: LoopStageDepth) => void;
    onselectscenario?: (scenario: LoopScenarioId | 'auto') => void;
    onnavigate?: (tab: 'skills' | 'cards' | 'lineage') => void;
  }

  let {
    styleGoal,
    runMode,
    selectedScenario,
    stageSummary,
    inbreeding,
    dirtPinks,
    completedStepIds,
    ontogglestep,
    onselectstage,
    onselectscenario,
    onnavigate
  }: Props = $props();

  const STYLE_LABELS: Record<LoopStyleGoal, string> = {
    front: 'Front Runner',
    'non-front': 'Non-Front',
    end: 'End Closer'
  };

  const MODE_LABELS: Record<LoopRunMode, string> = {
    manual: 'Manual Runs',
    independent: 'Independent Training'
  };

  const recommendedScenario = $derived(
    recommendedScenarioForState(styleGoal, runMode, stageSummary.effectiveStage, selectedScenario)
  );

  const activeStep = $derived(recommendedRampStep(stageSummary.effectiveStage));

  const plusWarningCount = $derived(
    stageSummary.coreCoverages.filter((entry) => entry.hasPlusWarning).length
  );

  const whiteOddsNow = $derived(generationChancePct('white', stageSummary.effectiveStage));
  const doubleCircleOddsNow = $derived(
    generationChancePct('double-circle', stageSummary.effectiveStage)
  );
  const goldOddsNow = $derived(generationChancePct('gold', stageSummary.effectiveStage));

  const completedSet = $derived(new Set(completedStepIds));

  function inbreedingLabel(result: InbreedingResult): string {
    if (result.status === 'ideal') return `${result.count} (Ideal)`;
    if (result.status === 'acceptable') return `${result.count} (Acceptable)`;
    return `${result.count} (Over limit)`;
  }

  function inbreedingDotClass(result: InbreedingResult): string {
    if (result.status === 'ideal') return 'loop-status-dot--success';
    if (result.status === 'acceptable') return 'loop-status-dot--warning';
    return 'loop-status-dot--danger';
  }
</script>

<div class="loop-section">
  <Card padding="md">
    <div class="loop-card-header">
      <div class="loop-card-title-row">
        <h2 class="loop-card-title">Next Loop Step</h2>
        <InspectPopover
          label="About Next Loop Step"
          openOnHover
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <p class="loop-popover-copy">
            Recommendations adapt to your selected style goal, run mode, and effective 0/6 to 6/6
            core white spark coverage across parents and grandparents.
          </p>
        </InspectPopover>
      </div>
      <div class="loop-header-actions">
        <Badge tone="accent">{STYLE_LABELS[styleGoal]}</Badge>
        <Badge tone="neutral">{MODE_LABELS[runMode]}</Badge>
        <Badge tone="success">{stageSummary.effectiveStage}/6 Stage</Badge>
      </div>
    </div>

    <div class="loop-summary-grid loop-divider">
      <div class="loop-summary-block">
        <span class="loop-eyebrow-label">Current Focus ({activeStep.label})</span>
        <h3 class="loop-lead-title">{activeStep.title}</h3>
        <p class="loop-body-copy">{activeStep.recipe}</p>
        <p class="loop-muted-copy">{activeStep.goal}</p>
        {#if stageSummary.hasAnyAncestor && stageSummary.bottleneckSkillName}
          <p class="loop-muted-copy">
            Current tree bottleneck is {stageSummary.bottleneckSkillName} at {stageSummary.autoStage}/6
            non-plus copies.
          </p>
        {/if}
      </div>

      <div class="loop-summary-block">
        <span class="loop-eyebrow-label">
          Recommended Scenario ({recommendedScenario.name})
        </span>
        <h3 class="loop-lead-title">{recommendedScenario.role}</h3>
        <p class="loop-body-copy">
          {runMode === 'manual'
            ? recommendedScenario.manualSummary
            : recommendedScenario.independentSummary}
        </p>
        <p class="loop-muted-copy">{recommendedScenario.plusAvoidanceRule}</p>
        {#if onnavigate}
          <div class="loop-inline-meta">
            <Button
              variant="secondary"
              size="sm"
              onclick={() => onnavigate('skills')}
            >
              Review Target Skills
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onclick={() => onnavigate('lineage')}
            >
              Open Lineage Tree
            </Button>
          </div>
        {/if}
      </div>
    </div>

    <div class="loop-health-strip">
      <div class="loop-health-item">
        <span class="loop-eyebrow-label">Inbreeding (GP Match)</span>
        <span class="loop-health-value">
          <span class="loop-status-dot {inbreedingDotClass(inbreeding)}"></span>
          {inbreedingLabel(inbreeding)}
        </span>
      </div>
      <div class="loop-health-item">
        <span class="loop-eyebrow-label">Dirt Pink (B to A)</span>
        <span class="loop-health-value">
          <span
            class="loop-status-dot {dirtPinks.hasAny
              ? 'loop-status-dot--success'
              : 'loop-status-dot--accent'}"
          ></span>
          {dirtPinks.hasAny
            ? `Active (${dirtPinks.totalStars}★ on ${dirtPinks.positions.length} slots)`
            : 'Optional early, add later'}
        </span>
      </div>
      <div class="loop-health-item">
        <span class="loop-eyebrow-label">Scenario + Spark Check</span>
        <span class="loop-health-value">
          <span
            class="loop-status-dot {plusWarningCount > 0
              ? 'loop-status-dot--warning'
              : 'loop-status-dot--success'}"
          ></span>
          {plusWarningCount > 0
            ? `${plusWarningCount} core skill with + copies`
            : 'No + copies counted'}
        </span>
      </div>
    </div>

    {#if stageSummary.coreCoverages.length}
      <div class="loop-divider">
        <span class="loop-eyebrow-label">Core Skill Coverage ({STYLE_LABELS[styleGoal]})</span>
        <div class="loop-inline-meta loop-inline-meta--spaced">
          {#each stageSummary.coreCoverages as entry (entry.skillId)}
            {@const skill = LOOP_SKILLS_BY_ID.get(entry.skillId)}
            {#if skill}
              <Badge
                tone={entry.lineageCount >= 5
                  ? 'success'
                  : entry.lineageCount >= 3
                    ? 'accent'
                    : 'neutral'}
              >
                {skill.name}
                {entry.lineageCount}/6{entry.plusCount > 0 ? ` (+${entry.plusCount})` : ''}
              </Badge>
            {/if}
          {/each}
        </div>
      </div>
    {/if}
  </Card>

  <Card padding="md">
    <div class="loop-card-header">
      <div class="loop-card-title-row">
        <h2 class="loop-card-title">0/6 to 6/6 Lineage Ramp</h2>
        <InspectPopover
          label="About Lineage Ramp and Odds"
          openOnHover
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <p class="loop-popover-copy">
            Every non-plus parent or grandparent holding a skill spark multiplies its generation
            chance by 1.1x (up to 6/6). Check off steps as your loop builds out.
          </p>
        </InspectPopover>
      </div>
      <div class="loop-header-actions">
        <Badge tone="neutral">Stage {stageSummary.effectiveStage}/6 Odds</Badge>
      </div>
    </div>

    <div class="loop-odds-strip">
      <div class="loop-odds-cell">
        <span class="loop-eyebrow-label">White Skill (20% to 35.4%)</span>
        <span class="loop-odds-value">{whiteOddsNow}%</span>
      </div>
      <div class="loop-odds-cell">
        <span class="loop-eyebrow-label">Double Circle (25% to 44.3%)</span>
        <span class="loop-odds-value">{doubleCircleOddsNow}%</span>
      </div>
      <div class="loop-odds-cell">
        <span class="loop-eyebrow-label">Gold Bought (40% to 70.9%)</span>
        <span class="loop-odds-value">{goldOddsNow}%</span>
      </div>
    </div>

    <div class="loop-steps-list">
      {#each LINEAGE_RAMP_STEPS as step (step.id)}
        {@const checked = completedSet.has(step.id)}
        {@const isCurrent = activeStep.id === step.id}
        <div class="loop-step-row">
          <Checkbox
            id="loop-step-{step.id}"
            label={`Mark ${step.label} complete`}
            hideLabel
            {checked}
            onchange={() => ontogglestep(step.id)}
          />
          <div class="loop-step-main">
            <div class="loop-step-head">
              <span class="loop-step-title">{step.label} - {step.title}</span>
              {#if isCurrent}
                <Badge tone="accent">Current</Badge>
              {/if}
              <Badge tone="neutral">{step.recommendedScenario.toUpperCase()}</Badge>
            </div>
            <p class="loop-body-copy">{step.recipe}</p>
            <p class="loop-muted-copy">{step.goal} {step.tip}</p>
          </div>
          {#if onselectstage}
            <Button
              variant="secondary"
              size="sm"
              onclick={() => onselectstage(step.stage)}
            >
              Preview {step.stage}/6
            </Button>
          {/if}
        </div>
      {/each}
    </div>

    <div class="loop-disclosure-list">
      {#each SIDE_GRADE_AND_RENTAL_NOTES as note (note.id)}
        <div class="loop-disclosure-item">
          <Disclosure
            id="loop-note-{note.id}"
            title={note.title}
            description={note.summary}
            compact
          >
            <ul class="loop-bullets">
              {#each note.bullets as bullet}
                <li>{bullet}</li>
              {/each}
            </ul>
          </Disclosure>
        </div>
      {/each}
    </div>
  </Card>

  <Card padding="md">
    <div class="loop-card-header">
      <div class="loop-card-title-row">
        <h2 class="loop-card-title">Scenario Path (URA to Grand Concert)</h2>
        <InspectPopover
          label="About Scenario Progression"
          openOnHover
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <p class="loop-popover-copy">
            Seed Racing Spirit in URA Finale, move to Unity Cup for free golds and Front Ignited
            Spirit WIT, then finish in Trackblazer (Manual) or Grand Concert (Independent Training).
          </p>
        </InspectPopover>
      </div>
      {#if onselectscenario && selectedScenario !== 'auto'}
        <Button
          variant="secondary"
          size="sm"
          onclick={() => onselectscenario('auto')}
        >
          Reset to Auto
        </Button>
      {/if}
    </div>

    <div class="loop-scenario-grid">
      {#each SCENARIO_PATH_GUIDES as guide (guide.id)}
        {@const isRecommended = recommendedScenario.id === guide.id}
        <div class="loop-scenario-cell">
          <div class="loop-scenario-head">
            <div class="loop-inline-meta">
              <strong class="loop-step-title">{guide.name}</strong>
              {#if isRecommended}
                <Badge tone="accent">
                  {selectedScenario === 'auto' ? 'Recommended' : 'Focused'}
                </Badge>
              {/if}
            </div>
            {#if onselectscenario}
              <Button
                variant={isRecommended ? 'primary' : 'secondary'}
                size="sm"
                onclick={() => onselectscenario(guide.id)}
              >
                {isRecommended ? 'Active' : 'Focus'}
              </Button>
            {/if}
          </div>
          <p class="loop-muted-copy">{guide.role}</p>
          <p class="loop-body-copy">
            {runMode === 'manual' ? guide.manualSummary : guide.independentSummary}
          </p>
          <p class="loop-muted-copy">{guide.plusAvoidanceRule}</p>
          <ul class="loop-bullets">
            {#each guide.highlights as point}
              <li>{point}</li>
            {/each}
          </ul>
        </div>
      {/each}
    </div>
  </Card>

  <Card padding="md">
    <div class="loop-card-header">
      <div class="loop-card-title-row">
        <h2 class="loop-card-title">Race, Affinity, and Spark Rules</h2>
        <InspectPopover
          label="About Race and Spark Rules"
          openOnHover
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <p class="loop-popover-copy">
            Expand any rule below for G1 rotations, inbreeding limits, Dirt Pink transitions, plus
            vs non-plus sparks, and Agnes Tachyon Spark Research priorities.
          </p>
        </InspectPopover>
      </div>
    </div>

    <div class="loop-disclosure-list">
      {#each RACE_AND_SPARK_RULES as rule (rule.id)}
        <div class="loop-disclosure-item">
          <Disclosure
            id="loop-rule-{rule.id}"
            title={rule.title}
            description={rule.summary}
            compact
          >
            <ul class="loop-bullets">
              {#each rule.bullets as bullet}
                <li>{bullet}</li>
              {/each}
            </ul>
            {#if rule.id === 'tachyon-spark-research'}
              <table
                class="loop-tachyon-table"
                aria-label="Agnes Tachyon Spark Research upgrade priority"
              >
                <thead>
                  <tr>
                    <th scope="col">Tier</th>
                    <th scope="col">Target</th>
                    <th scope="col">Goal</th>
                    <th scope="col">Reasoning</th>
                  </tr>
                </thead>
                <tbody>
                  {#each TACHYON_UPGRADE_PRIORITIES as tier (tier.rank)}
                    <tr>
                      <td class="loop-tabular">#{tier.rank}</td>
                      <td>{tier.target}</td>
                      <td>{tier.goal}</td>
                      <td>{tier.reason}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            {/if}
          </Disclosure>
        </div>
      {/each}
    </div>
  </Card>
</div>
