<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import { allowTrainer, isLinked, loadTrainerLinks, type TrainerLink } from './trainer-links';

  interface Props {
    /** A trainer that Umapyon sees in the game and that is not linked to this user. */
    unlinkedTrainerId: string | null;
    onLinked: (accountId: string) => Promise<void> | void;
    /** The next login report links the trainer. */
    onAllowed: () => void;
  }

  interface Hint {
    title: string;
    text: string;
    canAllow?: boolean;
  }

  let { unlinkedTrainerId, onLinked, onAllowed }: Props = $props();

  const REFRESH_MS = 15_000;

  let trainers = $state.raw<TrainerLink[]>([]);
  let isAllowing = $state(false);
  let allowError = $state('');

  const trainer = $derived(trainers.find((known) => known.accountId === unlinkedTrainerId));
  const hint = $derived(trainer ? hintFor(trainer) : null);

  async function refresh(): Promise<void> {
    if (document.hidden) return;

    try {
      trainers = await loadTrainerLinks();
    } catch {
      // The code in the profile comment still works, so a failed lookup needs no message.
      return;
    }

    const linked = trainers.find((known) => known.accountId === unlinkedTrainerId);
    if (linked && isLinked(linked)) await onLinked(linked.accountId);
  }

  $effect(() => {
    if (!unlinkedTrainerId) return;

    untrack(() => void refresh());
    const timer = setInterval(() => void refresh(), REFRESH_MS);

    return () => clearInterval(timer);
  });

  function hintFor({ accountId, trainerName, state }: TrainerLink): Hint | null {
    const name = trainerName ? `${trainerName} (${accountId})` : `trainer ${accountId}`;

    switch (state) {
      case 'linked':
      case 'locked':
        return null;
      case 'needs_career':
        return {
          title: 'Finish a career to link your trainer',
          text: `uma.moe already has data of ${name}, so it links this trainer after one career that you finish while Umapyon runs. Your uploads wait until then.`
        };
      case 'taken':
        return {
          title: 'Trainer linked to another account',
          text: `Another uma.moe account has already linked ${name}. If this trainer is yours, link it with the code in your profile comment.`
        };
      case 'paused':
        return {
          title: 'Link your trainer with a code',
          text: `uma.moe could not match the careers of ${name}. Link this trainer with the code in your profile comment instead.`
        };
      case 'refused':
        return {
          title: 'You removed this trainer',
          text: `Umapyon does not upload for ${name}, because you removed this trainer from your account.`,
          canAllow: true
        };
    }
  }

  async function allow(accountId: string): Promise<void> {
    isAllowing = true;
    allowError = '';
    try {
      await allowTrainer(accountId);
      onAllowed();
      await refresh();
    } catch (reason: unknown) {
      allowError = reason instanceof Error ? reason.message : 'Could not link this trainer again.';
    } finally {
      isAllowing = false;
    }
  }
</script>

{#if trainer && hint}
  <Banner
    title={hint.title}
    tone="warning"
    reportable={false}
  >
    <p>{hint.text}</p>
    {#if hint.canAllow}
      <div class="action">
        <Button
          variant="primary"
          size="sm"
          loading={isAllowing}
          onclick={() => void allow(trainer.accountId)}
        >
          Link again
        </Button>
      </div>
    {/if}
    {#if allowError}
      <p role="alert">{allowError}</p>
    {/if}
  </Banner>
{/if}

<style>
  p {
    margin: 0;
  }

  .action {
    margin-top: var(--space-2);
  }
</style>
