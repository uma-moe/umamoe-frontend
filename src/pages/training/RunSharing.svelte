<script lang="ts">
  import { onDestroy } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import RecordVisibility from '@/pages/profile/records/RecordVisibility.svelte';
  import ToastRegion, { type Toast } from '@/components/feedback/ToastRegion.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { copyText } from '@/lib/clipboard';
  import { companionRepository } from '@/pages/companion/companion-repository';
  import { profileRepository } from '@/pages/profile/profile-repository';
  import { sharedRunPath } from './run-links';
  import {
    canShareTurns,
    confirmedShare,
    shareSettings,
    type SavedRunShare,
    type ShareSettings,
    type ShareableRun
  } from './run-sharing';

  interface Props {
    run: ShareableRun;
    title?: string;
    updated: (result: SavedRunShare) => void;
  }

  type Prompt =
    | { kind: 'copy'; link: string }
    | { kind: 'create' | 'edit'; includeLog: boolean; showTrainer: boolean; error: string };

  let { run, title = 'training run', updated }: Props = $props();

  const uid = $props.id();
  let pending = $state(false);
  let prompt = $state<Prompt>();
  let notice = $state<Toast>();
  let active = true;
  const link = $derived(run.visibility !== 'private' ? runLink(run.run_id) : null);
  const label = $derived((link ? 'Copy link for ' : 'Share ') + title);

  function runLink(id: string) {
    return new URL(sharedRunPath(id), window.location.origin).href;
  }

  function notify(title: string, tone: Toast['tone'] = 'success', message?: string) {
    notice = { id: crypto.randomUUID(), title, tone, message };
  }

  async function listingWarning(accountId: string): Promise<string> {
    try {
      const [privacy, prefs] = await Promise.all([
        profileRepository.visibility(accountId),
        companionRepository.getPrefs(accountId)
      ]);

      if (privacy.profile_hidden)
        return 'Your hidden profile keeps this run out of public lists. The link still works.';
      if (
        privacy.hidden_sections.includes('leaderboards') ||
        privacy.hidden_sections.includes('companion_summary')
      ) {
        return 'Show Public rankings and Training totals in profile visibility to list this run. The link still works.';
      }

      if (privacy.hidden_sections.includes('runs')) {
        return 'Your Runs page is hidden. You can still share this run by link.';
      }

      if (!prefs.allow_anon_aggregates) {
        return 'Public lists require Anonymous community aggregates in Companion Sync. The link still works.';
      }

      return '';
    } catch {
      return 'Could not check your public listing settings. You can still share this run by link.';
    }
  }

  function options() {
    prompt = {
      kind: link ? 'edit' : 'create',
      includeLog: Boolean(link && canShareTurns(run) && run.share_scope === 'full_replay'),
      showTrainer: Boolean(link && !run.redact_trainer),
      error: ''
    };
  }

  async function copy(url: string) {
    const success = await copyText(url);
    if (!active) return;

    if (!success) {
      prompt = { kind: 'copy', link: url };
      return;
    }

    prompt = undefined;
    notify('Run link copied');
  }

  async function save(settings: ShareSettings) {
    if (pending) return;

    const current = prompt;
    pending = true;
    notice = undefined;
    try {
      const result = await companionRepository.updateRunShare(run.account_id, run.run_id, settings);
      if (!active) return;

      const saved = confirmedShare(run.run_id, settings, result);
      updated(saved);

      if (current?.kind === 'create' && saved.visibility !== 'private' && prompt === current) {
        await copy(runLink(run.run_id));
        return;
      }

      prompt = undefined;
      if (saved.visibility === 'private') {
        notify('Run is private');
      } else if (saved.visibility === 'unlisted') {
        notify('Run is unlisted');
      } else {
        const warning = await listingWarning(run.account_id);
        if (!active) return;

        if (warning) notify('Run is public', 'warning', warning);
        else if (saved.redact_trainer)
          notify('Run is public', 'success', 'Your trainer profile is hidden for this run.');
        else if (run.status !== 'completed')
          notify('Run is public', 'success', 'Completed runs can appear on your profile.');
        else if (saved.share_scope === 'summary_only')
          notify(
            'Run summary is public',
            'success',
            'Use Sharing options to change what you share.'
          );
        else notify('Run is public');
      }
    } catch {
      if (prompt && prompt.kind !== 'copy') {
        prompt.error = 'Could not save sharing settings. Check your connection and try again.';
      } else {
        notify('Could not confirm visibility. Refresh to check access.', 'danger');
      }
    } finally {
      pending = false;
    }
  }

  function change(visibility: ShareableRun['visibility']) {
    return save(
      shareSettings(run, {
        visibility,
        includeLog: run.visibility !== 'private' && run.share_scope === 'full_replay',
        showTrainer: undefined
      })
    );
  }

  function confirm() {
    if (!prompt || prompt.kind === 'copy') return;

    return save(
      shareSettings(run, {
        visibility: prompt.kind === 'create' ? 'unlisted' : run.visibility,
        includeLog: prompt.includeLog,
        showTrainer: prompt.showTrainer
      })
    );
  }

  onDestroy(() => {
    active = false;
  });
