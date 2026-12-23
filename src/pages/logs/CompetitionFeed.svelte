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
    type CupUpload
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
          <Button
            size="sm"
            variant="ghost"
            icon="refresh"
            title="Refresh uploads"
            ariaLabel="Refresh uploads"
            onclick={() => attempt++}
          />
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
          {#if cm}
            <Button
              size="sm"
              variant="ghost"
              icon="refresh"
              title="Refresh uploads"
              ariaLabel="Refresh uploads"
              onclick={() => attempt++}
            />
          {/if}
          {#if filtered}
            <Button
              variant="ghost"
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
          <div
            class="row heading table-heading"
            aria-hidden="true"
          >
            <span>Trainer</span>
            <span class="event-label">{cm ? 'Cup' : 'Event'}</span>
            <span class="runners">
              <span class="runner-label">Top runners</span>
              <span class="short-label">Runners</span>
            </span>
            <span class="numbers attempts">Races</span>
            <span class="numbers">{cm ? 'Cup WR' : 'Team WR'}</span>
            <span class="numbers">{cm ? 'CM score' : 'Points'}</span>
            <span class="date">Updated</span>
            <span></span>
          </div>
          {#each reports.slice(0, limit) as item, index ((item.account ?? 'anon-' + index) + '/' + item.event + '/' + item.date)}
            {@const title = eventName(item.event)}
            {@const team = lineup(item.cards)}
            {@const live = !item.finished && activePhase(current, item.event, item.region)}
            {@const course = cm ? courseLabel(meetings?.get(item.event)) : ''}
            {@const standing = item.kind === 'cm' ? cmStanding(item, scores.benchmarks) : null}
            <div class="row entry">
              <div class="trainer">
                <strong title={item.name}>{item.name}</strong>
                <small class="updated">{recordDate(item.date, 'short')}</small>
                <small
                  class="short-label"
                  class:live
                >
                  {cm ? title : 'LoH #' + item.event}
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
                {#if live && preview && !cm}
                  <small
                    class="live"
                    title={course || item.region}
                  >
                    In progress / {phaseLabel(kind, live.phase)}
                  </small>
                {:else if item.kind === 'cm'}
                  <small title={course}>
                    {[recordLabel(item.league), course].filter(Boolean).join(' / ')}
                  </small>
                {:else}
                  <small>
                    {[item.region, phaseLabel('loh', item.phase, item.step)]
                      .filter(Boolean)
                      .join(' / ')}
                  </small>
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
              <div class="numbers attempts">
                <strong>{item.record?.races ?? '-'}</strong>
                {#if item.kind === 'cm' && item.fullEntry && item.record}
                  <small>Full entry</small>
                {:else if cm && live}
                  <small class="live">In progress</small>
                {/if}
              </div>
              <div class="numbers rate">
                {#if item.kind === 'cm' && item.record && item.account}
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="chart"
                    title="Aggregated WR"
                    ariaLabel={'Aggregated WR / ' +
                      item.name +
                      ' / ' +
                      title +
                      ' / ' +
                      item.record.rate}
                    onclick={(click) => openAggregate(click.currentTarget, item)}
                  >
                    {item.record.rate}
                  </Button>
                {:else}
                  <strong>
                    <span class="sr-only">Win rate</span>
                    {item.record?.rate ?? '-'}
                  </strong>
                {/if}
                {#if item.record}
                  <small>{item.record.label}</small>
                {/if}
              </div>
              <div class="numbers standing">
                {#if item.kind === 'cm'}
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
                {:else}
                  <strong>
                    {item.score == null ? '-' : item.score.toLocaleString('en-US') + ' pts'}
                  </strong>
                  {#if item.rank}<small>Rank #{item.rank.toLocaleString('en-US')}</small>{/if}
                {/if}
              </div>
              <span class="date">{recordDate(item.date)}</span>
              {#if item.href}
                <Button
                  size="sm"
                  variant="secondary"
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
