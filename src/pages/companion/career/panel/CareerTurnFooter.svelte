<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { LiveCareerViewModel } from '../career-helper';

  interface Props {
    career: LiveCareerViewModel;
    showCounters: boolean;
    showLevels: boolean;
    showFanWarning: boolean;
    nextFanCheckWarning: { label: string; when: string; urgent: boolean } | null;
    showInspirationTimer: boolean;
    showInspirationHistory: boolean;
    availableInspirationTurns: readonly number[];
    shownInspirationTurn: number | null;
    ontoggleinspiration: (turn: number) => void;
  }

  let {
    career,
    showCounters,
    showLevels,
    showFanWarning,
    nextFanCheckWarning,
    showInspirationTimer,
    showInspirationHistory,
    availableInspirationTurns,
    shownInspirationTurn,
    ontoggleinspiration
  }: Props = $props();

  function levelTitle(fac: LiveCareerViewModel['facilities'][number]): string {
    if (fac.trainingsToNextLevel === 0) return `${fac.label} Lv.${fac.level ?? '-'} (Max)`;
    if (fac.trainingsToNextLevel !== null && fac.trainingsToNextLevel !== undefined) {
      const clicks = fac.trainingsToNextLevel === 1 ? 'click' : 'clicks';
      return `${fac.label} Lv.${fac.level ?? '-'}: ${fac.trainingsToNextLevel} ${clicks} to next level`;
    }
    return `${fac.label} Lv.${fac.level ?? '-'}`;
  }

  function inspirationTimingLabel(turnsUntil: number): string {
    return turnsUntil <= 0 ? 'now' : `in ${turnsUntil}t`;
  }

  function inspirationTurnLabel(turn: number): string {
    return turn >= 50 ? `T${turn} Senior` : `T${turn} Classic`;
  }
</script>

<footer
  class="career-footer-strip"
  aria-label="Run counters, facility levels, and inspiration countdown"
>
  {#if showCounters}
    <div
      data-part="counters"
      class="footer-counters"
    >
      <span>
        <strong>{career.runCounters.rests}</strong>
        Rest
      </span>
      <span>
        <strong>{career.runCounters.recreations}</strong>
        Rec
      </span>
      <span>
        <strong>{career.runCounters.races}</strong>
        Races
      </span>
      {#if career.runCounters.failed > 0}
        <span class="is-danger">
          <strong>{career.runCounters.failed}</strong>
          Failed
        </span>
      {/if}
      {#if career.runCounters.atRisk > 0}
        <span class="is-warn">
          <strong>{career.runCounters.atRisk}</strong>
          At risk
        </span>
      {/if}
      <span>
        <strong>{career.runCounters.rainbows}</strong>
        Rainbows
      </span>
      <span class:is-warn={career.runCounters.turnsSinceRainbow >= 4}>
        <strong>{`${career.runCounters.turnsSinceRainbow}t`}</strong>
        dry
      </span>
    </div>
  {/if}
  {#if showLevels}
    <div
      data-part="levels"
      class="footer-levels"
    >
      <span class="footer-tag">Next Lv</span>
      <div class="footer-lv-items">
        {#each career.facilities.slice(0, 5) as fac (fac.id)}
          <span
            class="footer-lv-chip"
            title={levelTitle(fac)}
          >
            {#if fac.icon}
              <img
                src={statIcon(fac.icon)}
                alt=""
                width="12"
                height="12"
                decoding="async"
              />
            {/if}
            <strong>Lv.{fac.level ?? '-'}</strong>
            {#if fac.trainingsToNextLevel === 0}
              <span class="footer-lv-rem">max</span>
            {:else if fac.trainingsToNextLevel !== null && fac.trainingsToNextLevel !== undefined}
              <span class="footer-lv-rem">
                {fac.trainingsToNextLevelExact
                  ? fac.trainingsToNextLevel
                  : `~${fac.trainingsToNextLevel}`}
              </span>
            {/if}
          </span>
        {/each}
      </div>
    </div>
  {/if}
  {#if showFanWarning || showInspirationTimer}
    <div class="footer-right">
      {#if showFanWarning && nextFanCheckWarning}
        <span
          data-part="fanCheck"
          class="footer-fan-warn"
          class:is-urgent={nextFanCheckWarning.urgent}
        >
          <span>{nextFanCheckWarning.label}</span>
          <strong>{nextFanCheckWarning.when}</strong>
        </span>
      {/if}
      {#if showInspirationTimer}
        <span
          data-part="inspiration"
          class="footer-insp"
        >
          {#if career.nextInspirationTurnsUntil !== null}
            <span>
              Inspiration
              <strong>
                {inspirationTimingLabel(career.nextInspirationTurnsUntil)}
              </strong>
            </span>
          {/if}
          {#if showInspirationHistory}
            <span class="footer-insp-actions">
              {#each availableInspirationTurns as inspTurn (inspTurn)}
                <Button
                  variant={shownInspirationTurn === inspTurn ? 'primary' : 'secondary'}
                  size="sm"
                  onclick={() => ontoggleinspiration(inspTurn)}
                >
                  {inspirationTurnLabel(inspTurn)}
                </Button>
              {/each}
            </span>
          {/if}
        </span>
      {/if}
    </div>
  {/if}
</footer>

<style>
  @import './career-turn-footer.css';
</style>
