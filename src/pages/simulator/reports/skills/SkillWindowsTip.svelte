<script lang="ts">
  import {
    SKILL_KIND_COLORS,
    SKILL_KIND_LABELS,
    clock,
    pct,
    startHistogram,
    type WindowSkill,
    type WindowTip
  } from './skill-windows';

  interface Props {
    tip?: WindowTip;
    shareAt: (skill: WindowSkill, moment: number) => number;
  }

  let { tip, shareAt }: Props = $props();

  const HISTOGRAM_BINS = 28;
  /** A bin with a start in it stays visible beside a much fuller one. */
  const SHORTEST_BAR = 0.06;
  const LISTED_PLACES = 4;
  const EDGE = 8;
  const POINTER_GAP = 12;
  const ROW_GAP = 4;

  // One card in the top layer, so the replay's sideways-scrolling timeline cannot clip it.
  let card = $state<HTMLElement>();

  const skill = $derived(tip?.skill);
  const histogram = $derived(
    skill && !skill.passive && !skill.fixed ? startHistogram(skill, HISTOGRAM_BINS) : undefined
  );

  const marker = $derived(tip?.moment === undefined ? undefined : histogram?.at(tip.moment));
  const hiddenPlaces = $derived(Math.max(0, (skill?.places.length ?? 0) - LISTED_PLACES));

  function left(x: number, width: number) {
    const fitsRight = x + POINTER_GAP + width <= innerWidth - EDGE;
    return fitsRight ? x + POINTER_GAP : Math.max(EDGE, x - POINTER_GAP - width);
  }

  /** Under the row where it fits, else over it, else as low as the window allows, beside the pointer. */
  function top(shown: WindowTip, height: number) {
    const lowest = innerHeight - EDGE - height;
    if (shown.below + ROW_GAP <= lowest) return shown.below + ROW_GAP;

    const over = shown.above - ROW_GAP - height;
    return over >= EDGE ? over : Math.max(EDGE, lowest);
  }

  function lasts(shown: WindowSkill) {
    if (shown.passive) return 'Whole race';
    return shown.duration > 0 ? shown.duration.toFixed(1) + ' s' : 'Instant';
  }

  function usualStart(shown: WindowSkill) {
    const distance = shown.distance === undefined ? '' : ' at ' + Math.round(shown.distance) + ' m';
    return 'usually ' + clock(shown.spread.median) + distance;
  }

  function startsHere(shown: WindowSkill, moment: number) {
    const share = shareAt(shown, moment);
    return share > 0
      ? pct(share * 100) + ' of races start it within a second'
      : 'no race starts it here';
  }

  // The card is measured once its content is in, so a taller skill is placed by its own height.
  $effect(() => {
    if (!card) return;

    const open = card.matches(':popover-open');
    if (!tip) {
      if (open) card.hidePopover();
      return;
    }

    if (!open) card.showPopover();
    card.style.left = left(tip.x, card.offsetWidth) + 'px';
    card.style.top = top(tip, card.offsetHeight) + 'px';
  });
</script>

<div
  class="tip"
  popover="manual"
  bind:this={card}
  role="tooltip"
  style:--kind={skill ? SKILL_KIND_COLORS[skill.kind] : undefined}
>
  {#if tip && skill}
    <header>
      {#if skill.icon}
        <img
          src={skill.icon}
          alt=""
          width="28"
          height="28"
        />
      {/if}
      <div class="title">
        <strong>{skill.name}</strong>
        {#if skill.kind !== 'other'}
          <span class="kind">
            <i></i>
            {SKILL_KIND_LABELS[skill.kind]}
          </span>
        {/if}
      </div>
    </header>
    {#if skill.description}
      <p class="about">{skill.description}</p>
    {/if}
    <dl class="figures">
      <div>
        <dt>Fires in</dt>
        <dd>{pct(skill.rate)}</dd>
      </div>
      {#if skill.effect}
        <div>
          <dt>Effect</dt>
          <dd class="size">{skill.effect}</dd>
        </div>
      {/if}
      <div>
        <dt>Lasts</dt>
        <dd>{lasts(skill)}</dd>
      </div>
    </dl>
    {#if !skill.passive}
      <section>
        <h4>
          Starts
          <span>{usualStart(skill)}</span>
        </h4>
        {#if histogram}
          <div class="shape">
            <svg
              viewBox={'0 0 ' + HISTOGRAM_BINS + ' 1'}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {#each histogram.bars as bar, bin (bin)}
                {@const height = bar > 0 ? Math.max(SHORTEST_BAR, bar) : 0}
                <rect
                  x={bin + 0.1}
                  y={1 - height}
                  width="0.8"
                  {height}
                />
              {/each}
            </svg>
            {#if marker !== undefined}
              <i
                class="marker"
                style:left={marker * 100 + '%'}
              ></i>
            {/if}
          </div>
          {@const boxFrom = histogram.at(skill.spread.q1) ?? 0}
          {@const boxTo = histogram.at(skill.spread.q3) ?? 1}
          <div class="boxplot">
            <i
              class="box"
              style:left={boxFrom * 100 + '%'}
              style:width={(boxTo - boxFrom) * 100 + '%'}
            ></i>
            <i
              class="median"
              style:left={(histogram.at(skill.spread.median) ?? 0.5) * 100 + '%'}
            ></i>
          </div>
          <div class="ends">
            <span>{clock(skill.spread.low)}</span>
            <span>95% of its starts</span>
            <span>{clock(skill.spread.high)}</span>
          </div>
        {:else}
          <p class="steady">Within a few seconds of the same moment in every race.</p>
        {/if}
      </section>
      <section>
        <h4>Where on the course</h4>
        <ul>
          {#each skill.places.slice(0, LISTED_PLACES) as place (place.place)}
            <li>
              <i style:width={'calc((100% - 44px) * ' + place.share + ')'}></i>
              <span>{place.place}</span>
              <b>{pct(place.share * 100)}</b>
            </li>
          {/each}
        </ul>
        {#if hiddenPlaces > 0}
          <small>
            and {hiddenPlaces} more {hiddenPlaces === 1 ? 'section' : 'sections'} now and then
          </small>
        {/if}
      </section>
      {#if tip.moment !== undefined}
        <footer>
          <span>
            <b>{clock(tip.moment)}</b>
            {startsHere(skill, tip.moment)}
          </span>
          <span>Click to watch it in the replay</span>
        </footer>
      {/if}
    {/if}
  {/if}
</div>

<style>
  @import './skill-windows-tip.css';
</style>
