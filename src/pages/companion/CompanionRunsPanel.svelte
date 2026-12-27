<script lang="ts">
  import { recordsAccess } from '@/services/auth/auth-state';
  import { onMount, untrack } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
  import { ownerRunPath } from '@/pages/training/run-links';
  import RunAnalysisView from '@/pages/training/RunAnalysisView.svelte';
  import { trainingRepository } from '@/pages/training/training-repository';
  import type { ScenarioBenchmarks } from '@/pages/training/training-types';
  import { hasUnverifiedRun, verificationText } from './verified-runs';
  import {
    companionRepository,
    type AnalyticsSummaryResponse,
    type RaceReplayRow,
    type TrainingRunDetail,
    type TrainingRunRow,
    type TtCutoffsResponse,
    type TtVolumeResponse
  } from './companion-repository';

  interface Props {
    accountId: string;
    isSignedIn?: boolean;
    onOpenSettings?: () => void;
  }

  let { accountId, isSignedIn = false, onOpenSettings }: Props = $props();

  let loading = $state(false);
  let error = $state('');
  let notice = $state('');

  let characters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());
  let supportCards = $state.raw<ReadonlyMap<number, SupportCardData>>(new Map());
  let skills = $state.raw<ReadonlyMap<number, SkillData>>(new Map());
  let scenarioBenchmarks = $state.raw<ReadonlyMap<number, ScenarioBenchmarks>>(new Map());
  let analytics = $state<AnalyticsSummaryResponse | null>(null);
  let runs = $state<TrainingRunRow[]>([]);
  let replays = $state<RaceReplayRow[]>([]);
  let selectedRunDetail = $state<TrainingRunDetail | null>(null);
  let busyRunId = $state('');
  let ttRegion = $state<'global' | 'jp'>('global');
  let ttCutoffs = $state<TtCutoffsResponse | null>(null);
  let ttVolume = $state<TtVolumeResponse | null>(null);
  let ttLoading = $state(false);

  const regionOptions = [
    { value: 'global', label: 'Global' },
    { value: 'jp', label: 'JP' }
  ];

  const ingestPresets: Record<string, { path: string; payload: unknown }> = {
    'Manual Run': {
      path: '/ingest/training-run',
      payload: {
        region: 'global',
        scenario_id: 2,
        card_id: 100101,
        run_mode: 'manual',
        status: 'completed',
        rank_score: 26500,
        luck_score: 0.72,
        sparks_3star_count: 1,
        final_stats: { speed: 1200, stamina: 1050, power: 1180, guts: 650, wit: 1120 },
        deck: [30028, 30037, 30016, 30019, 30024, 30034],
        summary_metrics: { turns: 2 },
        turn_log: {
          turns: [
            { turn: 1, action: 'speed' },
            { turn: 2, action: 'wit' }
          ]
        }
      }
    },
    'Manual Run Turn': {
      path: '/ingest/training-run/turn',
      payload: {
        run_id: '11111111-1111-4111-8111-111111111111',
        region: 'global',
        scenario_id: 2,
        card_id: 100101,
        run_mode: 'manual',
        turn: 1,
        payload: {
          turn: 1,
          month: 1,
          card_id: 100101,
          scenario_id: 2,
          stats: [300, 200, 250, 150, 200]
        }
      }
    },
    'Independent Run': {
      path: '/ingest/training-run',
      payload: {
        region: 'global',
        scenario_id: 2,
        card_id: 100101,
        run_mode: 'independent',
        status: 'completed',
        rank_score: 21400,
        luck_score: 0.12,
        sparks_3star_count: 0,
        final_stats: { speed: 1050, stamina: 880, power: 980, guts: 590, wit: 900 },
        deck: [30028, 30037, 30016, 30019, 30024, 30034],
        summary_metrics: { auto: true }
      }
    },
    'Support Roster': {
      path: '/ingest/support-roster',
      payload: {
        replace_all: false,
        cards: [{ support_card_id: 30028, limit_break: 4, level: 50, experience: 100000 }]
      }
    },
    'CM Result': {
      path: '/ingest/cm-result',
      payload: {
        cm_id: 22,
        round_no: 1,
        league: 'graded',
        group_id: 'A',
        wins: 14,
        losses: 6,
        final_rank: 1,
        team_json: [{ card_id: 100101, rank_score: 25400 }]
      }
    },
    'TT Cutoff': {
      path: '/ingest/tt-cutoff',
      payload: {
        region: 'global',
        term_id: 202601,
        team_class: 6,
        border_line: {
          promotion_rank: 0,
          keep_rank: 12500,
          demotion_rank: 31250,
          promotion_point: 0,
          keep_point: 542000,
          demotion_point: 485000
        },
        observed_rank: 8200,
        best_point: 561000
      }
    },
    'Auth-Leak Guard (expect 400)': {
      path: '/ingest/training-run',
      payload: {
        scenario_id: 2,
        run_mode: 'independent',
        auth_key: 'should-always-trigger-http-400'
      }
    }
  };

  let targetPath = $state('/ingest/training-run');
  let payloadText = $state(JSON.stringify(ingestPresets['Independent Run']!.payload, null, 2));
  let ingestBusy = $state(false);
  let ingestResultText = $state('');
  let ingestError = $state('');

  onMount(() => {
    let active = true;
    void loadCharacters()
      .then((data) => {
        if (active) characters = data;
      })
      .catch(() => {
        if (active) characters = new Map();
      });

    return () => {
      active = false;
    };
  });

  $effect(() => {
    if (!$recordsAccess || !selectedRunDetail) return;

    let active = true;
    void Promise.allSettled([
      loadSupportCards(),
      loadSkills(),
      trainingRepository.loadDataset(false)
    ]).then(([suppRes, skillRes, benchRes]) => {
      if (!active) return;
      if (suppRes.status === 'fulfilled') {
        supportCards = new Map(suppRes.value.map((c) => [Number(c.id), c]));
      }
      if (skillRes.status === 'fulfilled') skills = skillRes.value;
      if (benchRes.status === 'fulfilled') {
        scenarioBenchmarks = new Map(
          benchRes.value.benchmarks.scenarios.map((s) => [s.scenario_id, s])
        );
      }
    });
    return () => {
      active = false;
    };
  });

  $effect(() => {
    const target = accountId;
    if (!target) {
      analytics = null;
      runs = [];
      replays = [];
      selectedRunDetail = null;
      ttCutoffs = null;
      ttVolume = null;
      return;
    }
    untrack(() => {
      void loadRunsAndAnalytics(target);
      void loadTeamTrials(ttRegion);
    });
  });

  async function loadTeamTrials(region: 'global' | 'jp' = ttRegion): Promise<void> {
    ttRegion = region;
    ttLoading = true;
    try {
      const [cutoffsRes, volumeRes] = await Promise.all([
        companionRepository.getTtCutoffs(region),
        companionRepository.getTtVolume(region, 12)
      ]);
      ttCutoffs = cutoffsRes;
      ttVolume = volumeRes;
    } catch {
      ttCutoffs = null;
      ttVolume = null;
    } finally {
      ttLoading = false;
    }
  }

  async function loadRunsAndAnalytics(targetAccount: string): Promise<void> {
    loading = true;
    error = '';
    try {
      const [loadedAnalytics, loadedRuns, loadedReplays] = await Promise.all([
        companionRepository.getAnalytics(targetAccount),
        companionRepository.listRuns(targetAccount, { limit: 25 }),
        companionRepository.listReplays(targetAccount)
      ]);
      analytics = loadedAnalytics;
      runs = loadedRuns;
      replays = loadedReplays;
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Failed to load runs or analytics.';
    } finally {
      loading = false;
    }
  }

  function applyPreset(name: string): void {
    const preset = ingestPresets[name];
    if (!preset) return;
    targetPath = preset.path;
    payloadText = JSON.stringify(preset.payload, null, 2);
    ingestResultText = '';
    ingestError = '';
  }

  async function sendIngest(): Promise<void> {
    if (!accountId || ingestBusy) return;
    ingestError = '';
    ingestResultText = '';

    let parsed: unknown;
    try {
      parsed = JSON.parse(payloadText);
    } catch {
      ingestError = 'Payload must be valid JSON.';
      return;
    }

    const isObjectOrArray =
      Array.isArray(parsed) || (parsed !== null && typeof parsed === 'object');
    if (!isObjectOrArray) {
      ingestError = 'Payload must be a JSON object or array.';
      return;
    }

    ingestBusy = true;
    try {
      const res = await companionRepository.postIngestTest(
        targetPath,
        accountId,
        parsed as Record<string, unknown> | unknown[]
      );
      ingestResultText = JSON.stringify(res, null, 2);
      await loadRunsAndAnalytics(accountId);
    } catch (reason: unknown) {
      ingestError = reason instanceof Error ? reason.message : 'Ingest request failed.';
    } finally {
      ingestBusy = false;
    }
  }

  async function toggleShare(
    run: TrainingRunRow,
    visibility: 'private' | 'unlisted' | 'public',
    shareScope: 'summary_only' | 'full_replay',
    redactTrainer: boolean
  ): Promise<void> {
    if (!accountId || busyRunId) return;
    busyRunId = run.run_id;
    error = '';
    notice = '';
    try {
      const updated = await companionRepository.updateRunShare(accountId, run.run_id, {
        visibility,
        share_scope: shareScope,
        redact_trainer: redactTrainer
      });
      notice =
        updated.visibility === 'private'
          ? `Run ${run.run_id} set back to private.`
          : `Published share ${updated.share_id ?? '-'}.`;
      await loadRunsAndAnalytics(accountId);
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Could not update share settings.';
    } finally {
      busyRunId = '';
    }
  }

  async function inspectRunLog(run: TrainingRunRow): Promise<void> {
    if (!accountId || busyRunId) return;
    busyRunId = run.run_id;
    error = '';
    try {
      selectedRunDetail = await companionRepository.getRunDetail(accountId, run.run_id, true);
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Failed to load run detail.';
    } finally {
      busyRunId = '';
    }
  }

  async function removeRun(run: TrainingRunRow): Promise<void> {
    if (!accountId || busyRunId) return;
    busyRunId = run.run_id;
    error = '';
    notice = '';
    try {
      await companionRepository.deleteRun(accountId, run.run_id);
      if (selectedRunDetail?.run_id === run.run_id) selectedRunDetail = null;
      notice = `Deleted run ${run.run_id}.`;
      await loadRunsAndAnalytics(accountId);
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Could not delete run.';
    } finally {
      busyRunId = '';
    }
  }

  function traineeLabel(cardId: number | null): string {
    if (!cardId) return 'Unknown trainee';
    return characters.get(cardId)?.name ?? `Trainee ${cardId}`;
  }

  function formatScenario(scenarioId: number): string {
    return scenarioLabel(scenarioId) ?? `Scenario ${scenarioId}`;
  }
