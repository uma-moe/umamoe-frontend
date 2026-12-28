<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import FilterChip from '@/components/filters/FilterChip.svelte';
  import type { ForcedModes } from '../../../requests/stamina-request';
  import { FORCED_MODES, forcedLabel, isForceable, type ForcedMode } from './hp-forced';
  import {
    TRIGGER_COLORS,
    TRIGGER_LABELS,
    type HpPlanTrigger,
    type HpSkillTrigger,
    type HpTriggerKind,
    type HpTriggerSummary
  } from './hp-triggers';

  interface Props {
    triggers: HpTriggerSummary;
    /** The share of her races in which a skill passes its wit roll, when her wit is known. */
    activationChance?: number;
    /** What the shown races were made to have or to lack. */
    forced?: ForcedModes;
    onforce?: (mode: ForcedMode) => void;
  }

  let { triggers, activationChance, forced = {}, onforce }: Props = $props();

  let showUnfired = $state(false);

  const metres = (value: number) => Math.round(value).toLocaleString('en-US') + ' m';

  const firedSkills = $derived(triggers.owned.filter((skill) => skill.fired));

  const unfiredOwned = $derived(
    triggers.hasObservation ? triggers.owned.filter((skill) => !skill.fired) : triggers.owned
  );

  const ruledOut = $derived(unfiredOwned.filter((skill) => skill.silent?.kind === 'ruled-out'));
  const missed = $derived(unfiredOwned.filter((skill) => skill.silent?.kind !== 'ruled-out'));

  /** The modes of her races are not extras anyone added. */
  const added = $derived(triggers.extra.filter((item) => item.kind !== 'mode'));
  const otherModes = $derived(
    triggers.extra.filter((item) => item.kind === 'mode' && !isForceable(item.mode))
  );
  const forceable = $derived(
    FORCED_MODES.flatMap((mode) => {
      const item = triggers.extra.find((extra) => extra.mode === mode);
      const happens = forced[mode];
      if (happens !== undefined) {
        return [{ mode, label: forcedLabel(mode, happens), detail: undefined, on: true }];
      }

      return item ? [{ mode, label: item.label, detail: item.detail, on: false }] : [];
    })
  );
  const extraCount = $derived(added.length);

  const observedSummary = $derived(
    [
      triggers.firedCount + ' fired',
      missed.length > 0 ? missed.length + ' missed' : '',
      ruledOut.length > 0 ? ruledOut.length + ' not for this race' : '',
      extraCount > 0 ? '+' + extraCount + ' extra' : ''
    ]
      .filter(Boolean)
      .join(', ')
  );

  const preCalcCounts = $derived.by(() => {
    const order: HpTriggerKind[] = ['recovery', 'debuff', 'velocity', 'accel', 'passive', 'other'];
    const counts = new Map<HpTriggerKind, number>();
    for (const skill of triggers.owned) {
      counts.set(skill.kind, (counts.get(skill.kind) ?? 0) + 1);
    }

    return order.flatMap((kind) => {
      const count = counts.get(kind) ?? 0;

      return count > 0
        ? [{ kind, label: TRIGGER_LABELS[kind], color: TRIGGER_COLORS[kind], count }]
        : [];
    });
  });

  const hasAny = $derived(triggers.owned.length > 0 || triggers.extra.length > 0);

  function signed(value: number, text: string) {
    if (value > 0) return '+' + text;
    if (value < 0) return '−' + text;

    return text;
  }

  function hpText(hp: number) {
    return signed(hp, Math.abs(hp).toLocaleString('en-US') + ' HP');
  }

  /** The simulator's measure wins when it has one, and a skill it measured at 0 HP shows no figure. */
  function hpFigure(skill: HpSkillTrigger) {
    if (skill.hpImpact !== undefined) {
      const rounded = Math.round(skill.hpImpact);
      if (rounded === 0) return undefined;

      return {
        value: rounded,
        text: hpText(rounded),
        title: 'HP at the finish against the same race without it, both with a full last spurt'
      };
    }

    if (skill.hpDelta !== undefined) {
      const rounded = Math.round(skill.hpDelta);

      return { value: rounded, text: hpText(rounded), title: 'Its HP effect on her max HP' };
    }

    if (skill.hpPercent !== undefined) {
      const percent = Math.abs(skill.hpPercent).toFixed(1).replace(/\.0$/, '');

      return {
        value: skill.hpPercent,
        text: signed(skill.hpPercent, percent + '%'),
        title: 'Its HP effect as a share of max HP'
      };
    }

    return undefined;
  }

  function firedAt(skill: HpSkillTrigger) {
    const fromStart =
      skill.kind === 'passive' || skill.distances.every((distance) => distance <= 0);

    return fromStart ? 'Start' : skill.distances.map(metres).join(', ');
  }
</script>

