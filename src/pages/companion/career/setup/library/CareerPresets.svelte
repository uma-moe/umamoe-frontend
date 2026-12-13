<script lang="ts">
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import type { SetupLibraryState, SetupUmaRecord } from '../setup-library';

  export type CareerPresets = Pick<SetupUmaRecord, 'deck' | 'parents' | 'schedule'>;

  interface Props {
    plan: CareerPresets;
    library: SetupLibraryState;
    onChange: (selection: CareerPresets) => void;
  }

  let { plan, library, onChange }: Props = $props();

  const uid = $props.id();
  const fields = $derived([
    { key: 'deck', label: 'Support deck', items: library.decks },
    { key: 'parents', label: 'Spark targets', items: library.parents },
    { key: 'schedule', label: 'Schedule', items: library.schedules }
  ] as const);
  const available = $derived(fields.filter((field) => field.items.length || plan[field.key]));

  function select(key: keyof CareerPresets, id: string) {
    const next = { deck: plan.deck, parents: plan.parents, schedule: plan.schedule };
    next[key] = id ? { mode: 'linked', refId: id } : null;
    onChange(next);
  }
</script>

{#if available.length}
  <section aria-label="Load saved presets">
    {#each available as field (field.key)}
      {@const slot = plan[field.key]}
      {@const custom = slot?.mode === 'override'}
      <SelectFieldSlim
        id={uid + field.key}
        label={field.label}
        value={slot?.mode === 'linked' ? slot.refId : ''}
        options={[
          { value: '', label: custom ? 'Custom for this run' : 'None', disabled: custom },
          ...field.items.map((item) => ({ value: item.id, label: item.name })),
          ...(custom ? [{ value: 'clear', label: 'Remove from career' }] : [])
        ]}
        onchange={(id) => select(field.key, id === 'clear' ? '' : id)}
      />
    {/each}
  </section>
{/if}

<style>
  section {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
    gap: var(--space-3);
    border-top: 1px solid var(--border-subtle);
    padding: var(--plan-padding);
  }

  section :global(.field-label) {
    font-size: var(--font-sm);
    font-weight: 600;
    color: var(--text-primary);
  }

  @media (max-width: 550px) {
    section {
      grid-template-columns: minmax(0, 1fr);
    }

    section :global(.field) {
      display: grid;
      grid-template-columns: var(--plan-label-width) minmax(0, 1fr);
      align-items: center;
      gap: var(--space-1);
    }
  }
</style>
