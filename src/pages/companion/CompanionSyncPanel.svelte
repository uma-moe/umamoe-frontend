<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import {
    companionRepository,
    type AutomationAttestationStatus,
    type CompanionDeleteSummary,
    type CompanionSyncPrefs
  } from './companion-repository';

  interface Props {
    accountId: string;
    isSignedIn?: boolean;
    onOpenSettings?: () => void;
  }

  let { accountId, isSignedIn = false, onOpenSettings }: Props = $props();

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
      key: 'sync_trainees',
      label: 'Owned trainees',
      description: 'Privately sync owned outfits, stars, Potential and permanent hint levels.'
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
      description: 'Save manual turn logs to private storage and run summaries to your account.'
    },
    {
      key: 'sync_replays',
      label: 'Race replays',
      description: 'Upload captured race replay payloads to private storage.'
    },
    {
      key: 'sync_events',
      label: 'Special events and challenges',
      description: 'Sync Training Challenge, Team Building, Challenge Match, Story, and Raid data.'
    },
    {
      key: 'sync_economy',
      label: 'Economy and currency balances',
      description: 'Privately track carat, monies, support points, and item balances over time.'
    },
    {
      key: 'allow_anon_aggregates',
      label: 'Anonymous community aggregates',
      description:
        'Include your data in anonymous ownership rates, pull results and spark statistics.'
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
        sync_trainees: prefs.sync_trainees ?? true,
        sync_economy: prefs.sync_economy ?? true,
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
      notice = 'All companion records and stored files were deleted.';
      await loadAll(accountId);
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Delete request failed.';
    } finally {
      deleteBusy = false;
    }
  }
</script>

{#if !accountId}
  <EmptyState
    icon="shield"
    title="Verified trainer account required"
    description="Sign in and verify a linked trainer account to inspect or update companion sync preferences."
  >
    {#snippet actions()}
      {#if !isSignedIn}
        <Button
          variant="primary"
          size="sm"
          href="/login?returnTo=/companion/sync"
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
{:else if loading}
  <Spinner
    centered
    minHeight="160px"
    label="Loading companion preferences"
  />
{:else}
  <div class="sync-stack">
    <Banner
      title="Your trainer profile"
      tone="info"
    >
      Results, awards and training totals are public by default. Rankings stay anonymous until you
      verify your profile. Your collection and pull history stay private. You choose which runs and
      replays to share.
      <Button
        href={`/profile/${accountId}?visibility=1`}
        icon="shield"
        size="sm"
        variant="secondary"
      >
        Manage visibility
      </Button>
    </Banner>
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
        class="sync-card"
        aria-labelledby="sync-prefs-heading"
      >
        <div class="sync-header">
          <h2 id="sync-prefs-heading">Collection &amp; Sync Preferences</h2>
          <div class="sync-actions">
            <Button
              variant="ghost"
              size="sm"
              icon="refresh"
              onclick={() => void loadAll(accountId)}
            >
              Reload
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon="save"
              loading={saving}
              onclick={() => void savePrefs()}
            >
              Save Preferences
            </Button>
          </div>
        </div>

        <div class="sync-checks">
          {#each prefFlags as flag (flag.key)}
            <Checkbox
              id={`sync-pref-${flag.key}`}
              label={flag.label}
              description={flag.description}
              variant="field"
              checked={Boolean(prefs[flag.key])}
              onchange={(checked) => {
                if (prefs) prefs = { ...prefs, [flag.key]: checked };
              }}
            />
          {/each}
        </div>
      </section>
    {/if}

    <div class="sync-pair">
      <section
        class="sync-card"
        aria-labelledby="automation-gate-heading"
      >
        <h2 id="automation-gate-heading">Experimental Automation Gate</h2>
        <p class="sync-muted">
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
            Confirm the own-risk acknowledgement to record a hashed attestation.
          </Banner>
        {/if}

        <Checkbox
          id="sync-policy-risk"
          label="I acknowledge experimental automation is at my own risk (v1.0)"
          description="Records a one-way hashed attestation for this account."
          variant="field"
          bind:checked={acceptPolicyRisk}
        />

        <div class="sync-actions">
          <Button
            variant="secondary"
            size="sm"
            disabled={!acceptPolicyRisk}
            loading={attestBusy}
            onclick={() => void recordAttestation()}
          >
            Record Hashed Attestation
          </Button>
        </div>
      </section>

      <section
        class="sync-card"
        aria-labelledby="gdpr-controls-heading"
      >
        <div class="sync-header">
          <h2 id="gdpr-controls-heading">Export &amp; Permanent Delete</h2>
          <Button
            variant="ghost"
            size="sm"
            icon="shield"
            href="/privacy-policy"
          >
            Privacy Policy
          </Button>
        </div>
        <p class="sync-muted">
          Download all companion records as JSON or purge every database row and stored file for
          this account.
        </p>

        <div class="sync-actions">
          <Button
            variant="secondary"
            size="sm"
            icon="download"
            loading={exportBusy}
            onclick={() => void exportJson()}
          >
            Export Companion JSON
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon="tune"
            href="/settings"
          >
            Account Settings
          </Button>
        </div>

        <TextField
          id="delete-confirm-account"
          label="Type your Trainer ID to enable delete"
          bind:value={deleteConfirmText}
          placeholder="Trainer ID"
        />

        <div class="sync-actions">
          <Button
            variant="danger"
            size="sm"
            icon="trash"
            disabled={deleteConfirmText.trim() !== accountId}
            loading={deleteBusy}
            onclick={() => void deleteAll()}
          >
            Delete All Companion Data
          </Button>
        </div>

        {#if deleteResult}
          <pre class="sync-pre">{JSON.stringify(deleteResult, null, 2)}</pre>
        {/if}
      </section>
    </div>
  </div>
{/if}

<style>
  .sync-stack {
    container: sync / inline-size;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .sync-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
    min-width: 0;
  }

  .sync-card h2 {
    margin: 0;
    font-size: var(--font-md);
  }

  .sync-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .sync-muted {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--font-sm);
  }

  .sync-checks {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2);
  }

  .sync-pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
    align-items: start;
  }

  @container sync (max-width: 700px) {
    .sync-checks,
    .sync-pair {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .sync-checks :global(.checkbox.field) {
    padding-block: 6px;
  }

  .sync-checks :global(.checkbox.field strong) {
    font-size: var(--font-sm);
  }

  .sync-checks :global(.checkbox.field small) {
    font-size: var(--font-xs);
  }

  .sync-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }

  .sync-stack :global(.ui-button--sm) {
    min-height: 32px;
    height: 32px;
    padding-block: 0;
    white-space: nowrap;
  }

  .sync-pre {
    margin: 0;
    padding: var(--space-2);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: var(--font-xs);
    overflow-x: auto;
    white-space: pre-wrap;
    word-break: break-word;
  }
</style>
