<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import AggregatedWinRate from '@/pages/profile/results/meetings/AggregatedWinRate.svelte';
  import CompetitionMethod from '@/pages/profile/results/CompetitionMethod.svelte';
  import { loadCmScores } from '@/pages/profile/results/cm-scores.svelte';
  import { cmStanding } from '@/pages/profile/results/cm-score';
  import { getParseTier } from '@/pages/training/training-analysis';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Icon from '@/components/Icon.svelte';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { ordinalPlace } from '@/lib/race/replay/race-display';
  import {
    loadProfileCatalog,
    courseLabel,
    type CompetitionRegion,
    type ProfileCatalog
  } from '@/lib/game-data/profile/profile-catalog';
  import {
    activeCompetitions,
    activePhase,
    competitionTime,
    phaseLabel
  } from '@/pages/profile/results/competition-progress';
  import { recordDate, recordLabel } from '@/pages/profile/records/records-data';
  import {
    fetchEvents,
    fetchReports,
    reportPageSize,
    type Competition,
    type CupUpload,
    type LeagueUpload
  } from './competition';

  let { kind, preview = false }: { kind: Competition; preview?: boolean } = $props();

  const search = new URLSearchParams(location.search);
  let region = $state<CompetitionRegion>(search.get('region') === 'jp' ? 'jp' : 'global');
  const eventId = search.get('event') ?? '';
  let event = $state(/^[1-9]\d{0,8}$/.test(eventId) ? eventId : '');
  const initialTrainer = (search.get('trainer') ?? '').slice(0, 80);
  let trainer = $state(initialTrainer);
  let query = $state(initialTrainer.trim());
  let offset = $state(0);
  let attempt = $state(0);
  let catalog = $state.raw<ProfileCatalog>();
  let characters = $state.raw<ReadonlyMap<number, CharacterData>>();
  let catalogFailed = $state(false);
  let events = $state.raw<number[]>([]);
  let eventsFailed = $state(false);
  let aggregate = $state.raw<CupUpload>();
  let request = $state<ReturnType<typeof fetchReports>>();
  const cm = $derived(kind === 'cm');
  const label = $derived(cm ? 'Champions Meeting' : 'League of Heroes');
  const limit = $derived(preview ? 3 : reportPageSize);
  const scores = loadCmScores(() => cm);
  const filtered = $derived(Boolean(event || query));
  const server = $derived(cm ? region : undefined);
  const meetings = $derived(region === 'jp' ? catalog?.meetingsJp : catalog?.meetings);
  const calendar = $derived(
    (catalog?.competitions ?? []).filter(
      (row) => row.kind === kind && (!cm || row.region === region)
    )
  );
  const current = $derived(activeCompetitions(calendar, kind, $competitionTime));
  const eventIds = $derived([...new Set([...current.map((row) => row.id), ...events])]);
  const options = $derived([
    { label: cm ? 'All cups' : 'All events', value: '' },
    ...eventIds.map((id) => ({ label: eventName(id), value: String(id) }))
  ]);

  function lineup(cards: number[]) {
    return cards
      .map((card) => {
        const uma = characters?.get(card);
        return uma ? [uma.name, uma.subtitle].filter(Boolean).join(' / ') : 'Uma #' + card;
      })
      .join(', ');
  }

  function eventName(id: number) {
    if (!cm) return 'League of Heroes #' + id;
    return meetings?.get(id)?.name ?? 'CM #' + id;
  }

  function leagueStage(item: LeagueUpload) {
    if (item.finalRank != null) return 'Extra stage / ' + ordinalPlace(item.finalRank);
    if (item.finalist) return 'Extra stage finalist';

    return phaseLabel('loh', item.phase, item.step);
  }

  function selectRegion(value: string) {
    if (value !== 'global' && value !== 'jp') return;
    if (value === region) return;

    region = value;
    event = '';
    events = [];
    resetPage();
  }

  function selectEvent(id: number) {
    event = event === String(id) ? '' : String(id);
    resetPage();
  }

  function resetPage() {
    offset = 0;
  }

  function openAggregate(trigger: EventTarget | null, upload: CupUpload) {
    if (trigger instanceof HTMLButtonElement) trigger.focus({ preventScroll: true });

    aggregate = upload;
  }

  function clear() {
    event = '';
    trainer = '';
    query = '';
    resetPage();
  }

  $effect(() => {
    attempt;
    let active = true;
    loadCharacters().then(
      (data) => {
        if (active) characters = data;
      },
      () => {
        if (active) characters = undefined;
      }
    );

    return () => {
      active = false;
    };
  });

  $effect(() => {
    attempt;
    let active = true;
    catalogFailed = false;
    loadProfileCatalog().then(
      (data) => {
        if (active) catalog = data;
      },
      () => {
        if (active) catalogFailed = true;
      }
    );
    return () => {
      active = false;
    };
  });

  $effect(() => {
    if (preview) return;
    attempt;
    const controller = new AbortController();
    eventsFailed = false;
    fetchEvents(kind, controller.signal, server).then(
      (ids) => {
        if (!controller.signal.aborted) events = ids;
      },
      () => {
        if (!controller.signal.aborted) eventsFailed = true;
      }
    );
    return () => controller.abort();
  });

  $effect(() => {
    const next = trainer.trim();
    if (next === query) return;
    const timer = setTimeout(() => {
      query = next;
      resetPage();
    }, 240);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    attempt;
    const controller = new AbortController();
    const filters = {
      kind,
      region: server,
      offset,
      limit: preview ? limit : limit + 1,
      event: !preview && event ? event : undefined,
      trainer: !preview && query ? query : undefined
    };
    request = fetchReports(filters, controller.signal);
    if (!preview) {
      const params = new URLSearchParams();
      if (filters.event) params.set('event', filters.event);
      if (server === 'jp') params.set('region', server);
      if (filters.trainer) params.set('trainer', filters.trainer);
      history.replaceState(history.state, '', '/logs/' + kind + (params.size ? '?' + params : ''));
    }

    return () => controller.abort();
  });
