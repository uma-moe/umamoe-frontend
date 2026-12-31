<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { logout } from '@/services/auth/auth-state';
  import { clearAuthToken } from '@/services/auth/auth-token';
  import { deleteAccount, describeDeletionFailure } from './account-deletion';

  type DeletionStep = 'confirm' | 'deleting' | 'deleted' | 'session-ended';

  let dialogOpen = $state(false);
  let step = $state<DeletionStep>('confirm');
  let deleteError = $state('');

  function openConfirmation(): void {
    // An ended session keeps its explanation, because retrying cannot succeed.
    if (step === 'confirm') deleteError = '';
    dialogOpen = true;
  }

  async function confirmDeletion(): Promise<void> {
    if (step !== 'confirm') return;

    deleteError = '';
    step = 'deleting';
    try {
      await deleteAccount();
      step = 'deleted';
      // The dialog may have been closed while the request ran, and the result still has to be seen.
      dialogOpen = true;
    } catch (reason) {
      const failure = describeDeletionFailure(reason);
      deleteError = failure.message;
      step = failure.sessionEnded ? 'session-ended' : 'confirm';
    }
  }

  function signInAgain(): void {
    clearAuthToken();
    // A full load, like signing out, so the ended session's state does not linger.
    window.location.assign('/login');
  }

  function leaveWhenDeleted(): void {
    if (step === 'deleted') logout();
  }
</script>

<section class="settings-card">
  <header class="card-header">
    <Icon
      name="trash"
      size={20}
    />
    <h2>Delete Account</h2>
  </header>
  <div class="card-body delete-account-row">
    <p>
      Permanently deletes your login, linked game accounts, uploaded veterans, API keys, bookmarks,
      saved partners and synced Carat Planner plans.
    </p>
    <Button
      variant="danger"
      icon="trash"
      onclick={openConfirmation}
    >
      Delete account
    </Button>
  </div>
</section>

<Dialog
  bind:open={dialogOpen}
  title={step === 'deleted' ? 'Account deleted' : 'Delete your account?'}
  icon={step === 'deleted' ? 'check' : 'trash'}
  maxWidth="480px"
  onclose={leaveWhenDeleted}
>
  <div class="delete-account-details">
    {#if step === 'deleted'}
      <p>
        Your account and everything saved to it have been deleted. You are signed out on this
        device.
      </p>
    {:else}
      <p>This cannot be undone. Deleting your account removes:</p>
      <ul>
        <li>Your login and its connected Google and Discord sign-ins</li>
        <li>Linked game accounts and the veterans uploaded for them</li>
        <li>API keys and their usage history</li>
        <li>Bookmarks and saved partners</li>
        <li>Synced Carat Planner plans and their share links</li>
      </ul>
      <p>A profile you have hidden stays hidden.</p>
      {#if deleteError}
        <p
          class="error-msg"
          role="alert"
        >
          {deleteError}
        </p>
      {/if}
    {/if}
  </div>
  {#snippet actions()}
    {#if step === 'deleted'}
      <Button onclick={logout}>Done</Button>
    {:else}
      <Button
        variant="secondary"
        disabled={step === 'deleting'}
        onclick={() => (dialogOpen = false)}
      >
        Cancel
      </Button>
      {#if step === 'session-ended'}
        <Button onclick={signInAgain}>Sign in</Button>
      {:else}
        <Button
          variant="danger"
          icon="trash"
          loading={step === 'deleting'}
          onclick={confirmDeletion}
        >
          Delete account
        </Button>
      {/if}
    {/if}
  {/snippet}
</Dialog>
