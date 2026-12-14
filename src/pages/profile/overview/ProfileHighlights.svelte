<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import { formatProfileNumber as format } from '@/lib/profile/profile-display';
  import { loadProfileCatalog, type ProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
  import type { ProfileHighlights } from '../records/records-data';

  let { accountId, highlights }: { accountId: string; highlights: ProfileHighlights } = $props();
  let catalog = $state.raw<ProfileCatalog>();
  const cm = $derived(highlights.meetings[0]);
  const rounds = $derived(highlights.meetings.filter((r) => r.id === cm?.id));
  const final = $derived(rounds.find((r) => r.final != null)?.final);
  const league = $derived(highlights.leagues[0]);
  const award = $derived(highlights.awards[0]);
  const training = $derived(highlights.training);
  const runCount = $derived(
    training?.manual != null && training.independent != null
      ? training.manual + training.independent
      : null
  );
  const base = $derived('/profile/' + accountId);

  $effect(() => {
    if (!cm && !award) return;

    let active = true;
    loadProfileCatalog().then(
      (data) => {
        if (active) catalog = data;
      },
      (error) => {
        if (active) console.warn('Trainer catalog unavailable', error);
      }
    );

    return () => {
      active = false;
    };
  });
</script>

<section aria-label="Trainer highlights">
  {#if cm}
    <div>
      <Icon
        name="trophy"
        size={18}
      />
      <div class="text">
        <strong>{catalog?.meetings.get(cm.id)?.name ?? 'Champions Meeting #' + cm.id}</strong>
        <span>
          {rounds.reduce((sum, r) => sum + r.wins, 0)} wins / {rounds.reduce(
            (sum, r) => sum + r.losses,
            0
          )} losses{final ? ' / Final #' + final : ''}
        </span>
      </div>
      <Button
        href={base + '/cm'}
        size="sm"
        variant="ghost"
        ariaLabel="Open Results"
        icon="arrow-right"
      />
    </div>
  {/if}
  {#if league}
    <div>
      <Icon
        name="stadium"
        size={18}
      />
      <div class="text">
        <strong>League of Heroes #{league.id}</strong>
        <span>
          {format(league.score)} pts{league.rank ? ' / Rank #' + format(league.rank) : ''}
        </span>
      </div>
      <Button
        href={base + '/loh'}
        size="sm"
        variant="ghost"
        ariaLabel="Open League"
        icon="arrow-right"
      />
    </div>
  {/if}
  {#if award}
    {@const title = award.kind === 'title'}
    {@const entry = title ? catalog?.titles.get(award.id) : catalog?.trophies.get(award.id)}
    <div>
      <Icon
        name="star"
        size={18}
      />
      <div class="text">
        <strong>{entry?.name ?? 'Award #' + award.id}</strong>
        <span>{title ? 'Trainer title' : 'Race trophy'}</span>
      </div>
      <Button
        href={base + (title ? '/titles' : '/achievements')}
        size="sm"
        variant="ghost"
        ariaLabel="Open collection catalog"
        icon="arrow-right"
      />
    </div>
  {/if}
  {#if training}
    <div>
      {#if training.best}
        <RankBadge
          score={training.best}
          size="sm"
        />
      {:else}
        <Icon
          name="activity"
          size={18}
        />
      {/if}
      <div
        class="text"
        title={training.best != null ? 'Best manual score ' + format(training.best) : undefined}
      >
        <strong>
          {format(runCount)} runs / {format(training.sparks)} 3★ sparks
        </strong>
        <span>
          {format(training.manual)} manual / {format(training.independent)} independent
        </span>
      </div>
    </div>
  {/if}
</section>

<style>
  section {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(230px, 100%), 1fr));
    gap: var(--space-3) var(--space-6);
    border-bottom: 1px solid var(--border-primary);
    padding-bottom: var(--space-4);
  }
  @container (min-width:730px) and (max-width:1000px) {
    section:has(> div:nth-child(4)) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  section > div {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
  }
  .text {
    flex: 1;
    display: grid;
    min-width: 0;
    gap: 2px;
  }
  .text strong,
  .text span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .text span {
    font-size: var(--font-xs);
    color: var(--color-text-muted);
  }
  section :global(svg) {
    color: var(--color-accent);
    flex-shrink: 0;
  }
</style>
