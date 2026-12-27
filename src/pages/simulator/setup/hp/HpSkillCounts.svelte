<script lang="ts">
  import IconButton from '@/components/controls/IconButton.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import HpCounter from './HpCounter.svelte';
  import SimSection from '../../shell/SimSection.svelte';
  import { hpCalculator } from './hp-calculator.svelte';
  import {
    ACCEL_SKILLS,
    GREEN_BONUS,
    RECOVERY_PERCENT,
    SKILL_ICONS,
    SPEED_SKILLS,
    STAT_KEYS,
    STAT_LABELS,
    UNIQUE_RECOVERY_TIERS,
    uniqueRecovery,
    type HpPlan
  } from './hp-plan';

  /** How many skills of each kind and tier to add beyond her own, with Clear and a way back. */
  interface Props {
    /** How many skills her build has; the simulator races those itself. */
    skillCount?: number;
  }

  let { skillCount = 0 }: Props = $props();

  const plan = $derived(hpCalculator.plan);
  const KINDS = [
    ['recovery', 'Recovery', 'recovery'],
    ['speed', 'Velocity', 'velocity'],
    ['accel', 'Accel', 'acceleration']
  ] as const;

  const TIERS = ['gold', 'white', 'unique'] as const;
  /** What one skill of a kind and tier does, for its tooltip. */
  function tierDetail(kind: (typeof KINDS)[number][0], tier: (typeof TIERS)[number]) {
    if (kind === 'recovery')
      return '+' + (tier === 'unique' ? uniqueHeal : RECOVERY_PERCENT[tier]) + '% HP';
    return (
      '+' +
      (kind === 'speed' ? SPEED_SKILLS : ACCEL_SKILLS)[tier].add +
      (kind === 'speed' ? ' m/s' : ' m/s²')
    );
  }

  const capitalized = (tier: string) => tier[0]!.toUpperCase() + tier.slice(1);

  // What one unique heals at its level.
  const uniqueHeal = $derived(Math.round(uniqueRecovery(plan) * 100) / 100);

  // Clear takes every count back to none, green skills too, with a way back.
  type Counts = Pick<HpPlan, 'recovery' | 'speed' | 'accel' | 'green'>;

  let cleared = $state<Counts | null>(null);
  const groups = $derived([plan.recovery, plan.speed, plan.accel]);
  const greens = $derived(
    STAT_KEYS.flatMap((stat) =>
      (['gold', 'white'] as const).flatMap((tier) =>
        plan.green[stat][tier] > 0 ? [{ stat, tier, count: plan.green[stat][tier] }] : []
      )
    )
  );

  const total = $derived(
    groups.reduce((sum, group) => sum + group.gold + group.white + group.unique, 0) + greens.length
  );

  function clear() {
    cleared = $state.snapshot({
      recovery: plan.recovery,
      speed: plan.speed,
      accel: plan.accel,
      green: plan.green
    });

    for (const group of groups) {
      group.gold = 0;
      group.white = 0;
      group.unique = 0;
    }

    for (const stat of STAT_KEYS) plan.green[stat] = { gold: 0, white: 0 };
  }

  function undo() {
    if (!cleared) return;
    Object.assign(plan.recovery, cleared.recovery);
    Object.assign(plan.speed, cleared.speed);
    Object.assign(plan.accel, cleared.accel);
    for (const stat of STAT_KEYS) plan.green[stat] = { ...cleared.green[stat] };

    cleared = null;
  }

  // Once something is counted again, Undo would throw it away, so it goes.
  $effect(() => {
    if (total) cleared = null;
  });
</script>

<SimSection
  number={3}
  title="Extra skills"
