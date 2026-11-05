import { getAuthToken } from '@/services/auth/auth-token';
import {
  NO_OVERRIDES,
  parseTierOverrides,
  withTierOverride,
  withoutTierOverride,
  type TierOverrides
} from '@/lib/profile/veterans/loop-skill-preferences';
import type { TierOverride } from '@/lib/game-data/skills/loop-skill-tiers';
import { loopSkillRepository } from './loop-skill-cloud';

const STORAGE_KEY = 'umamoe-loop-skill-tiers-v1';
const SAVE_DEBOUNCE_MS = 600;

export type LoopSkillStatus = 'local' | 'loading' | 'saving' | 'synced' | 'error';

interface StoredTiers {
  overrides: TierOverrides;
  /** Server revision this copy was based on. */
  revision: number;
  /** Edits the server has not accepted yet. */
  dirty: boolean;
}

function readStored(): StoredTiers {
  const empty: StoredTiers = { overrides: NO_OVERRIDES, revision: 0, dirty: false };
  if (typeof window === 'undefined') return empty;
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (raw === null || typeof raw !== 'object') return empty;
    const value = raw as Record<string, unknown>;
    return {
      overrides: parseTierOverrides(value.overrides),
      revision: typeof value.revision === 'number' ? value.revision : 0,
      dirty: value.dirty === true
    };
  } catch {
    return empty;
  }
}

/**
 * The player's own skill ratings. Local storage is always the working copy so the
 * roster still labels itself signed out; the account copy is what carries between
 * devices. Only overrides are stored — the shipped tier list keeps improving below.
 */
export class LoopSkillTiers {
  overrides = $state.raw<TierOverrides>(NO_OVERRIDES);
  revision = $state(0);
  status = $state<LoopSkillStatus>('local');
  error = $state('');

  #dirty = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #live = true;

  constructor() {
    const stored = readStored();
    this.overrides = stored.overrides;
    this.revision = stored.revision;
    this.#dirty = stored.dirty;
  }

  /** Pulls the account copy, unless this device is holding edits the server has not seen. */
  async load(): Promise<void> {
    const local = readStored();
    this.overrides = local.overrides;
    this.revision = local.revision;
    this.#dirty = local.dirty;

    if (!getAuthToken()) {
      this.status = 'local';
      return;
    }

    this.status = 'loading';
    try {
      const cloud = await loopSkillRepository.load();
      if (!this.#live) return;

      if (local.dirty || local.revision > cloud.revision) {
        // This device is ahead; keep its ratings but push against the server's revision.
        this.revision = cloud.revision;
        this.status = 'local';
        this.#schedule();
        return;
      }

      this.overrides = cloud.overrides;
      this.revision = cloud.revision;
      this.#dirty = false;
      this.#persist();
      this.status = 'synced';
      this.error = '';
    } catch (reason) {
      if (!this.#live) return;
      this.status = 'local';
      this.error = reason instanceof Error ? reason.message : 'Could not load your ratings';
    }
  }

  /** Sets one skill's tier, or clears it when `override` is undefined. */
  set(name: string, override: TierOverride | undefined): void {
    const next =
      override === undefined
        ? withoutTierOverride(this.overrides, name)
        : withTierOverride(this.overrides, name, override);
    if (next === this.overrides) return;
    this.overrides = next;
    this.#dirty = true;
    this.#persist();
    this.#schedule();
  }

  clearAll(): void {
    this.overrides = NO_OVERRIDES;
    this.#dirty = true;
    this.#persist();
    this.#schedule();
  }

  destroy(): void {
    this.#live = false;
    clearTimeout(this.#timer);
  }

  #persist(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ overrides: this.overrides, revision: this.revision, dirty: this.#dirty })
      );
    } catch {
      /* Blocked storage keeps the session-only copy. */
    }
  }

  #schedule(): void {
    clearTimeout(this.#timer);
    if (!getAuthToken()) {
      this.status = 'local';
      return;
    }
    this.#timer = setTimeout(() => void this.#flush(), SAVE_DEBOUNCE_MS);
  }

  async #flush(retry = true): Promise<void> {
    if (!this.#live || !this.#dirty) return;
    this.status = 'saving';
    try {
      const saved = await loopSkillRepository.save(this.revision, this.overrides);
      if (!this.#live) return;
      if (saved.conflict) {
        // Someone else wrote first: adopt their revision and try our copy on top once.
        this.revision = saved.state.revision;
        if (retry) return this.#flush(false);
        this.status = 'error';
        this.error = 'Another device saved these ratings first';
        return;
      }
      this.revision = saved.state.revision;
      this.#dirty = false;
      this.#persist();
      this.status = 'synced';
      this.error = '';
    } catch (reason) {
      if (!this.#live) return;
      this.status = 'error';
      this.error = reason instanceof Error ? reason.message : 'Could not save your ratings';
    }
  }
}
