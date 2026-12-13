<script lang="ts">
  import type { SelectOption } from '@/components/controls/SelectField.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';

  interface Props {
    id: string;
    label: string;
    options: readonly SelectOption[];
    presetId: string | null;
    custom: boolean;
    emptyLabel: string;
    customLabel?: string;
    onselect: (presetId: string | null) => void;
  }

  let {
    id,
    label,
    options,
    presetId,
    custom,
    emptyLabel,
    customLabel = 'Custom for this run',
    onselect
  }: Props = $props();

  const PRESET_PREFIX = 'preset:';
  const hasSelection = $derived(presetId !== null || custom);
  const missingPreset = $derived(
    presetId !== null && !options.some((option) => option.value === presetId)
  );
  const value = $derived.by(() => {
    if (presetId !== null) return PRESET_PREFIX + presetId;
    return custom ? 'custom' : '';
  });
  const choices = $derived([
    {
      value: '',
      label: hasSelection ? 'Remove from career' : emptyLabel,
      disabled: !hasSelection
    },
    ...(custom ? [{ value: 'custom', label: customLabel, disabled: true }] : []),
    ...(missingPreset ? [{ value, label: 'Missing preset', disabled: true }] : []),
    ...options.map((option) => ({ ...option, value: PRESET_PREFIX + option.value }))
  ]);
</script>

<SelectFieldSlim
  {id}
  {label}
  hideLabel
  {value}
  options={choices}
  onchange={(next) => onselect(next === '' ? null : next.slice(PRESET_PREFIX.length))}
/>