>
  {#snippet info()}
    <InspectPopover
      label="About extra skills"
      openOnHover
    >
      {#snippet trigger()}<InfoIcon />{/snippet}
      <p class="about-skills">
        {#if skillCount}
          Her {skillCount} learned {skillCount === 1 ? 'skill races' : 'skills race'} automatically. Count
          only additional hypothetical skills here.
        {:else}
          Count hypothetical recovery, velocity, or acceleration skills on top of the build above.
        {/if}
      </p>
    </InspectPopover>
  {/snippet}
  {#snippet middle()}
    <div class="headings">
      {#each TIERS as tier}
        <span class="tier {tier}">{capitalized(tier)}</span>
      {/each}
    </div>
  {/snippet}
  {#snippet actions()}
    {#if cleared && !total}
      <IconButton
        icon="back"
        size="sm"
        label="Undo clear"
        title="Undo clear"
        onclick={undo}
      />
    {:else}
      <IconButton
        icon="close"
        size="sm"
        label="Clear"
        title="Clear"
        disabled={!total}
        onclick={clear}
      />
    {/if}
  {/snippet}
  <!-- How many of each kind and tier: a row per kind, a column per tier. -->
  <div
    class="table"
    role="group"
    aria-label="Skill counts"
  >
    {#each KINDS as [key, kind, noun]}
      <span class="kind">{kind}</span>
      {#each TIERS as tier}
        <HpCounter
          {tier}
          icon={skillIcon(SKILL_ICONS[key][tier])}
          name={capitalized(tier) + ' ' + noun + ' skills'}
          detail={tierDetail(key, tier)}
          max={tier === 'unique' ? 2 : undefined}
          bind:value={plan[key][tier]}
        />
      {/each}
    {/each}
    {#if plan.recovery.unique}
      <span class="kind">Unique heal</span>
      <div
        class="heal"
        role="group"
        aria-label="What the unique heals"
      >
        <SelectFieldSlim
          id="hp-unique-percent"
          label="Unique heal"
          hideLabel
          options={UNIQUE_RECOVERY_TIERS.map((tier) => ({
            value: String(tier),
            label: '+' + tier + '%'
          }))}
          value={String(plan.recovery.uniquePercent)}
          onchange={(value) => (plan.recovery.uniquePercent = Number(value))}
        />
        <SelectFieldSlim
          id="hp-unique-level"
          label="Unique level"
          hideLabel
          options={[1, 2, 3, 4, 5, 6].map((level) => ({
            value: String(level),
            label: 'Lv ' + level
          }))}
          value={String(plan.recovery.uniqueLevel)}
          onchange={(value) => (plan.recovery.uniqueLevel = Number(value))}
        />
        <small>{'+' + uniqueHeal + '% HP each'}</small>
      </div>
    {/if}
    {#if greens.length}
      <span class="kind">Greens</span>
      <div
        class="greens"
        role="group"
        aria-label="Green skills"
      >
        {#each greens as green (green.stat + green.tier)}
          {@const name = STAT_LABELS[green.stat] + (green.tier === 'gold' ? ' ◎' : ' ○')}
          <span class="green">
            <img
              src={skillIcon(SKILL_ICONS.green[green.stat])}
              alt=""
              width="18"
              height="18"
            />
            {name} +{GREEN_BONUS[green.tier]}{#if green.count > 1}<b>×{green.count}</b>{/if}
            <IconButton
              icon="close"
              size="sm"
              label={'Remove a ' + name + ' green skill'}
              onclick={() => (plan.green[green.stat][green.tier] -= 1)}
            />
          </span>
        {/each}
      </div>
    {/if}
  </div>
</SimSection>

<style>
  /* Tier headings in the game's skill colors, as on the counters. */
  .tier.gold {
    color: #ffe08a;
  }
  .tier.unique {
    color: #ffd166;
  }
  :global(:root[data-theme='light']) .tier.gold,
  :global(:root[data-theme='light']) .tier.unique {
    color: #92400e;
  }
  .headings,
  .table {
    --columns: 84px repeat(3, minmax(0, 1fr));
  }
  /* Laid over the title row, each above its column. */
  .headings {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: var(--columns);
    column-gap: 6px;
    align-items: center;
    pointer-events: none;
  }
  .headings .tier:first-child {
    grid-column-start: 2;
  }
  .table {
    --tile-height: 32px;
    display: grid;
    grid-template-columns: var(--columns);
    gap: 4px 6px;
    align-content: start;
    align-items: center;
  }
  .tier {
    font-size: 11px;
    font-weight: 650;
    text-align: center;
    color: var(--text-secondary);
  }
  .kind {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-secondary);
  }
  .heal,
  .greens {
    grid-column: span 3;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 6px;
    min-height: 28px;
  }
  .heal :global(.select-field-slim) {
    flex: none;
  }
  .heal :global(button.select-control) {
    min-height: 28px;
    height: 28px;
    padding: 0 6px;
    border-radius: 6px;
    font-size: 12px;
  }
  .heal small {
    font-size: 11px;
    color: var(--text-secondary);
  }
  .about-skills {
    max-width: 34ch;
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .green {
    --green: 76 175 80;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 2px 0 5px;
    border: 1px solid var(--border-subtle);
    border-radius: 6px;
    background: rgb(var(--green) / 0.14);
    color: #a5d6a7;
    font-size: 12px;
    font-weight: 650;
    white-space: nowrap;
  }
  :global(:root[data-theme='light']) .green {
    --green: 21 128 61;
    color: #15803d;
  }
  .green img {
    width: 18px;
    height: 18px;
    object-fit: contain;
  }
  .green b {
    font-weight: 700;
  }
  /* The chip's own colour, so removing reads as part of the chip. */
  .green :global(.icon-button) {
    width: 22px;
    height: 22px;
    color: inherit;
  }
  .green :global(.icon-button:hover:not(:disabled)) {
    background: rgb(var(--green) / 0.2);
    color: inherit;
  }
  .green :global(.icon-button svg) {
    width: 14px;
    height: 14px;
  }
  /* No room beside the title: a row of their own. */
  @container sim-form (max-width: 480px) {
    .headings {
      position: static;
      order: 1;
      width: 100%;
    }
  }
  /* A phone: the design system's control height. */
  @media (max-width: 767px) {
    .headings,
    .table {
      --columns: 76px repeat(3, minmax(0, 1fr));
    }
    .table {
      --tile-height: var(--control-height);
    }
    .heal :global(button.select-control) {
      height: var(--control-height);
      min-height: var(--control-height);
    }
    .green {
      height: var(--control-height);
    }
    .green :global(.icon-button) {
      width: 28px;
      height: 28px;
    }
  }
</style>
