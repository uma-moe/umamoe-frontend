import {
  encodeTierOverrides,
  parseTierOverrides,
  type TierOverrides
} from '@/lib/profile/veterans/loop-skill-preferences';
import { appHttp } from '@/services/http/app-http';
import { HttpError } from '@/services/http/http-client';

export interface LoopSkillState {
  revision: number;
  overrides: TierOverrides;
  updatedAt: string | null;
}

export interface LoopSkillSaveResult {
  state: LoopSkillState;
  /** Another device wrote first, so `state` is the server's copy, not ours. */
  conflict: boolean;
}

function decodeState(raw: unknown): LoopSkillState {
  const value = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const revision = typeof value.revision === 'number' ? value.revision : 0;
  const updatedAt = typeof value.updated_at === 'string' ? value.updated_at : null;
  return {
    revision: Number.isFinite(revision) ? revision : 0,
    overrides: parseTierOverrides(value.overrides),
    updatedAt
  };
}

export const loopSkillRepository = {
  async load(signal?: AbortSignal): Promise<LoopSkillState> {
    return decodeState(await appHttp.request<unknown>('/api/loop-skills/preferences', { signal }));
  },

  /**
   * Saves against a known revision. A conflict means another device wrote first, so
   * the caller gets the server's copy back rather than silently overwriting it.
   */
  async save(
    baseRevision: number,
    overrides: TierOverrides,
    signal?: AbortSignal
  ): Promise<LoopSkillSaveResult> {
    try {
      const state = decodeState(
        await appHttp.request<unknown>('/api/loop-skills/preferences', {
          method: 'PUT',
          body: { base_revision: baseRevision, overrides: encodeTierOverrides(overrides) },
          signal
        })
      );
      return { state, conflict: false };
    } catch (reason) {
      if (reason instanceof HttpError && reason.status === 409)
        return { state: decodeState(reason.body), conflict: true };
      throw reason;
    }
  }
};