</script>

<RecordVisibility
  {title}
  visibility={run.visibility}
  {pending}
  {change}
  options={link ? options : undefined}
/>
<Button
  size="sm"
  variant="secondary"
  icon={link ? 'copy' : 'share'}
  ariaLabel={label}
  title={label}
  disabled={pending}
  onclick={() => (link ? copy(link) : options())}
/>

{#if notice}
  <ToastRegion
    toasts={[notice]}
    ondismiss={() => (notice = undefined)}
  />
{/if}
{#if prompt}
  <Dialog
    open
    compact
    maxWidth="420px"
    title={'Share ' + title}
    onclose={() => (prompt = undefined)}
  >
    {#if prompt.kind === 'copy'}
      <TextField
        id={uid + '-url'}
        label="Run link"
        readonly
        value={prompt.link}
      />
    {:else}
      <div class="sharing">
        {#if prompt.kind === 'create'}
          <p>
            Change visibility to unlisted so people with Companion access can open this run link. It
            stays out of public lists.
          </p>
        {:else if run.visibility === 'public'}
          <p>Public runs can appear on your profile when you show your trainer profile.</p>
        {/if}
        <Checkbox
          id={uid + '-trainer'}
          label="Show trainer profile"
          ariaLabel="Show trainer profile"
          description="Include your trainer ID and profile link."
          bind:checked={prompt.showTrainer}
          disabled={pending}
        />
        {#if canShareTurns(run)}
          <Checkbox
            id={uid + '-turns'}
            label="Include full turn history"
            ariaLabel="Include full turn history"
            description={'Share decisions and results for all ' + run.turn_count + ' turns.'}
            bind:checked={prompt.includeLog}
            disabled={pending}
          />
        {:else}
          <p>Summary only. This run has no shareable turn history.</p>
        {/if}
        {#if prompt.error}<p role="alert">{prompt.error}</p>{/if}
      </div>
    {/if}
    {#snippet actions()}
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        onclick={() => (prompt = undefined)}
      >
        {prompt?.kind === 'copy' ? 'Close' : 'Cancel'}
      </Button>
      {#if prompt?.kind === 'copy'}
        {@const url = prompt.link}
        <Button
          size="sm"
          icon="copy"
          onclick={() => copy(url)}
        >
          Copy link
        </Button>
      {:else}
        <Button
          size="sm"
          icon={prompt?.kind === 'create' ? 'share' : 'check'}
          loading={pending}
          onclick={confirm}
        >
          {prompt?.kind === 'create' ? 'Save and copy link' : 'Save changes'}
        </Button>
      {/if}
    {/snippet}
  </Dialog>
{/if}

<style>
  @import './run-sharing.css';
</style>
