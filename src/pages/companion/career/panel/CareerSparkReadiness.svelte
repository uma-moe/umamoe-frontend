<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { CAREER_STAT_KEYS } from '@/components/game/career-types';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { LiveSparkReadiness } from '../career-sparks';
  import type { PresetMidCareerChecklistItem, SparkSkillPreset } from '../spark-presets';
  import { loopTierLabel, scenarioMatchLabel } from './spark-display-labels';

  interface Props {
    readiness: LiveSparkReadiness;
    ratingFloor: number;
    wantedBlueStats: readonly number[];
    activeLoopPreset: SparkSkillPreset;
    effectiveBucket: 'core' | 'flex';
    bucketOptions: Array<{ value: string; label: string }>;
    coreItems: readonly PresetMidCareerChecklistItem[];
    flexItems: readonly PresetMidCareerChecklistItem[];
    onbucketchange: (bucket: 'core' | 'flex') => void;
  }

  let {
    readiness,
    ratingFloor,
    wantedBlueStats,
    activeLoopPreset,
    effectiveBucket,
    bucketOptions,
    coreItems,
    flexItems,
    onbucketchange
  }: Props = $props();

  function rankTierLabel(score: number): string {
    if (score >= 28800) return '28.8k+';
    if (score >= 17500) return '17.5k+';
    return '<17.5k';
  }

  function dirtSubLabel(state: LiveSparkReadiness): string {
    if (state.dirtEligible) return 'A/S Dirt';
    if (state.dirtFixNeeded) return 'B Dirt fixable';
    return 'No Dirt';
  }

  const rankTier = $derived(rankTierLabel(ratingFloor));
  const dirtLabel = $derived(dirtSubLabel(readiness));
  const loopSkills = $derived(readiness.loopSkills);
  const hitLoopCount = $derived(loopSkills.filter((skill) => skill.status === 'learned').length);
  const hintedLoopCount = $derived(loopSkills.filter((skill) => skill.status === 'hinted').length);
  const activePresetItems = $derived(effectiveBucket === 'flex' ? flexItems : coreItems);
  const hitPresetCount = $derived(
    activePresetItems.filter((item) => item.status === 'learned').length
  );
  const hintedPresetCount = $derived(
    activePresetItems.filter((item) => item.status === 'hinted').length
  );
  const bluePct = $derived(
    wantedBlueStats.length > 0 ? readiness.targetBlueHitPct : readiness.any3StarBluePct
  );
</script>

<div
  class="spark-readiness-panel"
  aria-label="Mid-career live spark readiness"
