<script lang="ts">
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import type { ProfileVisibility } from '../profile-repository';

  interface Props {
    trainer?: string;
    visibility: ProfileVisibility;
    savingVisibility: boolean;
    saveVisibility: (next: ProfileVisibility) => Promise<void>;
  }

  let { trainer, visibility, savingVisibility, saveVisibility }: Props = $props();

  // An older API can return separate preferences. Merging must never widen access.
  const privateKeys = ['private_new_uploads', 'private_new_runs', 'private_new_replays'];
  const unlistedKeys = ['unlisted_new_uploads', 'unlisted_new_runs', 'unlisted_new_replays'];
  const preferenceKeys = new Set([...privateKeys, ...unlistedKeys]);
  const descriptions = {
    public: 'Companion users can view new runs and replays.',
    unlisted: 'New runs and replays require a link to view.',
    private: 'Only you can view new runs and replays.'
  };
  const options = $derived([
    { value: 'public', label: 'Public', disabled: savingVisibility },
    { value: 'unlisted', label: 'Unlisted', disabled: savingVisibility },
    { value: 'private', label: 'Private', disabled: savingVisibility }
  ]);
  const selected = $derived.by(() => {
    const hidden = visibility.hidden_sections;
    if (hidden.some((key) => privateKeys.includes(key))) return 'private';
    if (hidden.some((key) => unlistedKeys.includes(key))) return 'unlisted';

    return 'public';
  });

  function changeDefault(value: string) {
    if (savingVisibility || value === selected) return;
    if (value !== 'public' && value !== 'unlisted' && value !== 'private') return;

    const sections = visibility.hidden_sections.filter((key) => !preferenceKeys.has(key));
    if (value !== 'public') sections.push(value + '_new_uploads');

    void saveVisibility({ ...visibility, hidden_sections: sections });
  }
</script>

<div class="defaults">
  <div class="heading">
    <h3>Default visibility</h3>
    {#if trainer}
      <span>{trainer}</span>
    {/if}
  </div>
  <SegmentedControl
    label="Default visibility for runs and replays"
    {options}
    value={selected}
    onchange={changeDefault}
  />
  <p aria-live="polite">
    {#if visibility.profile_hidden}
      New runs and replays stay private while your profile is hidden.
    {:else}
      {descriptions[selected]}
    {/if}
  </p>
</div>

<style>
  .defaults {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .heading {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
  }
  h3 {
    margin: 0;
    font-size: var(--font-md);
  }
  span,
  p {
    color: var(--color-text-muted);
    font-size: var(--font-sm);
    overflow-wrap: anywhere;
  }
  p {
    grid-column: 1 / -1;
    margin: 0;
    line-height: 1.4;
  }
  .defaults :global(.segments button) {
    min-width: 80px;
    flex: 1 1 0;
  }
  @media (max-width: 600px) {
    .defaults {
      grid-template-columns: minmax(0, 1fr);
    }
    .heading {
      justify-content: space-between;
    }
    .defaults :global(.segments) {
      width: 100%;
      box-sizing: border-box;
    }
    .defaults :global(.segments button) {
      min-width: 0;
      padding-inline: var(--space-1);
    }
  }
</style>
