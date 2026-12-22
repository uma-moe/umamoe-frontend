<script lang="ts">
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import {
    companionRepository,
    type TrainingRunDetail
  } from '@/pages/companion/companion-repository';
  import { profileRepository } from '@/pages/profile/profile-repository';

  let { run, updated }: { run: TrainingRunDetail; updated: () => void } = $props();
  let open = $state(false);
  let includeLog = $state(false);
  let pending = $state(false);
  let error = $state('');
  const published = $derived(run.visibility === 'public');
  const logAvailable = $derived(run.run_mode === 'manual' && run.has_turn_log);
  const title = $derived(published ? 'Make run private' : 'Publish run');

  function review() {
    error = '';
    includeLog = logAvailable && run.visibility === 'unlisted' && run.share_scope === 'full_replay';
    open = true;
  }

  async function save() {
    if (pending) return;
    pending = true;
    error = '';
    try {
      if (!published) {
        const [privacy, prefs] = await Promise.all([
          profileRepository.visibility(run.account_id),
          companionRepository.getPrefs(run.account_id)
        ]);
        const excluded = privacy.hidden_sections.some(
          (key) => key === 'leaderboards' || key === 'companion_summary'
        );
        if (privacy.profile_hidden || excluded || !prefs.allow_anon_aggregates) {
          error =
            'Rankings are disabled. Check profile visibility, training totals and anonymous statistics in Companion Sync.';
          return;
        }
      }

      await companionRepository.updateRunShare(run.account_id, run.run_id, {
        visibility: published ? 'private' : 'public',
        share_scope: includeLog ? 'full_replay' : 'summary_only',
        redact_trainer: published
      });
      open = false;
      updated();
    } catch {
      error = 'Could not change sharing. Check your connection and try again.';
    } finally {
      pending = false;
    }
  }
</script>

{#if published || (run.status === 'completed' && run.rank_score != null && run.rank_score > 0)}
  <Button
    size="sm"
    variant="secondary"
    icon={published ? 'lock' : 'share'}
    onclick={review}
  >
    {title}
  </Button>
{/if}
{#if open}
  <Dialog
    open
    {title}
    compact
    onclose={() => {
      if (!pending) open = false;
    }}
  >
    {#if published}
      <p>This removes the run from the rankings and disables its shared link.</p>
    {:else}
      <p>
        Anyone can see your trainer ID, profile, trainee, score, deck, parents, skills and sparks.
        Your highest rated public run appears under Best per trainer in Training Logs.
      </p>
      {#if run.visibility === 'unlisted'}<p>
          People with your existing link will also see these details.
        </p>{/if}
      {#if logAvailable}
        <Checkbox
          id="include-turn-log"
          label="Include full turn history"
          description="Share all recorded turns, decisions and training results."
          bind:checked={includeLog}
          disabled={pending}
        />
      {/if}
    {/if}
    {#if error}
      <Banner
        tone="danger"
        title={error}
      />
    {/if}
    {#snippet actions()}
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onclick={() => (open = false)}
      >
        Cancel
      </Button>
      <Button
        size="sm"
        loading={pending}
        onclick={save}
      >
        {published ? 'Make private' : 'Publish publicly'}
      </Button>
    {/snippet}
  </Dialog>
{/if}
