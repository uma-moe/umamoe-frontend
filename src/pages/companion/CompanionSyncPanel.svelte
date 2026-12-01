<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import {
    companionRepository,
    type AutomationAttestationStatus,
    type CompanionDeleteSummary,
    type CompanionSyncPrefs
  } from './companion-repository';

  interface Props {
    accountId: string;
  }

  let { accountId }: Props = $props();

  let loading = $state(false);
  let saving = $state(false);
  let error = $state('');
  let notice = $state('');

  let prefs = $state<CompanionSyncPrefs | null>(null);
  let attestation = $state<AutomationAttestationStatus | null>(null);
  let acceptPolicyRisk = $state(false);
  let attestBusy = $state(false);

  let exportBusy = $state(false);
  let deleteConfirmText = $state('');
  let deleteBusy = $state(false);
  let deleteResult = $state<CompanionDeleteSummary | null>(null);

  const prefFlags: Array<{
    key: keyof Omit<CompanionSyncPrefs, 'account_id' | 'updated_at'>;
    label: string;
    description: string;
  }> = [
    {
      key: 'sync_profile_live',
      label: 'Live trainer profile sync',
      description: 'Update trainer name, comment, fans, and borrow card slot.'
    },
    {
      key: 'sync_support_roster',
      label: 'Owned support card roster',
      description: 'Store full support card inventory and limit breaks privately.'
    },
    {
      key: 'sync_cm_results',
      label: 'Champions Meeting results',
      description: 'Record league, round results, final placements, and runner race counts.'
    },
    {
      key: 'sync_loh_results',
      label: 'League of Heroes results',
      description: 'Record LoH league score, final standing, and character race history.'
    },
    {
      key: 'sync_achievements',
      label: 'Achievements, titles, and trophies',
      description: 'Sync unlocked titles and scenario trophies.'
    },
    {
      key: 'sync_gacha_pulls',
      label: 'Gacha pull history',
      description: 'Append deduplicated scout pulls and banner pity records.'
    },
    {
      key: 'sync_training_runs',
      label: 'Training runs',
      description: 'Save manual turn logs to private R2 and independent run summaries to Postgres.'
    },
    {
      key: 'sync_replays',
      label: 'Race replays',
      description: 'Upload captured race replay payloads to private R2.'
    },
    {
      key: 'sync_events',
      label: 'Special events and challenges',
      description: 'Sync Training Challenge, Team Building, Challenge Match, Story, and Raid data.'
    },
    {
      key: 'allow_anon_aggregates',
      label: 'Anonymous community aggregates',
      description: 'Allow anonymized stat contribution outside personal sharing controls.'
    }
  ];

  $effect(() => {
    const target = accountId;
    if (!target) {
      prefs = null;
      attestation = null;
      return;
    }
    untrack(() => {
      void loadAll(target);
    });
  });

  async function loadAll(targetAccount: string): Promise<void> {
    loading = true;
    error = '';
    notice = '';
    try {
      const [loadedPrefs, loadedAttestation] = await Promise.all([
        companionRepository.getPrefs(targetAccount),
        companionRepository.getAttestation(targetAccount)
      ]);
      prefs = loadedPrefs;
      attestation = loadedAttestation;
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Failed to load companion settings.';
    } finally {
      loading = false;
    }
  }

  async function savePrefs(): Promise<void> {
    if (!accountId || !prefs || saving) return;
    saving = true;
    error = '';
    notice = '';
    try {
      prefs = await companionRepository.updatePrefs(accountId, {
        sync_support_roster: prefs.sync_support_roster,
        sync_cm_results: prefs.sync_cm_results,
        sync_loh_results: prefs.sync_loh_results,
        sync_achievements: prefs.sync_achievements,
        sync_gacha_pulls: prefs.sync_gacha_pulls,
        sync_training_runs: prefs.sync_training_runs,
        sync_replays: prefs.sync_replays,
        sync_events: prefs.sync_events,
        sync_profile_live: prefs.sync_profile_live,
        allow_anon_aggregates: prefs.allow_anon_aggregates
      });
      notice = 'Companion sync preferences saved.';
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Could not save preferences.';
    } finally {
      saving = false;
    }
  }

  async function recordAttestation(): Promise<void> {
    if (!accountId || !acceptPolicyRisk || attestBusy) return;
    attestBusy = true;
    error = '';
    notice = '';
    try {
      attestation = await companionRepository.recordAttestation(accountId, 'v1.0');
      notice = 'Hashed automation attestation recorded.';
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Could not record attestation.';
    } finally {
      attestBusy = false;
    }
  }

  async function exportJson(): Promise<void> {
    if (!accountId || exportBusy) return;
    exportBusy = true;
    error = '';
    notice = '';
    try {
      const bundle = await companionRepository.exportData(accountId);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `umamoe-companion-${accountId}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      notice = 'Downloaded companion export JSON bundle.';
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Export failed.';
    } finally {
      exportBusy = false;
    }
  }

  async function deleteAll(): Promise<void> {
    if (!accountId || deleteConfirmText.trim() !== accountId || deleteBusy) return;
    deleteBusy = true;
    error = '';
    notice = '';
    try {
      deleteResult = await companionRepository.deleteAllData(accountId);
      deleteConfirmText = '';
      notice = 'All companion Postgres rows and R2 objects were deleted.';
      await loadAll(accountId);
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Delete request failed.';
    } finally {
      deleteBusy = false;
    }
  }
</script>

{#if !accountId}
  <Banner
    title="Verified trainer account required"
    tone="info"
    reportable={false}
  >
    Sign in and verify a linked trainer account to inspect or update companion sync preferences.
  </Banner>
{:else if loading}
  <Spinner
    centered
    minHeight="160px"
    label="Loading companion preferences..."
  />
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

  {#if prefs}
    <section
      class="companion-card"
      aria-labelledby="sync-prefs-heading"
    >
      <div class="companion-run-header">
        <h2 id="sync-prefs-heading">Collection and sync preferences</h2>
        <span class="companion-muted">Updated: {prefs.updated_at}</span>
      </div>

      <div class="companion-checks">
        {#each prefFlags as flag (flag.key)}
          <label class="companion-check">
            <input
              type="checkbox"
              bind:checked={prefs[flag.key]}
            />
            <div>
              <strong>{flag.label}</strong>
              <span>{flag.description}</span>
            </div>
          </label>
        {/each}
      </div>

      <div class="companion-actions">
        <Button
          variant="primary"
          loading={saving}
          onclick={() => void savePrefs()}
        >
          Save Preferences
        </Button>
        <Button
          variant="ghost"
          onclick={() => void loadAll(accountId)}
        >
          Reload
        </Button>
      </div>
    </section>
  {/if}

  <div class="companion-grid companion-grid--2col">
    <section
      class="companion-card"
      aria-labelledby="automation-gate-heading"
    >
      <h2 id="automation-gate-heading">Experimental automation gate</h2>
      <p class="companion-muted">
        Stores only a server-peppered SHA-256 hash of your account ID, never plaintext trainer
        identifiers.
      </p>

      {#if attestation?.attested}
        <Banner
          title={`Attested (policy ${attestation.policy_version ?? 'v1.0'})`}
          tone="success"
          reportable={false}
        >
          Accepted at: {attestation.accepted_at ?? '-'}
        </Banner>
      {:else}
        <Banner
          title="Not yet attested"
          tone="warning"
          reportable={false}
        >
          Confirm the own-risk acknowledgement to test the hashed attestation endpoint.
        </Banner>
      {/if}

      <label class="companion-check">
        <input
          type="checkbox"
          bind:checked={acceptPolicyRisk}
        />
        <div>
          <strong>I acknowledge experimental automation is at my own risk (v1.0)</strong>
          <span>Records a one-way hashed attestation for account {accountId}.</span>
        </div>
      </label>

      <div class="companion-actions">
        <Button
          variant="secondary"
          disabled={!acceptPolicyRisk}
          loading={attestBusy}
          onclick={() => void recordAttestation()}
        >
          Record Hashed Attestation
        </Button>
      </div>
    </section>

    <section
      class="companion-card"
      aria-labelledby="gdpr-controls-heading"
    >
      <h2 id="gdpr-controls-heading">Export and hard delete</h2>
      <p class="companion-muted">
        Download all companion records as JSON or purge every Postgres row and R2 object for this
        account.
      </p>

      <div class="companion-actions">
        <Button
          variant="secondary"
          loading={exportBusy}
          onclick={() => void exportJson()}
        >
          Export Companion JSON
        </Button>
      </div>

      <div class="companion-field">
        <label for="delete-confirm-account">
          Type trainer ID ({accountId}) to enable permanent delete
        </label>
        <input
          id="delete-confirm-account"
          class="companion-input"
          type="text"
          bind:value={deleteConfirmText}
          placeholder={accountId}
        />
      </div>

      <div class="companion-actions">
        <Button
          variant="danger"
          disabled={deleteConfirmText.trim() !== accountId}
          loading={deleteBusy}
          onclick={() => void deleteAll()}
        >
          Delete All Companion Data
        </Button>
      </div>

      {#if deleteResult}
        <pre class="companion-pre">{JSON.stringify(deleteResult, null, 2)}</pre>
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

  .companion-card h2 {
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

  .companion-checks {
    display: grid;
    gap: var(--space-2);
  }

  @media (min-width: 640px) {
    .companion-checks {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .companion-check {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--factor-field-bg);
    cursor: pointer;
  }

  .companion-check strong {
    display: block;
    font-size: var(--font-sm);
  }

  .companion-check span {
    display: block;
    color: var(--color-text-muted);
    font-size: var(--font-xs);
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

  .companion-input {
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

  .companion-input:focus-visible {
    border-color: var(--factor-field-focus-border);
    outline: none;
  }

  .companion-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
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