</script>

<Card padding="sm">
  <section
    class="parse-colors"
    class:league={!cm}
    aria-label={label + ' uploads'}
  >
    <header class:preview>
      <div class="title">
        <h2>
          <Icon
            name={cm ? 'trophy' : 'stadium'}
            size={18}
          />{label}
        </h2>
        <CompetitionMethod scores={cm ? scores : undefined} />
      </div>
      {#if !preview || current.length}
        <Button
          size="sm"
          icon="activity"
          variant="secondary"
          href={'/logs/' + kind + '/current'}
          ariaLabel={'My event / ' + label}
        >
          My event
        </Button>
      {/if}
      {#if current.length && !preview && !cm}
        <div class="current">
          <strong>In progress</strong>
          {#each current as stage}
            <Button
              size="sm"
              variant="secondary"
              ariaPressed={event === String(stage.id)}
              onclick={() => selectEvent(stage.id)}
            >
              LoH #{stage.id} / {stage.region.toUpperCase()} / {phaseLabel(kind, stage.phase)}
            </Button>
          {/each}
        </div>
      {/if}
      {#if cm}
        <div class="server">
          <SegmentedControl
            compact
            label="Region"
            options={[
              { label: 'Global', value: 'global' },
              { label: 'JP', value: 'jp' }
            ]}
            value={region}
            onchange={selectRegion}
          />
        </div>
      {/if}
      {#if preview}
        <Button
          variant="secondary"
          size="sm"
          href={'/logs/' + kind + (server === 'jp' ? '?region=jp' : '')}
          ariaLabel={'Browse ' + label}
        >
          Browse <Icon
            name="arrow-right"
            size={14}
          />
        </Button>
      {:else}
        <div class="filters">
          <SelectField
            id="log-event"
            label={cm ? 'Cup' : 'Event'}
            hideLabel
            {options}
            disabled={!eventIds.length}
            bind:value={event}
            onchange={resetPage}
          />
          <TextField
            id="competition-trainer"
            label="Trainer"
            type="search"
            hideLabel
            prefixIcon="search"
            placeholder="Trainer"
            maxlength={80}
            bind:value={trainer}
          />
          <Button
            size="sm"
            variant="toolbar"
            icon="refresh"
            title="Refresh uploads"
            ariaLabel="Refresh uploads"
            onclick={() => attempt++}
          />
          {#if filtered}
            <Button
              variant="toolbar"
              size="sm"
              icon="close"
              onclick={clear}
              ariaLabel="Clear filters"
              title="Clear filters"
            />
          {/if}
        </div>
      {/if}
    </header>
    {#if catalogFailed || eventsFailed}
      <div class="notice">
        {eventsFailed ? 'Event list unavailable' : 'Event calendar unavailable'}
        <Button
          variant="secondary"
          size="sm"
          onclick={() => attempt++}
        >
          Retry
        </Button>
      </div>
    {/if}
    {#if request}
      {#await request}
        <Spinner
          centered
          label="Loading reports"
        />
      {:then reports}
        {#if reports.length}
          {@const uploads = reports.slice(0, limit)}
          {@const showRecord = cm || uploads.some((item) => item.record)}
          <div
            class="row heading table-heading"
            class:points-only={!showRecord}
            aria-hidden="true"
          >
            <span>Trainer</span>
            <span class="event-label">{cm ? 'Cup' : 'Event'}</span>
            <span class="runners">
              <span class="runner-label">Top runners</span>
              <span class="short-label">Runners</span>
            </span>
            {#if !cm}
              <span class="numbers">Points</span>
            {/if}
            {#if showRecord}
              <span class="numbers attempts">Races</span>
              <span class="numbers">{cm ? 'Cup WR' : 'Team WR'}</span>
            {/if}
            {#if cm}
              <span class="numbers">CM score</span>
            {/if}
            <span class="date">Updated</span>
            <span></span>
          </div>
          {#each uploads as item, index ((item.account ?? 'anon-' + index) + '/' + item.event + '/' + item.date)}
            {@const title = eventName(item.event)}
            {@const team = lineup(item.cards)}
            {@const live = !item.finished && activePhase(current, item.event, item.region)}
            {@const course = cm ? courseLabel(meetings?.get(item.event)) : ''}
            {@const standing = item.kind === 'cm' ? cmStanding(item, scores.benchmarks) : null}
            <div
              class="row entry"
              class:points-only={!showRecord}
            >
              <div class="trainer">
                <strong title={item.name}>{item.name}</strong>
                <small class="updated">{recordDate(item.date, 'short')}</small>
                <small
                  class="short-label"
                  class:live
                >
                  {#if item.kind === 'loh'}
                    LoH #{item.event}
                    {#if item.finalRank != null}
                      / Extra {ordinalPlace(item.finalRank)}
                    {/if}
                  {:else}
                    {title}
                  {/if}
                </small>
              </div>
              <div class="event">
                <strong
                  {title}
                  class:live
                >
                  <span class:league-full={!cm}>{title}</span>
                  {#if !cm}
                    <span class="league-short">LoH #{item.event}</span>
                  {/if}
                </strong>
                {#if item.kind === 'cm'}
                  <small title={course}>
                    {[recordLabel(item.league), course].filter(Boolean).join(' / ')}
                  </small>
                {:else}
                  {@const stage = leagueStage(item) || (live && phaseLabel('loh', live.phase))}
                  {@const details = [item.region, stage].filter(Boolean).join(' / ')}
                  {#if details}
                    <small
                      class:live
                      title={details}
                    >
                      <span class="league-full">{details}</span>
                      <span class="league-short">
                        {#if item.finalRank != null}
                          Extra {ordinalPlace(item.finalRank)}
                        {:else if item.finalist}
                          Finalist
                        {:else}
                          {stage || item.region}
                        {/if}
                      </span>
                    </small>
                  {/if}
                {/if}
              </div>
              <div
                class="runners"
                role="group"
                aria-label={team ? 'Top runners, ' + team : 'No runners recorded'}
              >
                {#each item.cards as card}
                  <Artwork
                    src={umaPortrait(card)}
                    alt=""
                    shape="circle"
                    size="sm"
                  />
                {:else}
                  <span>-</span>
                {/each}
              </div>
              {#if item.kind === 'loh'}
                <div class="numbers standing">
                  <strong class="points">
                    {item.score == null ? '-' : item.score.toLocaleString('en-US') + ' pts'}
                  </strong>
                  {#if item.rank != null}
                    <small>Rank #{item.rank.toLocaleString('en-US')}</small>
                  {/if}
                </div>
              {/if}
              {#if showRecord}
                <div class="numbers attempts">
                  <strong>{item.record?.races ?? '-'}</strong>
                  {#if item.kind === 'cm' && item.fullEntry && item.record}
                    <small>Full entry</small>
                  {:else if cm && live}
                    <small class="live">In progress</small>
                  {/if}
                </div>
                {#if item.kind === 'cm' && item.record && item.account}
                  <button
                    type="button"
                    class="numbers rate"
                    title="View aggregated win rate"
                    aria-haspopup="dialog"
                    aria-label={[
                      'Aggregated WR',
                      item.name,
                      title,
                      item.record.rate,
                      item.record.label
                    ].join(' / ')}
                    onclick={(click) => openAggregate(click.currentTarget, item)}
                  >
                    <strong>{item.record.rate}</strong>
                    <small>{item.record.label}</small>
                  </button>
                {:else}
                  <div class="numbers rate">
                    <strong>
                      <span class="sr-only">Win rate</span>
                      {item.record?.rate ?? '-'}
                    </strong>
                    {#if item.record}
                      <small>{item.record.label}</small>
                    {/if}
                  </div>
                {/if}
              {/if}
              {#if item.kind === 'cm'}
                <div class="numbers standing">
                  {#if standing}
                    <strong
                      class="parse"
                      style:color={getParseTier(standing.rank).color}
                    >
                      P{standing.rank}
                    </strong>
                    {#if standing.provisional}
                      <small class="provisional">Provisional</small>
                    {:else if standing.trainers}
                      <small>{standing.trainers.toLocaleString('en-US')} trainers</small>
                    {/if}
                  {:else}
                    <strong>-</strong>
                    {#if scores.status === 'error'}<small>Offline</small>{/if}
                  {/if}
                </div>
              {/if}
              <span class="date">{recordDate(item.date)}</span>
              {#if item.href}
                <Button
                  size="sm"
                  variant="row-accent"
                  icon="enter"
                  href={item.href}
                  ariaLabel={'Open ' + item.name + ' / ' + title}
                  title={team ? 'Open results / ' + team : 'Open results'}
                />
              {:else}
                <span></span>
              {/if}
            </div>
          {/each}
        {:else}
          <div class="notice">
            {#if !query && current.some((stage) => String(stage.id) === event)}
              No uploads for this event yet.
            {:else}
              {filtered && !preview ? 'No matching reports.' : 'No community reports yet.'}
            {/if}
            {#if filtered && !preview}
              <Button
                size="sm"
                variant="secondary"
                onclick={clear}
              >
                Clear filters
              </Button>
            {/if}
          </div>
        {/if}
        {#if !preview && (offset || reports.length > limit)}
          <div class="pager">
            <Button
              size="sm"
              variant="secondary"
              disabled={!offset}
              onclick={() => (offset -= limit)}
            >
              Previous
            </Button>
            Page {offset / limit + 1}
            <Button
              size="sm"
              variant="secondary"
              disabled={reports.length <= limit}
              onclick={() => (offset += limit)}
            >
              Next
            </Button>
          </div>
        {/if}
      {:catch}
        <div class="notice">
          Could not load reports. <Button
            variant="secondary"
            size="sm"
            icon="refresh"
            onclick={() => attempt++}
          >
            Retry
          </Button>
        </div>
      {/await}
    {/if}
  </section>
</Card>

{#if aggregate && aggregate.account}
  <AggregatedWinRate
    {characters}
    teamName={aggregate.name}
    title={aggregate.name + ' / ' + eventName(aggregate.event)}
    event={aggregate.event}
    record={aggregate.record}
    phase={aggregate.finished
      ? undefined
      : activePhase(current, aggregate.event, aggregate.region)?.phase}
    account={aggregate.account}
    onclose={() => (aggregate = undefined)}
  />
{/if}

<style>
  @import '../training/report/parse-colors.css';
  @import './competition-feed.css';
  @import '@/components/data/table-heading.css';
</style>
