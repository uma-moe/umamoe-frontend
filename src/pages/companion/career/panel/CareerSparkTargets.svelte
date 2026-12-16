<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { CAREER_STAT_KEYS } from '@/components/game/career-types';
  import { statIcon } from '@/lib/game-assets/art-links';
  import {
    PINK_APTITUDE_LABELS,
    type LiveSparkReadiness,
    type PinkAptitudeKey,
    type StoredSparkTargets
  } from '../career-sparks';
  import { loopTierLabel, readinessBadgeTone } from './spark-display-labels';

  interface Props {
    readiness: LiveSparkReadiness;
    targets: StoredSparkTargets;
    targetCount: number;
    popoverOpen: boolean;
    onpopoverchange: (open: boolean) => void;
    onprioritychange: (next: string) => void;
    ontoggleblue: (statIndex: number) => void;
    ontogglepink: (key: PinkAptitudeKey) => void;
    ontogglewhite: (skillId: string) => void;
    iswhitetargeted: (skillId: string) => boolean;
    onclear: () => void;
  }

  let {
    readiness,
    targets,
    targetCount,
    popoverOpen,
    onpopoverchange,
    onprioritychange,
    ontoggleblue,
    ontogglepink,
    ontogglewhite,
    iswhitetargeted,
    onclear
  }: Props = $props();

  const SPARK_PRIORITY_OPTIONS = [
    { value: 'balanced', label: 'Balanced' },
    { value: 'blue', label: 'Blue' },
    { value: 'pink', label: 'Pink' },
    { value: 'whites', label: 'Whites' }
  ];
</script>

<div class="spark-subbar-right">
  <div class="targets-popover-wrap">
    <InspectPopover
      label="Target sparks for live readiness and post-career rerolls"
      align="end"
      onopenchange={onpopoverchange}
    >
      {#snippet trigger()}
        <span
          class="targets-trigger"
          class:is-open={popoverOpen}
          class:is-active={targetCount > 0}
        >
          <Icon
            name="tune"
            size={12}
          />
          <span>
            {targetCount > 0 ? `Targets (${targetCount})` : 'Targets'}
          </span>
        </span>
      {/snippet}

      <div class="targets-popover-body">
        <div class="targets-pop-head">
          <strong>Spark Targets</strong>
          <span>Syncs with post-career Spark Reroll</span>
        </div>

        <div class="targets-pop-section">
          <div class="targets-pop-sec-head">
            <span>Priority</span>
          </div>
          <SegmentedControl
            label="Spark target priority"
            compact
            options={SPARK_PRIORITY_OPTIONS}
            value={targets.priority}
            onchange={onprioritychange}
          />
        </div>

        <div class="targets-pop-section">
          <div class="targets-pop-sec-head">
            <span>Blue Stat</span>
            <span class="targets-pop-hint">20% each</span>
          </div>
          <div class="targets-check-list">
            {#each readiness.perStatTiers as stat (stat.shortLabel)}
              {@const statKey = CAREER_STAT_KEYS[stat.statIndex]}
              <div class="targets-check-row">
                <div class="targets-check-main">
                  {#if statKey}
                    <img
                      class="targets-stat-icon"
                      src={statIcon(statKey)}
                      alt=""
                      width="12"
                      height="12"
                      decoding="async"
                    />
                  {/if}
                  <Checkbox
                    id={`live-spark-blue-${stat.statIndex}`}
                    checked={targets.wantedBlueStats.includes(stat.statIndex)}
                    label={`${stat.shortLabel} ${stat.value}`}
                    onchange={() => ontoggleblue(stat.statIndex)}
                  />
                </div>
                <span
                  class="targets-row-meta"
                  class:is-high={stat.threeStarChancePct >= 10}
                  class:is-low={stat.threeStarChancePct === 0}
                >
                  {stat.threeStarChancePct}% 3★
                </span>
              </div>
            {/each}
          </div>
        </div>

        <div class="targets-pop-section">
          <div class="targets-pop-sec-head">
            <span>Pink Aptitude</span>
            <span class="targets-pop-hint">{readiness.pinkPerAptPct}% each</span>
          </div>
          <div class="targets-pink-flow">
            {#each readiness.eligiblePinkKeys as pinkKey (pinkKey)}
              <Checkbox
                id={`live-spark-pink-${pinkKey}`}
                checked={targets.wantedPinkKeys.includes(pinkKey)}
                label={PINK_APTITUDE_LABELS[pinkKey]}
                onchange={() => ontogglepink(pinkKey)}
              />
            {/each}
          </div>
        </div>

        {#if readiness.loopSkills.length > 0}
          <div class="targets-pop-section">
            <div class="targets-pop-sec-head">
              <span>Loop Whites</span>
              <span class="targets-pop-hint">{readiness.loopSkills.length} tracked</span>
            </div>
            <div class="targets-white-scroll">
              {#each readiness.loopSkills as entry (entry.skillId)}
                <div class="targets-check-row">
                  <div class="targets-check-main">
                    <Checkbox
                      id={`live-spark-white-${entry.skillId}`}
                      checked={iswhitetargeted(entry.skillId)}
                      label={entry.name}
                      onchange={() => ontogglewhite(entry.skillId)}
                    />
                  </div>
                  <span class="targets-white-meta">
                    <span class="targets-tier-txt">
                      {loopTierLabel(entry.tier)}
                    </span>
                    {#if entry.status === 'learned'}
                      <span class="targets-hit-star">{entry.procPct}%</span>
                    {/if}
                  </span>
                </div>
              {/each}
            </div>
          </div>
        {/if}

        <div class="targets-pop-foot">
          <span class="targets-pop-summary">
            Readiness {readiness.readinessScore}% ({readiness.readinessLabel})
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={targetCount === 0 && targets.loopRole === 'none'}
            onclick={onclear}
          >
            Reset
          </Button>
        </div>
      </div>
    </InspectPopover>
  </div>

  <div class="spark-role-status">
    <Badge tone={readinessBadgeTone(readiness.readinessLabel)}>{readiness.readinessLabel}</Badge>
    <strong class="spark-readiness-score">{readiness.readinessScore}%</strong>
  </div>
</div>

<style>
  @import './career-spark-targets.css';
</style>
