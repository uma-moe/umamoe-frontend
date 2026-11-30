<script lang="ts">
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { finalSpurtSection, FINAL_SPURT_HELP } from '@/lib/race/final-spurt';
  import { telemetrySignals } from '@/pages/competitive/race-analysis/replay/playback/replay-telemetry';
  import type { Course } from '@/pages/competitive/race-analysis/replay/replay-course';
  import { theme } from '@/stores/theme';
  import { ReportSkillCatalog } from './report-skill-catalog.svelte';
  import SimulatorRunnerFace from '../SimulatorRunnerFace.svelte';
  import SkillWindowsTip from './SkillWindowsTip.svelte';
  import {
    SKILL_KIND_COLORS,
    SKILL_KIND_LABELS,
    STEP,
    clock,
    describe,
    pct,
    skillSpeedBonus,
    windowGrid,
    windowSections,
    windowSkills,
    type SkillKind,
    type WindowSkill,
    type WindowTip
  } from './skill-windows';
  import type { MonteCarloResult } from '../../simulator-repository';
  import type { SimulatorUma } from '../../simulator-uma';

  /**
   * The followed runner's skills under the replay's course strip, on its clock and sorted by when they usually fire.
   * A row's bar is where the skill is usually active, in the colour of the chart line it moves, with its size beside
   * it; the strip under the bar is the range its starts fall in.
   */
  let {
    result,
    umas,
    runner,
    course,
    timeAt,
    distanceMax,
    time,
    startTime,
    endTime,
    onseek
  }: {
    result: MonteCarloResult;
    umas: SimulatorUma[];
    runner: number;
    course?: Course;
    timeAt: (distance: number) => number | undefined;
    distanceMax: number;
    time: number;
    startTime: number;
    endTime: number;
    ticks?: number[];
    onseek: (time: number) => void;
  } = $props();

  /** A bar ending past this share of the clock has its size written before it, where it is not cut off. */
  const LABEL_FLIP = 82;
  /** A skill that fires in few races is drawn fainter, down to this opacity. */
  const FAINTEST = 0.3;
  /** A skill counts as acting at the cursor from this share of races starting it within a second. */
  const LIVE_SHARE = 0.15;

  const KIND_ORDER: SkillKind[] = ['speed', 'acceleration', 'recovery', 'rivals', 'other'];

  let tip = $state<WindowTip>();

  const catalog = new ReportSkillCatalog(
    'Skill names could not be loaded. Observations remain available.'
  );

  // Rows take the colours of the chart lines above them, so a blue bar reads as speed without a key.
  const signalColors = $derived(
    new Map(telemetrySignals($theme === 'dark', true).map((signal) => [signal.value, signal.color]))
  );

  const sections = $derived(windowSections(course, timeAt, startTime));
  const spurtTime = $derived(timeAt(finalSpurtSection(distanceMax).start));
  const grid = $derived(windowGrid(startTime, endTime));
  const at = (value: number) => grid.at(value);

  const owned = $derived([...new Set(umas[runner]?.skills.map((skill) => skill.skillId) ?? [])]);
  const skills = $derived(windowSkills(result, runner, owned, catalog.lookup, grid, sections));
  const timed = $derived(
    skills
      .filter((skill) => !skill.passive)
      .sort((a, b) => a.summary.median - b.summary.median || a.id - b.id)
  );

  const always = $derived(skills.filter((skill) => skill.passive));
  const silent = $derived(owned.length - skills.length);
  const kinds = $derived(
    KIND_ORDER.filter((kind) => kind !== 'other' && timed.some((skill) => skill.kind === kind))
  );

  const speedBonus = $derived(skillSpeedBonus(result, runner, grid));
  const speedBonusArea = $derived.by(() => {
    if (!speedBonus) return '';

    const heights = speedBonus.values.map(
      (value, index) => 'L' + index + ',' + (1 - value / speedBonus.peak).toFixed(3)
    );
    return 'M0,1 ' + heights.join(' ') + ' L' + (speedBonus.values.length - 1) + ',1 Z';
  });

  const shareAt = (skill: WindowSkill, moment: number) =>
    moment < startTime || moment > endTime ? 0 : (skill.share[grid.pointOf(moment)] ?? 0);

  const live = (skill: WindowSkill) => shareAt(skill, time) >= LIVE_SHARE;
  const strength = (skill: WindowSkill) => FAINTEST + (1 - FAINTEST) * (skill.rate / 100);

  /** The size is written after the bar, or before it where the bar ends too close to the finish. */
  function sizePlace(skill: WindowSkill): { left?: string; right?: string } {
    const barEnd = skill.duration > 0 ? skill.active.to : skill.active.from;

    return barEnd <= LABEL_FLIP ? { left: barEnd + '%' } : { right: 100 - skill.active.from + '%' };
  }

  function point(event: PointerEvent, skill: WindowSkill, overLane: boolean) {
    const hovered = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const along = (event.clientX - hovered.left) / Math.max(1, hovered.width);

    tip = {
      skill,
      moment: overLane ? startTime + Math.max(0, Math.min(1, along)) * grid.span : undefined,
      x: event.clientX,
      below: hovered.bottom,
      above: hovered.top
    };
  }

  // A finger leaves as soon as it lifts, so a tapped skill keeps its card until the next tap or scroll.
  function leave(event: PointerEvent) {
    if (event.pointerType !== 'touch') tip = undefined;
  }

  /** Clicking where the skill can start shows that moment; anywhere else in the row shows its usual start. */
  function target(skill: WindowSkill) {
    const moment = tip?.skill === skill ? tip.moment : undefined;
    return moment !== undefined && shareAt(skill, moment) > 0 ? moment : skill.summary.median;
  }