>
  <div class="spark-kpi-strip">
    <div class="spark-kpi-cell">
      <span>3★ Blue</span>
      <strong>{bluePct.toFixed(1)}%</strong>
      <small>2★+ {readiness.any2PlusBluePct.toFixed(1)}%</small>
    </div>
    <div class="spark-kpi-cell">
      <span>Pink</span>
      <strong>1/{readiness.eligiblePinkKeys.length} ({readiness.pinkPerAptPct}%)</strong>
      <small
        class:is-good={readiness.dirtEligible}
        class:is-warn={readiness.dirtFixNeeded}
      >
        {dirtLabel}
      </small>
    </div>
    <div class="spark-kpi-cell">
      <span>Whites</span>
      <strong>{readiness.expectedWhites}W</strong>
      <small>{readiness.whiteCandidateCount} cand</small>
    </div>
    <div class="spark-kpi-cell">
      <span>Rank</span>
      <strong>
        {readiness.rankStarPoolPct[0]}/{readiness.rankStarPoolPct[1]}/{readiness
          .rankStarPoolPct[2]}%
      </strong>
      <small>{rankTier}</small>
    </div>
  </div>

  <div class="spark-stat-strip">
    {#each readiness.perStatTiers as stat (stat.statIndex)}
      {@const statKey = CAREER_STAT_KEYS[stat.statIndex]}
      <div
        class="spark-stat-cell"
        title={stat.nextThreshold
          ? `${stat.shortLabel} ${stat.value}: ${stat.threeStarChancePct}% 3★ tier (need +${stat.deficit} for ${stat.nextThreshold})`
          : `${stat.shortLabel} ${stat.value}: Max 10% 3★ Blue tier (1100+)`}
      >
        <div class="spark-stat-top">
          <span class="spark-stat-name">
            {#if statKey}
              <img
                src={statIcon(statKey)}
                alt=""
                width="10"
                height="10"
                decoding="async"
              />
            {/if}
            <span>{stat.shortLabel}</span>
          </span>
          <strong class="spark-stat-val">{stat.value}</strong>
        </div>
        <span class={`spark-stat-odds spark-odds--${stat.tier}`}>
          {stat.threeStarChancePct}% 3★
        </span>
      </div>
    {/each}
  </div>

  {#if readiness.statNudges.length > 0}
    <div class="spark-nudge-bar">
      <span class="spark-nudge-label">Next</span>
      <div class="spark-nudge-items">
        {#each readiness.statNudges.slice(0, 3) as nudge (nudge.statIndex)}
          <span
            class="spark-nudge-chip"
            title={`Reaching ${nudge.target} ${nudge.shortLabel} raises overall 3-star Blue odds by +${nudge.gainPct}%`}
          >
            +{nudge.deficit}
            {nudge.shortLabel} → {nudge.target}
          </span>
        {/each}
      </div>
    </div>
  {/if}

  <div class="spark-checklist-block">
    {#if activeLoopPreset.group !== 'general'}
      <div class="spark-section-head">
        <div class="spark-section-title-row">
          {#if flexItems.length > 0}
            <SegmentedControl
              label="Looping skill tier"
              compact
              options={bucketOptions}
              value={effectiveBucket}
              onchange={(next) => onbucketchange(next as 'core' | 'flex')}
            />
          {:else}
            <span>{activeLoopPreset.name} {skillTier.core}</span>
          {/if}
        </div>
        <span class="spark-section-meta">
          {hitPresetCount}/{activePresetItems.length} learned{#if hintedPresetCount > 0}, {hintedPresetCount}
            hinted{/if}
        </span>
      </div>
      <ul class="spark-checklist-list">
        {#each activePresetItems as entry (`preset-${entry.skillId}`)}
          <li
            class="spark-skill-row"
            class:is-learned={entry.status === 'learned'}
            class:is-hinted={entry.status === 'hinted'}
            title={`${entry.name} (${skillTier[entry.bucket]} in ${activeLoopPreset.name})`}
          >
            <div class="spark-skill-main">
              <span
                class="spark-loop-tier"
                class:is-preset-core={entry.bucket === 'core'}
                class:is-high={entry.bucket === 'flex'}
              >
                {skillTier[entry.bucket]}
              </span>
              <strong class="spark-skill-name">
                {entry.name}
              </strong>
              {#if entry.isKey}
                <span class="spark-combo-tag">Key</span>
              {/if}
            </div>
            <span
              class="spark-skill-status"
              class:is-learned={entry.status === 'learned'}
              class:is-hinted={entry.status === 'hinted'}
            >
              {#if entry.status === 'learned'}
                {entry.procPct}%
              {:else if entry.status === 'hinted'}
                Lv.{entry.hintLevel ?? 1}
              {:else}
                -
              {/if}
            </span>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="spark-section-head">
        <span>Generic Loop Skills</span>
        <span class="spark-section-meta">
          {hitLoopCount}/{loopSkills.length} learned{#if hintedLoopCount > 0}, {hintedLoopCount}
            hinted{/if}
        </span>
      </div>
      <ul class="spark-checklist-list">
        {#each loopSkills as entry (entry.skillId)}
          <li
            class="spark-skill-row"
            class:is-learned={entry.status === 'learned'}
            class:is-hinted={entry.status === 'hinted'}
            title={entry.sourceHint}
          >
            <div class="spark-skill-main">
              <span class={`spark-loop-tier is-${entry.tier}`}>
                {loopTierLabel(entry.tier)}
              </span>
              <strong class="spark-skill-name">
                {entry.name}
              </strong>
              {#if entry.comboGroup}
                <span class="spark-combo-tag">{entry.comboGroup}</span>
              {/if}
            </div>
            <span
              class="spark-skill-status"
              class:is-learned={entry.status === 'learned'}
              class:is-hinted={entry.status === 'hinted'}
            >
              {#if entry.status === 'learned'}
                {entry.procPct}%
              {:else if entry.status === 'hinted'}
                Lv.{entry.hintLevel ?? 1}
              {:else}
                -
              {/if}
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <div class="spark-context-strip">
    <div
      class="spark-context-row"
      title={readiness.scenarioFit.note}
    >
      <span class="spark-context-key">
        {readiness.scenarioFit.scenarioName} ({scenarioMatchLabel(readiness.scenarioFit.loopMatch)})
      </span>
      <span class="spark-context-val">{readiness.scenarioFit.note}</span>
    </div>
    {#if readiness.scenarioFit.plusWarning}
      <div class="spark-context-warn">{readiness.scenarioFit.plusWarning}</div>
    {/if}
    <div
      class="spark-context-row"
      title={readiness.g1RaceReadiness.rotationTip}
    >
      <span class="spark-context-key">
        {readiness.g1RaceReadiness.distinctG1Wins} G1 wins (+{readiness.g1RaceReadiness.whiteContribution.toFixed(
          1
        )}W)
      </span>
      <span class="spark-context-val">
        {readiness.g1RaceReadiness.rotationTip}
      </span>
    </div>
  </div>
</div>

<style>
  @import './career-spark-readiness.css';
</style>
