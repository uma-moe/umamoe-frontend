<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import {
    companionRepository,
    type AnalyticsSummaryResponse,
    type RaceReplayRow,
    type TrainingRunDetail,
    type TrainingRunRow
  } from './companion-repository';

  interface Props {
    accountId: string;
  }

  let { accountId }: Props = $props();

  let loading = $state(false);
  let error = $state('');
  let notice = $state('');

  let analytics = $state<AnalyticsSummaryResponse | null>(null);
  let runs = $state<TrainingRunRow[]>([]);
  let replays = $state<RaceReplayRow[]>([]);
  let selectedRunDetail = $state<TrainingRunDetail | null>(null);
  let busyRunId = $state('');

  const ingestPresets: Record<string, { path: string; payload: unknown }> = {
    'Manual Run': {
      path: '/ingest/training-run',
      payload: {
        scenario_id: 2,
        card_id: 100101,
        run_mode: 'manual',
        rank_score: 26500,
        luck_score: 0.72,
        sparks_3star_count: 1,
        final_stats: { speed: 1200, stamina: 1050, power: 1180, guts: 650, wit: 1120 },
        deck: [30028, 30037, 30016, 30019, 30024, 30034],
        summary_metrics: { turns: 78 },
        turn_log: {
          turns: [
            { turn: 1, action: 'speed' },
            { turn: 2, action: 'wit' }
          ]
        }
      }
    },
    'Independent Run': {
      path: '/ingest/training-run',
      payload: {
        scenario_id: 2,
        card_id: 100101,
        run_mode: 'independent',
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
    Achievements: {
      path: '/ingest/achievements',
      payload: {
        items: [{ kind: 'title', item_id: 101, meta_json: { source: 'bridge-test' } }]
      }
    },
    'Gacha Pulls': {
      path: '/ingest/gacha-pulls',
      payload: {
        pulls: [
          {
            pull_uid: 'test-pull-0001',
            banner_id: 3001,
            gacha_type: 'character',
            rarity: 3,
            item_id: 100101,
            is_pickup: true,
            is_free: false,
            pity_count: 42
          }
        ]
      }
    },
    'Race Replay': {
      path: '/ingest/race-replay',
      payload: {
        race_kind: 'cm',
        race_id: 9001,
        cm_id: 22,
        summary: { distance: 2000, track: 'Tokyo' },
        replay_payload: { frames: [{ t: 0, positions: [0, 0, 0] }] }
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

  $effect(() => {
    const target = accountId;
    if (!target) {
      analytics = null;
      runs = [];
      replays = [];
      selectedRunDetail = null;
      return;
    }
    untrack(() => {
      void loadRunsAndAnalytics(target);
    });
  });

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
</script>

{#if !accountId}
  <Banner
    title="Verified trainer account required"
    tone="info"
    reportable={false}
  >
    Sign in and verify a linked trainer account to view stored runs or send ingest test payloads.
  </Banner>
{:else}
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
    class="companion-card"
    aria-labelledby="analytics-heading"
  >
    <div class="companion-run-header">
      <h2 id="analytics-heading">Segregated analytics rollup (Manual vs Independent)</h2>
      <Button
        variant="ghost"
        size="sm"
        onclick={() => void loadRunsAndAnalytics(accountId)}
      >
        Refresh
      </Button>
    </div>

    {#if loading && !analytics}
      <Spinner
        centered
        minHeight="100px"
        label="Loading analytics..."
      />
    {:else if analytics}
      <div class="companion-metrics">
        <div class="companion-metric-box">
          <h3>Manual runs ({analytics.manual.length} scenario group(s))</h3>
          {#if !analytics.manual.length}
            <p class="companion-muted">No manual runs recorded yet.</p>
          {:else}
            <pre class="companion-pre">{JSON.stringify(analytics.manual, null, 2)}</pre>
          {/if}
        </div>
        <div class="companion-metric-box">
          <h3>Independent / auto runs ({analytics.independent.length} scenario group(s))</h3>
          {#if !analytics.independent.length}
            <p class="companion-muted">No independent runs recorded yet.</p>
          {:else}
            <pre class="companion-pre">{JSON.stringify(analytics.independent, null, 2)}</pre>
          {/if}
        </div>
      </div>
    {/if}
  </section>

  <div class="companion-grid companion-grid--2col">
    <section
      class="companion-card"
      aria-labelledby="ingest-sandbox-heading"
    >
      <h2 id="ingest-sandbox-heading">Ingest endpoint sandbox</h2>
      <p class="companion-muted">
        Send test payloads directly to umamoe-ingest (respects sync opt-outs, R2 uploads, and
        auth-leak guard).
      </p>

      <div class="companion-actions">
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

      <div class="companion-field">
        <label for="ingest-target-path">Target ingest path</label>
        <input
          id="ingest-target-path"
          class="companion-input"
          type="text"
          bind:value={targetPath}
        />
      </div>

      <div class="companion-field">
        <label for="ingest-payload">JSON body</label>
        <textarea
          id="ingest-payload"
          class="companion-textarea"
          bind:value={payloadText}></textarea>
      </div>

      <div class="companion-actions">
        <Button
          variant="primary"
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
        <pre class="companion-pre">{ingestResultText}</pre>
      {/if}
    </section>

    <section
      class="companion-card"
      aria-labelledby="runs-list-heading"
    >
      <div class="companion-run-header">
        <h2 id="runs-list-heading">
          Stored runs ({runs.length}) and replays ({replays.length})
        </h2>
      </div>

      {#if !runs.length}
        <p class="companion-muted">
          No training runs stored for account {accountId} yet. Send a test run from the sandbox on the
          left.
        </p>
      {:else}
        <div class="companion-run-list">
          {#each runs as run (run.run_id)}
            <div class="companion-run-item">
              <div class="companion-run-header">
                <strong>
                  {run.run_mode} - scenario {run.scenario_id} (rank {run.rank_score ?? '-'})
                </strong>
                <span class="companion-muted">
                  visibility: {run.visibility} / scope: {run.share_scope}
                </span>
              </div>
              <span class="companion-muted">
                run_id: {run.run_id} / r2_key: {run.r2_key ?? '-'}
              </span>

              <div class="companion-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={busyRunId === run.run_id}
                  onclick={() =>
                    void toggleShare(
                      run,
                      run.visibility === 'private' ? 'unlisted' : 'private',
                      run.run_mode === 'manual' ? 'full_replay' : 'summary_only',
                      run.redact_trainer
                    )}
                >
                  {run.visibility === 'private' ? 'Share Unlisted' : 'Revoke to Private'}
                </Button>
                {#if run.has_turn_log}
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={busyRunId === run.run_id}
                    onclick={() => void inspectRunLog(run)}
                  >
                    Inspect Turn Log
                  </Button>
                {/if}
                <Button
                  variant="danger"
                  size="sm"
                  loading={busyRunId === run.run_id}
                  onclick={() => void removeRun(run)}
                >
                  Delete
                </Button>
              </div>
            </div>
          {/each}
        </div>
      {/if}

      {#if selectedRunDetail}
        <div>
          <h3>Run detail ({selectedRunDetail.run_id})</h3>
          <pre class="companion-pre">{JSON.stringify(selectedRunDetail, null, 2)}</pre>
        </div>
      {/if}
    </section>
  </div>
{/if}

<style>
  .companion-grid {
    display: grid;
    gap: var(--space-4);
    align-items: start;
  }

  @media (min-width: 960px) {
    .companion-grid--2col {
      grid-template-columns: minmax(320px, 440px) minmax(0, 1fr);
    }
  }

  .companion-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface-2);
  }

  .companion-card h2,
  .companion-card h3 {
    margin: 0;
    font-size: var(--font-md);
  }

  .companion-muted {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--font-sm);
  }

  .companion-run-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .companion-metrics {
    display: grid;
    gap: var(--space-3);
  }

  @media (min-width: 720px) {
    .companion-metrics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .companion-metric-box {
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--factor-field-bg);
  }

  .companion-metric-box h3 {
    margin: 0 0 var(--space-2);
    font-size: var(--font-sm);
  }

  .companion-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .companion-field label {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--color-text);
  }

  .companion-input,
  .companion-textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid var(--factor-field-border);
    border-radius: var(--radius-md);
    background: var(--factor-field-bg);
    color: var(--factor-field-text);
    font-family: inherit;
    font-size: var(--font-sm);
  }

  .companion-textarea {
    min-height: 220px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--font-xs);
    line-height: 1.5;
    resize: vertical;
  }

  .companion-input:focus-visible,
  .companion-textarea:focus-visible {
    border-color: var(--factor-field-focus-border);
    outline: none;
  }

  .companion-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }

  .companion-run-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .companion-run-item {
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--factor-field-bg);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .companion-pre {
    margin: var(--space-2) 0 0;
    padding: var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--color-surface-2);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--font-xs);
    overflow-x: auto;
    white-space: pre-wrap;
    word-break: break-word;
  }
</style>