</script>

<svelte:window
  onpointerdowncapture={() => (tip = undefined)}
  onscrollcapture={() => (tip = undefined)}
/>

<section
  class="skill-windows"
  aria-label="Skills over the race"
  style:--signal-speed={signalColors.get('speed')}
  style:--signal-acceleration={signalColors.get('acceleration')}
  style:--signal-recovery={signalColors.get('hp')}
>
  {#if catalog.error}
    <p role="alert">{catalog.error}</p>
  {/if}
  <div class="line head">
    <div class="label">
      <span class="title">Skills</span>
      <SimulatorRunnerFace
        cardId={umas[runner]?.cardId}
        size={18}
      />
      <span class="who">{umas[runner]?.name}</span>
      <InspectPopover label="How to read the skill rows">
        {#snippet trigger()}
          <InfoIcon />
        {/snippet}
        <h3>Skills over the race</h3>
        <p>
          One row per skill of the runner you follow, on the same clock as the chart and sorted by
          when it usually fires. Pick another runner to see hers.
        </p>
        <p>
          The bar is where the skill is usually active: it begins at its usual start and is as long
          as its effect lasts. A dot is an effect that lands at once, such as a recovery. A faint
          bar fires in few races.
        </p>
        <p>
          The strip under the bar is when it starts across all races: the thin line reaches as far
          as 95% of its starts and the thicker part holds the middle half. A short strip fires at
          the same spot every race, a long one can start anywhere in that stretch.
        </p>
        <p>
          The colour says what the skill changes, in the colour of that line in the chart, and the
          figure beside the bar is by how much. Speed from skills adds up her speed skills at every
          moment, averaged over every race, so a skill that fires in half the races counts half.
        </p>
        <p>
          Hover a skill for what it does, where on the course it starts and how often. Click its row
          to watch it in the replay.
        </p>
      </InspectPopover>
    </div>
    <div
      class="key"
      aria-hidden="true"
    >
      <span>
        <i class="k-active"></i>
        usually active
      </span>
      <span>
        <i class="k-range"></i>
        starts (thick: half of them, thin: 95%)
      </span>
      {#each kinds as kind (kind)}
        <span style:--kind={SKILL_KIND_COLORS[kind]}>
          <i class="k-kind"></i>
          {SKILL_KIND_LABELS[kind]}
        </span>
      {/each}
    </div>
    <div
      class="value"
      title="Share of races in which the skill activates at least once"
    >
      Fires in
    </div>
  </div>
  {#if speedBonus}
    <div class="line bonus">
      <span class="label">Speed from skills</span>
      <span
        class="plot"
        role="img"
        aria-label={'Her skills add up to ' +
          speedBonus.peak.toFixed(2) +
          ' m/s around ' +
          clock(speedBonus.peakTime) +
          ', averaged over every race'}
        title={'Up to +' +
          speedBonus.peak.toFixed(2) +
          ' m/s around ' +
          clock(speedBonus.peakTime) +
          ', averaged over every race'}
      >
        <svg
          viewBox={'0 0 ' + grid.span / STEP + ' 1'}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={speedBonusArea} />
        </svg>
        <i
          class="cursor"
          style:left={at(time) + '%'}
        ></i>
      </span>
      <span class="value">+{speedBonus.peak.toFixed(2)} m/s</span>
    </div>
  {/if}
  {#each timed as skill (skill.id)}
    {@const place = sizePlace(skill)}
    <div
      class="line row"
      class:live={live(skill)}
      style:--kind={SKILL_KIND_COLORS[skill.kind]}
      style:--strength={strength(skill)}
      role="presentation"
      onpointerleave={leave}
    >
      <span
        class="label"
        role="presentation"
        onpointerdown={(event) => point(event, skill, false)}
        onpointermove={(event) => point(event, skill, false)}
      >
        {#if skill.icon}
          <img
            src={skill.icon}
            alt=""
            width="14"
            height="14"
          />
        {:else}
          <i class="no-icon"></i>
        {/if}
        <span class="name">{skill.name}</span>
      </span>
      <span
        class="track"
        role="button"
        tabindex="0"
        aria-label={describe(skill) + ' Select to watch it in the replay.'}
        onpointerdown={(event) => point(event, skill, true)}
        onpointermove={(event) => point(event, skill, true)}
        onclick={() => onseek(target(skill))}
        onkeydown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onseek(skill.summary.median);
          }
        }}
      >
        {#each sections as section (section.start)}
          {#if section.start > 0}
            <i
              class="section"
              style:left={at(section.from) + '%'}
            ></i>
          {/if}
        {/each}
        {#if spurtTime !== undefined}
          <i
            class="spurt-window"
            style:left={at(spurtTime) + '%'}
            title={FINAL_SPURT_HELP}
          ></i>
        {/if}
        {#if skill.duration > 0}
          <i
            class="active"
            style:left={skill.active.from + '%'}
            style:width={skill.active.to - skill.active.from + '%'}
          ></i>
        {:else}
          <i
            class="instant"
            style:left={skill.active.from + '%'}
          ></i>
        {/if}
        <i
          class="range"
          style:left={skill.range.from + '%'}
          style:width={skill.range.to - skill.range.from + '%'}
        ></i>
        <i
          class="middle"
          style:left={skill.middle.from + '%'}
          style:width={skill.middle.to - skill.middle.from + '%'}
        ></i>
        {#if skill.effect}
          <span
            class="effect"
            style:left={place.left}
            style:right={place.right}
          >
            {skill.effect}
          </span>
        {/if}
        <i
          class="cursor"
          style:left={at(time) + '%'}
        ></i>
      </span>
      <span class="value">{pct(skill.rate)}</span>
    </div>
  {:else}
    {#if !always.length}
      <p class="empty">
        {umas[runner]?.name ?? 'This runner'} has no skill that fired in these races.
      </p>
    {/if}
  {/each}
  {#if always.length}
    <div class="line always">
      <span class="label">Always active</span>
      <span class="list">
        {#each always as skill (skill.id)}
          <span
            class="item"
            role="presentation"
            onpointerdown={(event) => point(event, skill, false)}
            onpointermove={(event) => point(event, skill, false)}
            onpointerleave={leave}
          >
            {#if skill.icon}
              <img
                src={skill.icon}
                alt=""
                width="14"
                height="14"
              />
            {/if}{skill.name}
          </span>
        {/each}
      </span>
      <span class="value"></span>
    </div>
  {/if}
  {#if silent > 0}
    <p class="silent">
      {silent} learned {silent === 1 ? 'skill' : 'skills'} never fired.
    </p>
  {/if}
  <SkillWindowsTip {tip} />
</section>

<style>
  @import './simulator-skill-windows.css';
</style>
