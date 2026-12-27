<script lang="ts">
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import { OPPONENTS } from '../../requests/stamina-request';
  import SimSection from '../../shell/SimSection.svelte';
  import HpCounter from './HpCounter.svelte';
  import { hpCalculator } from './hp-calculator.svelte';
  import { broughtDebuffs, simpleDebuffs, type CourseDebuff } from './hp-debuffs';
  import { createHpPlan, type HpPlan } from './hp-plan';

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

  const plan = $derived(hpCalculator.plan);
  const simple = $derived(simpleDebuffs(debuffs, distanceType));
  const counted = $derived(broughtDebuffs(debuffs, distanceType, plan).length > 0);
  const late = $derived(debuffs.filter((debuff) => debuff.late));
  const fired = $derived(debuffs.filter((debuff) => debuff.firedBy));

  let cleared = $state<Pick<HpPlan, 'simpleDebuffs' | 'debuffs'> | null>(null);

  // Once something is counted again, Undo would throw it away, so it goes.
  $effect(() => {
    if (counted) cleared = null;
  });

  function clear() {
    cleared = $state.snapshot({ simpleDebuffs: plan.simpleDebuffs, debuffs: plan.debuffs });

    if (plan.detailedDebuffs) plan.debuffs = {};
    else plan.simpleDebuffs = createHpPlan().simpleDebuffs;
  }

  function undo() {
    if (!cleared) return;

    Object.assign(plan, cleared);
    cleared = null;
  }

  const taken = (debuff?: CourseDebuff) => (debuff ? '−' + debuff.percent + '%' : undefined);
  const names = (some: CourseDebuff[]) => some.map(({ name }) => name).join(' and ');
</script>

<SimSection
  number={4}
  title="HP debuffs"
>
  {#snippet info()}
    <InspectPopover
      label="About HP debuffs"
      openOnHover
    >
      {#snippet trigger()}<InfoIcon />{/snippet}
      <div class="about">
        {#if plan.debuffsHitHer}
          <p>Count how many of each hit her. They do in every race.</p>
        {:else}
          <p>
            Count how many of her 6 opponents own each. They use them as in any race, so some miss
            her. Leave out what her own team brings, it never hits her.
          </p>
        {/if}
        {#if plan.detailedDebuffs}
          {#if late.length}
            <p>{names(late)} hit after the spurt check.</p>
          {/if}
          {#if fired.length}
            <p>{names(fired)} only work here with {fired[0]?.firedBy}.</p>
          {/if}
        {:else}
          <p>Gold, white and unique each stand for the usual debuff at this distance.</p>
        {/if}
      </div>
    </InspectPopover>
  {/snippet}
  {#snippet middle()}
    <div class="switches">
      <SegmentedControl
        compact
        label="How to count debuffs"
        options={[
          { value: 'simple', label: 'Simple' },
          { value: 'detailed', label: 'Detailed' }
        ]}
        bind:value={
          () => (plan.detailedDebuffs ? 'detailed' : 'simple'),
          (view) => {
            plan.detailedDebuffs = view === 'detailed';
            cleared = null;
          }
        }
      />
      <SegmentedControl
        compact
        label="What the debuff counts mean"
        options={[
          { value: 'race', label: 'Debuffs in race', short: 'In race' },
          { value: 'her', label: 'Debuffs hitting her', short: 'Hitting her' }
        ]}
        bind:value={
          () => (plan.debuffsHitHer ? 'her' : 'race'),
          (reading) => (plan.debuffsHitHer = reading === 'her')
        }
      />
    </div>
  {/snippet}
  {#snippet actions()}
    {#if cleared && !counted}
      <IconButton
        icon="back"
        size="sm"
        label="Undo clear HP debuffs"
        title="Undo clear"
        onclick={undo}
      />
    {:else}
      <IconButton
        icon="close"
        size="sm"
        label="Clear HP debuffs"
        title="Clear"
        disabled={!counted}
        onclick={clear}
      />
    {/if}
  {/snippet}
  <div class="debuffs">
    {#if plan.detailedDebuffs}
      <div class="detailed">
        {#each debuffs as debuff (debuff.skillId)}
          <HpCounter
            tier={debuff.tier}
            icon={skillIcon(debuff.icon)}
            label={debuff.name}
            name={debuff.name + ' from rivals'}
            detail={taken(debuff)}
            max={OPPONENTS}
            bind:value={
              () => plan.debuffs[debuff.countKey] ?? 0,
              (count) => (plan.debuffs[debuff.countKey] = count)
            }
          />
        {/each}
      </div>
    {:else}
      <div class="simple">
        {#each TIERS as [tier, title] (tier)}
          <span class="kind">{title}</span>
          <HpCounter
            {tier}
            icon={skillIcon(simple[tier]?.icon)}
            label={simple[tier]?.name ?? 'None at this distance'}
            name={title + ' HP debuffs from rivals'}
            detail={taken(simple[tier])}
            max={OPPONENTS}
            bind:value={plan.simpleDebuffs[tier]}
          />
        {/each}
      </div>
    {/if}
  </div>
</SimSection>

<style>
  .debuffs,
  .simple,
  .detailed {
    display: grid;
    gap: 4px 6px;
  }
  .debuffs {
    --tile-height: 32px;
    container: hp-debuffs / inline-size;
  }
  .simple {
    grid-template-columns: 84px minmax(0, 1fr);
    align-items: center;
  }
  .detailed {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .detailed > :global(:last-child:nth-child(odd)) {
    grid-column: 1 / -1;
  }
  .switches {
    display: flex;
    flex: 1;
    justify-content: flex-end;
    gap: 6px;
  }
  .switches :global(.segments) {
    flex: none;
  }
  .kind {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-secondary);
  }
  .about {
    display: grid;
    gap: 6px;
    max-width: 36ch;
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .about p {
    margin: 0;
  }
  /* Half of a form this wide holds the title row only with the short labels. */
  @container sim-form (max-width: 1115px) {
    .switches :global(.label-full) {
      display: none;
    }
    .switches :global(.label-short) {
      display: inline;
    }
  }
  /* No room beside the title: a row of their own, half each. */
  @container sim-form (max-width: 520px) {
    .switches {
      order: 1;
      flex: 1 0 100%;
    }
    .switches :global(.segments) {
      flex: 1;
    }
    .switches :global(button) {
      flex: 1;
    }
  }
  /* Names before icons, in all rows alike. */
  @container hp-debuffs (min-width: 450px) and (max-width: 600px) {
    .detailed :global(.icon) {
      display: none;
    }
  }
  @container hp-debuffs (max-width: 380px) {
    .simple :global(.icon) {
      display: none;
    }
  }
  @media (max-width: 767px) {
    .debuffs {
      --tile-height: var(--control-height);
    }
    .simple {
      grid-template-columns: 76px minmax(0, 1fr);
    }
    .detailed {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
