<script lang="ts">
  import Spinner from '@/components/feedback/Spinner.svelte';
  import AppPage from '@/layouts/AppPage.svelte';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import Icon from '@/components/Icon.svelte';
  import type { TabItem } from '@/components/navigation/Tabs.svelte';
  import CmOverview from './champions-meeting/CmOverview.svelte';
  import CmIntroduction from './champions-meeting/CmIntroduction.svelte';
  import CmDatasetSummary from './champions-meeting/CmDatasetSummary.svelte';
  import CmStrategy from './champions-meeting/strategy/CmStrategy.svelte';
  import CmUma from './champions-meeting/uma/CmUma.svelte';
  import CmArchetypes from './champions-meeting/archetypes/CmArchetypes.svelte';
  import CmSkills from './champions-meeting/skills/CmSkills.svelte';
  import CmSupportCards from './champions-meeting/support-cards/CmSupportCards.svelte';
  import type { Summary, Snapshot, Requirement } from './hakuraku-types';
  import {
    loadCmManifest,
    loadCmSummary,
    styleColors,
    accessibleColors
  } from './champions-meeting/cm-data';
  import { queryText } from './hakuraku-query';

  const params = new URLSearchParams(location.search);
  const allowed = [
    'introduction',
    'strategy',
    'character',
    'archetypes',
    'skills',
    'support-cards'
  ];
  const legacyView = params.get('view');
  const legacyTabs: Record<string, string> = {
    umas: 'character',
    skills: 'skills',
    teams: 'archetypes',
    // The Lobby Builder became the race simulator; captured teams are where rooms start now.
    lobby: 'archetypes'
  };

  const legacyTab = legacyTabs[legacyView ?? ''] ?? 'strategy';
  const requestedTab = params.get('tab') ?? '';
  const initialTab =
    requestedTab === 'explore' ? legacyTab : (legacyTabs[requestedTab] ?? requestedTab);

  let tab = $state(allowed.includes(initialTab) ? initialTab : 'introduction');
  let snapshotId = $state(params.get('snapshot') ?? ''),
    snapshots = $state<Snapshot[]>([]),
    data = $state<Summary>(),
    error = $state(''),
    manifestError = $state(''),
    attempt = $state(0),
    colorblind = $state(false),
    query = $state(params.get('q') ?? ''),
    detailsParam = $state(params.get('details') ?? '');

  let scope = $state(params.get('style') ?? 'all'),
    supportType = $state(params.get('type') ?? 'all'),
    supportLowUse = $state(params.get('lowUse') === 'shown'),
    selectedUma = $state(''),
    umaView = $state(legacyView === 'umas' ? 'field' : 'overview');

  let visited = $state<string[]>([]);

  $effect(() => {
    if (!visited.includes(tab)) visited = [...visited, tab];
  });

  const snapshot = $derived(snapshots.find((s) => s.snapshotId === snapshotId));

  $effect(() => {
    if (snapshot && !snapshot.skillAnalysis && tab === 'skills') tab = 'strategy';
    if (snapshot && !snapshot.supportCardUsage && tab === 'support-cards') tab = 'strategy';
  });

  const colors = $derived(colorblind ? accessibleColors : styleColors);
  const tabs: TabItem[] = $derived([
    { id: 'introduction', label: 'Overview', icon: 'info' },
    { id: 'strategy', label: 'Strategy', icon: 'chart' },
    { id: 'character', label: 'Umas', icon: 'users' },
    ...(snapshot?.skillAnalysis ? [{ id: 'skills', label: 'Skills', icon: 'star' as const }] : []),
    ...(snapshot?.supportCardUsage
      ? [{ id: 'support-cards', label: 'Support Cards', icon: 'cards' as const }]
      : []),
    { id: 'archetypes', label: 'Archetypes', icon: 'grid' }
  ]);

  $effect(() => {
    attempt;
    manifestError = '';
    const controller = new AbortController();
    loadCmManifest()
      .then((value) => {
        if (!controller.signal.aborted) {
          if (!Array.isArray(value.snapshots) || !value.snapshots.length)
            throw new Error('No published snapshots are available.');
          snapshots = value.snapshots;
          if (!value.snapshots.some((s) => s.snapshotId === snapshotId))
            snapshotId = value.snapshots[0]!.snapshotId;
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) manifestError = e.message;
      });

    return () => controller.abort();
  });

  $effect(() => {
    const id = snapshot?.snapshotId;
    attempt;
    data = undefined;
    error = '';
    visited = [];
    if (!id) return;
    const controller = new AbortController();
    loadCmSummary(id)
      .then((value) => {
        if (!controller.signal.aborted) data = value;
      })
      .catch((e) => {
        if (!controller.signal.aborted) error = e.message;
      });

    return () => controller.abort();
  });

  $effect(() => {
    const url = new URL(location.href);
    url.searchParams.set('tab', tab);
    url.searchParams.delete('step');
    url.searchParams.delete('view');
    if (snapshotId) url.searchParams.set('snapshot', snapshotId);
    if (scope !== 'all') url.searchParams.set('style', scope);
    else url.searchParams.delete('style');
    if (query) url.searchParams.set('q', query);
    else url.searchParams.delete('q');
    if (detailsParam) url.searchParams.set('details', detailsParam);
    else url.searchParams.delete('details');
    if (tab === 'support-cards' && supportType !== 'all') url.searchParams.set('type', supportType);
    else url.searchParams.delete('type');
    if (tab === 'support-cards' && supportLowUse) url.searchParams.set('lowUse', 'shown');
    else url.searchParams.delete('lowUse');
    if (tab !== 'archetypes') url.searchParams.delete('team');
    history.replaceState(history.state, '', url);
  });

  function findTeams(slots: Requirement[]) {
    if (data) {
      query = queryText(slots, data.cards);
      detailsParam = '';
      tab = 'archetypes';
    }
  }