{#snippet unfiredList(skills: HpSkillTrigger[], label: string)}
  <ul
    class="unfired-grid"
    aria-label={label}
  >
    {#each skills as skill (skill.skillId)}
      <li>
        {#if skill.icon}
          <img
            src={skill.icon}
            alt=""
            width="18"
            height="18"
            loading="lazy"
          />
        {:else}
          <i
            class="dot"
            style:background={TRIGGER_COLORS[skill.kind]}
            aria-hidden="true"
          ></i>
        {/if}
        <span
          class="unfired-name"
          title={skill.name}
        >
          {skill.name}
        </span>
        <span class="unfired-kind">
          {skill.silent?.kind === 'ruled-out' ? skill.silent.text : TRIGGER_LABELS[skill.kind]}
        </span>
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet extraChip(item: HpPlanTrigger)}
  <span
    class="trigger-chip extra"
    style:--chip-color={TRIGGER_COLORS[item.kind]}
    title={item.detail}
  >
    <i
      class="dot"
      aria-hidden="true"
    ></i>
    <strong class="chip-name">{item.label}</strong>
    {#if item.at !== undefined}
      <span class="chip-at">{metres(item.at)}</span>
    {/if}
  </span>
{/snippet}

{#if hasAny}
  <section
    class="triggers-bar"
    aria-label="Included skills and triggers"
  >
    <header class="triggers-head">
      <h3>Skills &amp; triggers</h3>
      <span class="summary-meta">
        {#if triggers.hasObservation && triggers.owned.length > 0}
          {observedSummary}
        {:else}
          {[
            triggers.owned.length ? triggers.owned.length + ' build' : '',
            extraCount ? extraCount + ' extra' : ''
          ]
            .filter(Boolean)
            .join(', ')}
        {/if}
      </span>
      {#if unfiredOwned.length > 0}
        <span class="head-toggles">
          <Button
            variant="secondary"
            size="sm"
            ariaExpanded={showUnfired}
            onclick={() => (showUnfired = !showUnfired)}
          >
            {#if showUnfired}
              Hide {triggers.hasObservation ? 'untriggered' : 'build skills'}
            {:else if triggers.hasObservation}
              +{unfiredOwned.length} not triggered
            {:else}
              Show {unfiredOwned.length} build skills
            {/if}
          </Button>
        </span>
      {/if}
    </header>

    <div class="chip-flow">
      {#if triggers.hasObservation}
        {#each firedSkills as skill (skill.skillId)}
          {@const figure = hpFigure(skill)}
          <span
            class="trigger-chip"
            class:positive={figure !== undefined && figure.value > 0}
            class:negative={figure !== undefined && figure.value < 0}
            style:--chip-color={TRIGGER_COLORS[skill.kind]}
            title={skill.tags.map((tag) => TRIGGER_LABELS[tag]).join(', ')}
          >
            {#if skill.icon}
              <img
                src={skill.icon}
                alt=""
                width="16"
                height="16"
                loading="lazy"
              />
            {:else}
              <i
                class="dot"
                aria-hidden="true"
              ></i>
            {/if}
            <strong class="chip-name">{skill.name}</strong>
            {#if figure}
              <span
                class="chip-delta"
                title={figure.title}
              >
                {figure.text}
              </span>
            {/if}
            <span class="chip-at">{firedAt(skill)}</span>
            {#if skill.kind === 'recovery' && skill.rate !== undefined}
              <span class="chip-at">fires in {Math.round(skill.rate * 100)}%</span>
            {/if}
          </span>
        {/each}
      {:else if preCalcCounts.length > 0}
        {#each preCalcCounts as bucket (bucket.kind)}
          <span
            class="trigger-chip bucket"
            style:--chip-color={bucket.color}
          >
            <i
              class="dot"
              aria-hidden="true"
            ></i>
            <span class="chip-name">{bucket.count} {bucket.label.toLowerCase()}</span>
          </span>
        {/each}
      {/if}

      {#each added as item, index (item.kind + ':' + item.label + ':' + index)}
        {@render extraChip(item)}
      {/each}
      {#each forceable as chip (chip.mode)}
        <span
          class="force"
          title={chip.detail}
        >
          <FilterChip
            label={chip.label}
            selected={chip.on}
            onclick={() => onforce?.(chip.mode)}
          />
        </span>
      {/each}
      {#each otherModes as item (item.mode)}
        {@render extraChip(item)}
      {/each}

      {#if triggers.hasObservation && firedSkills.length === 0 && triggers.extra.length === 0}
        <span class="none-note">No skills triggered in the median race.</span>
      {/if}
    </div>

    {#if showUnfired && unfiredOwned.length > 0}
      {#if !triggers.hasObservation}
        {@render unfiredList(unfiredOwned, 'Build skills')}
      {:else}
        {#if missed.length > 0}
          <div class="unfired-group">
            <h4>
              Missed in the median race <span>{missed.length}</span>
            </h4>
            <p class="group-note">
              They can trigger in this race. The list is the median race alone{#if activationChance !== undefined},
                and a skill passes its wit roll in about {Math.round(activationChance * 100)}% of
                her races{/if}.
            </p>
            {@render unfiredList(missed, 'Skills that missed in the median race')}
          </div>
        {/if}
        {#if ruledOut.length > 0}
          <div class="unfired-group reasons">
            <h4>
              Not for this race <span>{ruledOut.length}</span>
            </h4>
            {@render unfiredList(ruledOut, 'Skills this race rules out')}
          </div>
        {/if}
      {/if}
    {/if}
  </section>
{/if}

<style>
  @import './hp-included-triggers.css';
</style>
