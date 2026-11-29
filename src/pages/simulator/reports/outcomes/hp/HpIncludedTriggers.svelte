<script lang="ts">
  import {
    TRIGGER_COLORS,
    TRIGGER_LABELS,
    type HpSkillTrigger,
    type HpTriggerKind,
    type HpTriggerSummary
  } from './hp-triggers';

  let { triggers }: { triggers: HpTriggerSummary } = $props();

  let expandedGroup = $state<'other-fired' | 'unfired' | null>(null);

  const metres = (value: number) => Math.round(value).toLocaleString('en-US') + ' m';

  const HP_RELEVANT = new Set<HpTriggerKind>(['recovery', 'debuff', 'velocity']);

  const hpRelevantFired = $derived(
    triggers.owned
      .filter((skill) => skill.fired && (HP_RELEVANT.has(skill.kind) || skill.hpDelta != null))
      .sort((a, b) => {
        const aDirect = a.kind === 'recovery' || a.kind === 'debuff' ? 0 : 1;
        const bDirect = b.kind === 'recovery' || b.kind === 'debuff' ? 0 : 1;
        if (aDirect !== bDirect) return aDirect - bDirect;
        return (a.distances[0] ?? 0) - (b.distances[0] ?? 0);
      })
  );

  const otherFired = $derived(
    triggers.owned.filter(
      (skill) => skill.fired && !HP_RELEVANT.has(skill.kind) && skill.hpDelta == null
    )
  );

  const unfiredOwned = $derived(
    triggers.hasObservation ? triggers.owned.filter((skill) => !skill.fired) : triggers.owned
  );

  const preCalcCounts = $derived.by(() => {
    const order: HpTriggerKind[] = ['recovery', 'debuff', 'velocity', 'accel', 'passive', 'other'];
    const counts = new Map<HpTriggerKind, number>();
    for (const skill of triggers.owned) {
      counts.set(skill.kind, (counts.get(skill.kind) ?? 0) + 1);
    }

    return order
      .filter((kind) => (counts.get(kind) ?? 0) > 0)
      .map((kind) => ({
        kind,
        label: TRIGGER_LABELS[kind],
        color: TRIGGER_COLORS[kind],
        count: counts.get(kind)!
      }));
  });

  const hasAny = $derived(triggers.owned.length > 0 || triggers.extra.length > 0);

  function hpDeltaBadge(skill: HpSkillTrigger): string | undefined {
    if (skill.hpDelta != null) {
      const rounded = Math.round(skill.hpDelta);
      const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
      return sign + Math.abs(rounded).toLocaleString('en-US') + ' HP';
    }

    if (skill.hpPercent != null) {
      const sign = skill.hpPercent > 0 ? '+' : skill.hpPercent < 0 ? '−' : '';
      return sign + Math.abs(skill.hpPercent).toFixed(1).replace(/\.0$/, '') + '%';
    }

    return undefined;
  }

  function toggleGroup(group: 'other-fired' | 'unfired') {
    expandedGroup = expandedGroup === group ? null : group;
  }
</script>

{#if hasAny}
  <section
    class="triggers-bar"
    aria-label="Included skills and triggers"
  >
    <header class="triggers-head">
      <h3>Skills &amp; triggers</h3>
      <span class="summary-meta">
        {#if triggers.hasObservation && triggers.owned.length > 0}
          {triggers.firedCount}/{triggers.owned.length} fired{#if triggers.extra.length}, +{triggers
              .extra.length} extra{/if}
        {:else}
          {[
            triggers.owned.length ? triggers.owned.length + ' build' : '',
            triggers.extra.length ? triggers.extra.length + ' extra' : ''
          ]
            .filter(Boolean)
            .join(', ')}
        {/if}
      </span>
      <div class="head-toggles">
        {#if triggers.hasObservation && otherFired.length > 0}
          <button
            type="button"
            class="toggle-rest"
            aria-expanded={expandedGroup === 'other-fired'}
            onclick={() => toggleGroup('other-fired')}
          >
            {expandedGroup === 'other-fired'
              ? 'Hide other fired'
              : '+' + otherFired.length + ' other fired'}
          </button>
        {/if}
        {#if unfiredOwned.length > 0}
          <button
            type="button"
            class="toggle-rest"
            aria-expanded={expandedGroup === 'unfired'}
            onclick={() => toggleGroup('unfired')}
          >
            {#if expandedGroup === 'unfired'}
              Hide {triggers.hasObservation ? 'untriggered' : 'build skills'}
            {:else if triggers.hasObservation}
              +{unfiredOwned.length} not triggered
            {:else}
              Show {unfiredOwned.length} build skills
            {/if}
          </button>
        {/if}
      </div>
    </header>

    <div class="chip-flow">
      {#if triggers.hasObservation}
        {#each hpRelevantFired as skill (skill.skillId)}
          {@const delta = hpDeltaBadge(skill)}
          <span
            class="trigger-chip"
            class:positive={skill.hpPercent != null && skill.hpPercent > 0}
            class:negative={skill.hpPercent != null && skill.hpPercent < 0}
            style:--chip-color={TRIGGER_COLORS[skill.kind]}
            title={skill.tags.map((tag) => TRIGGER_LABELS[tag]).join(', ') +
              (skill.hpPercent != null
                ? ' (' +
                  (skill.hpPercent > 0 ? '+' : '') +
                  skill.hpPercent.toFixed(1).replace(/\.0$/, '') +
                  '% max HP)'
                : '')}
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
            {#if delta}
              <span class="chip-delta">{delta}</span>
            {/if}
            <span class="chip-at">
              {#if skill.kind === 'passive' || skill.distances.every((d) => d <= 0)}
                Start
              {:else}
                {skill.distances.map(metres).join(', ')}
              {/if}
            </span>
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

      {#each triggers.extra as item, index (item.kind + ':' + item.label + ':' + index)}
        <span
          class="trigger-chip extra"
          style:--chip-color={TRIGGER_COLORS[item.kind]}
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
      {/each}

      {#if triggers.hasObservation && hpRelevantFired.length === 0 && triggers.extra.length === 0}
        <span class="none-note">
          {otherFired.length > 0
            ? 'No recovery, HP debuff, or velocity skills fired in the median race.'
            : 'No skills triggered in the median race.'}
        </span>
      {/if}
    </div>

    {#if expandedGroup === 'other-fired' && otherFired.length > 0}
      <ul
        class="unfired-grid fired-rest"
        aria-label="Other triggered build skills"
      >
        {#each otherFired as skill (skill.skillId)}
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
              {skill.kind === 'passive' || skill.distances.every((d) => d <= 0)
                ? 'Start'
                : skill.distances.map(metres).join(', ')}
            </span>
          </li>
        {/each}
      </ul>
    {/if}

    {#if expandedGroup === 'unfired' && unfiredOwned.length > 0}
      {#if triggers.hasObservation}
        <p class="solo-note">
          Place checks pass automatically in solo HP sim. Skills requiring overtaking, nearby
          runners, blocking, or other track conditions won’t trigger here.
        </p>
      {/if}
      <ul
        class="unfired-grid"
        aria-label={triggers.hasObservation ? 'Build skills not triggered' : 'Build skills'}
      >
        {#each unfiredOwned as skill (skill.skillId)}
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
            <span class="unfired-kind">{TRIGGER_LABELS[skill.kind]}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<style>
  @import './hp-included-triggers.css';
</style>
