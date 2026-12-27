<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import { OPPONENTS } from '../../requests/stamina-request';
  import SimSection from '../../shell/SimSection.svelte';
  import HpCounter from './HpCounter.svelte';
  import { hpCalculator } from './hp-calculator.svelte';
  import { simpleDebuffs, type CourseDebuff } from './hp-debuffs';
  import type { HpPlan } from './hp-plan';

  /** The HP debuffs of her rivals: by tier, with a list by skill to add to them. */
  interface Props {
    /** The HP debuffs rivals can use on her in the chosen race. */
    debuffs: CourseDebuff[];
    /** Sprint, mile, medium or long, 1 to 4. */
    distanceType: number;
  }

  let { debuffs, distanceType }: Props = $props();

  const TIERS = [
    ['gold', 'Gold'],
    ['white', 'White'],
    ['unique', 'Unique']
  ] as const;

  /** Players mean either by a number of debuffs. */
  const READINGS = [
    { value: 'race', label: 'Debuffs in race' },
    { value: 'her', label: 'Debuffs hitting her' }
  ];

  const plan = $derived(hpCalculator.plan);
  const simple = $derived(simpleDebuffs(debuffs, distanceType));
  /** Debuffs of this race counted by skill. */
  const detailed = $derived(
    debuffs.reduce((sum, { countKey }) => sum + (plan.debuffs[countKey] ?? 0), 0)
  );
  let detailsOpen = $state(Object.keys(hpCalculator.plan.debuffs).length > 0);

  const counted = $derived(
    [...Object.values(plan.simpleDebuffs), ...Object.values(plan.debuffs)].some(
      (count) => count > 0
    )
  );
  let cleared = $state<Pick<HpPlan, 'simpleDebuffs' | 'debuffs'> | null>(null);

  // Once something is counted again, Undo would throw it away, so it goes.
  $effect(() => {
    if (counted) cleared = null;
  });

  function clear() {
    cleared = $state.snapshot({ simpleDebuffs: plan.simpleDebuffs, debuffs: plan.debuffs });
    plan.simpleDebuffs = { gold: 0, white: 0, unique: 0 };
    plan.debuffs = {};
  }

  function undo() {
    if (!cleared) return;

    Object.assign(plan, cleared);
    cleared = null;
  }

  function detail({ percent, late, firedBy }: CourseDebuff): string {
    const taken = '−' + percent + '% HP';
    if (firedBy) return taken + ', needs ' + firedBy;

    return late ? taken + ', after the spurt check' : taken;
  }
</script>

<SimSection
  number={4}
  title="HP debuffs"
  note={plan.debuffsHitHer ? 'how many of each hit her' : 'how many of 6 opponents own each'}
>
  {#snippet actions()}
    <InspectPopover
      label="About HP debuffs"
      openOnHover
      align="end"
    >
      {#snippet trigger()}<InfoIcon />{/snippet}
      <p class="about">
        {#if plan.debuffsHitHer}
          Every debuff counted here hits her in every race.
        {:else}
          Rivals use the debuffs counted here as in any race, so some miss her. A debuff never hits
          its owner's own team, so leave out what your team brings.
        {/if}
      </p>
    </InspectPopover>
    <SegmentedControl
      compact
      label="What the debuff counts mean"
      options={READINGS}
      bind:value={
        () => (plan.debuffsHitHer ? 'her' : 'race'),
        (reading) => (plan.debuffsHitHer = reading === 'her')
      }
    />
    {#if cleared && !counted}
      <Button
        variant="ghost"
        size="sm"
        icon="back"
        ariaLabel="Undo clear HP debuffs"
        onclick={undo}
      >
        Undo clear
      </Button>
    {:else}
      <Button
        variant="ghost"
        size="sm"
        ariaLabel="Clear HP debuffs"
        disabled={!counted}
        onclick={clear}
      >
        Clear
      </Button>
    {/if}
  {/snippet}
  <div class="debuffs">
    {#each TIERS as [tier, label] (tier)}
      {@const debuff = simple[tier]}
      <HpCounter
        {tier}
        icon={skillIcon(debuff?.icon)}
        {label}
        name={label + ' HP debuffs from rivals'}
        detail={debuff ? debuff.name + ', ' + detail(debuff) : 'None at this distance'}
        max={OPPONENTS}
        bind:value={plan.simpleDebuffs[tier]}
      />
    {/each}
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
            detail={detail(debuff)}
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
</SimSection>

<style>
  .debuffs,
  .detailed {
    --tile-height: 32px;
    display: grid;
    gap: 4px 6px;
  }
  .detailed {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .about {
    max-width: 34ch;
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-secondary);
  }
  /* A phone: the design system's control height. */
  @media (max-width: 767px) {
    .debuffs,
    .detailed {
      --tile-height: var(--control-height);
    }
    .detailed {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