</script>

{#if !accountId}
  <EmptyState
    icon="activity"
    title="Verified trainer account required"
    description="Sign in and verify a linked trainer account to view your career benchmarks, stored runs, and Team Trials cutoffs."
  >
    {#snippet actions()}
      {#if !isSignedIn}
        <Button
          variant="primary"
          size="sm"
          href="/login?returnTo=/companion/runs"
        >
          Sign In
        </Button>
      {:else}
        <Button
          variant="primary"
          size="sm"
          href="/settings"
        >
          Link Trainer ID
        </Button>
      {/if}
      {#if onOpenSettings}
        <Button
          variant="secondary"
          size="sm"
          onclick={onOpenSettings}
        >
          Open Settings
        </Button>
      {/if}
    {/snippet}
  </EmptyState>
{:else}
  <div class="runs-stack">
    {#if error}
      <Banner
        title={error}
        tone="danger"
        reportable={false}
      />
    {/if}
    {#if notice}
      <Banner
        title={notice}
        tone="success"
        reportable={false}
      />
    {/if}

    <section
      class="runs-card"
      aria-labelledby="analytics-heading"
    >
      <div class="runs-head">
        <h2 id="analytics-heading">Career Benchmarks (Manual vs Independent)</h2>
        <Button
          variant="ghost"
          size="sm"
          icon="refresh"
          onclick={() => void loadRunsAndAnalytics(accountId)}
        >
          Refresh
        </Button>
      </div>

      {#if loading && !analytics}
        <Spinner
          centered
          minHeight="100px"
          label="Loading analytics"
        />
      {:else if analytics}
        <div class="runs-compare">
          <div class="rollup-column">
            <h3>Manual runs ({analytics.manual.length})</h3>
            {#if !analytics.manual.length}
              <p class="runs-muted">No manual runs recorded yet.</p>
            {:else}
              <div class="rollup-list">
                {#each analytics.manual as item (item.scenario_id)}
                  <div class="rollup-row">
                    <div class="rollup-scenario">
                      <strong>{formatScenario(item.scenario_id)}</strong>
                      <span>
                        {item.run_count} runs, {item.total_sparks_3star} 3-star sparks
                      </span>
                    </div>
                    <div class="rollup-scores">
                      <RankBadge
                        score={Math.round(item.best_rank_score)}
                        size="sm"
                      />
                      <div class="rollup-score-col">
                        <strong>
                          Best {Math.round(item.best_rank_score).toLocaleString('en-US')}
                        </strong>
                        <small>Avg {Math.round(item.avg_rank_score).toLocaleString('en-US')}</small>
                      </div>
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          </div>

          <div class="rollup-column">
            <h3>Independent runs ({analytics.independent.length})</h3>
            {#if !analytics.independent.length}
              <p class="runs-muted">No independent runs recorded yet.</p>
            {:else}
              <div class="rollup-list">
                {#each analytics.independent as item (item.scenario_id)}
                  <div class="rollup-row">
                    <div class="rollup-scenario">
                      <strong>{formatScenario(item.scenario_id)}</strong>
                      <span>
                        {item.run_count} runs, {item.total_sparks_3star} 3-star sparks
                      </span>
                    </div>
                    <div class="rollup-scores">
                      <RankBadge
                        score={Math.round(item.best_rank_score)}
                        size="sm"
                      />
                      <div class="rollup-score-col">
                        <strong>
                          Best {Math.round(item.best_rank_score).toLocaleString('en-US')}
                        </strong>
                        <small>Avg {Math.round(item.avg_rank_score).toLocaleString('en-US')}</small>
                      </div>
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        </div>
      {/if}
    </section>

    <section
      class="runs-card"
      aria-labelledby="runs-list-heading"
    >
      <div class="runs-head">
        <h2 id="runs-list-heading">
          Stored Runs ({runs.length}) &amp; Replays ({replays.length})
        </h2>
        <div class="runs-actions">
          <Button
            variant="ghost"
            size="sm"
            icon="veterans"
            href={`/veterans/${accountId}`}
          >
            My Veterans
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon="activity"
            href={`/activity/${accountId}`}
          >
            Activity
          </Button>
        </div>
      </div>

      {#if !runs.length}
        <p class="runs-muted">
          No training runs yet. Runs upload automatically while Companion is running.
        </p>
      {:else}
        {#if hasUnverifiedRun(runs)}
          <Banner
            title="Some runs are unverified"
            reportable={false}
          >
            Install the latest Umapyon version and keep it open during your careers, so that new
            runs can be verified.
          </Banner>
        {/if}
        <div class="run-list">
          {#each runs as run (run.run_id)}
            <article class="run-item">
              <div class="run-top">
                <div class="run-identity">
                  <Artwork
                    src={run.card_id ? umaPortrait(run.card_id) : undefined}
                    alt={traineeLabel(run.card_id)}
                    kind="character"
                    size="xs"
                  />
                  <div class="run-identity-text">
                    <strong>{traineeLabel(run.card_id)} ({formatScenario(run.scenario_id)})</strong>
                    <span>
                      {run.run_mode}, {run.region.toUpperCase()},{' '}
                      {#if run.run_mode === 'manual'}
                        {run.turn_count} turns,{' '}
                      {/if}
                      {run.visibility}
                    </span>
                    {#if verificationText(run)}
                      <span>{verificationText(run)}</span>
                    {/if}
                  </div>
                </div>
                <div class="run-badges">
                  {#if run.rank_score}
                    <RankBadge
                      score={run.rank_score}
                      size="sm"
                    />
                    <Badge tone="neutral">{run.rank_score.toLocaleString('en-US')}</Badge>
                  {/if}
                  <Badge tone={run.status === 'completed' ? 'success' : 'neutral'}>
                    {run.status}
                  </Badge>
                </div>
              </div>

              <div class="runs-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  icon="share"
                  loading={busyRunId === run.run_id}
                  onclick={() =>
                    void toggleShare(
                      run,
                      run.visibility === 'private' ? 'unlisted' : 'private',
                      run.run_mode === 'manual' ? 'full_replay' : 'summary_only',
                      run.redact_trainer
                    )}
                >
                  {run.visibility === 'private' ? 'Share Unlisted' : 'Make Private'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon="eye"
                  loading={busyRunId === run.run_id}
                  onclick={() => void inspectRunLog(run)}
                >
                  {$recordsAccess ? 'Quick view' : 'View JSON'}
                </Button>
                {#if $recordsAccess}
                  <Button
                    size="sm"
                    variant="secondary"
                    href={ownerRunPath(accountId, run.run_id) + '?from=companion'}
                  >
                    Full run
                  </Button>
                {/if}
                <Button
                  variant="danger"
                  size="sm"
                  icon="trash"
                  loading={busyRunId === run.run_id}
                  onclick={() => void removeRun(run)}
                >
                  Delete
                </Button>
              </div>
            </article>
          {/each}
        </div>
      {/if}

      {#if selectedRunDetail}
        <div style="margin-top: var(--space-3);">
          {#if $recordsAccess}
            <RunAnalysisView
              run={selectedRunDetail}
              benchmark={scenarioBenchmarks.get(selectedRunDetail.scenario_id) ?? null}
              {characters}
              {supportCards}
              {skills}
              syncHash={false}
              onClose={() => (selectedRunDetail = null)}
            />
          {/if}
          <Disclosure
            id="raw-run-json-inspect"
            title="Raw Run JSON"
            description={selectedRunDetail.run_id}
            icon="tools"
          >
            <pre class="runs-pre">{JSON.stringify(selectedRunDetail, null, 2)}</pre>
          </Disclosure>
        </div>
      {/if}
    </section>

    <section
      class="runs-card"
      aria-labelledby="tt-cutoffs-heading"
    >
      <div class="runs-head">
        <h2 id="tt-cutoffs-heading">Team Trials Cutoffs</h2>
        <div class="runs-actions">
          <SegmentedControl
            label="Team Trials region"
            compact
            options={regionOptions}
            value={ttRegion}
            onchange={(next) => void loadTeamTrials(next as 'global' | 'jp')}
          />
          <Button
            variant="ghost"
            size="sm"
            icon="trophy"
            href="/competitive/team-trials"
          >
            Open Team Trials Tracker &amp; Optimizer
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon="chart"
            href="/tools/statistics"
          >
            TT Stats
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon="refresh"
            onclick={() => void loadTeamTrials(ttRegion)}
          >
            Refresh
          </Button>
        </div>
      </div>

      {#if ttLoading && !ttCutoffs}
        <Spinner
          centered
          minHeight="80px"
          label="Loading Team Trials cutoffs"
        />
      {:else if ttCutoffs}
        <p class="runs-muted">
          Latest term: {ttCutoffs.term_id ?? 'None yet'}, Estimated active players:{' '}
          {ttCutoffs.estimated_total_players !== null
            ? ttCutoffs.estimated_total_players.toLocaleString('en-US')
            : 'Waiting for observations'}
        </p>

        {#if !ttCutoffs.classes.length}
          <p class="runs-muted">
            No Team Trials class cutoffs recorded yet for {ttRegion.toUpperCase()}.
          </p>
        {:else}
          <div class="tt-grid">
            {#each ttCutoffs.classes as cls (cls.team_class)}
              <div class="tt-class-box">
                <div class="tt-class-head">
                  <strong>Class {cls.team_class}</strong>
                  <Badge tone="neutral">{cls.sample_count} samples</Badge>
                </div>
                <div class="tt-line">
                  <span>Promotion</span>
                  <b>{cls.promotion_point.toLocaleString('en-US')}</b>
                </div>
                <div class="tt-line">
                  <span>Retention</span>
                  <b>{cls.keep_point.toLocaleString('en-US')}</b>
                </div>
                <div class="tt-line">
                  <span>Demotion</span>
                  <b>{cls.demotion_point.toLocaleString('en-US')}</b>
                </div>
              </div>
            {/each}
          </div>
        {/if}

        {#if ttVolume?.terms?.length}
          <p class="runs-muted">
            Recent terms:{' '}
            {ttVolume.terms
              .map(
                (t) =>
                  `${t.term_id} (${t.estimated_total_players !== null ? t.estimated_total_players.toLocaleString('en-US') : 'N/A'})`
              )
              .join(', ')}
          </p>
        {/if}
      {:else}
        <p class="runs-muted">
          Team Trials cutoff data is unavailable for {ttRegion.toUpperCase()}.
        </p>
      {/if}
    </section>

    <Disclosure
      id="companion-ingest-sandbox"
      title="Ingest Endpoint Sandbox"
      description="Developer payload tester"
      icon="tools"
    >
      <div class="runs-card">
        <div class="sandbox-body">
          <div class="runs-actions">
            {#each Object.keys(ingestPresets) as presetName (presetName)}
              <Button
                variant="ghost"
                size="sm"
                onclick={() => applyPreset(presetName)}
              >
                {presetName}
              </Button>
            {/each}
          </div>

          <TextField
            id="ingest-target-path"
            label="Target ingest path"
            bind:value={targetPath}
          />

          <textarea
            id="ingest-payload"
            class="sandbox-textarea"
            aria-label="JSON payload body"
            bind:value={payloadText}></textarea>

          <div class="runs-actions">
            <Button
              variant="primary"
              size="sm"
              loading={ingestBusy}
              onclick={() => void sendIngest()}
            >
              Send Ingest Request
            </Button>
          </div>

          {#if ingestError}
            <Banner
              title="Ingest response error"
              tone="danger"
              reportable={false}
            >
              {ingestError}
            </Banner>
          {/if}

          {#if ingestResultText}
            <pre class="runs-pre">{ingestResultText}</pre>
          {/if}
        </div>
      </div>
    </Disclosure>
  </div>
{/if}

<style>
  @import './companion-runs.css';
</style>
