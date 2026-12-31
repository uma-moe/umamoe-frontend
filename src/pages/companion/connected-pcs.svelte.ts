import { hideRecords, recheckRecordsAccess } from '@/services/auth/records-access';
import type { UmapyonPageState } from '@/services/umapyon/umapyon-title-bar';
import { companionRepository, type CompanionSessionSummary } from './companion-repository';
import {
  clearStoredCompanionSession,
  readStoredCompanionSession,
  type StoredCompanionSession
} from './companion-sessions';

export function formatSessionTime(value: string | null): string {
  if (!value) return 'Never used';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value));
}

/** The PCs that upload to the signed-in account. */
export class ConnectedPcs {
  sessions = $state.raw<CompanionSessionSummary[]>([]);
  storedSession = $state.raw<StoredCompanionSession | null>(readStoredCompanionSession());
  loading = $state(false);
  loaded = $state(false);
  loadError = $state('');
  actionError = $state('');
  busy = $state<Record<string, boolean>>({});

  readonly #onToken: (token: string | null) => void;

  constructor(onToken: (token: string | null) => void) {
    this.#onToken = onToken;
  }

  clear(): void {
    this.sessions = [];
    this.loaded = false;
    this.#onToken(null);
  }

  async refresh(): Promise<void> {
    this.loading = true;
    this.loadError = '';
    this.actionError = '';
    try {
      const list = await companionRepository.listSessions(false);
      this.sessions = list;
      this.loaded = true;
      const local = readStoredCompanionSession();
      if (local && list.some((s) => s.session_id === local.sessionId && s.revoked_at === null)) {
        this.storedSession = local;
        this.#onToken(local.token);
      } else {
        this.#forgetStoredSession();
      }
    } catch (reason: unknown) {
      this.loadError =
        reason instanceof Error ? reason.message : 'Could not load your connected PCs.';
    } finally {
      this.loading = false;
    }
  }

  async remove(sessionId: string): Promise<void> {
    if (this.busy[sessionId]) return;
    this.busy[sessionId] = true;
    this.actionError = '';
    try {
      await companionRepository.revokeSession(sessionId);
      if (this.storedSession?.sessionId === sessionId) this.#forgetStoredSession();
      await Promise.all([this.refresh(), recheckRecordsAccess()]);
    } catch (reason: unknown) {
      this.actionError = reason instanceof Error ? reason.message : 'Could not remove this PC.';
    } finally {
      delete this.busy[sessionId];
    }
  }

  async removeAll(): Promise<void> {
    if (this.busy.all) return;
    this.busy.all = true;
    this.actionError = '';
    try {
      await companionRepository.revokeAllSessions();
      hideRecords();
      this.#forgetStoredSession();
      await this.refresh();
    } catch (reason: unknown) {
      this.actionError = reason instanceof Error ? reason.message : 'Could not remove your PCs.';
    } finally {
      delete this.busy.all;
    }
  }

  /** The list for Umapyon's own settings. */
  get published(): UmapyonPageState['pcs'] {
    const message = this.actionError || this.loadError;
    if (message) return { kind: 'failed', message };
    if (!this.loaded) return this.loading ? { kind: 'loading' } : null;

    return {
      kind: 'ready',
      items: this.sessions.map((item) => ({
        id: item.session_id,
        name: item.device_name,
        lastUsed: item.last_used_at
          ? `Last active: ${formatSessionTime(item.last_used_at)}`
          : 'Never used'
      }))
    };
  }

  #forgetStoredSession(): void {
    if (readStoredCompanionSession()) clearStoredCompanionSession();
    this.storedSession = null;
    this.#onToken(null);
  }
}
