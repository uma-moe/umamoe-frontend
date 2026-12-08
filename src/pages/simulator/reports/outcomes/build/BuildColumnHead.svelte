<script lang="ts">
  import {
    gapText,
    pointsText,
    tiedText,
    tiedWithPick,
    valueText,
    winRateText,
    winsGapText,
    type PickGap,
    type RacedGap,
    type TeamTrialsScore
  } from './build-result';
  import SkillPoints from '@/components/game/SkillPoints.svelte';

  /**
   * The head of one build's card: its rank, what it is worth to her and what it costs. Where races in her real fields
   * ranked the builds, its worth is her win rate there, the theory's lengths beside it; otherwise the lengths. Team
   * Trials shows her TT points instead, as her win rate against the optimizer's skill-less pack says nothing. A build
   * after the pick also says how far behind the pick it is, as builds that buy nearly the same skills differ by little:
   * where the check races cannot tell it from the pick, it says so in place of a win rate that only looks different.
   */
  interface Props {
    title: string;
    spCost: number;
    /** Skills it buys, an upgrade and what it builds on counting as one. */
    count: number;
    /** Gain over her build as it is (lengths, seconds, TT own points, or skill rating). */
    value: number | undefined;
    unit?: 'seconds' | 'points' | 'rating';
    /** Objective reported by the optimizer, used to distinguish total vs own TT point headlines. */
    objective?: string;
    /** Whether the build raced in real adapted CM fields rather than the skill-less fixed pack. */
    realFields?: boolean;
    /** Lengths it is worth less than the pick; absent for the pick. */
    behind?: number;
    /** Her win rate with it in races of her real CM fields, when races ranked the builds: they are in its order. */
    winRate?: number;
    /** Her win rate with it against the pick's in the check races; absent for the pick. */
    pickGap?: PickGap;
    teamTrialsScore?: TeamTrialsScore;
    /** How far it trails the pick in those races; absent for the pick. */
    racedBehind?: RacedGap;
    /** What the races that checked it say, on hover. */
    check: string;
  }

  let {
    title,
    spCost,
    count,
    value,
    unit,
    objective,
    realFields = false,
    behind,
    winRate,
    pickGap,
    teamTrialsScore,
    racedBehind,
    check
  }: Props = $props();

  const ttScoreTitle = $derived(
    realFields
      ? 'Raw points per race before account bonuses in adapted CM fields. Total: placement, winning margin, positioning, skill activations, start, time and rushing. Own: skill activations, start, time and rushing only.'
      : "Raw points per race before account bonuses. Own: skill activations, start, time and rushing. Total: adds place, margin and leading her style against the optimizer's skill-less pack."
  );
</script>

<header class="head">
  <div class="rank">
    <h4>{title}</h4>
    <span class="spend">
      {count}
      {count === 1 ? 'skill' : 'skills'} for
      <SkillPoints value={spCost} />
    </span>
  </div>
  <p
    class="score"
    title={check || undefined}
  >
    {#if unit === 'rating'}
      <span>Skill rating</span>
      <strong>{valueText(value, 'rating', 0, false)}</strong>
      <span>vs owned build</span>
      {#if behind !== undefined && Math.abs(behind) >= 0.5}
        <span class="behind">{valueText(-behind, 'rating')} vs the pick</span>
      {/if}
      {#if teamTrialsScore !== undefined}
        <span title={ttScoreTitle}>
          TT score: {pointsText(teamTrialsScore.all)} total · {pointsText(teamTrialsScore.own)} own
        </span>
      {/if}
    {:else if teamTrialsScore !== undefined}
      {#if objective === 'tt_points'}
        <span>TT score</span>
        <strong>{pointsText(teamTrialsScore.all)}</strong>
        <span title={ttScoreTitle}>
          total · {pointsText(teamTrialsScore.own)} own
        </span>
      {:else}
        <span>TT score</span>
        <strong>{pointsText(teamTrialsScore.own)}</strong>
        <span title={ttScoreTitle}>
          own · {pointsText(teamTrialsScore.all)}
          {realFields ? 'total' : 'with other runners'}
        </span>
      {/if}
      {#if unit === 'points' && behind !== undefined && Math.abs(behind) >= 0.5}
        <span class="behind">{valueText(-behind, 'points')} vs the pick</span>
      {/if}
      <span>{valueText(value, unit)} vs owned build in validation</span>
    {:else if winRate !== undefined}
      {#if pickGap && tiedWithPick(pickGap)}
        <strong>About as good as the recommended build</strong>
        <span>{tiedText(pickGap)}</span>
      {:else}
        <span>Optimizer win rate</span>
        <strong>{winRateText(winRate)}</strong>
        {#if pickGap}
          <span class:behind={pickGap.ahead < 0}>
            {winsGapText(pickGap)} than the recommended build
          </span>
        {/if}
      {/if}
      {#if racedBehind}
        <span class="behind">{gapText(racedBehind)} vs the pick</span>
      {/if}
      <span>
        {valueText(value, unit)}
        {unit === 'seconds' ? 'vs owned build in validation' : 'theorized'}
      </span>
    {:else}
      <strong>{valueText(value, unit, 2, false)}</strong>
      <span>
        {unit === 'seconds' ? 'seconds saved' : unit === 'points' ? 'TT points' : 'lengths'}
      </span>
      {#if behind !== undefined}
        <span class="behind">{valueText(-behind, unit)} vs the pick</span>
      {/if}
    {/if}
  </p>
</header>

<style>
  @import './build-column-head.css';
</style>
