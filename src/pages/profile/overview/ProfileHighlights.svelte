<script lang="ts">
  import type { Snippet } from 'svelte';
  import { globalTreeLink } from '@/lib/game-assets/art-trees';
  import { titleStar } from '../awards/title-art';
  import Card from '@/components/cards/Card.svelte';
  import Icon from '@/components/Icon.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import { formatProfileNumber as format } from '@/lib/profile/profile-display';
  import {
    courseLabel,
    loadProfileCatalog,
    type ProfileCatalog
  } from '@/lib/game-data/profile/profile-catalog';
  import { meetingRecord, teamRecord, type TeamRecord } from '../results/team-record';
  import { recordDate, type ProfileHighlights } from '../records/records-data';

  let {
    accountId,
    highlights,
    canOpenRuns,
    isOwner
  }: { accountId: string; highlights: ProfileHighlights; canOpenRuns: boolean; isOwner: boolean } =
    $props();
  let catalog = $state.raw<ProfileCatalog>();
  const heading = $derived(isOwner ? 'Your highlights' : 'Highlights');
  const cm = $derived(highlights.meetings[0]);
  const meetings = $derived(cm?.region === 'jp' ? catalog?.meetingsJp : catalog?.meetings);
  const latestMeeting = $derived(cm && meetings?.get(cm.id));
  const rounds = $derived(highlights.meetings.filter((r) => r.id === cm?.id));
  const cmRecord = $derived(meetingRecord(rounds).record);
  const league = $derived(highlights.leagues[0]);
  const lohRecord = $derived(teamRecord(league?.wins, league?.losses));
  const award = $derived(highlights.awards[0]);
  const awardEntry = $derived.by(() => {
    if (!award || !catalog) return;

    const entries = award.kind === 'title' ? catalog.titles : catalog.trophies;
    return entries.get(award.id);
  });
  const awardArt = $derived(
    award?.kind === 'title' ? titleStar : awardEntry?.art && globalTreeLink(awardEntry.art)
  );
  let failedArt = $state<string>();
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

{#snippet row(href: string | undefined, label: string, content: Snippet)}
  {#if href}
    <a
      {href}
      aria-label={label}
      title={label}
    >
      {@render content()}
      <Icon
        name="arrow-right"
        size={16}
      />
    </a>
  {:else}
    <div class="summary">{@render content()}</div>
  {/if}
{/snippet}

{#snippet result(record: TeamRecord | null)}
  {#if record}
    <div class="value">
      <strong>{record.rate} WR</strong>
      <span>{record.label}</span>
    </div>
  {:else}
    <span>No races recorded</span>
  {/if}
{/snippet}

<Card padding="sm">
  <section aria-label={heading}>
    <h2>{heading}</h2>
    <div class="entries">
      {#if cm}
        {@const name = latestMeeting?.name ?? 'CM #' + cm.id}
        {@const course = courseLabel(latestMeeting)}
        {#snippet meeting()}
          <div
            class="symbol"
            title="Champions Meeting"
          >
            <Icon
              name="trophy"
              size={20}
            />
          </div>
          <div class="text">
            <strong title={name}>{name}</strong>
            <span title={course || undefined}>{course || 'Champions Meeting'}</span>
          </div>
          {@render result(cmRecord)}
        {/snippet}
        {@render row(base + '/cm?event=' + cm.id, 'Open Results', meeting)}
      {/if}
      {#if league}
        {#snippet leagueSummary()}
          <div class="symbol">
            <Icon
              name="stadium"
              size={20}
            />
          </div>
          <div class="text">
            <strong>League of Heroes #{league.id}</strong>
            <span>
              {#if league.score != null}{format(league.score)} pts{/if}
              {#if league.rank != null}
                {league.score != null ? ' / ' : ''}Rank #{format(league.rank)}
              {/if}
            </span>
          </div>
          {@render result(lohRecord)}
        {/snippet}
        {@render row(base + '/loh?event=' + league.id, 'Open League', leagueSummary)}
      {/if}
      {#if award}
        {@const title = award.kind === 'title'}
        {@const kind = title ? 'Trainer title' : 'Race trophy'}
        {@const url = base + (title ? '/titles' : '/achievements')}
        {#snippet awardSummary()}
          <div class="symbol">
            {#if awardArt && failedArt !== awardArt}
              <img
                src={awardArt}
                width={title ? 21 : 28}
                height={title ? 21 : 28}
                alt=""
                onerror={() => (failedArt = awardArt)}
              />
            {:else}
              <Icon
                name={title ? 'star' : 'trophy'}
                size={18}
              />
            {/if}
          </div>
          <div class="text">
            <strong title={awardEntry?.name}>{awardEntry?.name ?? kind}</strong>
            {#if awardEntry}<span>{kind}</span>{/if}
          </div>
          <div class="value">
            {#if award.date}<span>{recordDate(award.date)}</span>{/if}
          </div>
        {/snippet}
        {@render row(
          url + (awardEntry ? '?q=' + encodeURIComponent(awardEntry.name) : ''),
          'Open collection catalog',
          awardSummary
        )}
      {/if}
      {#if training}
        {#snippet trainingSummary()}
          <div class="symbol">
            {#if training.best != null}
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
          </div>
          <div
            class="text"
            title={training.sparks != null ? format(training.sparks) + ' 3★ sparks' : undefined}
          >
            <strong>{runCount != null ? format(runCount) + ' runs' : 'Training'}</strong>
            <span>
              {format(training.manual)} manual / {format(training.independent)} independent
            </span>
          </div>
          <div class="value">
            {#if training.best != null}
              <strong>{format(training.best)}</strong>
              <span>Manual best</span>
            {/if}
          </div>
        {/snippet}
        {@render row(
          canOpenRuns ? base + '/runs' : undefined,
          isOwner ? 'Open training runs' : 'Open public training runs',
          trainingSummary
        )}
      {/if}
    </div>
  </section>
</Card>

<style>
  @import './profile-highlights.css';
</style>
