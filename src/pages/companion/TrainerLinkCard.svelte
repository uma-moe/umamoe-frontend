<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import { answerTrainerLink, loadTrainerLinks, type TrainerLink } from './trainer-links';

  interface Props {
    /** A trainer the companion sees in the game that is not linked to this user. */
    unlinkedTrainerId: string | null;
    /** Only the question matters outside the settings. */
    showHints: boolean;
    onLinked: (accountId: string) => Promise<void> | void;
  }

  interface Hint {
    key: string;
    title: string;
    tone: 'info' | 'warning';
    text: string;
  }

  let { unlinkedTrainerId, showHints, onLinked }: Props = $props();

  const REFRESH_MS = 15_000;

  let trainers = $state<TrainerLink[]>([]);
  let busyTrainerId = $state<string | null>(null);
  let answerError = $state('');

  const isUnseen = $derived(
    unlinkedTrainerId !== null &&
      !trainers.some((trainer) => trainer.accountId === unlinkedTrainerId)
  );

  const questions = $derived(trainers.filter((trainer) => trainer.state === 'proven'));

  const hints = $derived.by(() => {
    const known = trainers.map(hintFor).filter((hint) => hint !== null);
    if (!isUnseen || unlinkedTrainerId === null) return known;

    return [...known, { key: unlinkedTrainerId, ...linkHint(`trainer ${unlinkedTrainerId}`) }];
  });

  const isWaiting = $derived(isUnseen || trainers.some((trainer) => trainer.state === 'watching'));

  async function refresh(): Promise<void> {
    if (document.hidden) return;

    try {
      trainers = await loadTrainerLinks();
    } catch {
      // The code in the profile comment still works, so a failed lookup needs no message.
    }
  }

  onMount(() => void refresh());

  $effect(() => {
    if (!isWaiting) return;

    const timer = setInterval(() => void refresh(), REFRESH_MS);

    return () => clearInterval(timer);
  });

  function label(trainer: TrainerLink): string {
    return trainer.trainerName
      ? `${trainer.trainerName} (${trainer.accountId})`
      : `trainer ${trainer.accountId}`;
  }

  function linkHint(name: string): Pick<Hint, 'title' | 'tone' | 'text'> {
    return {
      title: 'Link your trainer without a code',
      tone: 'info',
      text: `uma.moe checks ${name} when you log in to the game, and then asks here whether to link it. If nothing happens within a minute, restart the game or finish a career while Umapyon runs.`
    };
  }

  function hintFor(trainer: TrainerLink): Hint | null {
    const key = trainer.accountId;
    const name = label(trainer);

    switch (trainer.state) {
      case 'proven':
        return null;
      case 'watching':
        return { key, ...linkHint(name) };
      case 'taken':
        return {
          key,
          title: 'Trainer linked to another account',
          tone: 'warning',
          text: `Another uma.moe account has already linked ${name}. If this trainer is yours, link it with the code in your profile comment.`
        };
      case 'paused':
        return {
          key,
          title: 'Link your trainer with a code',
          tone: 'warning',
          text: `uma.moe could not match the careers of ${name}. Link this trainer with the code in your profile comment instead.`
        };
    }
  }

  async function answer(trainer: TrainerLink, link: boolean): Promise<void> {
    busyTrainerId = trainer.accountId;
    answerError = '';

    try {
      await answerTrainerLink(trainer.accountId, link);
      trainers = trainers.filter((other) => other.accountId !== trainer.accountId);
      if (link) await onLinked(trainer.accountId);
    } catch (reason: unknown) {
      answerError = reason instanceof Error ? reason.message : 'Could not save your answer.';
    } finally {
      busyTrainerId = null;
    }
  }
</script>

{#each questions as trainer (trainer.accountId)}
  <Banner
    title="Is this your trainer?"
    reportable={false}
  >
    <p>Umapyon saw you play as {label(trainer)}. Link this trainer to your uma.moe account?</p>
    <div class="answers">
      <Button
        variant="primary"
        size="sm"
        loading={busyTrainerId === trainer.accountId}
        onclick={() => void answer(trainer, true)}
      >
        Link trainer
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={busyTrainerId === trainer.accountId}
        onclick={() => void answer(trainer, false)}
      >
        No, do not ask again
      </Button>
    </div>
  </Banner>
{/each}

{#if showHints}
  {#each hints as hint (hint.key)}
    <Banner
      title={hint.title}
      tone={hint.tone}
      reportable={false}
    >
      <p>{hint.text}</p>
    </Banner>
  {/each}
{/if}

{#if answerError}
  <Banner
    title="Trainer not linked"
    tone="danger"
    reportable={false}
  >
    <p>{answerError}</p>
  </Banner>
{/if}

<style>
  p {
    margin: 0;
  }

  .answers {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
</style>
