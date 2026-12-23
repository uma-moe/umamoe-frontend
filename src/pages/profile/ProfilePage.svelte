<script lang="ts">
  import { recordsAccess } from '@/services/auth/auth-state';
  import LazyContent from '@/components/LazyContent.svelte';
  import { router } from '@/routes/router';
  import {
    formatProfileNumber as format,
    signedProfileGain as signed,
    profileGainColor
  } from '@/lib/profile/profile-display';
  import Button from '@/components/controls/Button.svelte';
  import Card from '@/components/cards/Card.svelte';
  import CircleCard from '@/components/cards/CircleCard.svelte';
  import DataTable from '@/components/data/DataTable.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Icon from '@/components/Icon.svelte';
  import StatTile from '@/components/game/StatTile.svelte';
  import ProfileShell from './ProfileShell.svelte';
  import ProfileHighlights from './overview/ProfileHighlights.svelte';
  import ProfileFanHistory from './overview/ProfileFanHistory.svelte';
  import ProfileFanActivity from './overview/ProfileFanActivity.svelte';
  import ProfileBorrow from './overview/ProfileBorrow.svelte';
  import ProfileTeamStadium from './overview/ProfileTeamStadium.svelte';
  import ProfileVeteransRoster from './veterans/ProfileVeteransRoster.svelte';
  import ContentAd from '@/layouts/ads/ContentAd.svelte';
  import { DEFAULT_PROFILE_SECTIONS, type ProfileSectionId } from './profile-layout';

  // A future preference editor can supply this order without changing the widgets.
  let { sectionOrder = DEFAULT_PROFILE_SECTIONS }: { sectionOrder?: readonly ProfileSectionId[] } =
    $props();

  const accountId = $derived(router.route.params.accountId || '');

  function month(value: number): string {
    return (
      ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
        value - 1
      ] ?? ''
    );
  }
</script>

<svelte:head>
  <title>Trainer {accountId} / uma.moe</title>
  <meta
    name="description"
    content={`Uma Musume trainer profile for ${accountId}.`}
  />
</svelte:head>

<ProfileShell
  {accountId}
  current="overview"
