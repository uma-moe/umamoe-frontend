<script lang="ts">
  import { onMount } from 'svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import { authRepository } from '@/services/auth/auth-repository';
  import { router } from '@/routes/router';
  import DefaultVisibility from '../profile/records/DefaultVisibility.svelte';
  import { profileRepository, type ProfileVisibility } from '../profile/profile-repository';

  let trainers = $state<{ value: string; label: string }[]>([]);
  let account = $state('');
  let visibility = $state<ProfileVisibility>();
  let error = $state('');
  let saving = $state(false);
  let active = true;

  async function saveVisibility(next: ProfileVisibility) {
    if (!visibility || saving) return;

    const confirmed = visibility;
    saving = true;
    visibility = next;
    error = '';
    try {
      visibility = await profileRepository.updateVisibility(account, next);
    } catch {
      visibility = confirmed;
      error = 'Could not save visibility. Your previous setting was restored.';
    } finally {
      saving = false;
    }
  }

  async function loadTrainers() {
    error = '';
    try {
      const accounts = await authRepository.linkedAccounts();
      if (!active) return;

      trainers = accounts
        .filter((item) => item.verification_status === 'verified')
        .map((item) => ({
          value: item.account_id,
          label: item.trainer_name || item.account_id
        }));
      const current = router.route.params.accountId;
      const selected = trainers.find((item) => item.value === current) ?? trainers[0];
      if (selected) await selectTrainer(selected.value);
    } catch {
      if (active) error = 'Could not load linked accounts.';
    }
  }

  async function selectTrainer(id: string) {
    account = id;
    visibility = undefined;
    error = '';
    try {
      const saved = await profileRepository.visibility(id);
      if (active && id === account) visibility = saved;
    } catch {
      if (active && id === account) error = 'Could not load visibility settings.';
    }
  }

  function retry() {
    if (account) return selectTrainer(account);

    return loadTrainers();
  }

  onMount(() => {
    void loadTrainers();
    return () => {
      active = false;
    };
  });
</script>

{#if account || error}
  <section aria-label="Collection sharing">
    {#if trainers.length > 1}
      <SelectField
        id="sharing-account"
        label="Trainer"
        value={account}
        options={trainers}
        disabled={saving}
        onchange={selectTrainer}
      />
    {/if}
    {#if error}
      <Banner
        tone="danger"
        title={error}
      />
    {/if}
    {#if visibility && account}
      <DefaultVisibility
        trainer={trainers.length === 1 ? trainers[0]?.label : undefined}
        {visibility}
        savingVisibility={saving}
        {saveVisibility}
      />
    {:else if error}
      <Button
        size="sm"
        onclick={retry}
      >
        Retry
      </Button>
    {:else}
      <p role="status">Loading visibility...</p>
    {/if}
  </section>
{/if}

<style>
  section {
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-4);
    padding-top: var(--space-4);
    border-top: 1px solid var(--border-subtle);
  }
</style>