</script>

<svelte:head>
  <title>CM Data · uma.moe</title>
  <meta
    name="description"
    content="Hakuraku Champions Meeting datasets, strategy and Uma analysis, and captured teams you can race in uma.moe."
  />
</svelte:head>
<AppPage
  routeId="cm-data"
  title="CM Data"
  description="Champions Meeting statistics from Hakuraku."
  width="wide"
  compactHeading
>
  {#snippet actions()}
    {#if snapshot}
      <!-- The display options share the dataset's row, leaving the views their own full-width row. -->
      <div class="header-controls">
        <div class="dataset-picker">
          <SelectField
            id="cm-snapshot"
            label="Dataset"
            hideLabel
            options={snapshots.map((s) => ({ value: s.snapshotId, label: s.label }))}
            bind:value={snapshotId}
          />
        </div>
        <div class="display-settings">
          <InspectPopover
            label="Display options"
            align="end"
          >
            {#snippet trigger()}
              <span class="display-trigger">
                <Icon
                  name="tune"
                  size={15}
                />
                <span class="display-label">Display</span>
              </span>
            {/snippet}
            <Checkbox
              id="cm-palette"
              label="Colorblind palette"
              bind:checked={colorblind}
            />
            <p>Changes running-style colours throughout the analysis.</p>
          </InspectPopover>
        </div>
      </div>
    {/if}
  {/snippet}
  <div class="cm-workspace">
    {#if snapshot}
      <CmDatasetSummary {snapshot} />
    {/if}
    {#if manifestError || error}
      <div
        class="message"
        role="alert"
      >
        <p>{manifestError || error}</p>
        <Button
          variant="secondary"
          onclick={() => attempt++}
        >
          Retry data
        </Button>
      </div>
    {/if}
    {#if !snapshots.length && !manifestError}
      <Spinner
        size={48}
        centered
        minHeight="clamp(320px, 60dvh, 700px)"
        label="Loading CM datasets…"
      />
    {/if}
    {#if snapshot && (data || tab === 'skills' || tab === 'support-cards')}
      <div class="navigation">
        <Tabs
          compact
          items={tabs}
          bind:value={tab}
          label="Champions Meeting views"
          controls="cm-panel"
          variant="pills"
        />
      </div>
      <div
        id="cm-panel"
        class="stack"
        role="tabpanel"
        aria-label={tabs.find((t) => t.id === tab)?.label}
      >
        {#if data && tab === 'introduction'}
          <CmOverview
            {data}
            {colors}
            onstyle={(value) => {
              scope = value;
              tab = 'strategy';
            }}
            onuma={(key) => {
              selectedUma = key;
              umaView = 'overview';
              tab = 'character';
            }}
            onteams={findTeams}
            onview={(value) => (tab = value)}
          />
          <CmIntroduction onbrowse={() => (tab = 'archetypes')} />
        {/if}
        {#if data && visited.includes('strategy')}
          <div hidden={tab !== 'strategy'}>
            <CmStrategy
              {data}
              {colors}
              {scope}
              onstyle={(value) => (scope = value)}
              onteams={findTeams}
            />
          </div>
        {/if}
        {#if data && visited.includes('character')}
          <div hidden={tab !== 'character'}>
            <CmUma
              {data}
              {colors}
              {colorblind}
              bind:selected={selectedUma}
              bind:view={umaView}
              onteams={findTeams}
            />
          </div>
        {/if}
        {#if visited.includes('skills') && snapshot.skillAnalysis}
          <div hidden={tab !== 'skills'}>
            <CmSkills
              {snapshot}
              {colors}
            />
          </div>
        {/if}
        {#if visited.includes('support-cards') && snapshot.supportCardUsage}
          <div hidden={tab !== 'support-cards'}>
            <CmSupportCards
              {snapshot}
              active={tab === 'support-cards'}
              bind:style={scope}
              bind:type={supportType}
              bind:showLowUse={supportLowUse}
            />
          </div>
        {/if}
        {#if data && visited.includes('archetypes')}
          <div hidden={tab !== 'archetypes'}>
            <CmArchetypes
              {data}
              {colors}
              {snapshot}
              bind:query
              bind:detailsParam
            />
          </div>
        {/if}
      </div>
      <footer class="data-footer">
        <span>
          Teams seen {snapshot.meta.capturedThrough
            ? 'through ' + snapshot.meta.capturedThrough
            : snapshot.meta.window}. Each player counts equally.
        </span>
      </footer>
    {:else if snapshot && !error}
      <Spinner
        size={48}
        centered
        minHeight="clamp(320px, 60dvh, 700px)"
        label="Loading snapshot…"
      />
    {/if}
  </div>
</AppPage>

<style>
  @import './cm-data-page.css';
</style>