>
  {#snippet children(context)}
    {@const profile = context.profile}
    {#snippet visibilityControl(section: string)}
      {#if context.isOwner}
        {@const visible = !context.visibility.hidden_sections.includes(section)}
        <div class="section-actions">
          <Button
            variant={visible ? 'secondary' : 'danger'}
            size="sm"
            icon={visible ? 'eye' : 'eye-off'}
            disabled={!context.visibilityReady}
            ariaPressed={!visible}
            onclick={() => context.toggleSection(section)}
          >
            {visible ? 'Public' : 'Hidden'}
          </Button>
        </div>
      {/if}
    {/snippet}

    {@const highlights = $recordsAccess ? profile.highlights : undefined}
    {@const hasHighlights =
      highlights &&
      (highlights.meetings.length ||
        highlights.training ||
        highlights.awards.length ||
        highlights.leagues.length)}
    {#snippet fanActivity()}
      {@const showHistory = context.sectionVisible('fan_history')}
      {@const rolling = showHistory ? profile.fan_history.rolling : null}
      {@const hasChart = showHistory && profile.fan_history.monthly.length > 0}
      {#if hasChart || rolling || hasHighlights}
        <div class="activity-section">
          <div
            class="activity-row"
            class:with-gains={Boolean(rolling && hasChart)}
            class:with-highlights={Boolean(hasHighlights && hasChart)}
          >
            {#if hasHighlights && highlights}
              <ProfileHighlights
                canOpenRuns={context.isOwner ||
                  (context.visibilityReady && context.sectionVisible('runs'))}
                isOwner={context.isOwner}
                {accountId}
                {highlights}
              />
            {/if}
            {#if hasChart}
              {#key accountId}
                <ProfileFanActivity
                  {accountId}
                  monthly={profile.fan_history.monthly}
                >
                  {#snippet actions()}
                    {@render visibilityControl('fan_history')}
                  {/snippet}
                </ProfileFanActivity>
              {/key}
            {/if}
            {#if rolling}
              <section
                class="rolling-gains"
                aria-labelledby="rolling-gains-title"
              >
                <Card padding="sm">
                  <div class="fan-metrics">
                    <header class="section-heading">
                      <Icon
                        name="activity"
                        size={20}
                      />
                      <h2 id="rolling-gains-title">Rolling Gains</h2>
                      {#if !hasChart}
                        {@render visibilityControl('fan_history')}
                      {/if}
                    </header>
                    <div class="rolling-stack">
                      <StatTile
                        compact
                        label="3 days"
                        value={signed(rolling.gain_3d)}
                        valueColor={profileGainColor(rolling.gain_3d)}
                        detail={`Rank #${format(rolling.rank_3d)}`}
                      />
                      <StatTile
                        compact
                        label="7 days"
                        value={signed(rolling.gain_7d)}
                        valueColor={profileGainColor(rolling.gain_7d)}
                        detail={`Rank #${format(rolling.rank_7d)}`}
                      />
                      <StatTile
                        compact
                        label="30 days"
                        value={signed(rolling.gain_30d)}
                        valueColor={profileGainColor(rolling.gain_30d)}
                        detail={`Rank #${format(rolling.rank_30d)}`}
                      />
                    </div>
                  </div>
                </Card>
              </section>
            {/if}
          </div>
          {#if hasChart}
            {#key accountId}
              <ProfileFanHistory monthly={profile.fan_history.monthly} />
            {/key}
          {/if}
        </div>
      {/if}
    {/snippet}

    {#snippet allTime()}
      {#if context.sectionVisible('fan_history') && profile.fan_history.alltime}
        {@const all = profile.fan_history.alltime}
        <section aria-labelledby="all-time-title">
          <Card padding="sm">
            <header class="section-heading">
              <Icon
                name="trophy"
                size={20}
              />
              <h2 id="all-time-title">All-Time Stats</h2>
              {#if !profile.fan_history.rolling && !profile.fan_history.monthly.length}
                {@render visibilityControl('fan_history')}
              {/if}
            </header>
            <div class="all-time-grid">
              <StatTile
                compact
                padding="sm"
                label="Total fans"
                value={format(all.total_fans)}
                detail={`Rank #${format(all.rank_total_fans)}`}
              />
              <StatTile
                compact
                padding="sm"
                label="Total gain"
                value={signed(all.total_gain)}
                valueColor={profileGainColor(all.total_gain)}
                detail={`Rank #${format(all.rank_total_gain)}`}
              />
              <StatTile
                compact
                padding="sm"
                label="Active days"
                value={format(all.active_days)}
              />
              <StatTile
                compact
                padding="sm"
                label="Daily avg."
                value={format(all.avg_day)}
                detail={all.rank_avg_day == null ? undefined : `Rank #${format(all.rank_avg_day)}`}
              />
              <StatTile
                compact
                padding="sm"
                label="Weekly avg."
                value={format(all.avg_week)}
                detail={all.rank_avg_week == null
                  ? undefined
                  : `Rank #${format(all.rank_avg_week)}`}
              />
              <StatTile
                compact
                padding="sm"
                label="Monthly avg."
                value={format(all.avg_month)}
                detail={all.rank_avg_month == null
                  ? undefined
                  : `Rank #${format(all.rank_avg_month)}`}
              />
            </div>
          </Card>
        </section>
      {/if}
    {/snippet}

    {#snippet borrow()}
      {#if profile.inheritance && context.sectionVisible('inheritance')}
        <section
          class="inheritance"
          aria-labelledby="borrow-title"
        >
          <header class="section-heading">
            <Icon
              name="lineage"
              size={20}
            />
            <h2 id="borrow-title">Current borrow</h2>
            <span class="section-detail">Inheritance &amp; support card</span>
            {@render visibilityControl('inheritance')}
          </header>
          {#key accountId}
            <ProfileBorrow {profile} />
          {/key}
        </section>
      {/if}
    {/snippet}

    {#snippet currentCircle()}
      {#if profile.circle && context.sectionVisible('circle')}
        {@const circle = profile.circle}
        <section
          class="circle-section"
          aria-labelledby="current-circle-title"
        >
          <header class="section-heading">
            <Icon
              name="community"
              size={20}
            />
            <h2 id="current-circle-title">Current Circle</h2>
            {@render visibilityControl('circle')}
          </header>
          <CircleCard
            circle={{
              circleId: circle.circle_id,
              name: circle.name,
              members: circle.member_count,
              rank: circle.monthly_rank ?? undefined,
              monthlyFans: circle.monthly_point ?? undefined,
              liveFans: circle.live_points ?? undefined,
              liveRank: circle.live_rank ?? undefined,
              yesterdayRank: circle.yesterday_rank,
              yesterdayFans: circle.yesterday_points,
              clubRank: circle.club_rank,
              leaderName: circle.leader_name,
              joinStyle:
                circle.join_style === 1 || circle.join_style === 2 || circle.join_style === 3
                  ? circle.join_style
                  : undefined,
              policy: circle.policy,
              comment: circle.comment
            }}
          />
        </section>
      {/if}
    {/snippet}

    {#snippet circleHistory()}
      {#if profile.circle_history.length > 0 && context.sectionVisible('circle')}
        <section
          class="history-section"
          aria-labelledby="circle-history-title"
        >
          <header class="section-heading">
            <Icon
              name="timeline"
              size={18}
            />
            <h2 id="circle-history-title">Circle History</h2>
            {@render visibilityControl('circle')}
          </header>
          <div class="card-content">
            <DataTable
              caption="Circle History"
              columns={[
                { key: 'period', label: 'Period' },
                { key: 'circle', label: 'Circle' },
                { key: 'rank', label: 'Rank', numeric: true },
                { key: 'points', label: 'Points', numeric: true }
              ]}
              rows={profile.circle_history.map((row) => ({
                period: month(row.month) + ' ' + row.year,
                circle: row.circle_name,
                circleId: row.circle_id,
                rank: row.circle_rank == null ? '-' : '#' + format(row.circle_rank),
                points: format(row.circle_points)
              }))}
            >
              {#snippet cell(row, column)}
                {#if column.key === 'circle'}
                  <a href={'/circles/' + row.circleId}>
                    {row.circle}
                  </a>
                {:else}
                  {row[column.key]}
                {/if}
              {/snippet}
            </DataTable>
          </div>
        </section>
      {/if}
    {/snippet}

    {#snippet stadium()}
      {#if profile.team_stadium.length && context.sectionVisible('team_stadium')}
        <section
          class="stadium-section"
          aria-roledescription="carousel"
          aria-labelledby="profile-stadium-title"
        >
          <header class="section-heading">
            <Icon
              name="stadium"
              size={20}
            />
            <h2 id="profile-stadium-title">Team Trials</h2>
            {@render visibilityControl('team_stadium')}
          </header>
          <LazyContent height={240}>
            <ProfileTeamStadium
              {accountId}
              members={profile.team_stadium}
              characters={context.characters}
            />
          </LazyContent>
        </section>
      {/if}
    {/snippet}

    {#snippet veterans()}
      {#if context.sectionVisible('veterans')}
        <section
          class="profile-collection"
          aria-labelledby="veterans-title"
        >
          <header class="section-heading">
            <Icon
              name="veterans"
              size={20}
            />
            <h2 id="veterans-title">Veterans</h2>
            <span class="section-detail">{profile.veterans?.length ?? 0} in collection</span>
            <div class="collection-actions">
              {@render visibilityControl('veterans')}<Button
                href={'/veterans/' + accountId}
                variant="secondary"
                size="sm"
                icon="external"
              >
                Open browser
              </Button>
            </div>
          </header>
          <LazyContent height={480}>
            <ProfileVeteransRoster
              {accountId}
              {profile}
              characters={context.characters}
              isOwner={context.isOwner}
              compact
            />
          </LazyContent>
        </section>
      {/if}
    {/snippet}

    {@const sections = {
      fan_activity: fanActivity,
      all_time: allTime,
      inheritance: borrow,
      circle: currentCircle,
      circle_history: circleHistory,
      team_stadium: stadium,
      veterans
    }}
    <div class="content-container">
      {#each sectionOrder as section, index (section)}
        {@render sections[section]()}{#if index === 1}
          <ContentAd routeId="profile" />
        {/if}
      {/each}
      {#if !hasHighlights && !profile.fan_history.monthly.length && !profile.fan_history.rolling && !profile.circle && !profile.circle_history.length && !profile.fan_history.alltime && !profile.inheritance && !profile.support_card && !profile.team_stadium.length && !profile.veterans?.length}
        <EmptyState
          icon="user"
          title="No profile data yet"
          description="No data available for this trainer yet."
        />
      {/if}
    </div>
  {/snippet}
</ProfileShell>

<style>
  @import './overview/profile-overview.css';
</style>
