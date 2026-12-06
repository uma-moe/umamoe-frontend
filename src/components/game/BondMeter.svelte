<script lang="ts">
  interface Props {
    value: number;
    cutoff?: number;
    projectedGain?: number;
    reachesCutoff?: boolean;
    unlocksRainbow?: boolean;
    rainbowReady?: boolean;
    compact?: boolean;
    hideValue?: boolean;
  }

  let {
    value,
    cutoff = 80,
    projectedGain = 0,
    reachesCutoff = false,
    unlocksRainbow = false,
    rainbowReady = false,
    compact = false,
    hideValue = false
  }: Props = $props();

  const clamped = $derived(Math.max(0, Math.min(100, Math.round(value))));
  const safeGain = $derived(Math.max(0, Math.min(100 - clamped, Math.round(projectedGain))));
  const projectedTotal = $derived(clamped + safeGain);
  const effectiveCutoff = $derived(cutoff > 0 ? cutoff : 80);
  const tier = $derived(
    clamped >= 100 ? 'max' : clamped >= effectiveCutoff ? 'ready' : clamped >= 60 ? 'mid' : 'low'
  );
  const segments = [0, 20, 40, 60, 80] as const;

  function segmentFill(start: number, amount: number): number {
    return Math.max(0, Math.min(100, ((amount - start) / 20) * 100));
  }
</script>

<div
  class="bond-meter"
  class:compact
  class:is-rainbow-ready={rainbowReady}
  aria-label={`Bond ${clamped} of 100${safeGain > 0 ? `, +${safeGain} from training` : ''}${unlocksRainbow ? ', unlocks rainbow' : ''}${rainbowReady ? ', rainbow possible' : ''}`}
>
  <div
    class="bond-track"
    class:is-rainbow-ready={rainbowReady}
  >
    {#each segments as start (start)}
      {@const basePct = segmentFill(start, clamped)}
      {@const nextPct = segmentFill(start, projectedTotal)}
      <span class="bond-seg">
        {#if nextPct > basePct}
          <span
            class="bond-preview"
            class:bond-preview--rainbow={unlocksRainbow}
            class:bond-preview--cutoff={reachesCutoff && !unlocksRainbow}
            style:left={`${basePct}%`}
            style:width={`${nextPct - basePct}%`}
          ></span>
        {/if}
        <span
          class="bond-fill bond-fill--{tier}"
          style:width={`${basePct}%`}
        ></span>
      </span>
    {/each}
  </div>
  {#if !hideValue}
    <span class="bond-value">
      {#if rainbowReady}
        <span
          class="rainbow-star"
          title="Rainbow training possible (80+ bond)"
        >
          ★
        </span>
      {/if}
      <span
        class:is-rainbow-val={rainbowReady && clamped < 100}
        class:is-max-val={clamped >= 100}
      >
        {clamped}
      </span>
      {#if safeGain > 0}
        <span
          class="bond-gain-pill"
          class:is-rainbow={unlocksRainbow}
          class:is-cutoff={reachesCutoff && !unlocksRainbow}
          title={unlocksRainbow
            ? `+${safeGain} bond unlocks Rainbow training! (${clamped} -> ${projectedTotal}/100)`
            : reachesCutoff
              ? `+${safeGain} bond reaches target cutoff (${clamped} -> ${projectedTotal}/100)`
              : `+${safeGain} bond from current training (${clamped} -> ${projectedTotal})`}
        >
          {unlocksRainbow || reachesCutoff ? `★+${safeGain}` : `+${safeGain}`}
        </span>
      {/if}
    </span>
  {/if}
</div>

<style>
  .bond-meter {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .bond-track {
    position: relative;
    flex: 1 1 auto;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 2px;
    height: 7px;
  }

  .bond-track::after {
    content: '';
    position: absolute;
    top: -1px;
    bottom: -1px;
    left: 80%;
    width: 1px;
    background: color-mix(in srgb, var(--bond-rainbow, #ffad1e) 55%, transparent);
    pointer-events: none;
    z-index: 3;
  }

  .compact .bond-track {
    height: 5px;
    margin-block: 1px;
  }

  .bond-seg {
    position: relative;
    overflow: hidden;
    border-radius: 1px;
    background: var(--surface-3);
  }

  .bond-track.is-rainbow-ready .bond-seg {
    box-shadow: 0 0 0 0.5px color-mix(in srgb, var(--bond-rainbow, #ffad1e) 45%, transparent);
  }

  .bond-fill {
    position: relative;
    z-index: 1;
    display: block;
    height: 100%;
    transition: width var(--duration-fast);
  }

  /* Green gain preview contrasts clearly against every existing bond tier (Blue / Cyan / Orange / Gold). */
  .bond-preview {
    position: absolute;
    top: 0;
    bottom: 0;
    z-index: 2;
    background: repeating-linear-gradient(
      -45deg,
      var(--bond-gain, #22c55e) 0 3px,
      var(--bond-gain-stripe, #4ade80) 3px 6px
    );
    box-shadow: inset 1px 0 0 rgb(255 255 255 / 0.6);
  }

  .bond-preview--cutoff {
    background: repeating-linear-gradient(
      -45deg,
      var(--bond-gain, #22c55e) 0 3px,
      var(--bond-cutoff, #38d9e8) 3px 6px
    );
  }

  .bond-preview--rainbow {
    background: linear-gradient(
      90deg,
      var(--bond-gain, #22c55e) 0%,
      var(--bond-rainbow, #ffad1e) 100%
    );
  }

  /* Uma Launcher-aligned bond tiers with zero green collision: Blue (<60) -> Cyan (60-79) -> Orange (80+ Rainbow) -> Gold (100). */
  .bond-fill--low {
    background: var(--bond-low, #2ac0ff);
  }

  .bond-fill--mid {
    background: var(--bond-mid, #38d9e8);
  }

  .bond-fill--ready {
    background: var(--bond-rainbow, #ffad1e);
  }

  .bond-fill--max {
    background: var(--bond-max, #ffeb78);
  }

  .bond-value {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    flex: none;
    color: var(--color-text);
    font-size: 11px;
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .bond-gain-pill {
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    background: var(--bond-gain-soft, rgb(34 197 94 / 0.18));
    color: var(--bond-gain, #22c55e);
    font-size: 9.5px;
    font-weight: 800;
    line-height: 1.1;
  }

  .bond-gain-pill.is-cutoff {
    border: 1px solid color-mix(in srgb, var(--bond-gain, #22c55e) 50%, var(--bond-cutoff, #38d9e8));
    background: var(--bond-gain-soft, rgb(34 197 94 / 0.18));
    color: var(--bond-gain, #22c55e);
  }

  .bond-gain-pill.is-rainbow {
    border: 1px solid
      color-mix(in srgb, var(--bond-rainbow, #ffad1e) 65%, var(--bond-gain, #22c55e));
    background: color-mix(in srgb, var(--bond-rainbow, #ffad1e) 22%, transparent);
    color: var(--bond-rainbow, #ffad1e);
  }

  .rainbow-star {
    display: inline-block;
    font-size: 11px;
    line-height: 1;
    color: var(--bond-rainbow, #ffad1e);
    flex: none;
  }

  .is-rainbow-val {
    color: var(--bond-rainbow, #ffad1e);
  }

  .is-max-val {
    color: var(--bond-max, #ffeb78);
  }
</style>
