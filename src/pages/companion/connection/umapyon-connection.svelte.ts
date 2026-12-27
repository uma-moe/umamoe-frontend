import type { DesktopCompanionStatus } from '../companion-live-state';
import { registerInstallation } from './installation-repository';

const SITES: Record<string, string> = { live: 'uma.moe', beta: 'beta.uma.moe' };
const RETRY_MS = 15_000;

export type UmapyonConnectionState =
  | { kind: 'offline' }
  | { kind: 'signed-out' }
  /** Still uploads with a token, which uma.moe stops accepting. */
  | { kind: 'outdated' }
  /** Umapyon uploads to another site than this page. */
  | { kind: 'other-site'; site: string }
  | { kind: 'connecting'; problem: string | null }
  | { kind: 'connected' }
  | { kind: 'removed' }
  | { kind: 'banned' };

interface UmapyonLink {
  requestRegistration(userId: string): boolean;
  confirmRegistration(userId: string): boolean;
}

interface UmapyonConnectionOptions {
  register?: typeof registerInstallation;
  hostname?: string;
}

/**
 * Registers the key of the Umapyon on this PC for the signed-in user. Umapyon signs every upload
 * with that key, so no secret passes through this page.
 */
export class UmapyonConnection {
  #status = $state.raw<DesktopCompanionStatus | null>(null);
  #userId = $state<string | null>(null);
  #refusal = $state<'removed' | 'banned' | null>(null);
  #problem = $state<string | null>(null);

  readonly #umapyon: UmapyonLink;
  readonly #register: typeof registerInstallation;
  readonly #hostname: string;

  #canAct = false;
  #wantsReconnect = false;
  #isAsked = false;
  #isRegistering = false;
  #nextRegistrationAt = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  readonly state = $derived.by((): UmapyonConnectionState => {
    const status = this.#status;
    if (!status) return { kind: 'offline' };
    if (!status.installation) return { kind: 'outdated' };

    const site = SITES[status.branch];
    const isKnownSite = Object.values(SITES).includes(this.#hostname);
    if (site && isKnownSite && site !== this.#hostname) return { kind: 'other-site', site };

    const { state, userId } = status.installation;
    if (this.#userId === null) {
      return { kind: state === 'connected' ? 'connected' : 'signed-out' };
    }
    if (state === 'connected' && userId === this.#userId) return { kind: 'connected' };
    if (this.#refusal) return { kind: this.#refusal };
    if (state === 'removed' || state === 'banned') return { kind: state };

    return { kind: 'connecting', problem: this.#problem };
  });

  constructor(umapyon: UmapyonLink, options: UmapyonConnectionOptions = {}) {
    this.#umapyon = umapyon;
    this.#register = options.register ?? registerInstallation;
    this.#hostname = options.hostname ?? window.location.hostname;
  }

  /**
   * Call with every new status of Umapyon and whenever the signed-in user changes. Only one of
   * several open pages may act, the others just show the state.
   */
  follow(status: DesktopCompanionStatus | null, userId: string | null, canAct = true): void {
    if (status === null || userId !== this.#userId) this.#startOver();
    this.#status = status;
    this.#userId = userId;
    this.#canAct = canAct;
    this.#advance();
  }

  connectAgain(): void {
    this.#startOver();
    this.#wantsReconnect = true;
    this.#advance();
  }

  dispose(): void {
    clearTimeout(this.#timer);
  }

  #startOver(): void {
    this.#settle();
    this.#nextRegistrationAt = 0;
  }

  #settle(): void {
    clearTimeout(this.#timer);
    this.#isAsked = false;
    this.#wantsReconnect = false;
    this.#refusal = null;
    this.#problem = null;
  }

  #advance(): void {
    const kind = this.state.kind;
    if (kind === 'connected') {
      this.#settle();
      return;
    }

    const userId = this.#userId;
    const isWanted = this.#wantsReconnect || (this.#canAct && kind === 'connecting');
    if (!isWanted || userId === null || this.#isRegistering) return;

    const registration = this.#status?.installation?.registration;
    if (registration?.userId !== userId) {
      if (this.#isAsked) return;

      this.#isAsked = true;
      this.#umapyon.requestRegistration(userId);
      this.#tryAgainIn(RETRY_MS);
      return;
    }

    const wait = this.#nextRegistrationAt - Date.now();
    if (wait > 0) this.#tryAgainIn(wait);
    else void this.#registerKey(registration, userId);
  }

  async #registerKey(
    registration: Parameters<typeof registerInstallation>[0],
    userId: string
  ): Promise<void> {
    this.#isRegistering = true;
    // If uma.moe refuses the key again right after this, it must not turn into a fast loop.
    this.#nextRegistrationAt = Date.now() + RETRY_MS;
    try {
      const result = await this.#register(registration, this.#wantsReconnect);
      if (userId !== this.#userId) return;

      this.#problem = null;
      this.#wantsReconnect = false;
      if (result === 'registered') this.#umapyon.confirmRegistration(userId);
      else this.#refusal = result;
    } catch (reason: unknown) {
      this.#problem =
        reason instanceof Error ? reason.message : 'uma.moe did not accept this Umapyon.';
      this.#tryAgainIn(RETRY_MS);
    } finally {
      this.#isRegistering = false;
    }
  }

  #tryAgainIn(wait: number): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#isAsked = false;
      this.#advance();
    }, wait);
  }
}
