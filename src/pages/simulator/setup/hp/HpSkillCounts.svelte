<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import HpCounter from './HpCounter.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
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
  import { simpleDebuffs, type CourseDebuff } from './hp-debuffs';
  import { OPPONENTS } from '../../requests/stamina-request';

  /**
   * The quick input: how many skills of each kind and tier to add beyond her own, and the HP debuffs rivals
   * bring, with Clear and a way back.
   */
  interface Props {
    /** The HP debuffs rivals can use on her in the chosen race. */
    debuffs: CourseDebuff[];
    /** Sprint, mile, medium or long, 1 to 4. */
    distanceType: number;
    /** How many skills her build has; the simulator races those itself. */
    skillCount?: number;
  }

  let { debuffs, distanceType, skillCount = 0 }: Props = $props();

  const plan = $derived(hpCalculator.plan);
  const simple = $derived(simpleDebuffs(debuffs, distanceType));
  /** Debuffs of this race counted by skill. */
  const detailed = $derived(
    debuffs.reduce((sum, { countKey }) => sum + (plan.debuffs[countKey] ?? 0), 0)
  );
  let detailsOpen = $state(Object.keys(hpCalculator.plan.debuffs).length > 0);
  const KINDS = [
    ['recovery', 'Recovery', 'recovery'],
    ['speed', 'Velocity', 'velocity'],
    ['accel', 'Accel', 'acceleration']
  ] as const;

  const TIERS = ['gold', 'white', 'unique'] as const;
  /** Players mean either by a number of debuffs. */
  const DEBUFF_READINGS = [
    { value: 'race', label: 'Debuffs in race' },
    { value: 'her', label: 'Debuffs hitting her' }
  ];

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

  function debuffDetail({ percent, late, firedBy }: CourseDebuff): string {
    const taken = '−' + percent + '% HP';
    if (firedBy) return taken + ', needs ' + firedBy;

    return late ? taken + ', after the spurt check' : taken;
  }

  const capitalized = (tier: string) => tier[0]!.toUpperCase() + tier.slice(1);

  // What one unique heals at its level.
  const uniqueHeal = $derived(Math.round(uniqueRecovery(plan) * 100) / 100);

  // Clear takes every count back to none, green skills too, with a way back.
  type Counts = Pick<
    HpPlan,
    'recovery' | 'speed' | 'accel' | 'simpleDebuffs' | 'debuffs' | 'green'
  >;

  let cleared = $state<Counts | null>(null);
  const groups = $derived([plan.recovery, plan.speed, plan.accel, plan.simpleDebuffs]);
  const greens = $derived(
    STAT_KEYS.flatMap((stat) =>
      (['gold', 'white'] as const).flatMap((tier) =>
        plan.green[stat][tier] > 0 ? [{ stat, tier, count: plan.green[stat][tier] }] : []
      )
    )
  );

  const total = $derived(
    groups.reduce((sum, group) => sum + group.gold + group.white + group.unique, 0) +
      Object.values(plan.debuffs).reduce((sum, count) => sum + count, 0) +
      greens.length
  );

  function clear() {
    cleared = $state.snapshot({
      recovery: plan.recovery,
      speed: plan.speed,
      accel: plan.accel,
      simpleDebuffs: plan.simpleDebuffs,
      debuffs: plan.debuffs,
      green: plan.green
    });

    for (const group of groups) {
      group.gold = 0;
      group.white = 0;
      group.unique = 0;
    }

    plan.debuffs = {};
    for (const stat of STAT_KEYS) plan.green[stat] = { gold: 0, white: 0 };
  }

  function undo() {
    if (!cleared) return;
    Object.assign(plan.recovery, cleared.recovery);
    Object.assign(plan.speed, cleared.speed);
    Object.assign(plan.accel, cleared.accel);
    Object.assign(plan.simpleDebuffs, cleared.simpleDebuffs);
    plan.debuffs = cleared.debuffs;
    for (const stat of STAT_KEYS) plan.green[stat] = { ...cleared.green[stat] };

    cleared = null;
  }

  // Once something is counted again, Undo would throw it away, so it goes.
  $effect(() => {
    if (total) cleared = null;
  });
</script>

