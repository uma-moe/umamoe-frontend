<script lang="ts">
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import type { ProfileVisibility } from './profile-repository';

  interface Props {
    visibility: ProfileVisibility;
    savingVisibility: boolean;
    visibilityError: string;
    toggleSection: (section: string) => void;
    onclose: () => void;
  }

  let { visibility, savingVisibility, visibilityError, toggleSection, onclose }: Props = $props();

  const sections = [
    ['cm_results', 'Champions Meeting'],
    ['loh_results', 'League of Heroes'],
    ['events', 'Event results'],
    ['achievements', 'Trophies and titles, including missions'],
    ['companion_summary', 'Training totals'],
    ['leaderboards', 'Public rankings'],
    ['fan_history', 'Fan activity and totals'],
    ['circle', 'Circle and history'],
    ['inheritance', 'Shared veteran'],
    ['support_card', 'Borrow support card'],
    ['team_stadium', 'Team Stadium'],
    ['veterans', 'Veterans']
  ] as const;
</script>

<Dialog
  open
  title="Manage visibility"
  icon="shield"
  placement="top"
  compact
  {onclose}
>
  <div class="visibility">
    <p>
      {visibility.profile_hidden
        ? 'Your profile is hidden. These choices take effect when you make it visible.'
        : 'Checked sections are public. Changes save automatically.'}
    </p>
    <div class="options">
      {#each sections as [key, label] (key)}
        <Checkbox
          id={'show-' + key}
          {label}
          checked={!visibility.hidden_sections.includes(key)}
          disabled={savingVisibility}
          onchange={() => toggleSection(key)}
        />
      {/each}
    </div>
    <p>
      Only you can open your collection, pull history, runs and replays here. Sharing individual
      runs or replays is separate.
    </p>
    {#if visibilityError}
      <Banner
        tone="danger"
        title={visibilityError}
      />
    {/if}
  </div>
  {#snippet actions()}
    <Button
      size="sm"
      onclick={onclose}
      disabled={savingVisibility}
    >
      Done
    </Button>
  {/snippet}
</Dialog>

<style>
  .visibility {
    display: grid;
    gap: var(--space-3);
  }
  p {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--font-sm);
  }
  .options {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(204px, 100%), 1fr));
    gap: var(--space-3);
    padding-block: var(--space-3);
    border-block: 1px solid var(--border-subtle);
  }
</style>
