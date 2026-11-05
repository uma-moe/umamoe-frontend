<script lang="ts">
  import SelectField from '@/components/controls/SelectField.svelte';
  import {
    LOOP_TIER_LABEL,
    LOOP_TIER_ORDER,
    loopSkillTier,
    type LoopStyle,
    type TierOverride
  } from '@/lib/game-data/skills/loop-skill-tiers';
  import {
    tierOverrideCount,
    tierOverrideFor,
    type TierOverrides
  } from '@/lib/profile/veterans/loop-skill-preferences';
  import { veteranFactors } from '@/lib/profile/veterans/profile-veterans';
  import type { ProfileVeteran } from '../../profile-repository';

  interface Props {
    veteran: ProfileVeteran;
    overrides: TierOverrides;
    styles: readonly LoopStyle[];
    /** How the account copy is doing, so a player knows the edit stuck. */
    syncLabel?: string;
    onrate: (name: string, override: TierOverride | undefined) => void;
    onreset?: () => void;
    idPrefix: string;
  }

  let { veteran, overrides, styles, syncLabel, onrate, onreset, idPrefix }: Props = $props();

  const rated = $derived(tierOverrideCount(overrides));

  interface Row {
    name: string;
    value: string;
    options: Array<{ value: string; label: string }>;
    note: string;
  }

  /** Only white 3★ sparks are graded: a 1★ or 2★ copy is never worth protecting. */
  const rows = $derived.by<Row[]>(() => {
    const names = new Map<number, string>();
    for (const factor of veteranFactors(veteran, 'family'))
      if (factor.tone === 'white' && factor.level === 3 && !names.has(factor.id))
        names.set(factor.id, factor.name);

    return [...names.values()]
      .sort((left, right) => left.localeCompare(right))
      .map((name) => {
        const suggestion = loopSkillTier(name, styles);
        const override = tierOverrideFor(overrides, name);
        return {
          name,
          value: override ?? '',
          note:
            override === 'ignore'
              ? 'ignored'
              : override
                ? 'your rating'
                : suggestion
                  ? `suggestion: ${LOOP_TIER_LABEL[suggestion]}`
                  : 'not rated yet',
          options: [
            {
              value: '',
              label: suggestion
                ? `Use suggestion (${LOOP_TIER_LABEL[suggestion]})`
                : 'Use suggestion (not rated)'
            },
            ...LOOP_TIER_ORDER.map((tier) => ({
              value: tier as string,
              label:
                tier === suggestion ? `${LOOP_TIER_LABEL[tier]} (suggested)` : LOOP_TIER_LABEL[tier]
            })),
            { value: 'ignore', label: 'Ignore this skill' }
          ]
        };
      });
  });
</script>

{#if rows.length}
  <section
    class="skill-ratings"
    aria-label="Skill ratings"
  >
    <header>
      <h3>Skill ratings</h3>
      <p>Rate 3★ skills. Your ratings beat the shipped list and sync to your account.</p>
      <p class="skill-ratings-status">
        {#if syncLabel}{syncLabel}{/if}
        {#if rated && onreset}
          <button
            type="button"
            onclick={onreset}
          >
            Reset {rated} rating{rated === 1 ? '' : 's'}
          </button>
        {/if}
      </p>
    </header>
    <ul>
      {#each rows as row, index (row.name)}
        <li>
          <SelectField
            id={`${idPrefix}-rating-${index}`}
            label={row.name}
            options={row.options}
            value={row.value}
            help={row.note}
            onchange={(value) =>
              onrate(row.name, value === '' ? undefined : (value as TierOverride))}
          />
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .skill-ratings {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  .skill-ratings header {
    display: grid;
    gap: 2px;
  }
  .skill-ratings h3 {
    margin: 0;
    font-size: 0.9rem;
  }
  .skill-ratings header p {
    margin: 0;
    font-size: 0.78rem;
    line-height: 1.45;
    color: var(--color-text-muted);
  }
  .skill-ratings-status {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
  }
  .skill-ratings-status button {
    padding: 0;
    font: inherit;
    color: var(--color-accent);
    background: none;
    border: 0;
    cursor: pointer;
    text-decoration: underline;
  }
  .skill-ratings ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  @media (min-width: 720px) {
    .skill-ratings ul {
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    }
  }
</style>