{#snippet tierHeadings(title: string)}
  <span class="title">{title}</span>
  {#each TIERS as tier}<span class="tier {tier}">{capitalized(tier)}</span>{/each}
{/snippet}

<SimSection
  number={3}
  title="Extra skills"
>
  {#snippet actions()}
    <InspectPopover
      label="About extra skills"
      openOnHover
      align="end"
    >
      {#snippet trigger()}<InfoIcon />{/snippet}
      <p class="about-skills">
        {#if skillCount}
          Her {skillCount} learned {skillCount === 1 ? 'skill races' : 'skills race'} automatically. Count
          only additional hypothetical skills or opponent HP debuffs here.
        {:else}
          Count hypothetical recovery, velocity, acceleration, or opponent HP debuff skills on top
          of the build above.
        {/if}
        {#if plan.debuffsHitHer}
          Every debuff counted here hits her in every race.
        {:else}
          Rivals use the debuffs counted here as in any race, so some miss her. A debuff never hits
          its owner's own team, so leave out what your team brings.
        {/if}
      </p>
    </InspectPopover>
    {#if cleared && !total}<Button
        variant="ghost"
        size="sm"
        icon="back"
        onclick={undo}
      >
        Undo clear
      </Button>{:else}<Button
        variant="ghost"
        size="sm"
        disabled={!total}
        onclick={clear}
      >
        Clear
      </Button>{/if}
  {/snippet}
  <div class="tables">
    <!-- How many of each kind and tier: a row per kind, a column per tier. -->
    <div
      class="table"
      role="group"
      aria-label="Skill counts"
    >
      {@render tierHeadings('Her skills')}
      {#each KINDS as [key, kind, noun]}
        <span class="kind">{kind}</span>
        {#each TIERS as tier}
          <HpCounter
            compact
            {tier}
            icon={skillIcon(SKILL_ICONS[key][tier])}
            label={tier}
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

    <div
      class="debuffs"
      role="group"
      aria-label="HP debuffs rivals bring"
    >
      <div class="debuffs-head">
        <span class="title">
          HP debuffs rivals bring
          <small>
            {plan.debuffsHitHer
              ? 'how many of each hit her in every race'
              : 'how many of the 6 opponents own each'}
          </small>
        </span>
        <div class="reading">
          <SegmentedControl
            compact
            label="What the debuff counts mean"
            options={DEBUFF_READINGS}
            bind:value={
              () => (plan.debuffsHitHer ? 'her' : 'race'),
              (reading) => (plan.debuffsHitHer = reading === 'her')
            }
          />
        </div>
      </div>
      <div class="simple">
        {#each TIERS as tier}<span class="tier {tier}">{capitalized(tier)}</span>{/each}
        {#each TIERS as tier}
          {@const debuff = simple[tier]}
          <HpCounter
            compact
            {tier}
            icon={skillIcon(debuff?.icon)}
            label={tier}
            name={capitalized(tier) + ' HP debuffs from rivals'}
            detail={debuff ? '−' + debuff.percent + '% HP' : 'none here'}
            max={OPPONENTS}
            bind:value={plan.simpleDebuffs[tier]}
          />
        {/each}
      </div>
      <Disclosure
        id="hp-detailed-debuffs"
        title="Detailed debuffs"
        description={detailed ? detailed + ' counted' : 'by skill, on top of the ones above'}
        compact
        bind:open={detailsOpen}
      >
        <div class="detailed">
          {#each debuffs as debuff (debuff.skillId)}
            <HpCounter
              tier={debuff.tier}
              icon={skillIcon(debuff.icon)}
              label={debuff.name}
              name={debuff.name + ' from rivals'}
              detail={debuffDetail(debuff)}
              max={OPPONENTS}
              bind:value={
                () => plan.debuffs[debuff.countKey] ?? 0,
                (count) => (plan.debuffs[debuff.countKey] = count)
              }
            />
          {/each}
        </div>
      </Disclosure>
    </div>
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
  /* Her skills and her rivals' debuffs side by side. */
  .tables {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 12px 20px;
  }
  /* The counts: a row per kind, a column per tier. */
  .table {
    --tile-height: 32px;
    display: grid;
    grid-template-columns: 84px repeat(3, minmax(0, 1fr));
    gap: 4px 6px;
    align-content: start;
    align-items: center;
  }
  .debuffs {
    --tile-height: 32px;
    display: grid;
    gap: 4px 6px;
    align-content: start;
  }
  .simple,
  .detailed {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px 6px;
  }
  .detailed {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .debuffs-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
  }
  .reading {
    margin-left: auto;
  }
  .title small {
    margin-left: 4px;
    font-size: 11px;
    font-weight: 400;
    color: var(--text-secondary);
  }
  .title {
    font-size: 12px;
    font-weight: 650;
    color: var(--text-primary);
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
  /* A narrow form: the two one above the other. */
  @container sim-form (max-width: 720px) {
    .tables {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  /* A phone: the design system's control height. */
  @media (max-width: 767px) {
    .debuffs {
      --tile-height: var(--control-height);
    }
    .detailed {
      grid-template-columns: minmax(0, 1fr);
    }
    .table {
      --tile-height: var(--control-height);
      grid-template-columns: 76px repeat(3, minmax(0, 1fr));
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
