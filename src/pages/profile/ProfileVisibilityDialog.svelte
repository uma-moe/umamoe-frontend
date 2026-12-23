<script lang="ts">
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import DefaultVisibility from './records/DefaultVisibility.svelte';
  import { collectionSections } from './records/profile-navigation';
  import type { ProfileVisibility } from './profile-repository';

  interface Props {
    collectionAccount?: string;
    visibility: ProfileVisibility;
    savingVisibility: boolean;
    visibilityError: string;
    toggleSection: (section: string) => void;
    saveVisibility: (next: ProfileVisibility) => Promise<void>;
    onclose: () => void;
  }

  let {
    collectionAccount,
    visibility,
    savingVisibility,
    visibilityError,
    toggleSection,
    saveVisibility,
    onclose
  }: Props = $props();

  const sections = [
    ['cm_results', 'Champions Meeting'],
    ['loh_results', 'League of Heroes'],
    ['events', 'Event results'],
    ['achievements', 'Trophies and titles'],
    ['companion_summary', 'Training totals'],
    ['leaderboards', 'Public rankings'],
    ['fan_history', 'Fan history'],
    ['circle', 'Circle history'],
    ['inheritance', 'Shared veteran'],
    ['support_card', 'Borrow support card'],
    ['team_stadium', 'Team Trials'],
    ['veterans', 'Veterans']
  ] as const;
  const collectionCount = $derived(
    collectionSections.filter((page) => !visibility.hidden_sections.includes(page.visibility))
      .length
  );
  const profileCount = $derived(
    sections.filter(([key]) => !visibility.hidden_sections.includes(key)).length
  );
</script>

{#snippet setting(key: string, label: string)}
  <Checkbox
    id={'show-' + key}
    {label}
    ariaLabel={label}
    checked={!visibility.hidden_sections.includes(key)}
    disabled={savingVisibility}
    onchange={() => toggleSection(key)}
  />
{/snippet}

<Dialog
  open
  title="Manage visibility"
  icon="shield"
  maxWidth="640px"
  maxHeight="94dvh"
  mobileMaxHeight="96dvh"
  compact
  {onclose}
>
  <div class="visibility">
    {#if visibilityError}
      <Banner
        tone="danger"
        title={visibilityError}
      />
    {/if}
    {#if collectionAccount}
      <DefaultVisibility
        {visibility}
        {savingVisibility}
        {saveVisibility}
      />
    {:else if visibility.profile_hidden}
      <p>Your profile is hidden. Selected sections will appear when you show it again.</p>
    {/if}
    {#if collectionAccount}
      <section>
        <div class="section-title">
          <h3>Collection pages</h3>
          <InspectPopover
            label="About collection visibility"
            openOnHover
          >
            {#snippet trigger()}<InfoIcon />{/snippet}
            <p>
              Checked pages appear on your profile. Hiding a page keeps shared links working. Set a
              run or replay to Private to revoke its link.
            </p>
            <p>
              Listing runs also requires Training totals, Public rankings and Anonymous community
              aggregates in Companion Sync.
            </p>
          </InspectPopover>
          <span>{collectionCount} of {collectionSections.length} selected</span>
        </div>
        <div class="options">
          {#each collectionSections as page (page.id)}
            {@render setting(page.visibility, page.label)}
          {/each}
        </div>
      </section>
    {/if}
    <section>
      <div class="section-title">
        <h3>Profile sections</h3>
        <InspectPopover
          label="About profile visibility"
          openOnHover
        >
          {#snippet trigger()}<InfoIcon />{/snippet}
          <p>
            Checked sections appear on your profile. One setting covers trophies, titles and
            missions. Changes save automatically.
          </p>
        </InspectPopover>
        <span>{profileCount} of {sections.length} selected</span>
      </div>
      <div class="options">
        {#each sections as [key, label] (key)}
          {@render setting(key, label)}
        {/each}
      </div>
    </section>
  </div>
  {#snippet actions()}
    {#if collectionAccount}
      <div class="links">
        <Button
          size="sm"
          variant="secondary"
          icon="enter"
          ariaLabel="Manage run sharing"
          href={'/profile/' + collectionAccount + '/runs'}
          disabled={savingVisibility}
          onclick={onclose}
        >
          Runs
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon="enter"
          ariaLabel="Manage replay sharing"
          href={'/profile/' + collectionAccount + '/replays'}
          disabled={savingVisibility}
          onclick={onclose}
        >
          Replays
        </Button>
      </div>
    {/if}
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
    gap: var(--space-4);
  }
  section:not(:first-child) {
    padding-top: var(--space-3);
    border-top: 1px solid var(--border-subtle);
  }
  .section-title,
  .links {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .links {
    margin-right: auto;
  }
  h3 {
    margin: 0;
    font-size: var(--font-md);
  }
  .section-title span {
    margin-left: auto;
    color: var(--color-text-muted);
    font-size: var(--font-xs);
    font-variant-numeric: tabular-nums;
  }
  .options {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    column-gap: var(--space-3);
    margin-top: var(--space-1);
    --touch-target: 36px;
  }
  .options :global(.checkbox) {
    gap: var(--space-2);
    grid-template-columns: 18px minmax(0, 1fr);
  }
  .options :global(.box) {
    width: 18px;
    height: 18px;
  }
  @media (max-width: 630px) {
    .options {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      --touch-target: 40px;
    }
  }
</style>
