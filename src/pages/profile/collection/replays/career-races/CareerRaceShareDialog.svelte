<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import ToastRegion from '@/components/feedback/ToastRegion.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import type { CareerRaceSharing } from './career-race-sharing.svelte';
  import { isCareerRaceVisibility } from './career-races';

  let { sharing }: { sharing: CareerRaceSharing } = $props();

  const uid = $props.id();
  const prompt = $derived(sharing.prompt);
  const pending = $derived(Boolean(prompt && sharing.pending.has(prompt.setId)));

  const visibilityOptions = [
    { value: 'private', label: 'Private' },
    { value: 'unlisted', label: 'Unlisted' },
    { value: 'public', label: 'Public' }
  ];

  function selectVisibility(value: string) {
    if (!prompt || prompt.kind !== 'options' || !isCareerRaceVisibility(value)) return;
    sharing.prompt = {
      ...prompt,
      visibility: value,
      error: undefined
    };
  }

  function toggleTrainer(checked: boolean) {
    if (!prompt || prompt.kind !== 'options') return;
    sharing.prompt = {
      ...prompt,
      showTrainer: checked,
      error: undefined
    };
  }
</script>

<ToastRegion
  toasts={sharing.notice ? [sharing.notice] : []}
  ondismiss={() => (sharing.notice = undefined)}
/>

{#if prompt}
  <Dialog
    open
    compact
    maxWidth="420px"
    title={'Share ' + prompt.title}
    onclose={() => {
      if (!pending) sharing.prompt = undefined;
    }}
  >
    {#if prompt.kind === 'copy'}
      <TextField
        id={uid + '-url'}
        label="Career race link"
        readonly
        value={prompt.link}
      />
    {:else}
      <div class="career-races-dialog-body">
        <p>
          Visibility applies to every career race in this set. People with Companion access can open
          shared links when set to unlisted or public.
        </p>
        <SegmentedControl
          label="Career race set visibility"
          compact
          options={visibilityOptions}
          value={prompt.visibility}
          onchange={selectVisibility}
        />
        {#if prompt.visibility !== 'private'}
          <Checkbox
            id={uid + '-trainer'}
            label="Show trainer profile"
            ariaLabel="Show trainer profile"
            description="Include your trainer ID and trainer name on shared career race links."
            checked={prompt.showTrainer}
            disabled={pending}
            onchange={toggleTrainer}
          />
        {:else}
          <p>Private career race sets can only be opened by you.</p>
        {/if}
        {#if prompt.error}
          <p role="alert">{prompt.error}</p>
        {/if}
      </div>
    {/if}

    {#snippet actions()}
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        onclick={() => (sharing.prompt = undefined)}
      >
        {prompt.kind === 'copy' ? 'Close' : 'Cancel'}
      </Button>
      {#if prompt.kind === 'copy'}
        <Button
          size="sm"
          icon="copy"
          onclick={() => void sharing.copyLink(prompt.setId, prompt.title, prompt.link)}
        >
          Copy link
        </Button>
      {:else}
        <Button
          size="sm"
          icon={prompt.copyReplayId && prompt.visibility !== 'private' ? 'share' : 'check'}
          loading={pending}
          onclick={() => void sharing.savePrompt()}
        >
          {prompt.copyReplayId && prompt.visibility !== 'private'
            ? 'Save and copy link'
            : 'Save changes'}
        </Button>
      {/if}
    {/snippet}
  </Dialog>
{/if}

<style>
  @import './career-race-dialog.css';

  .career-races-dialog-body :global(.segments) {
    width: 100%;
  }

  .career-races-dialog-body :global(.segments button) {
    flex: 1 1 0;
  }
</style>
